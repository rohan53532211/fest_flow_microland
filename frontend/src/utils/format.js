// Display-only helpers. No business rules live here.

export function formatDate(isoDate, options = { weekday: 'short', day: 'numeric', month: 'short' }) {
  if (!isoDate) return 'Date TBA';
  const date = new Date(`${isoDate}T00:00:00`);
  return Number.isNaN(date.getTime()) ? isoDate : date.toLocaleDateString('en-IN', options);
}

export function formatTime(time) {
  if (!time) return '';
  const [hours, minutes] = time.split(':').map(Number);
  const suffix = hours >= 12 ? 'PM' : 'AM';
  const hour12 = hours % 12 || 12;
  return `${hour12}:${String(minutes).padStart(2, '0')} ${suffix}`;
}

export function formatTimeRange(start, end) {
  return end ? `${formatTime(start)} – ${formatTime(end)}` : formatTime(start);
}

export function formatFee(fee) {
  return fee > 0 ? `₹${fee.toLocaleString('en-IN')}` : 'Free';
}

export function formatTeamSize(min, max) {
  if (max <= 1) return 'Individual';
  if (min === max) return `Team of ${min}`;
  return `Teams of ${min}–${max}`;
}

export function initials(name = '') {
  return name.split(' ').filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('');
}

export function firstName(name = '') {
  return name.split(' ')[0];
}

/** Has the event's day already passed? (Today's events still count as upcoming.) */
export function isPastEvent(event) {
  if (!event?.date) return false;
  const now = new Date(); // local date, not UTC, so IST mornings aren't treated as "yesterday"
  const pad = (n) => String(n).padStart(2, '0');
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return event.date < today;
}

/**
 * The badge shown for a registration. Purely visual.
 * 'upcoming' | 'completed' | 'attended' | 'cancelled'
 */
export function registrationDisplayStatus(registration, event) {
  if (registration.status === 'cancelled') return 'cancelled';
  if (registration.status === 'attended') return 'attended';
  return isPastEvent(event) ? 'completed' : 'upcoming';
}

/**
 * What one unit of capacity is called. The backend counts team events in
 * team slots (one per registered team) and solo events in seats.
 */
export function slotLabel(event, count = 2) {
  const noun = event?.capacityUnit === 'team' ? 'team slot' : 'seat';
  return count === 1 ? noun : `${noun}s`;
}

/** Seat availability tone for badges and progress bars. */
export function seatTone(event) {
  if (event.seatsAvailable <= 0) return 'full';
  if (event.seatsAvailable / event.capacity <= 0.2) return 'few';
  return 'available';
}

/** { weekday: 'Fri', day: '12', month: 'Feb' } for the calendar-style date tile. */
export function dateParts(isoDate) {
  const date = new Date(`${isoDate}T00:00:00`);
  if (!isoDate || Number.isNaN(date.getTime())) return { weekday: '', day: '?', month: 'TBA' };
  return {
    weekday: date.toLocaleDateString('en-IN', { weekday: 'short' }),
    day: String(date.getDate()),
    month: date.toLocaleDateString('en-IN', { month: 'short' }),
  };
}
