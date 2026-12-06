import { ArrowRight, Calendar, Clock, MapPin, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { categoryStyle } from '../utils/categories';
import { formatDate, formatFee, formatTeamSize, formatTimeRange, seatTone } from '../utils/format';
import SeatMeter from './SeatMeter';
import StatusBadge from './StatusBadge';

export default function EventCard({ event, isRegistered = false }) {
  const { icon: CategoryIcon, hue } = categoryStyle(event.category);
  const tone = seatTone(event);
  const isFull = tone === 'full';

  return (
    // `--hue` is a CSS variable, so each card is tinted with its category colour.
    <article className={`card event-card ${isFull ? 'event-card--full' : ''}`} style={{ '--hue': hue }}>
      <div className="event-card-banner">
        <span className="category-pill">
          <span className="swatch" /> {event.category}
        </span>
        <div className="card-status">
          {isRegistered && <StatusBadge status="registered" />}
          {tone !== 'available' && <StatusBadge status={tone} />}
        </div>
        <div className="event-card-icon">
          <CategoryIcon size={24} />
        </div>
      </div>

      <div className="event-card-body">
        <h3 className="event-title">{event.name}</h3>
        {event.description && <p className="event-desc">{event.description}</p>}

        <div className="meta-list">
          <div className="meta-item"><Calendar size={15} /><span>{formatDate(event.date)}</span></div>
          <div className="meta-item"><Clock size={15} /><span>{formatTimeRange(event.startTime, event.endTime)}</span></div>
          <div className="meta-item"><MapPin size={15} /><span>{event.venue}</span></div>
          <div className="meta-item"><Users size={15} /><span>{formatTeamSize(event.minTeamSize, event.maxTeamSize)}</span></div>
        </div>

        <SeatMeter event={event} />
      </div>

      <div className="event-card-footer">
        <div className={`fee ${event.fee === 0 ? 'fee--free' : ''}`}>
          {formatFee(event.fee)}
          <small>Registration fee</small>
        </div>
        <Link to={`/participant/events/${event.id}`} className={`btn ${isFull ? 'btn-secondary' : 'btn-primary'} btn-sm`}>
          View details <ArrowRight size={15} />
        </Link>
      </div>
    </article>
  );
}
