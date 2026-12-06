/**
 * ============================================================================
 *  FestFlow shared data service
 * ============================================================================
 *  OWNER:  Member 2 (registration engine, capacity, clash detection, persistence)
 *  STATUS: TEMPORARY STUB written by Member 1 so the participant UI can run.
 *
 *  Member 2: replace the *implementation* in this file with the real engine.
 *  Keep the exported function names and return shapes described in
 *  MODULE_CONTRACTS.md, and every screen will keep working unchanged.
 *
 *  This stub only does the bare minimum (full / duplicate / team-size checks)
 *  so the UI's error handling can be demoed. It does NOT do time-clash
 *  detection: that is the real engine's job.
 * ============================================================================
 */

// The official data pack at the repo root. `?raw` makes Vite import the file as plain text,
// so there is ONE copy of the data and no separate frontend dataset.
import usersCsv from '../../../users.csv?raw';
import eventsCsv from '../../../events.csv?raw';
import registrationsCsv from '../../../registrations.csv?raw';

const STORAGE_KEY = 'festflow.db.v2';
const listeners = new Set();

let db = null;          // { users, events, registrations }
let loadingPromise = null;

/* ---------------------------------------------------------------- CSV ---- */

// Small CSV parser that handles quoted fields ("a, b") and escaped quotes ("").
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (char === '"') inQuotes = false;
      else field += char;
    } else if (char === '"') inQuotes = true;
    else if (char === ',') { row.push(field); field = ''; }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += char;
  }
  if (field || row.length) { row.push(field); rows.push(row); }

  const [header, ...body] = rows.filter((r) => r.some((cell) => cell.trim() !== ''));
  return body.map((cells) =>
    Object.fromEntries(header.map((key, idx) => [key.trim(), (cells[idx] ?? '').trim()])),
  );
}

/* ------------------------------------------------------- row mappers ---- */
// Map the data pack's column names to the shapes in MODULE_CONTRACTS.md.

function toUser(row) {
  const role = (row.role || '').toLowerCase().replace('organizer', 'organiser');
  return {
    id: row.user_id,
    name: row.name,
    email: row.email || '',
    role: role === 'organiser' ? 'organiser' : 'participant',
    department: row.department || '',
  };
}

function toEvent(row) {
  return {
    id: row.event_id,
    name: row.event_name,
    category: row.category,
    description: row.description || '', // not in the data pack; organisers / AI writer can add one
    date: row.date,
    startTime: row.start_time,
    endTime: row.end_time,
    venue: row.venue,
    fee: Number(row.fee_inr) || 0,
    capacity: Number(row.capacity) || 0,
    minTeamSize: Number(row.team_size_min) || 1,
    maxTeamSize: Number(row.team_size_max) || 1,
  };
}

function toRegistration(row) {
  // In the CSV, team_member_ids lists the whole team (leader included), separated by ';'.
  const team = (row.team_member_ids || '').split(';').map((id) => id.trim()).filter(Boolean);
  return {
    id: row.registration_id,
    ticketId: `FF-${row.event_id}-${row.registration_id}`,
    eventId: row.event_id,
    userId: row.user_id,
    teamName: row.team_name || '',
    teamMemberIds: team.filter((id) => id !== row.user_id),
    status: 'confirmed',
    createdAt: row.registered_on,
  };
}

/* ------------------------------------------------------- persistence ---- */

function save() {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ events: db.events, registrations: db.registrations }),
  );
}

function notify() {
  listeners.forEach((callback) => callback());
}

async function ensureLoaded() {
  if (db) return db;
  if (!loadingPromise) {
    loadingPromise = (async () => {
      const users = parseCsv(usersCsv).map(toUser);
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      const events = saved?.events ?? parseCsv(eventsCsv).map(toEvent);
      const registrations = saved?.registrations ?? parseCsv(registrationsCsv).map(toRegistration);
      db = { users, events, registrations };
      save();
      return db;
    })().catch((error) => {
      loadingPromise = null; // allow a retry
      throw error;
    });
  }
  return loadingPromise;
}

// Keep several open tabs in sync (e.g. organiser in one tab, participant in another).
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY || !db || !event.newValue) return;
    const saved = JSON.parse(event.newValue);
    db.events = saved.events;
    db.registrations = saved.registrations;
    notify();
  });
}

/* ------------------------------------------------------------ helpers ---- */

const isActive = (registration) => registration.status !== 'cancelled';
const clone = (value) => structuredClone(value);

function withSeats(event) {
  const taken = db.registrations.filter((r) => r.eventId === event.id && isActive(r)).length;
  return { ...clone(event), seatsAvailable: Math.max(0, event.capacity - taken) };
}

function makeTicketId(eventId) {
  const random = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `FF-${eventId}-${random}`;
}

/* ================================================== PUBLIC CONTRACT ====== */

export async function getUsers() {
  await ensureLoaded();
  return clone(db.users);
}

export async function getEvents() {
  await ensureLoaded();
  return db.events.map(withSeats);
}

export async function getEventById(eventId) {
  await ensureLoaded();
  const event = db.events.find((e) => e.id === eventId);
  return event ? withSeats(event) : null;
}

export async function getRegistrationsForUser(userId) {
  await ensureLoaded();
  return clone(
    db.registrations.filter((r) => r.userId === userId || r.teamMemberIds.includes(userId)),
  );
}

export async function registerForEvent({ eventId, userId, teamMemberIds = [], teamName = '' }) {
  await ensureLoaded();
  const event = db.events.find((e) => e.id === eventId);
  if (!event) return { success: false, code: 'NOT_FOUND', error: 'This event no longer exists.' };

  const teamSize = 1 + teamMemberIds.length;
  if (teamSize < event.minTeamSize || teamSize > event.maxTeamSize) {
    const range = event.minTeamSize === event.maxTeamSize
      ? `exactly ${event.minTeamSize}`
      : `${event.minTeamSize} to ${event.maxTeamSize}`;
    return {
      success: false,
      code: 'TEAM_SIZE',
      error: `Teams for ${event.name} need ${range} members including you. Your team has ${teamSize}.`,
    };
  }

  const people = [userId, ...teamMemberIds];
  const duplicate = db.registrations.find(
    (r) => r.eventId === eventId && isActive(r)
      && [r.userId, ...r.teamMemberIds].some((id) => people.includes(id)),
  );
  if (duplicate) {
    return {
      success: false,
      code: 'ALREADY_REGISTERED',
      error: 'You or one of your team members is already registered for this event.',
    };
  }

  if (withSeats(event).seatsAvailable <= 0) {
    return { success: false, code: 'EVENT_FULL', error: `Sorry, ${event.name} is fully booked.` };
  }

  const registration = {
    id: `R-${Date.now()}`,
    ticketId: makeTicketId(eventId),
    eventId,
    userId,
    teamName: teamName.trim(),
    teamMemberIds: [...teamMemberIds],
    status: 'confirmed',
    createdAt: new Date().toISOString(),
  };
  db.registrations.push(registration);
  save();
  notify();
  return { success: true, registration: clone(registration) };
}

export async function cancelRegistration({ registrationId, userId }) {
  await ensureLoaded();
  const registration = db.registrations.find((r) => r.id === registrationId);
  if (!registration) return { success: false, code: 'NOT_FOUND', error: 'Registration not found.' };
  if (registration.userId !== userId) {
    return { success: false, code: 'NOT_ALLOWED', error: 'Only the team leader can cancel this registration.' };
  }
  if (registration.status !== 'confirmed') {
    return { success: false, code: 'INVALID_INPUT', error: `This registration is already ${registration.status}.` };
  }
  registration.status = 'cancelled';
  save();
  notify();
  return { success: true, registration: clone(registration) };
}

// Used by the Organiser Dashboard (Member 3).
export async function createEvent(eventData) {
  await ensureLoaded();
  const event = { minTeamSize: 1, maxTeamSize: 1, fee: 0, description: '', ...eventData, id: eventData.id || `EV${Date.now()}` };
  db.events.push(event);
  save();
  notify();
  return { success: true, event: withSeats(event) };
}

export async function updateEvent(eventId, changes) {
  await ensureLoaded();
  const event = db.events.find((e) => e.id === eventId);
  if (!event) return { success: false, code: 'NOT_FOUND', error: 'Event not found.' };
  Object.assign(event, changes, { id: eventId });
  save();
  notify();
  return { success: true, event: withSeats(event) };
}

/** Register a callback that runs after any data change. Returns an unsubscribe function. */
export function subscribe(callback) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}
