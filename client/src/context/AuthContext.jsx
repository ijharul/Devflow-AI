import { createContext, useContext, useState, useCallback, useEffect, useMemo, useRef } from 'react';
import apiClient, {
  clearCache,
  clearChatThreadKeys,
  resetUnauthorizedState,
  setUnauthorizedHandler,
} from '../api/apiClient';

const TOKEN_KEY = 'devflow_token';
const USER_KEY = 'devflow_user';

const AuthContext = createContext(null);

function isValidUser(val) {
  return Boolean(
    val &&
    typeof val === 'object' &&
    !Array.isArray(val) &&
    (val.id || val._id || val.email)
  );
}

function readInitialSession() {
  try {
    if (typeof localStorage === 'undefined') {
      return { token: null, user: null };
    }
    const rawToken = localStorage.getItem(TOKEN_KEY);
    const token =
      typeof rawToken === 'string' &&
      rawToken.trim() &&
      rawToken !== 'null' &&
      rawToken !== 'undefined'
        ? rawToken
        : null;
    if (!token) {
      if (localStorage.getItem(USER_KEY) !== null) {
        localStorage.removeItem(USER_KEY);
      }
      return { token: null, user: null };
    }
    const storedUser = localStorage.getItem(USER_KEY);
    if (!storedUser) {
      return { token, user: null };
    }
    let parsed;
    try {
      parsed = JSON.parse(storedUser);
    } catch {
      localStorage.removeItem(USER_KEY);
      return { token, user: null };
    }
    if (!isValidUser(parsed)) {
      localStorage.removeItem(USER_KEY);
      return { token, user: null };
    }
    return { token, user: parsed };
  } catch {
    return { token: null, user: null };
  }
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(readInitialSession);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const sessionVersionRef = useRef(0);

  const saveSession = useCallback((newToken, userData) => {
    if (typeof newToken !== 'string' || !newToken.trim() || !isValidUser(userData)) {
      return false;
    }
    sessionVersionRef.current += 1;
    resetUnauthorizedState();
    clearCache();
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(TOKEN_KEY, newToken);
        localStorage.setItem(USER_KEY, JSON.stringify(userData));
      }
    } catch {
      // Ignore storage errors in restricted environments
    }
    setSession({ token: newToken, user: userData });
    setError(null);
    return true;
  }, []);

  const clearSession = useCallback(() => {
    sessionVersionRef.current += 1;
    clearCache();
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
      }
    } catch {
      // Ignore storage errors in restricted environments
    }
    clearChatThreadKeys();
    setSession({ token: null, user: null });
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearSession();
    });
    return () => {
      setUnauthorizedHandler(null);
    };
  }, [clearSession]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleStorage = (event) => {
      if (event.key === TOKEN_KEY || event.key === USER_KEY || event.key === null) {
        sessionVersionRef.current += 1;
        if (event.key === TOKEN_KEY || event.key === null) {
          clearCache();
          resetUnauthorizedState();
        }
        setSession(readInitialSession());
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const register = useCallback(async (name, email, password) => {
    setLoading(true);
    setError(null);
    try {
      await apiClient.post('/auth/register', { name, email, password });
      return { success: true };
    } catch (err) {
      setError(err.message);
      return { success: false, message: err.message };
    } finally {
      setLoading(false);
    }
  }, []);

  const login = useCallback(async (email, password) => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await apiClient.post('/auth/login', { email, password });
      if (!saveSession(data?.token, data?.user)) {
        const message = 'Invalid authentication response';
        setError(message);
        return { success: false, message };
      }
      return { success: true, user: data.user };
    } catch (err) {
      setError(err.message);
      return { success: false, message: err.message };
    } finally {
      setLoading(false);
    }
  }, [saveSession]);

  const loginWithToken = useCallback((newToken, userData) => {
    if (typeof newToken !== 'string' || !newToken.trim() || !isValidUser(userData)) {
      return false;
    }
    return saveSession(newToken, userData);
  }, [saveSession]);

  const logout = useCallback(() => {
    clearSession();
    setError(null);
  }, [clearSession]);

  const refreshUser = useCallback(async () => {
    const requestVersion = sessionVersionRef.current;
    let activeToken = session.token;
    if (!activeToken) {
      try {
        activeToken = typeof localStorage !== 'undefined' ? localStorage.getItem(TOKEN_KEY) : null;
      } catch {
        activeToken = null;
      }
    }

    if (!activeToken || typeof activeToken !== 'string' || !activeToken.trim()) {
      if (sessionVersionRef.current === requestVersion) {
        clearSession();
      }
      return { success: false, message: 'Not authenticated' };
    }

    try {
      const { data } = await apiClient.get('/auth/me', { cache: false });
      if (sessionVersionRef.current !== requestVersion) {
        return { success: false, message: 'Session changed' };
      }
      const nextUser = data?.user ?? data;
      if (!isValidUser(nextUser)) {
        return { success: false, message: 'Invalid user profile' };
      }
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
        }
      } catch {
        // Ignore storage errors in restricted environments
      }
      setSession({ token: activeToken, user: nextUser });
      return { success: true, user: nextUser };
    } catch (err) {
      if (sessionVersionRef.current !== requestVersion) {
        return { success: false, message: 'Session changed' };
      }
      if (err.status === 401) {
        clearSession();
      }
      return { success: false, message: err.message };
    }
  }, [session.token, clearSession]);

  const value = useMemo(
    () => ({
      user: session.user,
      token: session.token,
      loading,
      error,
      register,
      login,
      loginWithToken,
      logout,
      refreshUser,
    }),
    [session.user, session.token, loading, error, register, login, loginWithToken, logout, refreshUser]
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
