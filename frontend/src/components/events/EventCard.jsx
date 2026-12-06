import { ArrowRight, Clock, MapPin, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { categoryStyle } from '../../utils/categories';
import { formatFee, formatTeamSize, formatTimeRange, seatTone } from '../../utils/format';
import CategoryPill from '../ui/CategoryPill';
import DateTile from '../ui/DateTile';
import StatusBadge from '../ui/StatusBadge';
import SeatMeter from './SeatMeter';

export default function EventCard({ event, isRegistered = false }) {
  const { icon: CategoryIcon, hue } = categoryStyle(event.category);
  const tone = seatTone(event);
  const isFull = tone === 'full';

  return (
    // `--hue` is a CSS variable, so each card is tinted with its category colour.
    <article className={`card event-card ${isFull ? 'event-card--full' : ''}`} style={{ '--hue': hue }}>
      <header className="event-card-header">
        <DateTile date={event.date} />
        <div>
          <div className="event-card-tags">
            <CategoryPill category={event.category} />
            {isRegistered && <StatusBadge status="registered" />}
            {tone !== 'available' && <StatusBadge status={tone} />}
          </div>
          <h3 className="event-title">{event.name}</h3>
        </div>
        <span className="event-card-icon" aria-hidden="true"><CategoryIcon size={18} /></span>
      </header>

      <div className="event-card-body">
        {event.description && <p className="event-desc">{event.description}</p>}

        <div className="meta-list">
          <div className="meta-item"><Clock size={15} /><span>{formatTimeRange(event.startTime, event.endTime)}</span></div>
          <div className="meta-item"><MapPin size={15} /><span>{event.venue}</span></div>
          <div className="meta-item"><Users size={15} /><span>{formatTeamSize(event.minTeamSize, event.maxTeamSize)}</span></div>
        </div>

        <SeatMeter event={event} />
      </div>

      <footer className="event-card-footer">
        <div className={`fee ${event.fee === 0 ? 'fee--free' : ''}`}>
          {formatFee(event.fee)}
          <small>Registration fee</small>
        </div>
        <Link
          to={`/participant/events/${event.id}`}
          className={`btn ${isFull ? 'btn-secondary' : 'btn-primary'} btn-sm`}
          aria-label={`View details for ${event.name}`}
        >
          View details <ArrowRight size={15} />
        </Link>
      </footer>
    </article>
  );
}
