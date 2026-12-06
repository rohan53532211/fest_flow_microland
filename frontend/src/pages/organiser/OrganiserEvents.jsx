import {
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  Edit3,
  LayoutDashboard,
  Loader2,
  MapPin,
  Plus,
  Sparkles,
  Ticket,
  Users,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Alert from '../../components/ui/Alert';
import EmptyState from '../../components/ui/EmptyState';
import LoadingState from '../../components/ui/LoadingState';
import StatCard from '../../components/ui/StatCard';
import StatusBadge from '../../components/ui/StatusBadge';
import { useServiceData } from '../../hooks/useServiceData';
import {
  createOrganiserEvent,
  exportEventRegistrationsCsv,
  generateEventDescription,
  getOrganiserEvents,
  updateOrganiserEvent,
} from '../../services/festService';
import { categoryStyle } from '../../utils/categories';
import { formatDate, formatFee, formatTeamSize, formatTimeRange, seatTone } from '../../utils/format';

const EMPTY_FORM = {
  event_name: '',
  category: 'Technical',
  date: '2027-02-12',
  start_time: '10:00',
  end_time: '12:00',
  venue: '',
  capacity: '30',
  team_size_min: '1',
  team_size_max: '1',
  fee_inr: '0',
  description: '',
  notes: '',
};

const CATEGORIES = ['Technical', 'Cultural', 'Gaming', 'Workshop', 'Entrepreneurship', 'Fun'];

export default function OrganiserEvents() {
  const { data: events = [], isLoading, error } = useServiceData(() => getOrganiserEvents(), []);

  const [editingId, setEditingId] = useState(null); // null = closed, 'NEW' = creating, or event_id = editing
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [aiNotice, setAiNotice] = useState(null);
  const [exportingId, setExportingId] = useState('');

  const totals = useMemo(() => {
    let activeRegs = 0;
    let checkedIn = 0;
    let seatsLeft = 0;
    for (const ev of events) {
      activeRegs += ev.registrationCount;
      checkedIn += ev.checkedInCount;
      seatsLeft += ev.seatsAvailable;
    }
    return { activeRegs, checkedIn, seatsLeft };
  }, [events]);

  const openCreateForm = () => {
    setEditingId('NEW');
    setForm(EMPTY_FORM);
    setFormError('');
    setAiNotice(null);
    setFeedback(null);
  };

  const openEditForm = (ev) => {
    setEditingId(ev.id);
    setForm({
      event_name: ev.name,
      category: ev.category,
      date: ev.date,
      start_time: ev.startTime,
      end_time: ev.endTime,
      venue: ev.venue,
      capacity: String(ev.capacity),
      team_size_min: String(ev.minTeamSize),
      team_size_max: String(ev.maxTeamSize),
      fee_inr: String(ev.fee),
      description: ev.description || '',
      notes: '',
    });
    setFormError('');
    setAiNotice(null);
    setFeedback(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const closeForm = () => {
    setEditingId(null);
    setFormError('');
    setAiNotice(null);
  };

  const updateField = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }));
    setFormError('');
  };

  const validateNumericInputs = () => {
    const capacity = Number(form.capacity);
    const minSize = Number(form.team_size_min);
    const maxSize = Number(form.team_size_max);
    const fee = Number(form.fee_inr);

    if (!form.event_name.trim() || !form.category.trim() || !form.venue.trim()) {
      return { error: 'Event name, category, and venue are required.' };
    }
    if (!form.date || !form.start_time || !form.end_time) {
      return { error: 'Date, start time, and end time are required.' };
    }
    if (form.end_time <= form.start_time) {
      return { error: 'End time must be after start time.' };
    }
    if (!Number.isInteger(capacity) || capacity <= 0) {
      return { error: 'Capacity must be a positive whole number.' };
    }
    if (!Number.isInteger(minSize) || minSize <= 0 || !Number.isInteger(maxSize) || maxSize < minSize) {
      return { error: 'Team size max must be at least team size min (both >= 1).' };
    }
    if (Number.isNaN(fee) || fee < 0) {
      return { error: 'Fee must be 0 or greater.' };
    }
    return {
      payload: {
        event_name: form.event_name.trim(),
        category: form.category.trim(),
        date: form.date,
        start_time: form.start_time,
        end_time: form.end_time,
        venue: form.venue.trim(),
        capacity,
        team_size_min: minSize,
        team_size_max: maxSize,
        fee_inr: fee,
        description: form.description.trim() || null,
      },
    };
  };

  const handleGenerateDescription = async () => {
    const validated = validateNumericInputs();
    if (validated.error) {
      setFormError(validated.error);
      return;
    }
    setFormError('');
    setIsGenerating(true);
    try {
      const { description: _unused, ...basePayload } = validated.payload;
      const res = await generateEventDescription({
        ...basePayload,
        notes: form.notes.trim() || null,
      });
      setForm((current) => ({ ...current, description: res.description }));
      setAiNotice({ source: res.source, notice: res.notice });
    } catch (err) {
      setFormError(err.message || 'Could not generate a draft description.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSaving) return;

    const validated = validateNumericInputs();
    if (validated.error) {
      setFormError(validated.error);
      return;
    }

    setIsSaving(true);
    setFormError('');
    try {
      const isCreate = editingId === 'NEW';
      const result = isCreate
        ? await createOrganiserEvent(validated.payload)
        : await updateOrganiserEvent(editingId, validated.payload);

      if (result.success) {
        setFeedback({
          type: 'success',
          title: isCreate ? 'Event created' : 'Event updated',
          message: `${result.event.name} (${result.event.id}) was saved.`,
        });
        closeForm();
      } else {
        setFormError(result.error || 'Could not save event.');
      }
    } catch (err) {
      setFormError(err.message || 'Could not save event.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleExport = async (ev) => {
    if (exportingId) return;
    setExportingId(ev.id);
    setFeedback(null);
    try {
      const filename = await exportEventRegistrationsCsv(ev.id);
      setFeedback({
        type: 'success',
        title: 'CSV exported',
        message: `Downloaded ${filename} with formula-safe cells.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        title: 'Export failed',
        message: err.message || 'Could not export registrations.',
      });
    } finally {
      setExportingId('');
    }
  };

  if (isLoading && events.length === 0) {
    return (
      <main className="page">
        <LoadingState message="Loading organiser dashboard…" />
      </main>
    );
  }

  return (
    <main className="page">
      <header className="page-header">
        <div>
          <div className="eyebrow"><LayoutDashboard size={14} /> Organiser dashboard</div>
          <h1 className="page-title">Manage events & capacity</h1>
          <p className="page-subtitle">
            Create or edit events, draft descriptions with AI, export registrations, and launch check-in.
          </p>
        </div>
        {editingId === null && (
          <button type="button" className="btn btn-primary" onClick={openCreateForm}>
            <Plus size={17} /> New event
          </button>
        )}
      </header>

      {error && <Alert type="error" title="Could not load events">{error}</Alert>}

      {feedback && (
        <div style={{ marginBottom: 18 }}>
          <Alert type={feedback.type} title={feedback.title}>{feedback.message}</Alert>
        </div>
      )}

      <div className="stat-grid">
        <StatCard icon={LayoutDashboard} label="Total events" value={events.length} tone="primary" />
        <StatCard icon={Ticket} label="Active registrations" value={totals.activeRegs} tone="accent" />
        <StatCard icon={CheckCircle2} label="Checked in" value={totals.checkedIn} tone="success" />
        <StatCard icon={Users} label="Remaining slots" value={totals.seatsLeft} tone="primary" />
      </div>

      {editingId !== null && (
        <section className="card event-editor" aria-label={editingId === 'NEW' ? 'Create event form' : 'Edit event form'}>
          <div className="event-editor-head">
            <h2>{editingId === 'NEW' ? 'Create new event' : `Edit ${editingId}`}</h2>
            <button type="button" className="btn btn-ghost btn-sm" onClick={closeForm} disabled={isSaving}>
              <X size={16} /> Cancel
            </button>
          </div>

          {formError && (
            <Alert type="error" title="Cannot save event">{formError}</Alert>
          )}

          <form onSubmit={handleSubmit} className="event-editor-form">
            <div className="form-grid">
              <div className="field">
                <label className="field-label" htmlFor="ev-name">Event name</label>
                <input
                  id="ev-name"
                  className="input"
                  value={form.event_name}
                  onChange={(e) => updateField('event_name', e.target.value)}
                  placeholder="e.g. AI Agents Workshop"
                  required
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="ev-category">Category</label>
                <select
                  id="ev-category"
                  className="select"
                  value={form.category}
                  onChange={(e) => updateField('category', e.target.value)}
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label className="field-label" htmlFor="ev-date">Date</label>
                <input
                  id="ev-date"
                  type="date"
                  className="input"
                  value={form.date}
                  onChange={(e) => updateField('date', e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="ev-start">Start time</label>
                <input
                  id="ev-start"
                  type="time"
                  className="input"
                  value={form.start_time}
                  onChange={(e) => updateField('start_time', e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="ev-end">End time</label>
                <input
                  id="ev-end"
                  type="time"
                  className="input"
                  value={form.end_time}
                  onChange={(e) => updateField('end_time', e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="ev-venue">Venue</label>
                <input
                  id="ev-venue"
                  className="input"
                  value={form.venue}
                  onChange={(e) => updateField('venue', e.target.value)}
                  placeholder="e.g. Seminar Hall A"
                  required
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="ev-capacity">Capacity (slots)</label>
                <input
                  id="ev-capacity"
                  type="number"
                  min={1}
                  className="input"
                  value={form.capacity}
                  onChange={(e) => updateField('capacity', e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="ev-min-team">Min team size</label>
                <input
                  id="ev-min-team"
                  type="number"
                  min={1}
                  className="input"
                  value={form.team_size_min}
                  onChange={(e) => updateField('team_size_min', e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="ev-max-team">Max team size</label>
                <input
                  id="ev-max-team"
                  type="number"
                  min={1}
                  className="input"
                  value={form.team_size_max}
                  onChange={(e) => updateField('team_size_max', e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="ev-fee">Fee (INR)</label>
                <input
                  id="ev-fee"
                  type="number"
                  min={0}
                  step="1"
                  className="input"
                  value={form.fee_inr}
                  onChange={(e) => updateField('fee_inr', e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="ev-notes">Optional notes for AI draft (not saved)</label>
              <input
                id="ev-notes"
                className="input"
                maxLength={500}
                value={form.notes}
                onChange={(e) => updateField('notes', e.target.value)}
                placeholder="e.g. Beginner-friendly hands-on session; bring laptops."
              />
            </div>

            <div className="field">
              <div className="field-label-row">
                <label className="field-label" htmlFor="ev-description">Description (editable preview)</label>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleGenerateDescription}
                  disabled={isGenerating || isSaving}
                >
                  {isGenerating ? (
                    <>
                      <Loader2 size={14} className="spin" /> Generating…
                    </>
                  ) : (
                    <>
                      <Sparkles size={14} /> Generate description
                    </>
                  )}
                </button>
              </div>
              <textarea
                id="ev-description"
                className="input textarea"
                rows={4}
                maxLength={4000}
                value={form.description}
                onChange={(e) => updateField('description', e.target.value)}
                placeholder="Write a clear event description or click Generate description to draft from the fields above."
              />
              {aiNotice && (
                <Alert type={aiNotice.source === 'gemini' ? 'success' : 'info'}>
                  {aiNotice.notice}
                </Alert>
              )}
            </div>

            <div className="event-editor-actions">
              <button type="button" className="btn btn-ghost" onClick={closeForm} disabled={isSaving}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={isSaving}>
                {isSaving ? (
                  <>
                    <Loader2 size={16} className="spin" /> Saving…
                  </>
                ) : editingId === 'NEW' ? (
                  'Create event'
                ) : (
                  'Save changes'
                )}
              </button>
            </div>
          </form>
        </section>
      )}

      {events.length === 0 ? (
        <EmptyState
          icon={LayoutDashboard}
          title="No events yet"
          message="Create your first fest event to open registrations."
          action={
            <button type="button" className="btn btn-primary" onClick={openCreateForm}>
              <Plus size={16} /> Create event
            </button>
          }
        />
      ) : (
        <div className="registration-list">
          {events.map((ev) => {
            const { hue } = categoryStyle(ev.category);
            const tone = seatTone(ev);
            return (
              <article key={ev.id} className="card registration-card" style={{ '--hue': hue }}>
                <div className="registration-card-accent" />

                <div className="registration-card-body">
                  <div className="registration-card-top">
                    <h3 className="registration-card-title">{ev.name}</h3>
                    <span className="badge badge--neutral">{ev.id}</span>
                    <span className="badge badge--neutral">{ev.category}</span>
                    {tone !== 'available' && <StatusBadge status={tone} />}
                  </div>

                  <div className="registration-card-meta">
                    <span className="meta-item"><Calendar size={15} />{formatDate(ev.date)}</span>
                    <span className="meta-item"><Clock size={15} />{formatTimeRange(ev.startTime, ev.endTime)}</span>
                    <span className="meta-item"><MapPin size={15} />{ev.venue}</span>
                    <span className="meta-item"><Users size={15} />{formatTeamSize(ev.minTeamSize, ev.maxTeamSize)} · {formatFee(ev.fee)}</span>
                  </div>

                  <p className="registration-card-team">
                    Active: <strong>{ev.registrationCount}</strong> / {ev.capacity} {ev.capacityUnit}s ·
                    Available: <strong>{ev.seatsAvailable}</strong> ·
                    Checked in: <strong>{ev.checkedInCount}</strong> ·
                    Cancelled: <strong>{ev.cancelledCount}</strong>
                  </p>

                  {ev.description && (
                    <p className="registration-card-team">{ev.description}</p>
                  )}
                </div>

                <div className="ticket-stub">
                  <div className="ticket-stub-actions">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => openEditForm(ev)}
                    >
                      <Edit3 size={14} /> Edit
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={exportingId === ev.id}
                      onClick={() => handleExport(ev)}
                    >
                      {exportingId === ev.id ? (
                        <Loader2 size={14} className="spin" />
                      ) : (
                        <Download size={14} />
                      )}
                      Export CSV
                    </button>
                    <Link
                      to={`/organiser/check-in?event=${encodeURIComponent(ev.id)}`}
                      className="btn btn-primary btn-sm"
                    >
                      <ClipboardCheck size={14} /> Check-in
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
