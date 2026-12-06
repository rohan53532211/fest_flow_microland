import { ArrowLeft, SearchX } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import EventHero from '../components/events/EventHero';
import EventInfoGrid from '../components/events/EventInfoGrid';
import RegistrationPanel from '../components/registration/RegistrationPanel';
import EmptyState from '../components/ui/EmptyState';
import LoadingState from '../components/ui/LoadingState';
import { useSession } from '../context/SessionContext';
import { useServiceData } from '../hooks/useServiceData';
import { getEventById, getParticipants, getRegistrationsForUser } from '../services/festService';

export default function EventDetails() {
  const { eventId } = useParams(); // the :eventId part of the URL
  const { user } = useSession();

  const { data, isLoading, error } = useServiceData(
    () => Promise.all([getEventById(eventId), getRegistrationsForUser(), getParticipants()]),
    [eventId, user.id],
  );
  const [event, registrations = [], users = []] = data ?? [];

  if (isLoading && !data) return <main className="page"><LoadingState message="Loading event…" /></main>;

  if (error || !event) {
    return (
      <main className="page">
        <EmptyState
          icon={SearchX}
          title={error ? "Couldn't load this event" : 'Event not found'}
          message={error || 'It may have been removed by the organisers.'}
          action={<Link to="/participant/events" className="btn btn-secondary">Back to events</Link>}
        />
      </main>
    );
  }

  const existingRegistration = registrations.find((r) => r.eventId === event.id && r.status !== 'cancelled');

  return (
    <main className="page">
      <Link to="/participant/events" className="back-link"><ArrowLeft size={16} /> All events</Link>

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
