import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { FunctionsHttpError } from '@supabase/supabase-js';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import type { EmployeePreview } from '../types/employees';
import type { User } from '../types/user';
import type { SystemUser } from '../types/users';
import { supabase, setAuthPersistence } from '../lib/supabase';
import { useEmployees } from './EmployeesContext';

interface AuthContextValue {
  user: User | null;
  account: SystemUser | null;
  isAuthenticated: boolean;
  loading: boolean;
  error: string | null;
  login: (email: string, password: string, remember: boolean) => Promise<void>;
  verifyEmployeeInvitation: (employeeId: string, invitationCode: string) => Promise<EmployeePreview>;
  registerEmployee: (employeeId: string, invitationCode: string, email: string, password: string) => Promise<void>;
  resendSignupConfirmation: (email: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  updatePassword: (password: string) => Promise<void>;
  updateAvatar: (file: File) => Promise<string>;
  removeAvatar: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function authErrorMessage(error: { message: string }) {
  return error.message || 'The authentication request could not be completed.';
}

async function edgeFunctionErrorMessage(error: Error) {
  if (error instanceof FunctionsHttpError && error.context instanceof Response) {
    const responseBody: unknown = await error.context.clone().json().catch(() => null);
    if (
      responseBody &&
      typeof responseBody === 'object' &&
      'error' in responseBody &&
      typeof responseBody.error === 'string'
    ) {
      return responseBody.error;
    }
  }
  return error.message || 'The Edge Function request could not be completed.';
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { employees, refresh: refreshEmployees } = useEmployees();
  const [authUser, setAuthUser] = useState<SupabaseUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let receivedAuthEvent = false;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      receivedAuthEvent = true;
      setAuthUser(session?.user ?? null);
      setLoading(false);
    });

    supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active || receivedAuthEvent) return;
      if (sessionError) setError(authErrorMessage(sessionError));
      else setError(null);
      setAuthUser(data.session?.user ?? null);
      setLoading(false);
    }).catch((sessionError: unknown) => {
      if (!active || receivedAuthEvent) return;
      setError(sessionError instanceof Error ? sessionError.message : 'Unable to restore the Supabase session.');
      setLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!authUser?.email || !authUser.email_confirmed_at) return;
    let active = true;
    const finalizeRegistration = async () => {
      const { data, error: finalizeError } = await supabase.functions.invoke<{ finalized: boolean }>(
        'finalize-employee-registration'
      );
      if (!active) return;
      if (finalizeError) {
        setError(`Unable to finalize the confirmed employee registration. ${finalizeError.message}`);
        return;
      }
      if (data?.finalized) {
        setError(null);
        await refreshEmployees();
      }
    };
    void finalizeRegistration().catch((failure: unknown) => {
      if (!active) return;
      setError(failure instanceof Error ? failure.message : 'Unable to finalize the confirmed employee registration.');
    });
    return () => {
      active = false;
    };
  }, [authUser?.email, authUser?.email_confirmed_at, authUser?.id, refreshEmployees]);

  const login = useCallback(async (email: string, password: string, remember: boolean) => {
    setError(null);
    setAuthPersistence(remember);
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password
    });
    if (signInError) {
      setError(authErrorMessage(signInError));
      throw signInError;
    }
  }, []);

  const verifyEmployeeInvitation = useCallback(async (employeeId: string, invitationCode: string) => {
    const { data, error: invokeError } = await supabase.functions.invoke<{ employee: {
      employee_id: string;
      full_name: string;
      job_title: string | null;
      team: string | null;
    } }>('verify-employee-invitation', {
      body: { employeeId: employeeId.trim(), invitationCode: invitationCode.trim() }
    });
    if (invokeError) {
      const message = await edgeFunctionErrorMessage(invokeError);
      setError(message);
      throw new Error(message);
    }
    if (!data?.employee) throw new Error('Employee ID or invitation code is invalid or expired.');
    return {
      employeeId: data.employee.employee_id,
      fullName: data.employee.full_name,
      jobTitle: data.employee.job_title,
      team: data.employee.team
    };
  }, []);

  const resendSignupConfirmation = useCallback(async (email: string) => {
    const normalizedEmail = email.trim().toLowerCase();
    const { error: resendError } = await supabase.auth.resend({ type: 'signup', email: normalizedEmail });
    if (resendError) {
      setError(authErrorMessage(resendError));
      throw resendError;
    }
  }, []);

  const registerEmployee = useCallback(async (employeeId: string, invitationCode: string, email: string, password: string) => {
    setError(null);
    const normalizedEmail = email.trim().toLowerCase();
    const { error: registerError } = await supabase.functions.invoke('register-employee', {
      body: { employeeId: employeeId.trim(), invitationCode: invitationCode.trim(), email: normalizedEmail, password }
    });
    if (registerError) {
      const message = await edgeFunctionErrorMessage(registerError);
      setError(message);
      throw new Error(message);
    }
  }, []);

  const sendPasswordReset = useCallback(async (email: string) => {
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: `${window.location.origin}/reset-password`
    });
    if (resetError) {
      setError(authErrorMessage(resetError));
      throw resetError;
    }
  }, []);

  const updatePassword = useCallback(async (password: string) => {
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) {
      setError(authErrorMessage(updateError));
      throw updateError;
    }
  }, []);

  const updateAvatar = useCallback(async (file: File) => {
    if (!authUser) throw new Error('You must be signed in to update your profile photo.');
    if (!file.type.startsWith('image/')) throw new Error('Choose a valid image file.');
    if (file.size > 5 * 1024 * 1024) throw new Error('Profile photos must be 5 MB or smaller.');

    const extensionByType: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'image/gif': 'gif'
    };
    const extension = extensionByType[file.type];
    if (!extension) throw new Error('Use a JPG, PNG, WebP, or GIF image.');

    const path = `${authUser.id}/profile.${extension}`;
    const { error: uploadError } = await supabase.storage
      .from('profile-avatars')
      .upload(path, file, { upsert: true, contentType: file.type, cacheControl: '3600' });
    if (uploadError) throw uploadError;

    const { data } = supabase.storage.from('profile-avatars').getPublicUrl(path);
    const avatarUrl = `${data.publicUrl}?t=${Date.now()}`;
    const { error: updateError } = await supabase.auth.updateUser({
      data: { avatar_url: avatarUrl }
    });
    if (updateError) throw updateError;

    setAuthUser((current) => current ? {
      ...current,
      user_metadata: { ...current.user_metadata, avatar_url: avatarUrl }
    } : current);
    setError(null);
    return avatarUrl;
  }, [authUser]);

  const removeAvatar = useCallback(async () => {
    if (!authUser) throw new Error('You must be signed in to update your profile photo.');
    const { error: removeError } = await supabase.storage
      .from('profile-avatars')
      .remove([
        `${authUser.id}/profile.jpg`,
        `${authUser.id}/profile.png`,
        `${authUser.id}/profile.webp`,
        `${authUser.id}/profile.gif`
      ]);
    if (removeError) throw removeError;

    const { error: updateError } = await supabase.auth.updateUser({
      data: { avatar_url: null }
    });
    if (updateError) throw updateError;

    setAuthUser((current) => current ? {
      ...current,
      user_metadata: { ...current.user_metadata, avatar_url: null }
    } : current);
    setError(null);
  }, [authUser]);

  const logout = useCallback(async () => {
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) {
      setError(authErrorMessage(signOutError));
      throw signOutError;
    }
  }, []);

  const account = useMemo<SystemUser | null>(() => {
    if (!authUser) return null;
    const employee = employees.find((candidate) => candidate.userId === authUser.id);
    const fullName = employee?.fullName ?? authUser.user_metadata.full_name ?? authUser.email ?? 'WorkSync user';
    const [firstName = fullName, ...lastParts] = String(fullName).split(' ');
    const role = authUser.app_metadata.role === 'admin' ? 'admin' : 'employee';
    return {
      id: authUser.id,
      firstName,
      lastName: lastParts.join(' '),
      email: authUser.email ?? '',
      role,
      status: 'active',
      createdAt: authUser.created_at.slice(0, 10),
      lastActivity: authUser.last_sign_in_at ?? null,
      avatarUrl: typeof authUser.user_metadata.avatar_url === 'string' ? authUser.user_metadata.avatar_url : undefined
    };
  }, [authUser, employees]);

  const user = useMemo<User | null>(() => {
    if (!authUser || !account) return null;
    const employee = employees.find((candidate) => candidate.userId === authUser.id);
    return {
      id: authUser.id,
      name: employee?.fullName ?? `${account.firstName} ${account.lastName}`.trim(),
      email: account.email,
      role: account.role,
      title: employee?.jobTitle ?? (account.role === 'admin' ? 'Administrator' : 'Employee'),
      avatarUrl: account.avatarUrl
    };
  }, [account, authUser, employees]);

  const value = useMemo(() => ({
    user,
    account,
    isAuthenticated: Boolean(authUser),
    loading,
    error,
    login,
    verifyEmployeeInvitation,
    registerEmployee,
    resendSignupConfirmation,
    sendPasswordReset,
    updatePassword,
    updateAvatar,
    removeAvatar,
    logout
  }), [account, authUser, error, loading, login, logout, registerEmployee, removeAvatar, resendSignupConfirmation, sendPasswordReset, updateAvatar, updatePassword, user, verifyEmployeeInvitation]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
