import { ArrowRight, CalendarDays, Loader2, PartyPopper, ShieldCheck, UserRound, Users } from 'lucide-react';
import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import Alert from '../components/ui/Alert';
import Logo from '../components/ui/Logo';
import RetryButton from '../components/ui/RetryButton';
import StatusBadge from '../components/ui/StatusBadge';
import { homePathFor, useSession } from '../context/SessionContext';
import { useServiceData } from '../hooks/useServiceData';
import { getUsers } from '../services/festService';
import { initials } from '../utils/format';

export default function Login() {
  const { user, isReady, login } = useSession();
  const navigate = useNavigate();
  const [selectedId, setSelectedId] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Load the public demo user list from GET /auth/users.
  const { data, isLoading, error, reload } = useServiceData(() => getUsers(), []);
  const users = data ?? [];

  if (isReady && user) return <Navigate to={homePathFor(user)} replace />;

  const safeUsers = users || [];
  const participants = safeUsers.filter((u) => u.role === 'participant');
  const organisers = safeUsers.filter((u) => u.role === 'organiser');
  const selectedUser = safeUsers.find((u) => u.id === selectedId);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedUser || isLoggingIn) return;
    setLoginError('');
    setIsLoggingIn(true);
    try {
      const authenticated = await login(selectedUser.id);
      navigate(homePathFor(authenticated), { replace: true });
    } catch (err) {
      setLoginError(err.message || 'Sign-in failed. Please try again.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  return (
    <div className="login-page">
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
            <Users size={20} />
            <strong>{participants.length || '—'}</strong>
            <span>Participants</span>
          </div>
          <div className="highlight">
            <ShieldCheck size={20} />
            <strong>{organisers.length || '—'}</strong>
            <span>Organisers</span>
          </div>
          <div className="highlight">
            <CalendarDays size={20} />
            <strong>3</strong>
            <span>Fest days</span>
          </div>
        </div>
      </section>

      <section className="login-panel">
        <div className="card login-card">
          <h2>Welcome to FestFlow</h2>
          <p>Choose your profile to continue.</p>

          {error && !loginError && (
            <Alert type="error" title="Couldn't load users" action={<RetryButton onClick={reload} />}>
              {error}
            </Alert>
          )}
          {loginError && (
            <Alert type="error" title="Sign-in error">
              {loginError}
            </Alert>
          )}

          <form className="login-form" onSubmit={handleSubmit}>
            <div className="field">
              <label className="field-label" htmlFor="user-select">Who are you?</label>
              <select
                id="user-select"
                className="select"
                value={selectedId}
                onChange={(e) => {
                  setSelectedId(e.target.value);
                  setLoginError('');
                }}
                disabled={!data || isLoggingIn}
              >
                <option value="" disabled>
                  {isLoading ? 'Loading users…' : 'Select your name'}
                </option>
                <optgroup label="Participants">
                  {participants.map((u) => (
                    <option key={u.id} value={u.id}>{u.name} ({u.id})</option>
                  ))}
                </optgroup>
                <optgroup label="Organisers">
                  {organisers.map((u) => (
                    <option key={u.id} value={u.id}>{u.name} ({u.id})</option>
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
                    ID {selectedUser.id} · {selectedUser.role}
                  </div>
                </div>
                <StatusBadge status={selectedUser.role} />
              </div>
            ) : (
              <div className="user-preview user-preview--empty">
                <UserRound size={18} /> Your profile will appear here
              </div>
            )}

            <button
              type="submit"
              className="btn btn-primary btn-lg btn-block"
              disabled={!selectedUser || isLoggingIn}
            >
              {isLoggingIn ? (
                <>
                  <Loader2 size={18} className="spin" /> Signing in…
                </>
              ) : (
                <>
                  {selectedUser?.role === 'organiser' ? 'Continue to Check-In Desk' : 'Continue'}
                  <ArrowRight size={18} />
                </>
              )}
            </button>
          </form>

          <p className="login-footnote">Demo sign-in: no password needed. Pick any profile from the fest's user list.</p>
        </div>
      </section>
    </div>
  );
}
