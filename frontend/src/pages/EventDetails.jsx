import { ArrowLeft, SearchX } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import EventHero from '../components/events/EventHero';
import EventInfoGrid from '../components/events/EventInfoGrid';
import RegistrationPanel from '../components/registration/RegistrationPanel';
import Alert from '../components/ui/Alert';
import EmptyState from '../components/ui/EmptyState';
import ErrorState from '../components/ui/ErrorState';
import LoadingState from '../components/ui/LoadingState';
import RetryButton from '../components/ui/RetryButton';
import { useSession } from '../context/SessionContext';
import { useServiceData } from '../hooks/useServiceData';
import { getEventById, getParticipants, getRegistrationsForUser } from '../services/festService';

export default function EventDetails() {
  const { eventId } = useParams(); // the :eventId part of the URL
  const { user } = useSession();

  const { data, isLoading, error, reload } = useServiceData(
    () => Promise.all([getEventById(eventId), getRegistrationsForUser(), getParticipants()]),
    [eventId, user.id],
  );
  const [event, registrations = [], users = []] = data ?? [];

  if (isLoading) return <main className="page"><LoadingState message="Loading event…" /></main>;

  // Nothing loaded at all: offer a retry. (If a later refresh fails we keep showing the page.)
  if (!data) {
    return <main className="page"><ErrorState title="Couldn't load this event" message={error} onRetry={reload} /></main>;
  }

  if (!event) {
    return (
      <main className="page">
        <EmptyState
          icon={SearchX}
          title="Event not found"
          message="It may have been removed by the organisers."
          action={<Link to="/participant/events" className="btn btn-secondary">Back to events</Link>}
        />
      </main>
    );
  }

  const existingRegistration = registrations.find((r) => r.eventId === event.id && r.status !== 'cancelled');

  return (
    <main className="page">
      <Link to="/participant/events" className="back-link"><ArrowLeft size={16} /> All events</Link>

      {error && (
        <Alert type="error" title="Showing the last loaded details" action={<RetryButton onClick={reload} />}>
          {error}
        </Alert>
      )}

      <EventHero event={event} isRegistered={Boolean(existingRegistration)} />

      <div className="details-layout">
        <div className="details-main">
          <section className="card details-section">
            <h2 className="section-title">About this event</h2>
            <p>
              {event.description ||
                `${event.name} is part of the ${event.category} line-up at FestFlow 2027. Check the date, venue and team rules below, then grab your spot.`}
            </p>
          </section>

          <section className="card details-section">
            <h2 className="section-title">Event details</h2>
            <EventInfoGrid event={event} />
          </section>
        </div>

        {/* `key` resets the panel's form state when you move to a different event. */}
        <RegistrationPanel
          key={event.id}
          event={event}
          currentUser={user}
          users={users}
          existingRegistration={existingRegistration}
        />
      </div>
    </main>
  );
}
