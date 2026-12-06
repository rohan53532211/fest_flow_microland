import { seatTone, slotLabel } from '../../utils/format';

/** Progress bar showing how full an event is. Uses seatsAvailable from the service. */
export default function SeatMeter({ event }) {
  const tone = seatTone(event);
  const filled = event.capacity > 0 ? ((event.capacity - event.seatsAvailable) / event.capacity) * 100 : 100;

  return (
    <div className={`seat-meter seat-meter--${tone}`}>
      <div className="seat-meter-labels">
        <span>
          {tone === 'full'
            ? `No ${slotLabel(event)} left`
            : <><strong>{event.seatsAvailable}</strong> {slotLabel(event, event.seatsAvailable)} left</>}
        </span>
        <span>{event.capacity} total</span>
      </div>
      <div className="seat-meter-bar" role="progressbar" aria-valuenow={Math.round(filled)} aria-valuemin={0} aria-valuemax={100}>
        <div className="seat-meter-fill" style={{ width: `${Math.min(100, filled)}%` }} />
      </div>
    </div>
  );
}
