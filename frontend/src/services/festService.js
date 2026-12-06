/**
 * ============================================================================
 *  FestFlow data service: the ONLY place the UI talks to the FastAPI backend.
 * ============================================================================
 *  Connects over HTTP to backend/app/main.py (via /api Vite proxy in dev, or
 *  VITE_API_BASE_URL in deployed builds) using Bearer JWT authentication.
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

/* ------------------------------------------- organiser check-in desk ---- */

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

export function subscribe(callback) {
  listeners.add(callback);
  startAutoRefresh();
  return () => {
    listeners.delete(callback);
    if (listeners.size === 0) stopAutoRefresh();
  };
}
