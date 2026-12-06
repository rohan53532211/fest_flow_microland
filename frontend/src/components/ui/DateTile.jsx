import { dateParts, formatDate } from '../../utils/format';

/** Calendar-page style date ("FEB / 12 / FRI"). Colour comes from the parent's --hue. */
export default function DateTile({ date }) {
  const { weekday, day, month } = dateParts(date);
  return (
    <time className="date-tile" dateTime={date} aria-label={formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' })}>
      <span className="date-tile-month">{month}</span>
      <span className="date-tile-day">{day}</span>
      <span className="date-tile-weekday">{weekday}</span>
    </time>
  );
}
