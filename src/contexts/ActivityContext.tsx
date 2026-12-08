import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ActivityLog, ActivityModule } from '../types/notifications';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthContext';

type ActivityLogInput = Omit<ActivityLog, 'id' | 'timestamp' | 'actorId' | 'actorName' | 'actorRole'> &
  Partial<Pick<ActivityLog, 'actorId' | 'actorName' | 'actorRole'>>;

interface ActivityLogRow {
  id: string;
  actor_id: string;
  actor_name: string;
  actor_role: 'admin' | 'employee';
  action: string;
  module: string;
  description: string;
  related_record: string | null;
  metadata: Record<string, string> | null;
  created_at: string;
}

interface ActivityContextValue {
  logs: ActivityLog[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  record: (input: ActivityLogInput) => Promise<void>;
}

const ActivityContext = createContext<ActivityContextValue | null>(null);

function mapActivity(row: ActivityLogRow): ActivityLog {
  return {
    id: row.id,
    actorId: row.actor_id,
    actorName: row.actor_name,
    actorRole: row.actor_role,
    action: row.action,
    module: activityModule(row.module),
    description: row.description,
    relatedRecord: row.related_record ?? undefined,
    timestamp: row.created_at,
    metadata: row.metadata ?? undefined
  };
}

export function ActivityProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      if (!sessionData.session) {
        setLogs([]);
        return;
      }
      const { data, error: queryError } = await supabase.from('activity_logs')
        .select('*').order('created_at', { ascending: false });
      if (queryError) throw queryError;
      if (request === requestId.current) setLogs(((data ?? []) as ActivityLogRow[]).map(mapActivity));
    } catch (failure) {
      if (request === requestId.current) {
        setError(failure instanceof Error ? failure.message : 'Unable to load activity logs from Supabase.');
        setLogs([]);
      }
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => {
      if (timer !== undefined) window.clearTimeout(timer);
      timer = window.setTimeout(() => { if (active) void refresh(); }, 0);
    });
    const onFocus = () => { if (active) void refresh(); };
    window.addEventListener('focus', onFocus);
    void refresh();
    return () => {
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
      window.removeEventListener('focus', onFocus);
      subscription.unsubscribe();
    };
  }, [refresh]);

  const record = useCallback(async (input: ActivityLogInput) => {
    if (!user) {
      setError('You must be signed in to record activity.');
      return;
    }
    const row = {
      id: `LOG-${crypto.randomUUID()}`,
      actor_id: user.id,
      actor_name: input.actorName ?? user.name,
      actor_role: user.role,
      action: input.action,
      module: activityModule(input.module),
      description: input.description,
      related_record: input.relatedRecord ?? null,
      metadata: input.metadata ?? null,
      created_at: new Date().toISOString()
    };
    const { data, error: insertError } = await supabase.from('activity_logs').insert(row).select('*').single();
    if (insertError) {
      setError(insertError.message);
      return;
    }
    setLogs((current) => [mapActivity(data as ActivityLogRow), ...current]);
    setError(null);
  }, [user]);

  const value = useMemo(() => ({ logs, loading, error, refresh, record }), [logs, loading, error, refresh, record]);
  return <ActivityContext.Provider value={value}>{children}</ActivityContext.Provider>;
}

export function useActivity() {
  const context = useContext(ActivityContext);
  if (!context) throw new Error('useActivity must be used inside ActivityProvider');
  return context;
}

export function activityModule(value: string): ActivityModule {
  return (['Tasks', 'Projects', 'Users', 'Employees', 'Positions', 'Attendance', 'Reports'] as const).includes(value as ActivityModule) ? value as ActivityModule : 'Tasks';
}
