/** Grey placeholder cards shown while events load (feels faster than a spinner). */
export default function EventCardSkeleton({ count = 6 }) {
  return (
    <div className="event-grid" role="status" aria-label="Loading events">
      {Array.from({ length: count }, (_, index) => (
        <div className="card event-card skeleton-card" key={index} aria-hidden="true">
          <div className="event-card-header">
            <div className="skeleton skeleton-tile" />
            <div className="meta-list">
              <div className="skeleton skeleton-line" style={{ width: '40%' }} />
              <div className="skeleton skeleton-title" />
            </div>
          </div>
          <div className="event-card-body">
            <div className="skeleton skeleton-line" style={{ width: '60%' }} />
            <div className="skeleton skeleton-line" style={{ width: '80%' }} />
            <div className="skeleton skeleton-line" style={{ width: '50%' }} />
          </div>
          <div className="event-card-footer">
            <div className="skeleton skeleton-line" style={{ width: 70 }} />
            <div className="skeleton skeleton-line" style={{ width: 110, height: 32 }} />
          </div>
        </div>
      ))}
    </div>
  );
}
