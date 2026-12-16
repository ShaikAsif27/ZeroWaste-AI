import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { apiRequest, getStoredToken, setStoredToken } from '../lib/api';
import { auth as firebaseAuth, isFirebaseClientConfigured } from '../lib/firebase';
import type { AppConfigInfo, OrganizationProfile, UserProfile } from '../types/domain';

interface AuthContextValue {
  user: UserProfile | null;
  organization: OrganizationProfile | null;
  config: AppConfigInfo | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<UserProfile>;
  demoLogin: (email: string) => Promise<UserProfile>;
  register: (payload: Record<string, any>) => Promise<UserProfile>;
  logout: () => Promise<void>;
  resetPassword: (email: string, newPassword?: string) => Promise<string>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [organization, setOrganization] = useState<OrganizationProfile | null>(null);
  const [config, setConfig] = useState<AppConfigInfo | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshProfile = useCallback(async () => {
    try {
      const me = await apiRequest<{ user: UserProfile; organization: OrganizationProfile | null }>(
        '/auth/me'
      );
      setUser(me.user);
      setOrganization(me.organization);
    } catch {
      setUser(null);
      setOrganization(null);
      setStoredToken(null);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    let unsubscribe: (() => void) | undefined;

    async function init() {
      let delegatedToFirebaseListener = false;
      try {
        const cfg = await apiRequest<AppConfigInfo>('/auth/config');
        if (mounted) setConfig(cfg);

        if (cfg.authMode === 'firebase' && isFirebaseClientConfigured && firebaseAuth) {
          delegatedToFirebaseListener = true;
          unsubscribe = onAuthStateChanged(firebaseAuth, async (fbUser) => {
            if (!mounted) return;
            if (fbUser) {
              await refreshProfile();
            } else if (getStoredToken()) {
              await refreshProfile();
            } else {
              setUser(null);
              setOrganization(null);
            }
            if (mounted) setLoading(false);
          });
          return;
        }

        if (getStoredToken()) {
          await refreshProfile();
        }
      } catch {
        // Backend offline or unauthenticated
      } finally {
        if (mounted && !delegatedToFirebaseListener) setLoading(false);
      }
    }

    init();
    return () => {
      mounted = false;
      unsubscribe?.();
    };
  }, [refreshProfile]);

  const login = async (email: string, password: string): Promise<UserProfile> => {
    if (config?.authMode === 'firebase' && isFirebaseClientConfigured && firebaseAuth) {
      await signInWithEmailAndPassword(firebaseAuth, email, password);
      const me = await apiRequest<{ user: UserProfile; organization: OrganizationProfile | null }>(
        '/auth/me'
      );
      setUser(me.user);
      setOrganization(me.organization);
      return me.user;
    }

    const res = await apiRequest<{
      user: UserProfile;
      organization: OrganizationProfile | null;
      token: string;
    }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setStoredToken(res.token);
    setUser(res.user);
    setOrganization(res.organization);
    return res.user;
  };

  const demoLogin = async (email: string): Promise<UserProfile> => {
    if (config?.authMode === 'firebase' && isFirebaseClientConfigured && firebaseAuth) {
      const demoPass = import.meta.env.VITE_DEMO_JUDGE_PASSWORD || '';
      if (!demoPass) {
        throw new Error(
          'Firebase Auth is active: enter the judge demo password in the Email & Password form above.'
        );
      }
      return login(email, demoPass);
    }

    const res = await apiRequest<{
      user: UserProfile;
      organization: OrganizationProfile | null;
      token: string;
    }>('/demo/login', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
    setStoredToken(res.token);
    setUser(res.user);
    setOrganization(res.organization);
    return res.user;
  };

  const register = async (payload: Record<string, any>): Promise<UserProfile> => {
    let bodyPayload = { ...payload };
    if (config?.authMode === 'firebase' && isFirebaseClientConfigured && firebaseAuth) {
      const cred = await createUserWithEmailAndPassword(
        firebaseAuth,
        payload.email,
        payload.password
      );
      const idToken = await cred.user.getIdToken();
      bodyPayload = { ...payload, firebaseIdToken: idToken };
    }

    const res = await apiRequest<{ user: UserProfile; token?: string }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(bodyPayload),
    });
    if (res.token) {
      setStoredToken(res.token);
    }
    await refreshProfile();
    return res.user;
  };

  const logout = async () => {
    if (isFirebaseClientConfigured && firebaseAuth?.currentUser) {
      await signOut(firebaseAuth);
    }
    setStoredToken(null);
    setUser(null);
    setOrganization(null);
  };

  const resetPassword = async (email: string, newPassword?: string): Promise<string> => {
    if (config?.authMode === 'firebase' && isFirebaseClientConfigured && firebaseAuth) {
      await sendPasswordResetEmail(firebaseAuth, email);
      return 'Password reset email dispatched via Firebase Authentication.';
    }
    const res = await apiRequest<{ message: string }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ email, newPassword }),
    });
    return res.message;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        organization,
        config,
        loading,
        login,
        demoLogin,
        register,
        logout,
        resetPassword,
        refreshProfile,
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
