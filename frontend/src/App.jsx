/**
 * App routes for Login, Participant flow, and Organiser Check-In Desk.
 */
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import ErrorBoundary from './components/layout/ErrorBoundary';
import OrganiserLayout from './components/layout/OrganiserLayout';
import ParticipantLayout from './components/layout/ParticipantLayout';
import RequireRole from './components/layout/RequireRole';
import LoadingState from './components/ui/LoadingState';
import { homePathFor, SessionProvider, useSession } from './context/SessionContext';
import EventCatalogue from './pages/EventCatalogue';
import EventDetails from './pages/EventDetails';
import Login from './pages/Login';
import MyRegistrations from './pages/MyRegistrations';
import OrganiserCheckIn from './pages/organiser/OrganiserCheckIn';

function HomeRedirect() {
  const { user, isReady } = useSession();
  if (!isReady) return <LoadingState fullscreen />;
  return <Navigate to={homePathFor(user)} replace />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <SessionProvider>
          <Routes>
            <Route path="/login" element={<Login />} />

            <Route
              path="/participant"
              element={<RequireRole role="participant"><ParticipantLayout /></RequireRole>}
            >
              <Route index element={<Navigate to="events" replace />} />
              <Route path="events" element={<EventCatalogue />} />
              <Route path="events/:eventId" element={<EventDetails />} />
              <Route path="registrations" element={<MyRegistrations />} />
            </Route>

            <Route
              path="/organiser"
              element={<RequireRole role="organiser"><OrganiserLayout /></RequireRole>}
            >
              <Route index element={<Navigate to="check-in" replace />} />
              <Route path="check-in" element={<OrganiserCheckIn />} />
            </Route>

            <Route path="*" element={<HomeRedirect />} />
          </Routes>
        </SessionProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
