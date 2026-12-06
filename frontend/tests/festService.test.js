// Tests the adapter between the UI and Member 2's engine, using a fake fetch.
// It checks field translation and error handling, NOT the business rules
// (those are tested in Member 2's test_backend.py).
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  cancelRegistration, getEventById, getEvents, getRegistrationsForUser, getUsers,
  registerForEvent, SERVER_UNREACHABLE, subscribe,
} from '../src/services/festService.js';

const realFetch = globalThis.fetch;
let calls = [];

/** Fake the server: `routes` maps "METHOD /api/path" to [status, body]. */
function fakeServer(routes) {
  calls = [];
  globalThis.fetch = async (url, options = {}) => {
    const key = `${options.method || 'GET'} ${url}`;
    calls.push({ key, body: options.body ? JSON.parse(options.body) : undefined });
    if (!(key in routes)) throw new TypeError('fetch failed'); // like a network error
    const [status, body] = routes[key];
    return { ok: status < 400, status, json: async () => (typeof body === 'string' ? JSON.parse(body) : body) };
  };
}

afterEach(() => { globalThis.fetch = realFetch; });

const ENGINE_EVENT = {
  event_id: 'EV01', event_name: 'CodeSprint 6-Hour Hackathon', category: 'Technical', date: '2027-02-12',
  start_time: '10:00', end_time: '16:00', venue: 'Lecture Hall Complex', capacity: 60,
  team_size_min: 2, team_size_max: 4, fee_inr: 200, description: '', seats_taken: 3, seats_left: 57,
};

describe('reading data', () => {
  it('maps engine users (role is normalised to lower case)', async () => {
    fakeServer({ 'GET /api/users': [200, [{ user_id: 'U01', role: 'Organiser', name: 'Fest Admin', email: 'a@x' }]] });
    assert.deepEqual(await getUsers(), [{ id: 'U01', name: 'Fest Admin', email: 'a@x', role: 'organiser', department: '' }]);
  });

  it('maps engine events and uses the engine\'s seats_left (never recalculates)', async () => {
    fakeServer({ 'GET /api/events': [200, [ENGINE_EVENT]] });
    const [event] = await getEvents();
    assert.equal(event.id, 'EV01');
    assert.equal(event.name, 'CodeSprint 6-Hour Hackathon');
    assert.equal(event.fee, 200);
    assert.equal(event.seatsAvailable, 57);
    assert.equal(event.minTeamSize, 2);
    assert.equal(event.maxTeamSize, 4);
  });

  it('returns null for an unknown event', async () => {
    fakeServer({ 'GET /api/events/EV99': [200, null] });
    assert.equal(await getEventById('EV99'), null);
  });

  it('maps registrations: team excludes the leader, checked-in becomes attended', async () => {
    fakeServer({
      'GET /api/users/U11/registrations': [200, [
        { registration_id: 'R008', event_id: 'EV01', user_id: 'U10', team_name: 'Null Pointers', team_member_ids: 'U10;U11;U12', registered_on: '2027-01-22', status: 'active', checked_in: 0 },
        { registration_id: 'R-AB', event_id: 'EV02', user_id: 'U11', team_name: '', team_member_ids: '', registered_on: '2027-01-23', status: 'active', checked_in: 1 },
        { registration_id: 'R-CD', event_id: 'EV03', user_id: 'U11', team_name: '', team_member_ids: '', registered_on: '2027-01-23', status: 'cancelled', checked_in: 0 },
      ]],
    });
    const [team, checkedIn, cancelled] = await getRegistrationsForUser('U11');
    assert.deepEqual(team.teamMemberIds, ['U11', 'U12']);
    assert.equal(team.userId, 'U10');
    assert.equal(team.ticketId, 'R008');
    assert.equal(team.teamName, 'Null Pointers');
    assert.equal(team.status, 'confirmed');
    assert.equal(checkedIn.status, 'attended');
    assert.equal(cancelled.status, 'cancelled');
  });
});

describe('actions', () => {
  it('sends the registration in the engine\'s format and returns the ticket', async () => {
    fakeServer({ 'POST /api/registrations': [200, { ok: true, message: 'Registration successful.', ticket_id: 'R-123' }] });
    let notified = 0;
    const unsubscribe = subscribe(() => { notified += 1; });
    const result = await registerForEvent({ eventId: 'EV05', userId: 'U14', teamMemberIds: ['U15'], teamName: '  Packet Sniffers ' });
    unsubscribe();

    assert.deepEqual(calls[0].body, { event_id: 'EV05', user_id: 'U14', members: ['U15'], team_name: 'Packet Sniffers' });
    assert.equal(result.success, true);
    assert.equal(result.registration.ticketId, 'R-123');
    assert.equal(notified, 1, 'listeners are told to refresh after a successful registration');
  });

  it('passes the engine\'s rejection message through unchanged', async () => {
    fakeServer({ 'POST /api/registrations': [200, { ok: false, message: 'Schedule clash with Cloud 101 Workshop' }] });
    const result = await registerForEvent({ eventId: 'EV02', userId: 'U03' });
    assert.deepEqual(result, { success: false, error: 'Schedule clash with Cloud 101 Workshop' });
  });

  it('cancels by ticket id on behalf of the user', async () => {
    fakeServer({ 'POST /api/registrations/R-123/cancel': [200, { ok: true, message: 'Registration cancelled; seats released.' }] });
    const result = await cancelRegistration({ registrationId: 'R-123', userId: 'U14' });
    assert.deepEqual(calls[0].body, { user_id: 'U14' });
    assert.equal(result.success, true);
  });

  it('reports a failed cancellation with the engine\'s message', async () => {
    fakeServer({ 'POST /api/registrations/R-1/cancel': [200, { ok: false, message: 'Only the ticket owner can cancel.' }] });
    const result = await cancelRegistration({ registrationId: 'R-1', userId: 'U11' });
    assert.deepEqual(result, { success: false, error: 'Only the ticket owner can cancel.' });
  });
});

describe('server problems', () => {
  it('explains clearly when the server cannot be reached', async () => {
    fakeServer({}); // every request fails like a network error
    await assert.rejects(getEvents(), { message: SERVER_UNREACHABLE });
  });

  it('treats a proxy 502 (bridge not running) as unreachable', async () => {
    fakeServer({ 'GET /api/events': [502, '""'] });
    await assert.rejects(getEvents(), { message: SERVER_UNREACHABLE });
  });

  it('shows the bridge\'s error message for other failures', async () => {
    fakeServer({ 'GET /api/events': [500, { error: 'The FestFlow server hit an unexpected error.' }] });
    await assert.rejects(getEvents(), { message: 'The FestFlow server hit an unexpected error.' });
  });
});
