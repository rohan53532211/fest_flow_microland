/**
 * SessionContext: who is logged in.  (Shared file; tell the team before changing.)
 *
 * React concept: "Context" lets any component read a value (here, the current
 * user) without passing it down through props at every level.
 * Wrap the app in <SessionProvider>, then call useSession() anywhere.
 */
import { createContext, useContext, useEffect, useState } from 'react';
import { getUsers } from '../services/festService';

const SESSION_KEY = 'festflow.session.userId';
const SessionContext = createContext(null);

export function homePathFor(user) {
  if (!user) return '/login';
  return user.role === 'organiser' ? '/organiser' : '/participant/events';
}

export function SessionProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isReady, setIsReady] = useState(false); // true once we've checked localStorage

  // On first load, restore the session so a browser refresh keeps you logged in.
  useEffect(() => {
    const savedId = localStorage.getItem(SESSION_KEY);
    if (!savedId) {
      setIsReady(true);
      return;
    }
    getUsers()
      .then((users) => setUser(users.find((u) => u.id === savedId) ?? null))
      .catch(() => setUser(null))
      .finally(() => setIsReady(true));
  }, []);

  const login = (selectedUser) => {
    localStorage.setItem(SESSION_KEY, selectedUser.id);
    setUser(selectedUser);
  };

  const logout = () => {
    localStorage.removeItem(SESSION_KEY);
    setUser(null);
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
