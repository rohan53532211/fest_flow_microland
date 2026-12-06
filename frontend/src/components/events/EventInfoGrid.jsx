import { Calendar, Clock, IndianRupee, MapPin, Ticket, Users } from 'lucide-react';
import { formatDate, formatFee, formatTeamSize, formatTimeRange, slotLabel } from '../../utils/format';

/** The six "fact tiles" on the Event Details page. */
export default function EventInfoGrid({ event }) {
  const tiles = [
    { icon: Calendar, label: 'Date', value: formatDate(event.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) },
    { icon: Clock, label: 'Time', value: formatTimeRange(event.startTime, event.endTime) },
    { icon: MapPin, label: 'Venue', value: event.venue },
    { icon: IndianRupee, label: 'Registration fee', value: formatFee(event.fee) },
    { icon: Users, label: 'Team size', value: formatTeamSize(event.minTeamSize, event.maxTeamSize) },
    { icon: Ticket, label: 'Capacity', value: `${event.seatsAvailable} of ${event.capacity} ${slotLabel(event, event.capacity)} free` },
  ];

  return (
    <div className="info-grid">
      {tiles.map(({ icon: Icon, label, value }) => (
        <div className="info-tile" key={label}>
          <div className="info-tile-icon"><Icon size={18} /></div>
          <div>
            <div className="info-tile-label">{label}</div>
            <div className="info-tile-value">{value}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
