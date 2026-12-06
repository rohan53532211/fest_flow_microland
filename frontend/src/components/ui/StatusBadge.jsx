import { Ban, CalendarCheck, CheckCircle2, CircleDot, Clock, Flame, History, Ticket } from 'lucide-react';

// One place that decides how every status looks, so badges are consistent app-wide.
const STATUS_CONFIG = {
  upcoming:   { label: 'Upcoming',     icon: CalendarCheck },
  attended:   { label: 'Attended',     icon: CheckCircle2 },
  cancelled:  { label: 'Cancelled',    icon: Ban },
  completed:  { label: 'Completed',    icon: History },
  registered: { label: 'Registered',   icon: Ticket },
  full:       { label: 'Fully booked', icon: Ban },
  few:        { label: 'Filling fast', icon: Flame },
  available:  { label: 'Open',         icon: CircleDot },
  pending:    { label: 'Pending',      icon: Clock },
  participant:{ label: 'Participant',  icon: null },
  organiser:  { label: 'Organiser',    icon: null },
};

export default function StatusBadge({ status, label }) {
  const config = STATUS_CONFIG[status] ?? { label: status, icon: null };
  const Icon = config.icon;
  return (
    <span className={`badge badge--${STATUS_CONFIG[status] ? status : 'neutral'}`}>
      {Icon && <Icon size={13} strokeWidth={2.4} />}
      {label ?? config.label}
    </span>
  );
}
