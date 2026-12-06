import { CheckCircle2, Ticket } from 'lucide-react';
import { Link } from 'react-router-dom';
import TicketBox from '../ui/TicketBox';

/** Shown right after a successful registration. */
export default function RegistrationConfirmation({ eventName, ticketId }) {
  return (
    <div className="confirmation" role="status">
      <div className="confirmation-icon"><CheckCircle2 size={32} /></div>
      <h3>You're in!</h3>
      <p>
        Your registration for <strong>{eventName}</strong> is confirmed. Show this ticket ID at the check-in desk.
      </p>
      <TicketBox ticketId={ticketId} />
      <Link to="/participant/registrations" className="btn btn-primary btn-block">
        <Ticket size={16} /> View my registrations
      </Link>
      <Link to="/participant/events" className="btn btn-ghost btn-block">Explore more events</Link>
    </div>
  );
}
