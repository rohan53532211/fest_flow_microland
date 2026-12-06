import { Navigate } from 'react-router-dom';
import { homePathFor, useSession } from '../../context/SessionContext';
import LoadingState from '../ui/LoadingState';

/** Route guard: only lets users with the right role see the wrapped page. */
export default function RequireRole({ role, children }) {
  const { user, isReady } = useSession();

  if (!isReady) return <LoadingState fullscreen message="Restoring your session…" />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== role) return <Navigate to={homePathFor(user)} replace />;
  return children;
}
