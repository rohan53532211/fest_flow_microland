import { Compass, SearchX } from 'lucide-react';
import { useMemo, useState } from 'react';
import Alert from '../components/Alert';
import EmptyState from '../components/EmptyState';
import EventCard from '../components/EventCard';
import FilterPanel from '../components/FilterPanel';
import LoadingState from '../components/LoadingState';
import SearchBar from '../components/SearchBar';
import { useSession } from '../context/SessionContext';
import { useServiceData } from '../hooks/useServiceData';
import { getEvents, getRegistrationsForUser } from '../services/festService';

const EMPTY_FILTERS = { date: '', category: '', onlyAvailable: false };

export default function EventCatalogue() {
  const { user } = useSession();
  const [searchText, setSearchText] = useState('');
  const [filters, setFilters] = useState(EMPTY_FILTERS);

  // Re-loads automatically whenever the service reports a change
  // (registration, cancellation, organiser create/edit).
  const { data, isLoading, error } = useServiceData(
    () => Promise.all([getEvents(), getRegistrationsForUser(user.id)]),
    [user.id],
  );
  const [events = [], registrations = []] = data ?? [];

  // Which events has this user already booked? Used to show a "Registered" badge.
  const registeredEventIds = useMemo(
    () => new Set(registrations.filter((r) => r.status !== 'cancelled').map((r) => r.eventId)),
    [registrations],
  );

  // Options for the filter controls are built from the data, never hard-coded.
  const dates = useMemo(() => [...new Set(events.map((e) => e.date))].sort(), [events]);
  const categories = useMemo(() => [...new Set(events.map((e) => e.category))].sort(), [events]);

  // React concept: useMemo re-runs this only when its inputs change, not on every render.
  const visibleEvents = useMemo(() => {
    const query = searchText.trim().toLowerCase();
    return events
      .filter((e) => !query || e.name.toLowerCase().includes(query))
      .filter((e) => !filters.date || e.date === filters.date)
      .filter((e) => !filters.category || e.category === filters.category)
      .filter((e) => !filters.onlyAvailable || e.seatsAvailable > 0)
      .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));
  }, [events, searchText, filters]);

  const hasActiveFilters = searchText !== '' || filters.date !== '' || filters.category !== '' || filters.onlyAvailable;
  const resetAll = () => {
    setSearchText('');
    setFilters(EMPTY_FILTERS);
  };

  const openCount = events.filter((e) => e.seatsAvailable > 0).length;

  return (
    <main className="page">
      <header className="page-header">
        <div>
          <div className="eyebrow"><Compass size={14} /> Event catalogue</div>
          <h1 className="page-title">Find your next stage</h1>
          <p className="page-subtitle">
            {events.length} events across {categories.length} categories. {openCount} still have seats.
          </p>
        </div>
      </header>

      <section className="card toolbar" aria-label="Search and filters">
        <div className="toolbar-row">
          <SearchBar value={searchText} onChange={setSearchText} placeholder="Search events by name…" />
        </div>
        <FilterPanel
          filters={filters}
          onChange={(update) => setFilters((current) => ({ ...current, ...update }))}
          onReset={resetAll}
          dates={dates}
          categories={categories}
          hasActiveFilters={hasActiveFilters}
        />
      </section>

      {error && <Alert type="error" title="Couldn't load events">{error}</Alert>}

      {isLoading && !data ? (
        <LoadingState message="Loading events…" />
      ) : visibleEvents.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="No events match"
          message="Try a different name, date or category, or turn off the seats filter."
          action={hasActiveFilters && <button className="btn btn-secondary" onClick={resetAll}>Clear all filters</button>}
        />
      ) : (
        <>
          <div className="results-meta">
            <span>
              Showing <strong>{visibleEvents.length}</strong> of {events.length} events
            </span>
          </div>
          <div className="event-grid">
            {visibleEvents.map((event) => (
              <EventCard key={event.id} event={event} isRegistered={registeredEventIds.has(event.id)} />
            ))}
          </div>
        </>
      )}
    </main>
  );
}
