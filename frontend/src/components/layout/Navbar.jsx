import { LogOut } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useSession } from '../../context/SessionContext';
import { initials } from '../../utils/format';
import Logo from '../ui/Logo';

export default function Navbar() {
  const { user, logout } = useSession();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <header className="navbar">
      <div className="navbar-left">
        <span className="navbar-mobile-logo"><Logo /></span>
        <span className="navbar-fest">
          <span className="dot" /> FestFlow 2027 · Registrations open
        </span>
      </div>

      <div className="navbar-right">
        <div className="user-chip">
          <span className="avatar">{initials(user?.name)}</span>
          <span className="user-chip-text">
            <div className="user-chip-name">{user?.name}</div>
            <div className="user-chip-role">{user?.role}</div>
          </span>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={handleLogout} title="Log out">
          <LogOut size={16} />
          <span className="sr-only">Log out</span>
        </button>
      </div>
    </header>
  );
}
