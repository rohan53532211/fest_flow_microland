// Run with: npm test   (uses Node's built-in test runner, no extra packages)
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  EMPTY_FILTERS, filterEvents, groupByDate, hasActiveFilters, sortByStart, uniqueValues,
} from '../src/utils/eventFilters.js';

const event = (id, overrides = {}) => ({
  id, name: `Event ${id}`, category: 'Technical', date: '2027-02-12', startTime: '10:00', seatsAvailable: 10, ...overrides,
});

const EVENTS = [
  event('EV03', { name: 'Robo Race', date: '2027-02-12', startTime: '14:00', seatsAvailable: 20 }),
  event('EV11', { name: 'Cloud 101 Workshop', category: 'Workshop', date: '2027-02-12', startTime: '10:30', seatsAvailable: 0 }),
  event('EV07', { name: 'Solo Dance', category: 'Cultural', date: '2027-02-13', startTime: '17:00' }),
  event('EV14', { name: 'Tech and Pop Culture Quiz', category: 'Cultural', date: '2027-02-14', startTime: '15:00' }),
  event('EV12', { name: 'Build an App with AI', category: 'Workshop', date: '2027-02-13', startTime: '14:00' }),
];

const ids = (list) => list.map((e) => e.id);

describe('filterEvents', () => {
  it('returns every event, in date/time order, when no filter is set', () => {
    assert.deepEqual(ids(filterEvents(EVENTS, EMPTY_FILTERS)), ['EV11', 'EV03', 'EV12', 'EV07', 'EV14']);
  });

  it('searches by name, ignoring case and surrounding spaces', () => {
    assert.deepEqual(ids(filterEvents(EVENTS, { ...EMPTY_FILTERS, search: '  QUIZ ' })), ['EV14']);
  });

  it('filters by date', () => {
    assert.deepEqual(ids(filterEvents(EVENTS, { ...EMPTY_FILTERS, date: '2027-02-13' })), ['EV12', 'EV07']);
  });

  it('filters by category', () => {
    assert.deepEqual(ids(filterEvents(EVENTS, { ...EMPTY_FILTERS, category: 'Workshop' })), ['EV11', 'EV12']);
  });

  it('hides fully booked events when "only events with seats" is on', () => {
    assert.ok(!ids(filterEvents(EVENTS, { ...EMPTY_FILTERS, onlyAvailable: true })).includes('EV11'));
  });

  it('combines all filters (AND)', () => {
    const filters = { search: 'a', date: '2027-02-13', category: 'Cultural', onlyAvailable: true };
    assert.deepEqual(ids(filterEvents(EVENTS, filters)), ['EV07']);
  });

  it('returns an empty list when nothing matches', () => {
    assert.deepEqual(filterEvents(EVENTS, { ...EMPTY_FILTERS, search: 'zzz' }), []);
  });

  it('does not modify the original array', () => {
    const before = ids(EVENTS);
    filterEvents(EVENTS, EMPTY_FILTERS);
    assert.deepEqual(ids(EVENTS), before);
  });
});

describe('catalogue helpers', () => {
  it('hasActiveFilters is false only for the empty filter set', () => {
    assert.equal(hasActiveFilters(EMPTY_FILTERS), false);
    assert.equal(hasActiveFilters({ ...EMPTY_FILTERS, onlyAvailable: true }), true);
    assert.equal(hasActiveFilters({ ...EMPTY_FILTERS, search: 'x' }), true);
  });

  it('uniqueValues returns sorted, de-duplicated values', () => {
    assert.deepEqual(uniqueValues(EVENTS, 'category'), ['Cultural', 'Technical', 'Workshop']);
    assert.deepEqual(uniqueValues(EVENTS, 'date'), ['2027-02-12', '2027-02-13', '2027-02-14']);
  });

  it('groupByDate keeps order and groups per day', () => {
    const groups = groupByDate(sortByStart(EVENTS));
    assert.deepEqual(groups.map((g) => [g.date, ids(g.events)]), [
      ['2027-02-12', ['EV11', 'EV03']],
      ['2027-02-13', ['EV12', 'EV07']],
      ['2027-02-14', ['EV14']],
    ]);
  });
});
