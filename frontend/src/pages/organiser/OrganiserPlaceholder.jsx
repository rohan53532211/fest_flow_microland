/**
 * OWNER: Member 3. Placeholder only.
 * Replace this with the Organiser Dashboard / Check-in Desk / AI Event Writer / FestBot
 * routes. It exists so organiser logins have somewhere to land during development.
 */
import { LayoutDashboard, LogOut } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import Logo from '../../components/ui/Logo';
import { useSession } from '../../context/SessionContext';

export default function OrganiserPlaceholder() {
  const { user, logout } = useSession();
  const navigate = useNavigate();

  return (
    <div className="placeholder-page">
      <div className="card placeholder-card">
        <Logo size="lg" />
        <div className="empty-state-icon"><LayoutDashboard size={28} /></div>
        <h2>Organiser Dashboard</h2>
        <p>
          Signed in as <strong>{user.name}</strong>. The organiser area (dashboard, check-in desk, AI event
          writer and FestBot) is being built by Member 3 and will appear here.
        </p>
        <button
          className="btn btn-secondary"
          onClick={() => { logout(); navigate('/login', { replace: true }); }}
        >
          <LogOut size={16} /> Switch user
        </button>
      </div>
    </div>
  );
}
