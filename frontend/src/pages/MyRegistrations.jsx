import { CalendarCheck, CheckCircle2, Compass, Ticket, TicketX, XCircle } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Alert from '../components/ui/Alert';
import EmptyState from '../components/ui/EmptyState';
import ErrorState from '../components/ui/ErrorState';
import RetryButton from '../components/ui/RetryButton';
import LoadingState from '../components/ui/LoadingState';
import RegistrationCard from '../components/registration/RegistrationCard';
import StatCard from '../components/ui/StatCard';
import { useSession } from '../context/SessionContext';
import { useServiceData } from '../hooks/useServiceData';
import { cancelRegistration, getEvents, getRegistrationsForUser, getUsers } from '../services/festService';
import { firstName, formatDate, formatTime, registrationDisplayStatus } from '../utils/format';

const TABS = [
  { key: 'all', label: 'All' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'attended', label: 'Attended' },
  { key: 'cancelled', label: 'Cancelled' },
];

export default function MyRegistrations() {
  const { user } = useSession();
  const [activeTab, setActiveTab] = useState('all');

  const { data, isLoading, error, reload } = useServiceData(
    () => Promise.all([getRegistrationsForUser(user.id), getEvents(), getUsers()]),
    [user.id],
  );
  const [registrations = [], events = [], users = []] = data ?? [];

  // Lookup tables so each card can find its event / teammates quickly.
  const eventsById = useMemo(() => Object.fromEntries(events.map((e) => [e.id, e])), [events]);
  const usersById = useMemo(() => Object.fromEntries(users.map((u) => [u.id, u])), [users]);

  // Attach a display status to each registration, soonest event first.
  const items = useMemo(
    () => registrations
      .map((registration) => {
        const event = eventsById[registration.eventId];
        return { registration, event, status: registrationDisplayStatus(registration, event) };
      })
      .sort((a, b) => `${a.event?.date} ${a.event?.startTime}`.localeCompare(`${b.event?.date} ${b.event?.startTime}`)),
    [registrations, eventsById],
  );

  const countBy = (status) => items.filter((item) => item.status === status).length;
  const counts = { all: items.length, upcoming: countBy('upcoming'), attended: countBy('attended'), cancelled: countBy('cancelled') };
  const visibleItems = activeTab === 'all' ? items : items.filter((item) => item.status === activeTab);
  const nextUp = items.find((item) => item.status === 'upcoming');

  // The page only calls the shared service. Seats and status are updated by Member 2's engine,
  // and the subscription in useServiceData refreshes this page (and the catalogue) afterwards.
  const handleCancel = async (registration) => {
    try {
      return await cancelRegistration({ registrationId: registration.id, userId: user.id });
    } catch {
      return { success: false, error: 'Something went wrong while cancelling. Please try again.' };
    }
  };

  if (isLoading) return <main className="page"><LoadingState message="Loading your registrations…" /></main>;

  // Don't show "you have no registrations" when we simply couldn't load them.
  if (!data) {
    return <main className="page"><ErrorState title="Couldn't load your registrations" message={error} onRetry={reload} /></main>;
  }

  return (
    <main className="page">
      <section className="card welcome-banner">
        <div>
          <div className="eyebrow"><Ticket size={14} /> My registrations</div>
          <h1>Welcome back, {firstName(user.name)} 👋</h1>
          <p>
            {counts.upcoming > 0
              ? `You have ${counts.upcoming} upcoming event${counts.upcoming === 1 ? '' : 's'}. See you there!`
              : 'No upcoming events yet. Explore the catalogue and grab a seat.'}
          </p>
        </div>
        {nextUp?.event && (
          <div className="next-up">
            <CalendarCheck size={22} color="#fdba74" />
            <div>
              <div className="next-up-label">Next up</div>
              <div className="next-up-name">{nextUp.event.name}</div>
              <div className="next-up-when">
                {formatDate(nextUp.event.date)} · {formatTime(nextUp.event.startTime)} · {nextUp.event.venue}
              </div>
            </div>
          </div>
        )}
      </section>

      {error && (
        <Alert type="error" title="Couldn't refresh your registrations" action={<RetryButton onClick={reload} />}>
          {error}
        </Alert>
      )}

      <div className="stat-grid">
        <StatCard icon={Ticket} label="Total registrations" value={counts.all} tone="primary" />
        <StatCard icon={CalendarCheck} label="Upcoming" value={counts.upcoming} tone="accent" />
        <StatCard icon={CheckCircle2} label="Attended" value={counts.attended} tone="success" />
        <StatCard icon={XCircle} label="Cancelled" value={counts.cancelled} tone="danger" />
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={Compass}
          title="You haven't registered for anything yet"
          message="Browse the catalogue to find hackathons, concerts, tournaments and workshops."
          action={<Link to="/participant/events" className="btn btn-primary">Explore events</Link>}
        />
      ) : (
        <>
          <div className="tabs" role="tablist">
            {TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.key}
                className={`tab ${activeTab === tab.key ? 'active' : ''}`}
                onClick={() => setActiveTab(tab.key)}
              >
                {tab.label} <span className="tab-count">{counts[tab.key]}</span>
              </button>
            ))}
          </div>

          {visibleItems.length === 0 ? (
            <EmptyState icon={TicketX} title={`No ${activeTab} registrations`} />
          ) : (
            <div className="registration-list">
              {visibleItems.map(({ registration, event }) => (
                <RegistrationCard
                  key={registration.id}
                  registration={registration}
                  event={event}
                  currentUserId={user.id}
                  usersById={usersById}
                  onCancel={handleCancel}
                />
              ))}
            </div>
          )}
        </>
      )}
    </main>
  );
}
