import { Bot, CalendarDays, Compass, Sparkles, Ticket } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import Logo from '../ui/Logo';

const PARTICIPANT_LINKS = [
  { to: '/participant/events', label: 'Explore Events', icon: Compass },
  { to: '/participant/planner', label: 'My Planner', icon: Sparkles },
  { to: '/participant/registrations', label: 'My Registrations', icon: Ticket },
  { to: '/participant/assistant', label: 'FestBot', icon: Bot },
];

// NavLink automatically adds the "active" class when its route matches the URL.
export default function Sidebar({ links = PARTICIPANT_LINKS }) {
  return (
    <aside className="sidebar">
      <div className="sidebar-brand"><Logo /></div>

      <div>
        <div className="sidebar-section-label">Menu</div>
        <nav className="sidebar-nav" aria-label="Main navigation">
          {links.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} className="nav-link">
              <Icon size={19} />
              {label}
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="sidebar-footer">
        <CalendarDays size={20} className="sidebar-footer-icon" />
        <strong>FestFlow 2027</strong>
        <p>Three days of tech, culture and sport. Grab your seat before it's gone.</p>
      </div>
    </aside>
  );
}
