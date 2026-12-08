import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { AccountStatus, SystemUser } from '../types/users';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthContext';

interface UsersContextValue {
  users: SystemUser[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  setEmployeeStatus: (id: string, status: AccountStatus) => Promise<void>;
}

interface UserDirectoryResponse {
  users: SystemUser[];
}

const UsersContext = createContext<UsersContextValue | null>(null);

export function UsersProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [users, setUsers] = useState<SystemUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    if (!user) {
      setUsers([]);
      setLoading(false);
      return;
    }

    if (user.role !== 'admin') {
      setUsers([]);
      setLoading(false);
      return;
    }

    try {
      const { data, error: requestError } = await supabase.functions.invoke<UserDirectoryResponse>(
        'admin-user-directory',
        { body: { action: 'list' } }
      );
      if (requestError) throw requestError;
      if (!data || !Array.isArray(data.users)) throw new Error('The user directory response was invalid.');
      setUsers(data.users);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to load user accounts from Supabase.');
      setUsers([]);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void refresh();
    const onFocus = () => { void refresh(); };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refresh]);

  const setEmployeeStatus = useCallback(async (id: string, status: AccountStatus) => {
    if (user?.role !== 'admin') throw new Error('Administrator access required.');
    const { error: updateError } = await supabase.functions.invoke('admin-user-directory', {
      body: { action: 'set-status', userId: id, status }
    });
    if (updateError) {
      setError(updateError.message);
      throw updateError;
    }
    await refresh();
  }, [refresh, user]);

  const value = useMemo(() => ({ users, loading, error, refresh, setEmployeeStatus }),
    [users, loading, error, refresh, setEmployeeStatus]);
  return <UsersContext.Provider value={value}>{children}</UsersContext.Provider>;
}

export function useUsers(): UsersContextValue {
  const context = useContext(UsersContext);
  if (!context) throw new Error('useUsers must be used inside UsersProvider');
  return context;
}
