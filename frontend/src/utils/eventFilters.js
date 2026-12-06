// Pure helpers for the catalogue. No React, so they're easy to test.

export const EMPTY_FILTERS = { search: '', date: '', category: '', onlyAvailable: false };

/** Chronological order: date, then start time. */
export function sortByStart(events) {
  return [...events].sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));
}

/** Apply every active filter at once (they combine with AND). */
export function filterEvents(events, filters) {
  const query = filters.search.trim().toLowerCase();
  return sortByStart(
    events.filter((event) =>
      (!query
        || event.name.toLowerCase().includes(query)
        || (event.venue && event.venue.toLowerCase().includes(query)))
      && (!filters.date || event.date === filters.date)
      && (!filters.category || event.category === filters.category)
      && (!filters.onlyAvailable || event.seatsAvailable > 0)),
  );
}

export function hasActiveFilters(filters) {
  return Object.keys(EMPTY_FILTERS).some((key) => filters[key] !== EMPTY_FILTERS[key]);
}

/** Sorted unique values of one field, e.g. uniqueValues(events, 'category'). */
export function uniqueValues(events, field) {
  return [...new Set(events.map((event) => event[field]))].sort();
}

/** Group sorted events by date: [{ date, events }]. */
export function groupByDate(events) {
  const groups = new Map();
  for (const event of events) {
    if (!groups.has(event.date)) groups.set(event.date, []);
    groups.get(event.date).push(event);
  }
  return [...groups].map(([date, items]) => ({ date, events: items }));
}
