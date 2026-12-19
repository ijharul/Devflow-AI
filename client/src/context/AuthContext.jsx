import { createContext, useContext, useState, useCallback, useEffect, useMemo } from 'react';
import apiClient, { clearCache } from '../api/apiClient';

const TOKEN_KEY = 'devflow_token';
const USER_KEY = 'devflow_user';

const AuthContext = createContext(null);

function readInitialSession() {
  try {
    if (typeof localStorage === 'undefined') {
      return { token: null, user: null };
    }
    const token = localStorage.getItem(TOKEN_KEY);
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
    const parsed = JSON.parse(storedUser);
    if (!parsed || typeof parsed !== 'object') {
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

  const saveSession = useCallback((newToken, userData) => {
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
  }, []);

  const clearSession = useCallback(() => {
    clearCache();
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
      }
    } catch {
      // Ignore storage errors in restricted environments
    }
    setSession({ token: null, user: null });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleStorage = (event) => {
      if (event.key === TOKEN_KEY || event.key === USER_KEY || event.key === null) {
        if (event.key === TOKEN_KEY || event.key === null) {
          clearCache();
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
      saveSession(data.token, data.user);
      return { success: true, user: data.user };
    } catch (err) {
      setError(err.message);
      return { success: false, message: err.message };
    } finally {
      setLoading(false);
    }
  }, [saveSession]);

  const loginWithToken = useCallback((newToken, userData) => {
    if (!newToken) return;
    saveSession(newToken, userData);
  }, [saveSession]);

  const logout = useCallback(() => {
    clearSession();
    setError(null);
  }, [clearSession]);

  const refreshUser = useCallback(async () => {
    let activeToken = session.token;
    if (!activeToken) {
      try {
        activeToken = typeof localStorage !== 'undefined' ? localStorage.getItem(TOKEN_KEY) : null;
      } catch {
        activeToken = null;
      }
    }

    if (!activeToken) {
      clearSession();
      return { success: false, message: 'Not authenticated' };
    }

    try {
      const { data } = await apiClient.get('/auth/me', { cache: false });
      const nextUser = data?.user ?? data;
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
