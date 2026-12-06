// Tests the adapter between the UI and the FastAPI backend, using a fake fetch.
// It checks field translation, the login token and error handling, NOT the
// business rules (those are tested by the backend's own pytest suite).
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  cancelRegistration, getAuthToken, getEventById, getEvents, getRegistrationsForUser, getUsers,
  loginUser, registerForEvent, SERVER_UNREACHABLE, subscribe,
} from '../src/services/festService.js';

const realFetch = globalThis.fetch;
let calls = [];

/** A tiny stand-in for the browser's window + localStorage, so the token code runs in Node. */
function fakeBrowser() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
  const win = new EventTarget();
  win.setInterval = () => 1;
  win.clearInterval = () => {};
  globalThis.window = win;
}

/** Fake the server: `routes` maps "METHOD /api/path" to [status, body]. */
function fakeServer(routes) {
  calls = [];
  globalThis.fetch = async (url, options = {}) => {
    const key = `${options.method || 'GET'} ${url}`;
    calls.push({ key, headers: options.headers || {}, body: options.body ? JSON.parse(options.body) : undefined });
    if (!(key in routes)) throw new TypeError('fetch failed'); // like a network error
    const [status, body] = routes[key];
    return { ok: status < 400, status, json: async () => (typeof body === 'string' ? JSON.parse(body) : body) };
  };
}

beforeEach(fakeBrowser);
afterEach(() => {
  globalThis.fetch = realFetch;
  delete globalThis.window;
  delete globalThis.localStorage;
});

const API_EVENT = {
  event_id: 'EV01', event_name: 'CodeSprint 6-Hour Hackathon', category: 'Technical', date: '2027-02-12',
  start_time: '10:00', end_time: '16:00', venue: 'Lecture Hall Complex', capacity: 60,
  team_size_min: 2, team_size_max: 4, fee_inr: '200.00', description: '', seats_left: 59,
  is_full: false, capacity_unit: 'team',
};

const API_TEAM_REGISTRATION = {
  registration_id: 'R008', ticket_id: 'R008', event_id: 'EV01', user_id: 'U10', leader_name: 'Rahul Verma',
  is_captain: false, team_name: 'Null Pointers', registered_on: '2027-01-22', status: 'active',
  is_checked_in: false, checked_in_at: null, cancelled_at: null,
  members: [{ user_id: 'U10', name: 'Rahul Verma' }, { user_id: 'U11', name: 'Sneha Patil' }, { user_id: 'U12', name: 'Arjun Nair' }],
};

describe('signing in', () => {
  it('stores the JWT from /auth/login and sends it on later requests', async () => {
    fakeServer({
      'POST /api/auth/login': [200, { access_token: 'tok-123', user: { user_id: 'U03', name: 'Ananya Sharma', role: 'participant' } }],
      'GET /api/events': [200, { items: [] }],
    });
    const { user } = await loginUser('U03');
    assert.equal(user.id, 'U03');
    assert.equal(getAuthToken(), 'tok-123');

    await getEvents();
    assert.equal(calls[1].headers.Authorization, 'Bearer tok-123');
  });

  it('clears the token when the backend says it is invalid (401)', async () => {
    localStorage.setItem('festflow.session.token', 'expired');
    fakeServer({ 'GET /api/events': [401, { detail: { code: 'INVALID_TOKEN', message: 'Invalid access token.' } }] });
    await assert.rejects(getEvents(), { message: 'Invalid access token.' });
    assert.equal(getAuthToken(), null);
  });
});

describe('reading data', () => {
  it('maps users (role is normalised to lower case)', async () => {
    fakeServer({ 'GET /api/auth/users': [200, [{ user_id: 'U01', role: 'Organiser', name: 'Fest Admin' }]] });
    const [admin] = await getUsers();
    assert.deepEqual([admin.id, admin.name, admin.role], ['U01', 'Fest Admin', 'organiser']);
  });

  it('maps events and uses the backend\'s seats_left and capacity unit (never recalculates)', async () => {
    fakeServer({ 'GET /api/events': [200, { items: [API_EVENT], total: 1 }] });
    const [event] = await getEvents();
    assert.equal(event.id, 'EV01');
    assert.equal(event.fee, 200);
    assert.equal(event.seatsAvailable, 59);
    assert.equal(event.capacityUnit, 'team');
    assert.equal(event.minTeamSize, 2);
    assert.equal(event.maxTeamSize, 4);
  });

  it('returns null for an unknown event (404)', async () => {
    fakeServer({ 'GET /api/events/EV99': [404, { detail: { code: 'EVENT_NOT_FOUND', message: 'Event not found.' } }] });
    assert.equal(await getEventById('EV99'), null);
  });

  it('maps registrations: team excludes the leader, checked-in becomes attended', async () => {
    fakeServer({
      'GET /api/registrations/my': [200, { items: [
        API_TEAM_REGISTRATION,
        { ...API_TEAM_REGISTRATION, registration_id: 'R-AB', ticket_id: 'R-AB', is_checked_in: true, checked_in_at: '2027-02-12T09:58:00Z' },
        { ...API_TEAM_REGISTRATION, registration_id: 'R-CD', ticket_id: 'R-CD', status: 'cancelled' },
      ] }],
    });
    const [team, checkedIn, cancelled] = await getRegistrationsForUser();
    assert.deepEqual(team.teamMemberIds, ['U11', 'U12']);
    assert.equal(team.userId, 'U10');
    assert.equal(team.leaderName, 'Rahul Verma');
    assert.equal(team.ticketId, 'R008');
    assert.equal(team.status, 'confirmed');
    assert.equal(checkedIn.status, 'attended');
    assert.equal(cancelled.status, 'cancelled');
  });
});

describe('actions', () => {
  it('sends the registration in the backend\'s format and tells listeners to refresh', async () => {
    fakeServer({ 'POST /api/registrations': [201, { ...API_TEAM_REGISTRATION, registration_id: 'R-123', ticket_id: 'R-123' }] });
    let notified = 0;
    const unsubscribe = subscribe(() => { notified += 1; });
    const result = await registerForEvent({ eventId: 'EV05', teamMemberIds: ['U15'], teamName: '  Packet Sniffers ' });
    unsubscribe();

    assert.deepEqual(calls[0].body, { event_id: 'EV05', team_name: 'Packet Sniffers', team_member_ids: ['U15'] });
    assert.equal(result.success, true);
    assert.equal(result.registration.ticketId, 'R-123');
    assert.equal(notified, 1);
  });

  it('passes the backend\'s rejection message through unchanged', async () => {
    fakeServer({ 'POST /api/registrations': [409, { detail: { code: 'SCHEDULE_CLASH', message: 'Schedule clash with Cloud 101 Workshop' } }] });
    const result = await registerForEvent({ eventId: 'EV02' });
    assert.equal(result.success, false);
    assert.equal(result.error, 'Schedule clash with Cloud 101 Workshop');
  });

  it('reports a failed cancellation with the backend\'s message', async () => {
    fakeServer({ 'POST /api/registrations/R-1/cancel': [403, { detail: { code: 'NOT_CAPTAIN', message: 'Only the team captain can cancel.' } }] });
    const result = await cancelRegistration({ registrationId: 'R-1' });
    assert.equal(result.success, false);
    assert.equal(result.error, 'Only the team captain can cancel.');
  });
});

describe('server problems', () => {
  it('explains clearly when the server cannot be reached', async () => {
    fakeServer({}); // every request fails like a network error
    await assert.rejects(getEvents(), { message: SERVER_UNREACHABLE });
  });

  it('treats a proxy 502 (backend not running) as unreachable', async () => {
    fakeServer({ 'GET /api/events': [502, '""'] });
    await assert.rejects(getEvents(), { message: SERVER_UNREACHABLE });
  });
});
