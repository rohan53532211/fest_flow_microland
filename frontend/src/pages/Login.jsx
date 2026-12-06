import { ArrowRight, CalendarDays, LayoutGrid, PartyPopper, Sparkles, UserRound } from 'lucide-react';
import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import Alert from '../components/ui/Alert';
import Logo from '../components/ui/Logo';
import RetryButton from '../components/ui/RetryButton';
import StatusBadge from '../components/ui/StatusBadge';
import { homePathFor, useSession } from '../context/SessionContext';
import { useServiceData } from '../hooks/useServiceData';
import { getEvents, getUsers } from '../services/festService';
import { initials } from '../utils/format';

export default function Login() {
  const { user, isReady, login } = useSession();
  const navigate = useNavigate();
  const [selectedId, setSelectedId] = useState('');

  // Load users (for the dropdown) and events (for the hero stats) together.
  const { data, isLoading, error, reload } = useServiceData(() => Promise.all([getUsers(), getEvents()]), []);
  const [users = [], events = []] = data ?? [];

  // Already logged in (e.g. after a refresh)? Skip the login screen.
  if (isReady && user) return <Navigate to={homePathFor(user)} replace />;

  const participants = users.filter((u) => u.role === 'participant');
  const organisers = users.filter((u) => u.role === 'organiser');
  const selectedUser = users.find((u) => u.id === selectedId);

  const festDays = new Set(events.map((e) => e.date)).size;
  const categoryCount = new Set(events.map((e) => e.category)).size;

  const handleSubmit = (e) => {
    e.preventDefault(); // stop the browser's default full-page form submit
    if (!selectedUser) return;
    login(selectedUser);
    navigate(homePathFor(selectedUser), { replace: true });
  };

  return (
    <div className="login-page">
      {/* ---------- Welcome / branding ---------- */}
      <section className="login-hero">
        <Logo size="lg" />

        <div>
          <span className="hero-tag">
            <PartyPopper size={15} color="#fdba74" /> The annual college fest is here
          </span>
          <h1 className="hero-title">
            Discover, register and <span className="gradient-text">live the fest.</span>
          </h1>
          <p className="hero-copy">
            Hackathons, battle of the bands, esports, workshops and more. Browse every event,
            book your seat in seconds and keep all your tickets in one place.
          </p>
        </div>

        <div className="hero-highlights">
          <div className="highlight">
            <Sparkles size={20} />
            <strong>{events.length || '—'}</strong>
            <span>Events</span>
          </div>
          <div className="highlight">
            <CalendarDays size={20} />
            <strong>{festDays || '—'}</strong>
            <span>Fest days</span>
          </div>
          <div className="highlight">
            <LayoutGrid size={20} />
            <strong>{categoryCount || '—'}</strong>
            <span>Categories</span>
          </div>
        </div>
      </section>

      {/* ---------- Sign-in form ---------- */}
      <section className="login-panel">
        <div className="card login-card">
          <h2>Welcome to FestFlow</h2>
          <p>Choose your profile to continue.</p>

          {error && (
            <Alert type="error" title="Couldn't load users" action={<RetryButton onClick={reload} />}>
              {error}
            </Alert>
          )}

          <form className="login-form" onSubmit={handleSubmit}>
            <div className="field">
              <label className="field-label" htmlFor="user-select">Who are you?</label>
              <select
                id="user-select"
                className="select"
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                disabled={!data}
              >
                <option value="" disabled>
                  {isLoading ? 'Loading users…' : 'Select your name'}
                </option>
                <optgroup label="Participants">
                  {participants.map((u) => (
                    <option key={u.id} value={u.id}>{u.name}</option>
                  ))}
                </optgroup>
                <optgroup label="Organisers">
                  {organisers.map((u) => (
                    <option key={u.id} value={u.id}>{u.name}</option>
                  ))}
                </optgroup>
              </select>
            </div>

            {selectedUser ? (
              <div className="user-preview" key={selectedUser.id}>
                <span className="avatar avatar--lg">{initials(selectedUser.name)}</span>
                <div className="user-preview-info">
                  <div className="user-preview-name">{selectedUser.name}</div>
                  <div className="user-preview-meta">
                    {[selectedUser.department, selectedUser.email].filter(Boolean).join(' · ')}
                  </div>
                </div>
                <StatusBadge status={selectedUser.role} />
              </div>
            ) : (
              <div className="user-preview user-preview--empty">
                <UserRound size={18} /> Your profile will appear here
              </div>
            )}

            <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={!selectedUser}>
              {selectedUser?.role === 'organiser' ? 'Continue to Organiser Dashboard' : 'Continue'}
              <ArrowRight size={18} />
            </button>
          </form>

          <p className="login-footnote">Demo sign-in: no password needed. Pick any profile from the fest's user list.</p>
        </div>
      </section>
    </div>
  );
}
