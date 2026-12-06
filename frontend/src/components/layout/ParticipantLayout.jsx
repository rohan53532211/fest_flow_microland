import { Outlet, useLocation } from 'react-router-dom';
import ErrorBoundary from './ErrorBoundary';
import Navbar from './Navbar';
import Sidebar from './Sidebar';

// <Outlet /> is where React Router renders the current child page.
// Keying the boundary by path resets it when you navigate to another page.
export default function ParticipantLayout() {
  const { pathname } = useLocation();
  return (
    <div className="app-shell">
      <Sidebar />
      <div className="main">
        <Navbar />
        <ErrorBoundary key={pathname}>
          <Outlet />
        </ErrorBoundary>
      </div>
    </div>
  );
}
