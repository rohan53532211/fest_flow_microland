/**
 * ============================================================================
 *  FestFlow data service: the ONLY place the UI talks to the FastAPI backend.
 * ============================================================================
 */

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');
const TOKEN_KEY = 'festflow.session.token';
const REFRESH_INTERVAL_MS = 15000;
const listeners = new Set();

export const SERVER_UNREACHABLE =
  "Can't reach the FestFlow server. Make sure the FastAPI backend is running and try again.";

/* ------------------------------------------------------------ auth ---- */

export function getAuthToken() {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function setAuthToken(token) {
  if (typeof window === 'undefined') return;
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function clearAuthToken() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(TOKEN_KEY);
}

function emitUnauthorized() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('festflow:unauthorized'));
  }
}

/* ------------------------------------------------------------ HTTP ---- */

function extractErrorDetail(data, status) {
  const detail = data?.detail;
  if (detail && typeof detail === 'object' && !Array.isArray(detail)) {
    return {
      code: detail.code || 'REQUEST_FAILED',
      message: detail.message || `Request failed (${status}).`,
    };
  }
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0];
    return {
      code: 'VALIDATION_ERROR',
      message: first?.msg || `Validation failed (${status}).`,
    };
  }
  if (typeof detail === 'string') {
    return { code: 'REQUEST_FAILED', message: detail };
  }
  return {
    code: 'REQUEST_FAILED',
    message: data?.error || `Request failed (${status}).`,
  };
}

async function request(path, { method = 'GET', body, auth = true } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth) {
    const token = getAuthToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error(SERVER_UNREACHABLE);
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status >= 502 || data === null) throw new Error(SERVER_UNREACHABLE);
    if (auth && response.status === 401) {
      clearAuthToken();
      emitUnauthorized();
    }
    const { code, message } = extractErrorDetail(data, response.status);
    const err = new Error(message);
    err.status = response.status;
    err.code = code;
    throw err;
  }
  return data;
}

/* --------------------------------------------- backend -> UI shapes ---- */

function toUser(row) {
  return {
    id: row.user_id,
    name: row.name,
    email: row.email || '',
    role: String(row.role).toLowerCase() === 'organiser' ? 'organiser' : 'participant',
    department: row.department || '',
  };
}

function toEvent(row) {
  return {
    id: row.event_id,
    name: row.event_name,
    category: row.category,
    description: row.description || '',
    socialPost: row.social_post || '',
    date: row.date,
    startTime: row.start_time,
    endTime: row.end_time,
    venue: row.venue,
    fee: Number(row.fee_inr) || 0,
    capacity: Number(row.capacity) || 0,
    seatsAvailable: Number(row.seats_left) || 0,
    registrationCount: Number(row.registration_count) || 0,
    checkedInCount: Number(row.checked_in_count) || 0,
    cancelledCount: Number(row.cancelled_count) || 0,
    isFull: Boolean(row.is_full),
    capacityUnit: row.capacity_unit || (Number(row.team_size_max) === 1 ? 'participant' : 'team'),
    minTeamSize: Number(row.team_size_min) || 1,
    maxTeamSize: Number(row.team_size_max) || 1,
  };
}

function toRegistration(row) {
  let status = 'confirmed';
  if (row.status === 'cancelled') status = 'cancelled';
  else if (row.is_checked_in || row.checked_in_at) status = 'attended';

  const members = Array.isArray(row.members)
    ? row.members.map((m) => ({ id: m.user_id, name: m.name }))
    : [];

  return {
    id: row.registration_id,
    ticketId: row.ticket_id || row.registration_id,
    eventId: row.event_id,
    userId: row.user_id,
    leaderName: row.leader_name || '',
    isCaptain: Boolean(row.is_captain),
    teamName: row.team_name || '',
    members,
    teamMemberIds: members.map((m) => m.id).filter((id) => id !== row.user_id),
    status,
    rawStatus: row.status,
    isCheckedIn: Boolean(row.is_checked_in),
    checkedInAt: row.checked_in_at || null,
    checkedInBy: row.checked_in_by || null,
    cancelledAt: row.cancelled_at || null,
    createdAt: row.registered_on,
    event: row.event
      ? {
          id: row.event.event_id,
          name: row.event.event_name,
          category: row.event.category,
          date: row.event.date,
          startTime: row.event.start_time,
          endTime: row.event.end_time,
          venue: row.event.venue,
          capacity: Number(row.event.capacity) || 0,
          minTeamSize: Number(row.event.team_size_min) || 1,
          maxTeamSize: Number(row.event.team_size_max) || 1,
          fee: Number(row.event.fee_inr) || 0,
          capacityUnit: row.event.capacity_unit || 'participant',
        }
      : null,
  };
}

/* ------------------------------------------------- change listeners ---- */

function notify() {
  listeners.forEach((callback) => callback());
}

let refreshTimer = null;
function startAutoRefresh() {
  if (refreshTimer || typeof window === 'undefined') return;
  refreshTimer = window.setInterval(() => {
    if (document.visibilityState === 'visible') notify();
  }, REFRESH_INTERVAL_MS);
  window.addEventListener('focus', notify);
}

function stopAutoRefresh() {
  if (!refreshTimer) return;
  window.clearInterval(refreshTimer);
  window.removeEventListener('focus', notify);
  refreshTimer = null;
}

/* ================================================== PUBLIC CONTRACT ====== */

export async function getUsers() {
  const rows = await request('/auth/users', { auth: false });
  return rows.map(toUser);
}

export async function loginUser(userId) {
  const data = await request('/auth/login', {
    method: 'POST',
    body: { user_id: userId },
    auth: false,
  });
  setAuthToken(data.access_token);
  return {
    accessToken: data.access_token,
    user: toUser(data.user),
  };
}

export async function getCurrentUser() {
  const data = await request('/auth/me');
  return toUser(data);
}

export async function getParticipants() {
  const rows = await request('/participants');
  return rows.map((row) => toUser({ ...row, role: 'participant' }));
}

export async function getEvents(filters = {}) {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.date) params.set('date', filters.date);
  if (filters.category) params.set('category', filters.category);
  if (filters.availableOnly) params.set('available_only', 'true');
  const qs = params.toString();
  const data = await request(`/events${qs ? `?${qs}` : ''}`);
  return (data?.items || []).map(toEvent);
}

export async function getEventById(eventId) {
  try {
    const row = await request(`/events/${encodeURIComponent(eventId)}`);
    return row ? toEvent(row) : null;
  } catch (err) {
    if (err.status === 404) return null;
    throw err;
  }
}

export async function getRegistrationsForUser() {
  const data = await request('/registrations/my');
  return (data?.items || []).map(toRegistration);
}

export async function getRegistrationById(registrationId) {
  const row = await request(`/registrations/${encodeURIComponent(registrationId)}`);
  return toRegistration(row);
}

export async function registerForEvent({ eventId, teamMemberIds = [], teamName = '' }) {
  try {
    const row = await request('/registrations', {
      method: 'POST',
      body: {
        event_id: eventId,
        team_name: teamName.trim() || null,
        team_member_ids: teamMemberIds,
      },
    });
    notify();
    return { success: true, registration: toRegistration(row) };
  } catch (err) {
    if (err.status && err.status < 500) {
      return { success: false, code: err.code || 'REGISTRATION_FAILED', error: err.message };
    }
    throw err;
  }
}

export async function cancelRegistration({ registrationId }) {
  try {
    const row = await request(`/registrations/${encodeURIComponent(registrationId)}/cancel`, {
      method: 'POST',
    });
    notify();
    return { success: true, registration: toRegistration(row) };
  } catch (err) {
    if (err.status && err.status < 500) {
      return { success: false, code: err.code || 'CANCEL_FAILED', error: err.message };
    }
    throw err;
  }
}

/* ------------------------------------------- organiser management & desk ---- */

export async function getOrganiserEvents() {
  const data = await request('/organiser/events');
  return (data?.items || []).map(toEvent);
}

export async function createOrganiserEvent(payload) {
  try {
    const row = await request('/organiser/events', {
      method: 'POST',
      body: payload,
    });
    notify();
    return { success: true, event: toEvent(row) };
  } catch (err) {
    if (err.status && err.status < 500) {
      return { success: false, code: err.code || 'CREATE_EVENT_FAILED', error: err.message };
    }
    throw err;
  }
}

export async function updateOrganiserEvent(eventId, payload) {
  try {
    const row = await request(`/organiser/events/${encodeURIComponent(eventId)}`, {
      method: 'PUT',
      body: payload,
    });
    notify();
    return { success: true, event: toEvent(row) };
  } catch (err) {
    if (err.status && err.status < 500) {
      return { success: false, code: err.code || 'UPDATE_EVENT_FAILED', error: err.message };
    }
    throw err;
  }
}

export async function generateEventDescription(payload) {
  return request('/organiser/events/generate-description', {
    method: 'POST',
    body: payload,
  });
}

export async function exportEventRegistrationsCsv(eventId) {
  const token = getAuthToken();
  let response;
  try {
    response = await fetch(`${API_BASE}/organiser/events/${encodeURIComponent(eventId)}/export`, {
      method: 'GET',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  } catch {
    throw new Error(SERVER_UNREACHABLE);
  }

  if (!response.ok) {
    const data = await response.json().catch(() => null);
    if (response.status === 401) {
      clearAuthToken();
      emitUnauthorized();
    }
    const { message } = extractErrorDetail(data, response.status);
    throw new Error(message);
  }

  const blob = await response.blob();
  const disposition = response.headers.get('Content-Disposition') || '';
  const match = /filename="?([^"]+)"?/i.exec(disposition);
  const filename = match?.[1] || `${eventId}_registrations.csv`;

  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
  return filename;
}

export async function getOrganiserEventRegistrations(eventId, { q = '', status = '' } = {}) {
  const params = new URLSearchParams();
  if (q.trim()) params.set('q', q.trim());
  if (status) params.set('status', status);
  const qs = params.toString();
  const data = await request(
    `/organiser/events/${encodeURIComponent(eventId)}/registrations${qs ? `?${qs}` : ''}`,
  );
  return {
    event: data.event
      ? {
          id: data.event.event_id,
          name: data.event.event_name,
          category: data.event.category,
          date: data.event.date,
          startTime: data.event.start_time,
          endTime: data.event.end_time,
          venue: data.event.venue,
          capacity: Number(data.event.capacity) || 0,
          capacityUnit: data.event.capacity_unit || 'participant',
        }
      : null,
    registeredCount: Number(data.registered_count) || 0,
    checkedInCount: Number(data.checked_in_count) || 0,
    cancelledCount: Number(data.cancelled_count) || 0,
    seatsLeft: Number(data.seats_left) || 0,
    items: (data.items || []).map(toRegistration),
    total: Number(data.total) || 0,
  };
}

export async function checkInRegistration({ eventId, registrationId }) {
  try {
    const row = await request(`/organiser/events/${encodeURIComponent(eventId)}/check-in`, {
      method: 'POST',
      body: { registration_id: registrationId },
    });
    notify();
    return { success: true, registration: toRegistration(row) };
  } catch (err) {
    if (err.status && err.status < 500) {
      return { success: false, code: err.code || 'CHECKIN_FAILED', error: err.message };
    }
    throw err;
  }
}

/* ------------------------------------------- FestBot & My Fest Planner ---- */

export async function askFestBot(message) {
  const data = await request('/assistant/chat', {
    method: 'POST',
    body: { message },
  });
  return {
    reply: data.reply,
    source: data.source,
    model: data.model,
    notice: data.notice,
    referencedEvents: (data.referenced_events || []).map((ev) => ({
      id: ev.event_id,
      name: ev.event_name,
      date: ev.date,
      startTime: ev.start_time,
      endTime: ev.end_time,
      venue: ev.venue,
      seatsAvailable: Number(ev.seats_left) || 0,
      isFull: Boolean(ev.is_full),
    })),
  };
}

export async function suggestFestPlan(preferences) {
  const data = await request('/planner/suggest', {
    method: 'POST',
    body: {
      categories: preferences.categories || [],
      preferred_dates: preferences.preferredDates || [],
      time_window_start: preferences.timeWindowStart || null,
      time_window_end: preferences.timeWindowEnd || null,
      solo_only: Boolean(preferences.soloOnly),
      free_only: Boolean(preferences.freeOnly),
      max_events: preferences.maxEvents || 6,
    },
  });
  return {
    suggestedEvents: (data.suggested_events || []).map((ev) => ({
      ...toEvent(ev),
      requiresTeam: Boolean(ev.requires_team),
      participationNote: ev.participation_note || '',
      reason: ev.reason || '',
    })),
    existingBookings: (data.existing_bookings || []).map((b) => ({
      registrationId: b.registration_id,
      eventId: b.event_id,
      eventName: b.event_name,
      date: b.date,
      startTime: b.start_time,
      endTime: b.end_time,
      venue: b.venue,
    })),
    totalSuggested: Number(data.total_suggested) || 0,
    note: data.note || '',
  };
}

export function subscribe(callback) {
  listeners.add(callback);
  startAutoRefresh();
  return () => {
    listeners.delete(callback);
    if (listeners.size === 0) stopAutoRefresh();
  };
}
