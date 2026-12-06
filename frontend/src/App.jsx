/**
 * App routes for Login, Participant flow (Catalogue, Planner, Registrations, FestBot),
 * and Organiser flow (Manage Events + Check-In Desk).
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
import FestBot from './pages/FestBot';
import Login from './pages/Login';
import MyFestPlanner from './pages/MyFestPlanner';
import MyRegistrations from './pages/MyRegistrations';
import OrganiserCheckIn from './pages/organiser/OrganiserCheckIn';
import OrganiserEvents from './pages/organiser/OrganiserEvents';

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
              <Route path="planner" element={<MyFestPlanner />} />
              <Route path="registrations" element={<MyRegistrations />} />
              <Route path="assistant" element={<FestBot />} />
            </Route>

            <Route
              path="/organiser"
              element={<RequireRole role="organiser"><OrganiserLayout /></RequireRole>}
            >
              <Route index element={<Navigate to="events" replace />} />
              <Route path="events" element={<OrganiserEvents />} />
              <Route path="check-in" element={<OrganiserCheckIn />} />
            </Route>

            <Route path="*" element={<HomeRedirect />} />
          </Routes>
        </SessionProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
