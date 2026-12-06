import { Calendar, Clock, Loader2, MapPin, ShieldCheck, XCircle } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { categoryStyle } from '../../utils/categories';
import { formatDate, formatTimeRange, registrationDisplayStatus } from '../../utils/format';
import StatusBadge from '../ui/StatusBadge';

/**
 * One registration, styled like a ticket.
 * Uses embedded members from /registrations/my and enforces captain-only whole-team cancellation.
 */
export default function RegistrationCard({ registration, event, currentUserId, usersById = {}, onCancel }) {
  const [isConfirming, setIsConfirming] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [error, setError] = useState('');

  const status = registrationDisplayStatus(registration, event);
  const { hue } = categoryStyle(event?.category);
  const isLeader = registration.userId === currentUserId;
  const isTeam = registration.teamMemberIds.length > 0 || Boolean(registration.teamName);
  const canCancel = status === 'upcoming' && isLeader;

  const teamNames = registration.members?.length
    ? registration.members.filter((m) => m.id !== currentUserId).map((m) => m.name)
    : [registration.userId, ...registration.teamMemberIds]
        .filter((id) => id !== currentUserId)
        .map((id) => usersById[id]?.name ?? id);

  const handleCancel = async () => {
    setIsCancelling(true);
    setError('');
    const result = await onCancel(registration);
    setIsCancelling(false);
    if (result.success) setIsConfirming(false);
    else setError(result.error);
  };

  return (
    <article
      className={`card registration-card ${status === 'cancelled' ? 'registration-card--cancelled' : ''}`}
      style={{ '--hue': hue }}
    >
      <div className="registration-card-accent" />

      <div className="registration-card-body">
        <div className="registration-card-top">
          <h3 className="registration-card-title">
            {event ? <Link to={`/participant/events/${event.id}`}>{event.name}</Link> : 'Event unavailable'}
          </h3>
          <StatusBadge status={status} />
          {event && <span className="badge badge--neutral">{event.category}</span>}
          {isTeam && (
            <span className="badge badge--neutral">
              {isLeader ? 'Team Captain' : 'Team Member'}
            </span>
          )}
        </div>

        {event && (
          <div className="registration-card-meta">
            <span className="meta-item"><Calendar size={15} />{formatDate(event.date)}</span>
            <span className="meta-item"><Clock size={15} />{formatTimeRange(event.startTime, event.endTime)}</span>
            <span className="meta-item"><MapPin size={15} />{event.venue}</span>
          </div>
        )}

        {teamNames.length > 0 && (
          <p className="registration-card-team">
            {registration.teamName ? `${registration.teamName}: ` : isLeader ? 'Team: ' : 'Registered with: '}
            <strong>{teamNames.join(', ')}</strong>
          </p>
        )}

        {registration.isCheckedIn && registration.checkedInAt && (
          <p className="registration-card-team">
            <ShieldCheck size={13} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 4 }} />
            Checked in at {new Date(registration.checkedInAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
          </p>
        )}
      </div>

      <div className="ticket-stub">
        <div>
          <div className="ticket-stub-label">Ticket / Registration ID</div>
          <div className="ticket-stub-id">{registration.ticketId}</div>
        </div>

        {canCancel && !isConfirming && (
          <div className="ticket-stub-actions">
            <button type="button" className="btn btn-danger btn-sm" onClick={() => setIsConfirming(true)}>
              <XCircle size={14} /> {isTeam ? 'Cancel team' : 'Cancel'}
            </button>
          </div>
        )}

        {canCancel && isConfirming && (
          <div className="cancel-confirm">
            <span>{isTeam ? 'Cancel entire team registration?' : 'Cancel this registration?'}</span>
            <div className="ticket-stub-actions">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setIsConfirming(false)} disabled={isCancelling}>
                Keep it
              </button>
              <button type="button" className="btn btn-danger btn-sm" onClick={handleCancel} disabled={isCancelling}>
                {isCancelling ? <Loader2 size={14} className="spin" /> : <XCircle size={14} />}
                Yes, cancel
              </button>
            </div>
          </div>
        )}

        {status === 'upcoming' && !isLeader && (
          <span className="registration-card-team">Only the team captain ({registration.leaderName || 'leader'}) can cancel</span>
        )}

        {error && <p className="inline-error" role="alert">{error}</p>}
      </div>
    </article>
  );
}
