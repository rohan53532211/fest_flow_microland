import { Outlet } from 'react-router-dom';
import Navbar from './Navbar';
import Sidebar from './Sidebar';

// <Outlet /> is where React Router renders the current child page.
export default function ParticipantLayout() {
  return (
    <div className="app-shell">
      <Sidebar />
      <div className="main">
        <Navbar />
        <Outlet />
      </div>
    </div>
  );
}
