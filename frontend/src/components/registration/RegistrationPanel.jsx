import { Loader2, Ticket } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { registerForEvent } from '../../services/festService';
import { formatFee, formatTeamSize, isPastEvent, slotLabel } from '../../utils/format';
import SeatMeter from '../events/SeatMeter';
import Alert from '../ui/Alert';
import StatusBadge from '../ui/StatusBadge';
import TicketBox from '../ui/TicketBox';
import RegistrationConfirmation from './RegistrationConfirmation';
import RegistrationTypeToggle from './RegistrationTypeToggle';
import TeamMemberPicker from './TeamMemberPicker';

/**
 * The right-hand panel on Event Details. It shows one of four states:
 *   1. confirmation (just registered)   2. already registered
 *   3. closed (past or full)            4. the registration form
 *
 * Only UI checks happen here (e.g. "you picked team mode but no members").
 * Capacity, clashes and team-size rules are decided by the engine, and its
 * message is shown to the user as-is.
 */
export default function RegistrationPanel({ event, currentUser, users, existingRegistration }) {
  const allowsIndividual = event.minTeamSize <= 1;
  const allowsTeam = event.maxTeamSize > 1;

  const [mode, setMode] = useState(allowsIndividual ? 'individual' : 'team');
  const [selectedMemberIds, setSelectedMemberIds] = useState([]);
  const [teamName, setTeamName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [confirmedTicketId, setConfirmedTicketId] = useState('');

  const teammateCandidates = useMemo(
    () => users.filter((u) => u.role === 'participant' && u.id !== currentUser.id),
    [users, currentUser.id],
  );

  const isTeamMode = mode === 'team';
  const teamSize = 1 + (isTeamMode ? selectedMemberIds.length : 0);

  const changeMode = (nextMode) => {
    setMode(nextMode);
    setErrorMessage('');
  };

  const toggleMember = (id) => {
    setErrorMessage('');
    setSelectedMemberIds((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]));
  };

  const handleSubmit = async (e) => {
    e.preventDefault(); // stop the browser's full-page form submit
    setErrorMessage('');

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
      if (result.success) setConfirmedTicketId(result.registration.ticketId);
      else setErrorMessage(result.error);
    } catch (error) {
      setErrorMessage(error.message || 'Something went wrong while registering. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  /* 1. Just registered */
  if (confirmedTicketId) {
    return (
      <aside className="card register-panel">
        <RegistrationConfirmation eventName={event.name} ticketId={confirmedTicketId} />
      </aside>
    );
  }

  /* 2. Already registered (as leader or as a team member) */
  if (existingRegistration) {
    const leader = users.find((u) => u.id === existingRegistration.userId);
    const leaderDisplay = existingRegistration.leaderName || leader?.name || 'A teammate';
    return (
      <aside className="card register-panel">
        <div className="register-panel-head">
          <h3>Your registration</h3>
          <StatusBadge status={existingRegistration.status === 'attended' ? 'attended' : 'registered'} />
        </div>
        <TicketBox ticketId={existingRegistration.ticketId} />
        {existingRegistration.userId !== currentUser.id && (
          <Alert type="info">{leaderDisplay} added you to their team.</Alert>
        )}
        <Link to="/participant/registrations" className="btn btn-secondary btn-block">Manage in My Registrations</Link>
      </aside>
    );
  }

  /* 3 & 4. Closed, or the form */
  let closedNotice = null;
  if (isPastEvent(event)) {
    closedNotice = <Alert type="info" title="Registrations closed">This event has already taken place.</Alert>;
  } else if (event.seatsAvailable <= 0) {
    closedNotice = (
      <Alert type="error" title="Fully booked">
        All {event.capacity} {slotLabel(event, event.capacity)} have been taken. Keep an eye out: places free up when people cancel.
      </Alert>
    );
  }

  return (
    <aside className="card register-panel">
      <div className="register-panel-head">
        <h3>Register</h3>
        <span className={`fee ${event.fee === 0 ? 'fee--free' : ''}`}>{formatFee(event.fee)}</span>
      </div>

      <SeatMeter event={event} />

      {closedNotice ?? (
        <form className="register-form" onSubmit={handleSubmit} noValidate>
          <div className="panel-divider" />

          <div className="field">
            <span className="field-label">Registration type</span>
            <RegistrationTypeToggle
              value={mode}
              onChange={changeMode}
              allowsIndividual={allowsIndividual}
              allowsTeam={allowsTeam}
            />
            <span className="field-hint">{formatTeamSize(event.minTeamSize, event.maxTeamSize)} (including you)</span>
          </div>

          {isTeamMode && (
            <>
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

              <div className="field">
                <div className="team-hint">
                  <span className="field-label">Team members</span>
                  <span>Team size: <span className="team-count">{teamSize}</span></span>
                </div>
                <TeamMemberPicker
                  candidates={teammateCandidates}
                  selectedIds={selectedMemberIds}
                  onToggle={toggleMember}
                />
              </div>
            </>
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
