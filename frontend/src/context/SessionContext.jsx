/**
 * SessionContext: who is logged in, backed by JWT + /auth/me verification.
 */
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  clearAuthToken,
  getAuthToken,
  getCurrentUser,
  loginUser,
} from '../services/festService';

const SESSION_KEY = 'festflow.session.userId';
const SessionContext = createContext(null);

export function homePathFor(user) {
  if (!user) return '/login';
  return user.role === 'organiser' ? '/organiser/events' : '/participant/events';
}

export function SessionProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isReady, setIsReady] = useState(false);

  const logout = useCallback(() => {
    clearAuthToken();
    localStorage.removeItem(SESSION_KEY);
    setUser(null);
  }, []);

  // Restore session on boot using the persisted JWT via GET /auth/me.
  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      localStorage.removeItem(SESSION_KEY);
      setIsReady(true);
      return;
    }

    getCurrentUser()
      .then((me) => {
        localStorage.setItem(SESSION_KEY, me.id);
        setUser(me);
      })
      .catch(() => {
        clearAuthToken();
        localStorage.removeItem(SESSION_KEY);
        setUser(null);
      })
      .finally(() => setIsReady(true));
  }, []);

  // Handle expired/invalid tokens anywhere in the app.
  useEffect(() => {
    const onUnauthorized = () => logout();
    window.addEventListener('festflow:unauthorized', onUnauthorized);
    return () => window.removeEventListener('festflow:unauthorized', onUnauthorized);
  }, [logout]);

  const login = async (userOrId) => {
    const userId = typeof userOrId === 'string' ? userOrId : userOrId?.id;
    const { user: authenticatedUser } = await loginUser(userId);
    localStorage.setItem(SESSION_KEY, authenticatedUser.id);
    setUser(authenticatedUser);
    return authenticatedUser;
  };

  return (
    <SessionContext.Provider value={{ user, isReady, login, logout }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  const context = useContext(SessionContext);
  if (!context) throw new Error('useSession must be used inside <SessionProvider>');
  return context;
}
