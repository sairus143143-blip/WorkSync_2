import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { AppNotification, NotificationType } from '../types/notifications';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthContext';
import { useSettings } from './SettingsContext';

interface NotificationContextValue {
  notifications: AppNotification[];
  allRecords: AppNotification[];
  unreadCount: number;
  totalCount: number;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  markRead: (id: string) => Promise<void>;
  toggleRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  dismiss: (id: string) => Promise<void>;
  addNotification: (notification: Omit<AppNotification, 'id' | 'createdAt' | 'read'> & { id?: string }) => Promise<void>;
  importNotifications: (notifications: AppNotification[]) => Promise<void>;
}

interface NotificationRow {
  id: string;
  title: string;
  message: string;
  created_at: string;
  type: NotificationType;
  recipient_id: string;
  read: boolean;
  related_entity_id: string | null;
  destination: string | null;
  dismissed: boolean;
}

const NotificationContext = createContext<NotificationContextValue | null>(null);

function mapNotification(row: NotificationRow): AppNotification {
  return {
    id: row.id,
    title: row.title,
    message: row.message,
    createdAt: row.created_at,
    type: row.type,
    recipientId: row.recipient_id,
    read: row.read,
    relatedEntityId: row.related_entity_id ?? undefined,
    destination: row.destination ?? undefined,
    dismissed: row.dismissed
  };
}

export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);
  const { user } = useAuth();
  const { settings } = useSettings();

  const refresh = useCallback(async () => {
    const request = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      if (!sessionData.session) {
        setItems([]);
        return;
      }
      const { data, error: queryError } = await supabase
        .from('notifications')
        .select('*')
        .order('created_at', { ascending: false });
      if (queryError) throw queryError;
      if (request === requestId.current) setItems(((data ?? []) as NotificationRow[]).map(mapNotification));
    } catch (failure) {
      if (request === requestId.current) {
        setError(failure instanceof Error ? failure.message : 'Unable to load notifications from Supabase.');
        setItems([]);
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
      timer = window.setTimeout(() => {
        if (active) void refresh();
      }, 0);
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

  const updateNotification = useCallback(async (id: string, updates: Partial<Pick<AppNotification, 'read' | 'dismissed'>>) => {
    const fields = {
      ...(updates.read === undefined ? {} : { read: updates.read }),
      ...(updates.dismissed === undefined ? {} : { dismissed: updates.dismissed })
    };
    const { data, error: updateError } = await supabase.from('notifications')
      .update(fields).eq('id', id).select('*').maybeSingle();
    if (updateError) {
      setError(updateError.message);
      return;
    }
    if (data) {
      const updated = mapNotification(data as NotificationRow);
      setItems((current) => current.map((item) => item.id === id ? updated : item));
      setError(null);
    }
  }, []);

  const markRead = useCallback((id: string) => updateNotification(id, { read: true }), [updateNotification]);
  const toggleRead = useCallback((id: string) => {
    const item = items.find((notification) => notification.id === id);
    return item ? updateNotification(id, { read: !item.read }) : Promise.resolve();
  }, [items, updateNotification]);
  const markAllRead = useCallback(async () => {
    const unreadIds = visibleItems(items, user, settings.notifications).filter((item) => !item.read).map((item) => item.id);
    if (!unreadIds.length) return;
    const { data, error: updateError } = await supabase.from('notifications')
      .update({ read: true }).in('id', unreadIds).select('*');
    if (updateError) {
      setError(updateError.message);
      return;
    }
    const updated = ((data ?? []) as NotificationRow[]).map(mapNotification);
    setItems((current) => current.map((item) => updated.find((row) => row.id === item.id) ?? item));
    setError(null);
  }, [items, user, settings.notifications]);
  const dismiss = useCallback((id: string) => updateNotification(id, { dismissed: true }), [updateNotification]);

  const addNotification = useCallback(async (input: Omit<AppNotification, 'id' | 'createdAt' | 'read'> & { id?: string }) => {
    if (!settings.notifications[input.type]) return;
    const row = {
      id: input.id ?? crypto.randomUUID(),
      title: input.title,
      message: input.message,
      type: input.type,
      recipient_id: input.recipientId,
      read: false,
      related_entity_id: input.relatedEntityId ?? null,
      destination: input.destination ?? null,
      dismissed: input.dismissed ?? false
    };
    const { data, error: insertError } = await supabase.from('notifications').insert(row).select('*').single();
    if (insertError) {
      setError(insertError.message);
      return;
    }
    setItems((current) => [mapNotification(data as NotificationRow), ...current]);
    setError(null);
  }, [settings.notifications]);

  const importNotifications = useCallback(async (notifications: AppNotification[]) => {
    if (!notifications.length) return;
    const rows = notifications.map((item) => ({
      id: item.id,
      title: item.title,
      message: item.message,
      created_at: item.createdAt,
      type: item.type,
      recipient_id: item.recipientId,
      read: item.read,
      related_entity_id: item.relatedEntityId ?? null,
      destination: item.destination ?? null,
      dismissed: item.dismissed ?? false
    }));
    const { error: importError } = await supabase.from('notifications').upsert(rows);
    if (importError) {
      setError(importError.message);
      throw importError;
    }
    await refresh();
  }, [refresh]);

  const visible = useMemo(() => visibleItems(items, user, settings.notifications), [items, user, settings.notifications]);
  const value = useMemo(() => ({
    notifications: visible,
    allRecords: items,
    unreadCount: visible.filter((item) => !item.read).length,
    totalCount: visible.length,
    loading,
    error,
    refresh,
    markRead,
    toggleRead,
    markAllRead,
    dismiss,
    addNotification,
    importNotifications
  }), [visible, items, loading, error, refresh, markRead, toggleRead, markAllRead, dismiss, addNotification, importNotifications]);

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}

function visibleItems(items: AppNotification[], user: ReturnType<typeof useAuth>['user'], notifications: Record<NotificationType, boolean>) {
  return items.filter((item) =>
    !item.dismissed &&
    notifications[item.type] &&
    (user?.role === 'admin'
      ? item.recipientId === 'admin' || item.recipientId === user.id
      : item.recipientId === user?.id)
  );
}

export function useNotifications(): NotificationContextValue {
  const context = useContext(NotificationContext);
  if (!context) throw new Error('useNotifications must be used inside NotificationProvider');
  return context;
}

export const notificationTypeLabels: Record<NotificationType, string> = { attendance: 'Attendance', task: 'Task', project: 'Project', system: 'System' };
