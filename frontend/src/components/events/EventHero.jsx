import { Calendar, Clock, MapPin } from 'lucide-react';
import { categoryStyle } from '../../utils/categories';
import { formatDate, formatTimeRange, seatTone } from '../../utils/format';
import CategoryPill from '../ui/CategoryPill';
import StatusBadge from '../ui/StatusBadge';

/** Big coloured header at the top of the Event Details page. */
export default function EventHero({ event, isRegistered }) {
  const { icon: CategoryIcon, hue } = categoryStyle(event.category);
  const tone = seatTone(event);

  return (
    <section className="card details-hero" style={{ '--hue': hue }}>
      <CategoryIcon size={150} className="details-hero-icon" strokeWidth={1.2} aria-hidden="true" />
      <div className="details-hero-top">
        <CategoryPill category={event.category} />
        {tone !== 'available' && <StatusBadge status={tone} />}
        {isRegistered && <StatusBadge status="registered" />}
      </div>
      <h1>{event.name}</h1>
      <div className="details-hero-meta">
        <span className="meta-item"><Calendar size={16} />{formatDate(event.date)}</span>
        <span className="meta-item"><Clock size={16} />{formatTimeRange(event.startTime, event.endTime)}</span>
        <span className="meta-item"><MapPin size={16} />{event.venue}</span>
      </div>
    </section>
  );
}
