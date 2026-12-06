/**
 * ============================================================================
 *  FestFlow data service: the ONLY place the UI talks to the backend.
 * ============================================================================
 *  The real rules (capacity, time clashes, team sizes, tickets) live in
 *  Member 2's Python engine (backend.py). This file just:
 *    1. calls it over HTTP through server/api_bridge.py, and
 *    2. converts its field names into the shapes in MODULE_CONTRACTS.md,
 *  so pages never need to know about the backend's column names.
 *
 *  There is deliberately NO validation or seat maths here.
 * ============================================================================
 */

const API_BASE = '/api';
const REFRESH_INTERVAL_MS = 15000; // picks up changes made by others (e.g. organiser edits)
const listeners = new Set();

export const SERVER_UNREACHABLE =
  "Can't reach the FestFlow server. Make sure it is running (npm run api) and try again.";

/* ------------------------------------------------------------- HTTP ---- */

async function request(path, { method = 'GET', body } = {}) {
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error(SERVER_UNREACHABLE);
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    // 502/504 come from the Vite proxy when the Python bridge isn't running.
    if (response.status >= 502 || data === null) throw new Error(SERVER_UNREACHABLE);
    throw new Error(data.error || `Request failed (${response.status}).`);
  }
  return data;
}

/* --------------------------------------------- backend → UI shapes ---- */

const splitIds = (value) => (value || '').split(';').map((id) => id.trim()).filter(Boolean);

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
    date: row.date,
    startTime: row.start_time,
    endTime: row.end_time,
    venue: row.venue,
    fee: Number(row.fee_inr) || 0,
    capacity: Number(row.capacity) || 0,
    seatsAvailable: Number(row.seats_left) || 0, // calculated by the engine (counts people, not teams)
    minTeamSize: Number(row.team_size_min) || 1,
    maxTeamSize: Number(row.team_size_max) || 1,
  };
}

function toRegistration(row) {
  let status = 'confirmed';
  if (row.status === 'cancelled') status = 'cancelled';
  else if (Number(row.checked_in)) status = 'attended';

  return {
    id: row.registration_id,
    ticketId: row.registration_id, // the engine uses the registration id as the ticket id
    eventId: row.event_id,
    userId: row.user_id, // the ticket owner (team leader)
    teamName: row.team_name || '',
    // The engine lists the whole team (leader included); the UI wants the *other* members.
    teamMemberIds: splitIds(row.team_member_ids).filter((id) => id !== row.user_id),
    status,
    createdAt: row.registered_on,
  };
}

/** Engine results are { ok, message, ... }; the UI contract is { success, error, ... }. */
function toResult(result, extra = {}) {
  return result.ok
    ? { success: true, message: result.message, ...extra }
    : { success: false, error: result.message || 'Something went wrong. Please try again.' };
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
  window.addEventListener('focus', notify); // refresh when the user comes back to the tab
}
function stopAutoRefresh() {
  if (!refreshTimer) return;
  window.clearInterval(refreshTimer);
  window.removeEventListener('focus', notify);
  refreshTimer = null;
}

/* ================================================== PUBLIC CONTRACT ====== */

export async function getUsers() {
  return (await request('/users')).map(toUser);
}

export async function getEvents() {
  return (await request('/events')).map(toEvent);
}

export async function getEventById(eventId) {
  const row = await request(`/events/${encodeURIComponent(eventId)}`);
  return row ? toEvent(row) : null;
}

export async function getRegistrationsForUser(userId) {
  return (await request(`/users/${encodeURIComponent(userId)}/registrations`)).map(toRegistration);
}

export async function registerForEvent({ eventId, userId, teamMemberIds = [], teamName = '' }) {
  const result = await request('/registrations', {
    method: 'POST',
    body: { event_id: eventId, user_id: userId, members: teamMemberIds, team_name: teamName.trim() },
  });
  const registration = result.ok
    ? { id: result.ticket_id, ticketId: result.ticket_id, eventId, userId, teamName: teamName.trim(), teamMemberIds, status: 'confirmed' }
    : undefined;
  if (result.ok) notify();
  return toResult(result, { registration });
}

export async function cancelRegistration({ registrationId, userId }) {
  const result = await request(`/registrations/${encodeURIComponent(registrationId)}/cancel`, {
    method: 'POST',
    body: { user_id: userId },
  });
  if (result.ok) notify();
  return toResult(result);
}

/**
 * Register a callback that runs after any data change: our own register/cancel
 * immediately, and changes made elsewhere (organisers) within ~15 seconds or
 * when the tab regains focus. Returns an unsubscribe function.
 */
export function subscribe(callback) {
  listeners.add(callback);
  startAutoRefresh();
  return () => {
    listeners.delete(callback);
    if (listeners.size === 0) stopAutoRefresh();
  };
}
