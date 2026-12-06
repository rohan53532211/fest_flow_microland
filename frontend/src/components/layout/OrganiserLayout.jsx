import { ClipboardCheck, LayoutDashboard } from 'lucide-react';
import { Outlet } from 'react-router-dom';
import Navbar from './Navbar';
import Sidebar from './Sidebar';

const ORGANISER_LINKS = [
  { to: '/organiser/events', label: 'Manage Events', icon: LayoutDashboard },
  { to: '/organiser/check-in', label: 'Check-In Desk', icon: ClipboardCheck },
];

export default function OrganiserLayout() {
  return (
    <div className="app-shell">
      <Sidebar links={ORGANISER_LINKS} />
      <div className="main">
        <Navbar />
        <Outlet />
      </div>
    </div>
  );
}
