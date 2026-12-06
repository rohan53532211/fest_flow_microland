/**
 * App routes. SHARED FILE: Member 1 owns /login and /participant/*,
 * Member 3 owns /organiser/*. Tell the team before changing other routes.
 */
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import LoadingState from './components/ui/LoadingState';
import ParticipantLayout from './components/layout/ParticipantLayout';
import RequireRole from './components/layout/RequireRole';
import { homePathFor, SessionProvider, useSession } from './context/SessionContext';
import EventCatalogue from './pages/EventCatalogue';
import EventDetails from './pages/EventDetails';
import Login from './pages/Login';
import MyRegistrations from './pages/MyRegistrations';
import OrganiserPlaceholder from './pages/organiser/OrganiserPlaceholder';

// Sends "/" (or any unknown URL) to the right home screen for whoever is logged in.
function HomeRedirect() {
  const { user, isReady } = useSession();
  if (!isReady) return <LoadingState fullscreen />;
  return <Navigate to={homePathFor(user)} replace />;
}

export default function App() {
  return (
    <BrowserRouter>
      <SessionProvider>
        <Routes>
          <Route path="/login" element={<Login />} />

          {/* Participant area: every child page renders inside ParticipantLayout's <Outlet />. */}
          <Route
            path="/participant"
            element={<RequireRole role="participant"><ParticipantLayout /></RequireRole>}
          >
            <Route index element={<Navigate to="events" replace />} />
            <Route path="events" element={<EventCatalogue />} />
            <Route path="events/:eventId" element={<EventDetails />} />
            <Route path="registrations" element={<MyRegistrations />} />
          </Route>

          {/* Organiser area: Member 3 replaces the placeholder with their routes. */}
          <Route
            path="/organiser/*"
            element={<RequireRole role="organiser"><OrganiserPlaceholder /></RequireRole>}
          />

          <Route path="*" element={<HomeRedirect />} />
        </Routes>
      </SessionProvider>
    </BrowserRouter>
  );
}
