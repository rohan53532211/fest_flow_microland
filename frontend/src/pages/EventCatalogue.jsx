import { Compass, SearchX } from 'lucide-react';
import { useMemo, useState } from 'react';
import EventCard from '../components/events/EventCard';
import EventCardSkeleton from '../components/events/EventCardSkeleton';
import FilterPanel from '../components/events/FilterPanel';
import Alert from '../components/ui/Alert';
import EmptyState from '../components/ui/EmptyState';
import ErrorState from '../components/ui/ErrorState';
import RetryButton from '../components/ui/RetryButton';
import SearchBar from '../components/ui/SearchBar';
import { useSession } from '../context/SessionContext';
import { useServiceData } from '../hooks/useServiceData';
import { getEvents, getRegistrationsForUser } from '../services/festService';
import { EMPTY_FILTERS, filterEvents, groupByDate, hasActiveFilters, uniqueValues } from '../utils/eventFilters';
import { formatDate } from '../utils/format';

export default function EventCatalogue() {
  const { user } = useSession();
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const updateFilters = (changes) => setFilters((current) => ({ ...current, ...changes }));

  // Re-loads automatically whenever the service reports a change
  // (registration, cancellation, or organiser edits picked up by auto-refresh).
  const { data, isLoading, error, reload } = useServiceData(
    () => Promise.all([getEvents(), getRegistrationsForUser()]),
    [user.id],
  );
  const [events = [], registrations = []] = data ?? [];

  // Which events has this user already booked? Used for the "Registered" badge.
  const registeredEventIds = useMemo(
    () => new Set(registrations.filter((r) => r.status !== 'cancelled').map((r) => r.eventId)),
    [registrations],
  );

  // Filter options come from the data, never hard-coded.
  const dates = useMemo(() => uniqueValues(events, 'date'), [events]);
  const categories = useMemo(() => uniqueValues(events, 'category'), [events]);

  // React concept: useMemo re-runs this only when its inputs change, not on every render.
  const visibleEvents = useMemo(() => filterEvents(events, filters), [events, filters]);
  const daySections = useMemo(() => groupByDate(visibleEvents), [visibleEvents]);
  const isFiltered = hasActiveFilters(filters);
  const openCount = events.filter((e) => e.seatsAvailable > 0).length;
  const resetFilters = () => setFilters(EMPTY_FILTERS);

  return (
    <main className="page">
      <header className="page-header">
        <div>
          <div className="eyebrow"><Compass size={14} /> Event catalogue</div>
          <h1 className="page-title">Find your next stage</h1>
          <p className="page-subtitle">
            {events.length} events across {categories.length} categories. {openCount} still have places.
          </p>
        </div>
      </header>

      <section className="card toolbar" aria-label="Search and filters">
        <div className="toolbar-row">
          <SearchBar
            value={filters.search}
            onChange={(search) => updateFilters({ search })}
            placeholder="Search events by name or venue…"
          />
        </div>
        <FilterPanel
          filters={filters}
          onChange={updateFilters}
          onReset={resetFilters}
          dates={dates}
          categories={categories}
          hasActiveFilters={isFiltered}
        />
      </section>

      {error && data && (
        <Alert type="error" title="Couldn't refresh events" action={<RetryButton onClick={reload} />}>
          {error} Showing the last loaded list.
        </Alert>
      )}

      {isLoading ? (
        <EventCardSkeleton />
      ) : !data ? (
        <ErrorState title="Couldn't load events" message={error} onRetry={reload} />
      ) : visibleEvents.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="No events match"
          message="Try a different name, date or category, or turn off the seats filter."
          action={isFiltered && <button type="button" className="btn btn-secondary" onClick={resetFilters}>Clear all filters</button>}
        />
      ) : (
        <>
          <div className="results-meta">
            <span>Showing <strong>{visibleEvents.length}</strong> of {events.length} events</span>
          </div>
          {/* One section per fest day. "Day N" is numbered across ALL events, so it stays right when filtered. */}
          {daySections.map(({ date, events: dayEvents }) => (
            <section className="day-section" key={date} aria-labelledby={`day-${date}`}>
              <div className="day-heading">
                <span className="day-label">Day {dates.indexOf(date) + 1}</span>
                <h2 className="day-date" id={`day-${date}`}>
                  {formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' })}
                </h2>
                <span className="day-rule" />
                <span className="day-count">{dayEvents.length} {dayEvents.length === 1 ? 'event' : 'events'}</span>
              </div>
              <div className="event-grid">
                {dayEvents.map((event) => (
                  <EventCard key={event.id} event={event} isRegistered={registeredEventIds.has(event.id)} />
                ))}
              </div>
            </section>
          ))}
        </>
      )}
    </main>
  );
}
