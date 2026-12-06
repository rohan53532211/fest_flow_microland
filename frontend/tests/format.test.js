import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  dateParts, firstName, formatFee, formatTeamSize, formatTime, formatTimeRange, initials,
  isPastEvent, registrationDisplayStatus, seatTone, slotLabel,
} from '../src/utils/format.js';

describe('time and money', () => {
  it('formats 24h times as 12h', () => {
    assert.equal(formatTime('00:30'), '12:30 AM');
    assert.equal(formatTime('09:05'), '9:05 AM');
    assert.equal(formatTime('12:00'), '12:00 PM');
    assert.equal(formatTime('18:45'), '6:45 PM');
    assert.equal(formatTimeRange('10:00', '16:00'), '10:00 AM – 4:00 PM');
  });

  it('shows Free for zero fees and rupees otherwise', () => {
    assert.equal(formatFee(0), 'Free');
    assert.equal(formatFee(200), '₹200');
    assert.equal(formatFee(100000), '₹1,00,000'); // Indian digit grouping
  });
});

describe('team size label', () => {
  it('covers individual, fixed and ranged teams', () => {
    assert.equal(formatTeamSize(1, 1), 'Individual');
    assert.equal(formatTeamSize(5, 5), 'Team of 5');
    assert.equal(formatTeamSize(2, 4), 'Teams of 2–4');
    assert.equal(formatTeamSize(1, 3), 'Teams of 1–3');
  });
});

describe('names and dates', () => {
  it('builds initials and first names', () => {
    assert.equal(initials('Ananya Sharma'), 'AS');
    assert.equal(initials('Fest Admin Desk'), 'FA');
    assert.equal(initials(''), '');
    assert.equal(firstName('Kabir Iyer'), 'Kabir');
  });

  it('splits a date for the calendar tile', () => {
    assert.deepEqual(dateParts('2027-02-12'), { weekday: 'Fri', day: '12', month: 'Feb' });
    assert.equal(dateParts('not-a-date').month, 'TBA');
  });
});

describe('status helpers', () => {
  const future = { date: '2999-01-01' };
  const past = { date: '2000-01-01' };

  it('knows whether an event has passed', () => {
    assert.equal(isPastEvent(past), true);
    assert.equal(isPastEvent(future), false);
  });

  it('maps registrations to the badge shown to the user', () => {
    assert.equal(registrationDisplayStatus({ status: 'confirmed' }, future), 'upcoming');
    assert.equal(registrationDisplayStatus({ status: 'confirmed' }, past), 'completed');
    assert.equal(registrationDisplayStatus({ status: 'attended' }, past), 'attended');
    assert.equal(registrationDisplayStatus({ status: 'cancelled' }, future), 'cancelled');
  });

  it('picks the seat tone used by badges and bars', () => {
    assert.equal(seatTone({ seatsAvailable: 0, capacity: 5 }), 'full');
    assert.equal(seatTone({ seatsAvailable: 2, capacity: 20 }), 'few'); // 10% left
    assert.equal(seatTone({ seatsAvailable: 57, capacity: 60 }), 'available');
  });
});

describe('capacity wording', () => {
  it('calls team-event capacity "team slots" and solo capacity "seats"', () => {
    assert.equal(slotLabel({ capacityUnit: 'team' }), 'team slots');
    assert.equal(slotLabel({ capacityUnit: 'team' }, 1), 'team slot');
    assert.equal(slotLabel({ capacityUnit: 'participant' }, 5), 'seats');
    assert.equal(slotLabel({ capacityUnit: 'participant' }, 1), 'seat');
  });
});
