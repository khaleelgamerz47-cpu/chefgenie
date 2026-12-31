import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, setAuthToken } from '../lib/api.ts';
import type { SafeUser, UserPreferences } from '../types.ts';

interface AuthContextValue {
  user: SafeUser | null;
  preferences: UserPreferences | null;
  authReady: boolean;
  login: (email: string, password: string) => Promise<SafeUser>;
  register: (name: string, email: string, password: string) => Promise<SafeUser>;
  claimAdmin: (params: {
    name: string;
    email: string;
    password: string;
    setupSecret?: string;
  }) => Promise<SafeUser>;
  logout: () => void;
  refreshPreferences: () => Promise<void>;
  setPreferences: (prefs: UserPreferences) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SafeUser | null>(null);
  const [preferences, setPreferences] = useState<UserPreferences | null>(null);
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest<{ user: SafeUser; preferences: UserPreferences }>('/api/auth/me')
      .then((res) => {
        if (!active) return;
        setUser(res.user);
        setPreferences(res.preferences);
      })
      .catch(() => {
        // Not signed in or expired cookie
      })
      .finally(() => {
        if (active) setAuthReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const refreshPreferences = useCallback(async () => {
    try {
      const prefs = await apiRequest<UserPreferences>('/api/preferences');
      setPreferences(prefs);
    } catch {
      // ignore if signed out
    }
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiRequest<{ user: SafeUser; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setAuthToken(res.token);
    setUser(res.user);
    const prefs = await apiRequest<UserPreferences>('/api/preferences');
    setPreferences(prefs);
    return res.user;
  }, []);

  const register = useCallback(async (name: string, email: string, password: string) => {
    const res = await apiRequest<{ user: SafeUser; token: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    });
    setAuthToken(res.token);
    setUser(res.user);
    const prefs = await apiRequest<UserPreferences>('/api/preferences');
    setPreferences(prefs);
    return res.user;
  }, []);

  const claimAdmin = useCallback(
    async (params: { name: string; email: string; password: string; setupSecret?: string }) => {
      const res = await apiRequest<{ user: SafeUser; token: string }>('/api/auth/claim-admin', {
        method: 'POST',
        body: JSON.stringify(params),
      });
      setAuthToken(res.token);
      setUser(res.user);
      const prefs = await apiRequest<UserPreferences>('/api/preferences');
      setPreferences(prefs);
      return res.user;
    },
    []
  );

  const logout = useCallback(() => {
    apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {
      // ignore network error on logout
    });
    setAuthToken(null);
    setUser(null);
    setPreferences(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        preferences,
        authReady,
        login,
        register,
        claimAdmin,
        logout,
        refreshPreferences,
        setPreferences,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
