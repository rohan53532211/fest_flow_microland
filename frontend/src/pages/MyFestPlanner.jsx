import {
  ArrowRight,
  Calendar,
  CalendarCheck,
  Clock,
  Loader2,
  MapPin,
  SearchX,
  Sparkles,
  Ticket,
  Users,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Alert from '../components/ui/Alert';
import EmptyState from '../components/ui/EmptyState';
import LoadingState from '../components/ui/LoadingState';
import StatusBadge from '../components/ui/StatusBadge';
import { useSession } from '../context/SessionContext';
import { useServiceData } from '../hooks/useServiceData';
import { getEvents, suggestFestPlan } from '../services/festService';
import { categoryStyle } from '../utils/categories';
import { formatDate, formatFee, formatTeamSize, formatTimeRange } from '../utils/format';

export default function MyFestPlanner() {
  const { user } = useSession();

  const { data: events = [], isLoading: eventsLoading, error: eventsError } = useServiceData(
    () => getEvents(),
    [user.id],
  );

  const categories = useMemo(() => [...new Set(events.map((e) => e.category))].sort(), [events]);
  const dates = useMemo(() => [...new Set(events.map((e) => e.date))].sort(), [events]);

  const [selectedCategories, setSelectedCategories] = useState([]);
  const [selectedDates, setSelectedDates] = useState([]);
  const [timeWindowStart, setTimeWindowStart] = useState('');
  const [timeWindowEnd, setTimeWindowEnd] = useState('');
  const [soloOnly, setSoloOnly] = useState(false);
  const [freeOnly, setFreeOnly] = useState(false);

  const [plan, setPlan] = useState(null);
  const [isPlanning, setIsPlanning] = useState(false);
  const [planError, setPlanError] = useState('');

  const toggleItem = (setter, value) => {
    setPlanError('');
    setter((current) =>
      current.includes(value) ? current.filter((item) => item !== value) : [...current, value],
    );
  };

  const handleBuildPlan = async (e) => {
    e.preventDefault();
    if (isPlanning) return;

    if (timeWindowStart && timeWindowEnd && timeWindowEnd <= timeWindowStart) {
      setPlanError('End of daily time window must be after start time.');
      return;
    }

    setPlanError('');
    setIsPlanning(true);
    try {
      const result = await suggestFestPlan({
        categories: selectedCategories,
        preferredDates: selectedDates,
        timeWindowStart: timeWindowStart || null,
        timeWindowEnd: timeWindowEnd || null,
        soloOnly,
        freeOnly,
        maxEvents: 6,
      });
      setPlan(result);
    } catch (err) {
      setPlanError(err.message || 'Could not generate a fest plan.');
    } finally {
      setIsPlanning(false);
    }
  };

  if (eventsLoading && events.length === 0) {
    return (
      <main className="page">
        <LoadingState message="Loading planner options…" />
      </main>
    );
  }

  return (
    <main className="page">
      <header className="page-header">
        <div>
          <div className="eyebrow"><Sparkles size={14} /> My Fest Planner</div>
          <h1 className="page-title">Build a clash-free fest plan</h1>
          <p className="page-subtitle">
            Pick your interests and availability. We suggest open events that fit cleanly around your existing bookings with zero overlaps.
          </p>
        </div>
      </header>

      {eventsError && <Alert type="error" title="Could not load events">{eventsError}</Alert>}

      <section className="card toolbar" aria-label="Planner preferences">
        <form onSubmit={handleBuildPlan} className="planner-form">
          <div className="field">
            <span className="field-label">Interests / Categories (leave empty for all)</span>
            <div className="chip-group">
              {categories.map((cat) => {
                const active = selectedCategories.includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={active}
                    className={`chip ${active ? 'active' : ''}`}
                    onClick={() => toggleItem(setSelectedCategories, cat)}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="field">
            <span className="field-label">Available fest days (leave empty for all days)</span>
            <div className="chip-group">
              {dates.map((d) => {
                const active = selectedDates.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={active}
                    className={`chip ${active ? 'active' : ''}`}
                    onClick={() => toggleItem(setSelectedDates, d)}
                  >
                    {formatDate(d)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="form-grid">
            <div className="field">
              <label className="field-label" htmlFor="planner-start">Daily window from (optional)</label>
              <input
                id="planner-start"
                type="time"
                className="input"
                value={timeWindowStart}
                onChange={(e) => {
                  setTimeWindowStart(e.target.value);
                  setPlanError('');
                }}
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="planner-end">Daily window to (optional)</label>
              <input
                id="planner-end"
                type="time"
                className="input"
                value={timeWindowEnd}
                onChange={(e) => {
                  setTimeWindowEnd(e.target.value);
                  setPlanError('');
                }}
              />
            </div>
          </div>

          <div className="planner-toggles">
            <label className="checkbox-inline">
              <input
                type="checkbox"
                checked={soloOnly}
                onChange={(e) => setSoloOnly(e.target.checked)}
              />
              Solo-eligible events only (no team required)
            </label>

            <label className="checkbox-inline">
              <input
                type="checkbox"
                checked={freeOnly}
                onChange={(e) => setFreeOnly(e.target.checked)}
              />
              Free entry only
            </label>

            <button type="submit" className="btn btn-primary" disabled={isPlanning}>
              {isPlanning ? (
                <>
                  <Loader2 size={16} className="spin" /> Planning…
                </>
              ) : (
                <>
                  <Sparkles size={16} /> Suggest clash-free schedule
                </>
              )}
            </button>
          </div>
        </form>

        {planError && <Alert type="error" title="Planner error">{planError}</Alert>}
      </section>

      {plan && (
        <div className="planner-sections">
          <Alert type="info" title="Suggestions only — not booked yet">
            {plan.note}
          </Alert>

          <section aria-label="Your confirmed schedule">
            <h2 className="section-heading">
              <CalendarCheck size={18} /> Your confirmed bookings ({plan.existingBookings.length})
            </h2>
            {plan.existingBookings.length === 0 ? (
              <p className="muted-note">You have no active registrations yet, so every open event slot is free.</p>
            ) : (
              <div className="registration-list">
                {plan.existingBookings.map((booking) => (
                  <article key={booking.registrationId} className="card registration-card">
                    <div className="registration-card-accent" />
                    <div className="registration-card-body">
                      <div className="registration-card-top">
                        <h3 className="registration-card-title">{booking.eventName}</h3>
                        <StatusBadge status="registered" label="Confirmed" />
                        <span className="badge badge--neutral">{booking.registrationId}</span>
                      </div>
                      <div className="registration-card-meta">
                        <span className="meta-item"><Calendar size={15} />{formatDate(booking.date)}</span>
                        <span className="meta-item"><Clock size={15} />{formatTimeRange(booking.startTime, booking.endTime)}</span>
                        <span className="meta-item"><MapPin size={15} />{booking.venue}</span>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section aria-label="Suggested clash-free schedule">
            <h2 className="section-heading">
              <Sparkles size={18} /> Suggested additions ({plan.totalSuggested})
            </h2>

            {plan.suggestedEvents.length === 0 ? (
              <EmptyState
                icon={SearchX}
                title="No clash-free suggestions found"
                message="Try widening your time window, clearing category/day filters, or turning off solo/free restrictions."
              />
            ) : (
              <div className="registration-list">
                {plan.suggestedEvents.map((ev) => {
                  const { hue } = categoryStyle(ev.category);
                  return (
                    <article key={ev.id} className="card registration-card" style={{ '--hue': hue }}>
                      <div className="registration-card-accent" />

                      <div className="registration-card-body">
                        <div className="registration-card-top">
                          <h3 className="registration-card-title">
                            <Link to={`/participant/events/${ev.id}`}>{ev.name}</Link>
                          </h3>
                          <StatusBadge status="pending" label="Suggested" />
                          <span className="badge badge--neutral">{ev.category}</span>
                          {ev.requiresTeam && (
                            <span className="badge badge--few">Team required</span>
                          )}
                        </div>

                        <div className="registration-card-meta">
                          <span className="meta-item"><Calendar size={15} />{formatDate(ev.date)}</span>
                          <span className="meta-item"><Clock size={15} />{formatTimeRange(ev.startTime, ev.endTime)}</span>
                          <span className="meta-item"><MapPin size={15} />{ev.venue}</span>
                          <span className="meta-item"><Users size={15} />{formatTeamSize(ev.minTeamSize, ev.maxTeamSize)} · {formatFee(ev.fee)}</span>
                        </div>

                        <p className="registration-card-team">
                          <strong>Why suggested:</strong> {ev.reason}
                        </p>
                        <p className="registration-card-team">
                          <Ticket size={13} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 4 }} />
                          {ev.participationNote}
                        </p>
                      </div>

                      <div className="ticket-stub">
                        <div>
                          <div className="ticket-stub-label">Open {ev.capacityUnit} slots</div>
                          <div className="ticket-stub-id">{ev.seatsAvailable} / {ev.capacity}</div>
                        </div>
                        <div className="ticket-stub-actions">
                          <Link to={`/participant/events/${ev.id}`} className="btn btn-primary btn-sm">
                            View & register <ArrowRight size={14} />
                          </Link>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
