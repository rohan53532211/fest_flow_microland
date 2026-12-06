import {
  ArrowLeft, Calendar, CheckCircle2, Clock, IndianRupee, Loader2, MapPin, Search,
  SearchX, Ticket, User, Users, UsersRound, X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Alert from '../components/Alert';
import EmptyState from '../components/EmptyState';
import LoadingState from '../components/LoadingState';
import SeatMeter from '../components/SeatMeter';
import StatusBadge from '../components/StatusBadge';
import { useSession } from '../context/SessionContext';
import { useServiceData } from '../hooks/useServiceData';
import { getEventById, getRegistrationsForUser, getUsers, registerForEvent } from '../services/festService';
import { categoryStyle } from '../utils/categories';
import {
  formatDate, formatFee, formatTeamSize, formatTimeRange, initials, isPastEvent, seatTone,
} from '../utils/format';

export default function EventDetails() {
  const { eventId } = useParams(); // the :eventId part of the URL
  const { user } = useSession();

  const { data, isLoading, error } = useServiceData(
    () => Promise.all([getEventById(eventId), getRegistrationsForUser(user.id), getUsers()]),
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
  const { icon: CategoryIcon, hue } = categoryStyle(event.category);
  const tone = seatTone(event);

  const infoTiles = [
    { icon: Calendar, label: 'Date', value: formatDate(event.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) },
    { icon: Clock, label: 'Time', value: formatTimeRange(event.startTime, event.endTime) },
    { icon: MapPin, label: 'Venue', value: event.venue },
    { icon: IndianRupee, label: 'Registration fee', value: formatFee(event.fee) },
    { icon: Users, label: 'Team size', value: formatTeamSize(event.minTeamSize, event.maxTeamSize) },
    { icon: Ticket, label: 'Capacity', value: `${event.seatsAvailable} of ${event.capacity} seats free` },
  ];

  return (
    <main className="page">
      <Link to="/participant/events" className="back-link"><ArrowLeft size={16} /> All events</Link>

      <section className="card details-hero" style={{ '--hue': hue }}>
        <CategoryIcon size={150} className="details-hero-icon" strokeWidth={1.2} />
        <div className="details-hero-top">
          <span className="category-pill"><span className="swatch" /> {event.category}</span>
          {tone !== 'available' && <StatusBadge status={tone} />}
          {existingRegistration && <StatusBadge status="registered" />}
        </div>
        <h1>{event.name}</h1>
        <div className="details-hero-meta">
          <span className="meta-item"><Calendar size={16} />{formatDate(event.date)}</span>
          <span className="meta-item"><Clock size={16} />{formatTimeRange(event.startTime, event.endTime)}</span>
          <span className="meta-item"><MapPin size={16} />{event.venue}</span>
        </div>
      </section>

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
            <div className="info-grid">
              {infoTiles.map(({ icon: Icon, label, value }) => (
                <div className="info-tile" key={label}>
                  <div className="info-tile-icon"><Icon size={18} /></div>
                  <div>
                    <div className="info-tile-label">{label}</div>
                    <div className="info-tile-value">{value}</div>
                  </div>
                </div>
              ))}
            </div>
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

/* ------------------------------------------------------------------------ */

function RegistrationPanel({ event, currentUser, users, existingRegistration }) {
  const allowsIndividual = event.minTeamSize <= 1;
  const allowsTeam = event.maxTeamSize > 1;

  const [mode, setMode] = useState(allowsIndividual ? 'individual' : 'team');
  const [selectedMemberIds, setSelectedMemberIds] = useState([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [teamName, setTeamName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [confirmedRegistration, setConfirmedRegistration] = useState(null);

  const usersById = useMemo(() => Object.fromEntries(users.map((u) => [u.id, u])), [users]);
  const memberCandidates = useMemo(() => {
    const query = memberSearch.trim().toLowerCase();
    return users.filter(
      (u) => u.role === 'participant' && u.id !== currentUser.id && (!query || u.name.toLowerCase().includes(query)),
    );
  }, [users, currentUser.id, memberSearch]);

  const isTeamMode = mode === 'team';
  const teamSize = 1 + (isTeamMode ? selectedMemberIds.length : 0);

  const toggleMember = (id) => {
    setErrorMessage('');
    setSelectedMemberIds((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    // Form-completeness check only. Team-size, capacity and clash rules are the service's job.
    if (isTeamMode && selectedMemberIds.length === 0) {
      setErrorMessage(allowsIndividual
        ? 'Add at least one team member, or switch to individual registration.'
        : 'Please add your team members before registering.');
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await registerForEvent({
        eventId: event.id,
        userId: currentUser.id,
        teamMemberIds: isTeamMode ? selectedMemberIds : [],
        teamName: isTeamMode ? teamName : '',
      });
      if (result.success) setConfirmedRegistration(result.registration);
      else setErrorMessage(result.error || 'Registration failed. Please try again.');
    } catch {
      setErrorMessage('Something went wrong while registering. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  /* ---- 1. Just registered: confirmation ---- */
  if (confirmedRegistration) {
    return (
      <aside className="card register-panel">
        <div className="confirmation">
          <div className="confirmation-icon"><CheckCircle2 size={32} /></div>
          <h3>You're in!</h3>
          <p>Your registration for <strong>{event.name}</strong> is confirmed. Show this ticket ID at the check-in desk.</p>
          <div className="ticket-box">
            <div className="ticket-box-label">Ticket ID</div>
            <div className="ticket-box-id">{confirmedRegistration.ticketId}</div>
          </div>
          <Link to="/participant/registrations" className="btn btn-primary btn-block">
            <Ticket size={16} /> View my registrations
          </Link>
          <Link to="/participant/events" className="btn btn-ghost btn-block">Explore more events</Link>
        </div>
      </aside>
    );
  }

  /* ---- 2. Already registered earlier ---- */
  if (existingRegistration) {
    const isLeader = existingRegistration.userId === currentUser.id;
    return (
      <aside className="card register-panel">
        <div className="register-panel-head">
          <h3>Your registration</h3>
          <StatusBadge status={existingRegistration.status === 'attended' ? 'attended' : 'registered'} />
        </div>
        <div className="ticket-box">
          <div className="ticket-box-label">Ticket ID</div>
          <div className="ticket-box-id">{existingRegistration.ticketId}</div>
        </div>
        {!isLeader && (
          <Alert type="info">
            {usersById[existingRegistration.userId]?.name ?? 'A teammate'} added you to their team.
          </Alert>
        )}
        <Link to="/participant/registrations" className="btn btn-secondary btn-block">Manage in My Registrations</Link>
      </aside>
    );
  }

  const isFull = event.seatsAvailable <= 0;
  const isPast = isPastEvent(event);

  /* ---- 3. Registration form ---- */
  return (
    <aside className="card register-panel">
      <div className="register-panel-head">
        <h3>Register</h3>
        <span className={`fee ${event.fee === 0 ? 'fee--free' : ''}`}>{formatFee(event.fee)}</span>
      </div>

      <SeatMeter event={event} />

      {isPast ? (
        <Alert type="info" title="Registrations closed">This event has already taken place.</Alert>
      ) : isFull ? (
        <Alert type="error" title="Fully booked">
          All {event.capacity} seats have been taken. Keep an eye out: seats free up when people cancel.
        </Alert>
      ) : (
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }} noValidate>
          <div className="panel-divider" />

          <div className="field">
            <span className="field-label">Registration type</span>
            <div className="segmented" role="radiogroup">
              <button
                type="button" role="radio" aria-checked={mode === 'individual'}
                className={mode === 'individual' ? 'active' : ''}
                disabled={!allowsIndividual}
                onClick={() => { setMode('individual'); setErrorMessage(''); }}
              >
                <User size={15} /> Individual
              </button>
              <button
                type="button" role="radio" aria-checked={mode === 'team'}
                className={mode === 'team' ? 'active' : ''}
                disabled={!allowsTeam}
                onClick={() => { setMode('team'); setErrorMessage(''); }}
              >
                <UsersRound size={15} /> Team
              </button>
            </div>
            <span className="field-label" style={{ fontWeight: 500, color: 'var(--text-dim)' }}>
              {formatTeamSize(event.minTeamSize, event.maxTeamSize)} (including you)
            </span>
          </div>

          {isTeamMode && (
            <div className="field">
              <label className="field-label" htmlFor="team-name">Team name (optional)</label>
              <input
                id="team-name"
                className="input"
                value={teamName}
                maxLength={40}
                onChange={(e) => setTeamName(e.target.value)}
                placeholder="e.g. Null Pointers"
              />
            </div>
          )}

          {isTeamMode && (
            <div className="field">
              <div className="team-hint">
                <span className="field-label">Team members</span>
                <span>Team size: <span className="team-count">{teamSize}</span></span>
              </div>

              {selectedMemberIds.length > 0 && (
                <div className="selected-members">
                  {selectedMemberIds.map((id) => (
                    <span className="member-tag" key={id}>
                      {usersById[id]?.name}
                      <button type="button" onClick={() => toggleMember(id)} aria-label={`Remove ${usersById[id]?.name}`}>
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="search-bar">
                <Search size={16} />
                <input
                  className="input"
                  type="search"
                  placeholder="Search participants…"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                />
              </div>

              <div className="member-list">
                {memberCandidates.length === 0 && (
                  <span className="field-label" style={{ fontWeight: 500 }}>No participants match "{memberSearch}".</span>
                )}
                {memberCandidates.map((member) => {
                  const isSelected = selectedMemberIds.includes(member.id);
                  return (
                    <label key={member.id} className={`member-option ${isSelected ? 'selected' : ''}`}>
                      <input type="checkbox" checked={isSelected} onChange={() => toggleMember(member.id)} />
                      <span className="avatar avatar--sm">{initials(member.name)}</span>
                      <span>
                        <div className="member-option-name">{member.name}</div>
                        {member.department && <div className="member-option-dept">{member.department}</div>}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {errorMessage && <Alert type="error" title="Couldn't register">{errorMessage}</Alert>}

          <button type="submit" className="btn btn-accent btn-lg btn-block" disabled={isSubmitting}>
            {isSubmitting ? <Loader2 size={18} className="spin" /> : <Ticket size={18} />}
            {isSubmitting ? 'Registering…' : isTeamMode ? 'Register team' : 'Register now'}
          </button>
        </form>
      )}
    </aside>
  );
}
