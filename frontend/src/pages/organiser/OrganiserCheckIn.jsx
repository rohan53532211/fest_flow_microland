import {
  Ban,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Loader2,
  MapPin,
  SearchX,
  Ticket,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Alert from '../../components/ui/Alert';
import EmptyState from '../../components/ui/EmptyState';
import LoadingState from '../../components/ui/LoadingState';
import SearchBar from '../../components/ui/SearchBar';
import StatCard from '../../components/ui/StatCard';
import StatusBadge from '../../components/ui/StatusBadge';
import { useServiceData } from '../../hooks/useServiceData';
import {
  checkInRegistration,
  getEvents,
  getOrganiserEventRegistrations,
} from '../../services/festService';
import { categoryStyle } from '../../utils/categories';
import { formatDate, formatTimeRange } from '../../utils/format';

const STATUS_TABS = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Pending Check-In' },
  { key: 'checked_in', label: 'Checked In' },
  { key: 'cancelled', label: 'Cancelled' },
];

export default function OrganiserCheckIn() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialEventParam = searchParams.get('event') || '';
  const [selectedEventId, setSelectedEventId] = useState(initialEventParam);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusTab, setStatusTab] = useState('all');
  const [checkingInId, setCheckingInId] = useState('');
  const [feedback, setFeedback] = useState(null);

  const {
    data: events = [],
    isLoading: eventsLoading,
    error: eventsError,
  } = useServiceData(() => getEvents(), []);

  useEffect(() => {
    if (events.length === 0) return;
    if (!selectedEventId || !events.some((ev) => ev.id === selectedEventId)) {
      setSelectedEventId(events[0].id);
    }
  }, [events, selectedEventId]);

  const {
    data: deskData,
    isLoading: deskLoading,
    error: deskError,
  } = useServiceData(
    () => (selectedEventId ? getOrganiserEventRegistrations(selectedEventId) : Promise.resolve(null)),
    [selectedEventId],
  );

  const registrations = deskData?.items ?? [];
  const selectedEvent = deskData?.event ?? events.find((e) => e.id === selectedEventId) ?? null;

  const visibleRegistrations = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return registrations.filter((reg) => {
      if (statusTab === 'active' && (reg.rawStatus !== 'active' || reg.isCheckedIn)) return false;
      if (statusTab === 'checked_in' && (reg.rawStatus !== 'active' || !reg.isCheckedIn)) return false;
      if (statusTab === 'cancelled' && reg.rawStatus !== 'cancelled') return false;

      if (!query) return true;
      const haystack = [
        reg.id,
        reg.leaderName,
        reg.teamName,
        ...reg.members.map((m) => m.name),
      ]
        .filter(Boolean)
        .map((part) => part.toLowerCase());
      return haystack.some((part) => part.includes(query));
    });
  }, [registrations, searchQuery, statusTab]);

  const tabCounts = useMemo(() => ({
    all: registrations.length,
    active: registrations.filter((r) => r.rawStatus === 'active' && !r.isCheckedIn).length,
    checked_in: registrations.filter((r) => r.rawStatus === 'active' && r.isCheckedIn).length,
    cancelled: registrations.filter((r) => r.rawStatus === 'cancelled').length,
  }), [registrations]);

  const handleCheckIn = async (registration) => {
    if (!selectedEventId || checkingInId) return;
    setFeedback(null);
    setCheckingInId(registration.id);
    try {
      const result = await checkInRegistration({
        eventId: selectedEventId,
        registrationId: registration.id,
      });
      if (result.success) {
        setFeedback({
          type: 'success',
          title: 'Checked in',
          message: `${registration.id} (${registration.leaderName || registration.userId}) is now checked in.`,
        });
      } else {
        setFeedback({
          type: 'error',
          title: 'Check-in rejected',
          message: result.error || 'Could not check in this registration.',
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        title: 'Check-in failed',
        message: err.message || 'Something went wrong while checking in.',
      });
    } finally {
      setCheckingInId('');
    }
  };

  if (eventsLoading && events.length === 0) {
    return (
      <main className="page">
        <LoadingState message="Loading organiser check-in desk…" />
      </main>
    );
  }

  return (
    <main className="page">
      <header className="page-header">
        <div>
          <div className="eyebrow"><ClipboardCheck size={14} /> Organiser check-in desk</div>
          <h1 className="page-title">Attendee check-in</h1>
          <p className="page-subtitle">
            Select an event, verify ticket IDs or participant names, and record one-time check-ins.
          </p>
        </div>
      </header>

      {(eventsError || deskError) && (
        <Alert type="error" title="Could not load check-in data">
          {deskError || eventsError}
        </Alert>
      )}

      <section className="card toolbar" aria-label="Event selector and search">
        <div className="organiser-controls">
          <div className="field">
            <label className="field-label" htmlFor="organiser-event-select">Event</label>
            <select
              id="organiser-event-select"
              className="select"
              value={selectedEventId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedEventId(nextId);
                setSearchParams({ event: nextId });
                setFeedback(null);
                setSearchQuery('');
                setStatusTab('all');
              }}
            >
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.name} ({ev.id}) · {formatDate(ev.date)}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="organiser-search">Search registrations</label>
            <SearchBar
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Search by registration ID, participant name, or team…"
            />
          </div>
        </div>

        {selectedEvent && (
          <div className="checkin-event-meta">
            <span className="meta-item"><Calendar size={15} />{formatDate(selectedEvent.date)}</span>
            <span className="meta-item"><Clock size={15} />{formatTimeRange(selectedEvent.startTime, selectedEvent.endTime)}</span>
            <span className="meta-item"><MapPin size={15} />{selectedEvent.venue}</span>
            <span className="meta-item">
              <Users size={15} />
              {deskData?.seatsLeft ?? selectedEvent.seatsAvailable} of {selectedEvent.capacity} {selectedEvent.capacityUnit} slots left
            </span>
          </div>
        )}
      </section>

      {feedback && (
        <div style={{ marginBottom: 18 }}>
          <Alert type={feedback.type} title={feedback.title}>
            {feedback.message}
          </Alert>
        </div>
      )}

      {deskData && (
        <div className="stat-grid">
          <StatCard
            icon={Ticket}
            label={`Registered (${deskData.event?.capacityUnit || 'slot'}s)`}
            value={`${deskData.registeredCount} / ${deskData.event?.capacity ?? 0}`}
            tone="primary"
          />
          <StatCard
            icon={CheckCircle2}
            label="Checked in"
            value={deskData.checkedInCount}
            tone="success"
          />
          <StatCard
            icon={Clock}
            label="Awaiting check-in"
            value={Math.max(deskData.registeredCount - deskData.checkedInCount, 0)}
            tone="accent"
          />
          <StatCard
            icon={Ban}
            label="Cancelled"
            value={deskData.cancelledCount}
            tone="danger"
          />
        </div>
      )}

      {deskLoading && !deskData ? (
        <LoadingState message="Loading event registrations…" />
      ) : registrations.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="No registrations yet"
          message="No participants have registered for this event yet."
        />
      ) : (
        <>
          <div className="tabs" role="tablist">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={statusTab === tab.key}
                className={`tab ${statusTab === tab.key ? 'active' : ''}`}
                onClick={() => setStatusTab(tab.key)}
              >
                {tab.label} <span className="tab-count">{tabCounts[tab.key]}</span>
              </button>
            ))}
          </div>

          {visibleRegistrations.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="No matching registrations"
              message="Try a different registration ID, participant name, or status filter."
              action={
                (searchQuery || statusTab !== 'all') && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      setSearchQuery('');
                      setStatusTab('all');
                    }}
                  >
                    Clear filters
                  </button>
                )
              }
            />
          ) : (
            <div className="registration-list">
              {visibleRegistrations.map((reg) => {
                const { hue } = categoryStyle(selectedEvent?.category);
                const isCancelled = reg.rawStatus === 'cancelled';
                const isCheckedIn = !isCancelled && reg.isCheckedIn;
                const badgeStatus = isCancelled ? 'cancelled' : isCheckedIn ? 'attended' : 'pending';
                const badgeLabel = isCancelled ? 'Cancelled' : isCheckedIn ? 'Checked in' : 'Active';
                const memberList = reg.members.map((m) => m.name).join(', ');
                const isPendingRow = checkingInId === reg.id;

                return (
                  <article
                    key={reg.id}
                    className={`card registration-card ${isCancelled ? 'registration-card--cancelled' : ''}`}
                    style={{ '--hue': hue }}
                  >
                    <div className="registration-card-accent" />

                    <div className="registration-card-body">
                      <div className="registration-card-top">
                        <h3 className="registration-card-title">{reg.leaderName || reg.userId}</h3>
                        <StatusBadge status={badgeStatus} label={badgeLabel} />
                        {reg.teamName && <span className="badge badge--neutral">{reg.teamName}</span>}
                      </div>

                      {memberList && (
                        <p className="registration-card-team">
                          {reg.members.length > 1 ? 'Team members: ' : 'Participant: '}
                          <strong>{memberList}</strong>
                        </p>
                      )}

                      {isCheckedIn && reg.checkedInAt && (
                        <p className="registration-card-team">
                          Checked in at{' '}
                          <strong>
                            {new Date(reg.checkedInAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                          </strong>
                        </p>
                      )}

                      {isCancelled && reg.cancelledAt && (
                        <p className="registration-card-team">
                          Cancelled at{' '}
                          <strong>
                            {new Date(reg.cancelledAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                          </strong>
                        </p>
                      )}
                    </div>

                    <div className="ticket-stub">
                      <div>
                        <div className="ticket-stub-label">Registration ID</div>
                        <div className="ticket-stub-id">{reg.id}</div>
                      </div>

                      {!isCancelled && !isCheckedIn && (
                        <div className="ticket-stub-actions">
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={Boolean(checkingInId)}
                            onClick={() => handleCheckIn(reg)}
                          >
                            {isPendingRow ? (
                              <>
                                <Loader2 size={14} className="spin" /> Checking in…
                              </>
                            ) : (
                              <>
                                <CheckCircle2 size={14} /> Check in
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </main>
  );
}
