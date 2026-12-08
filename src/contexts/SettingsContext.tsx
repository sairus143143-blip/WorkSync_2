import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { defaultSettings, parseSettings, setActiveSettings } from '../data/settings';
import type { WorkSyncSettings } from '../types/settings';
import { supabase } from '../lib/supabase';

interface SettingsContextValue {
  settings: WorkSyncSettings;
  loading: boolean;
  error: string | null;
  saveSettings: (next: WorkSyncSettings) => Promise<void>;
  resetSettings: () => Promise<void>;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState(defaultSettings);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      if (!sessionData.session) {
        setSettings(defaultSettings);
        setActiveSettings(defaultSettings);
        return;
      }
      const { data, error: queryError } = await supabase.from('work_sync_settings')
        .select('settings').eq('id', 'global').maybeSingle();
      if (queryError) throw queryError;
      const next = data ? parseSettings(JSON.stringify(data.settings)) : defaultSettings;
      setSettings(next);
      setActiveSettings(next);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to load settings from Supabase.');
    } finally {
      setLoading(false);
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
    void refresh();
    return () => {
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
      subscription.unsubscribe();
    };
  }, [refresh]);

  const saveSettings = useCallback(async (next: WorkSyncSettings) => {
    const { error: saveError } = await supabase.from('work_sync_settings').upsert({
      id: 'global',
      settings: next,
      updated_at: new Date().toISOString()
    });
    if (saveError) {
      setError(saveError.message);
      throw saveError;
    }
    setSettings(next);
    setActiveSettings(next);
    setError(null);
  }, []);

  const resetSettings = useCallback(async () => {
    await saveSettings(defaultSettings);
  }, [saveSettings]);

  const value = useMemo(() => ({ settings, loading, error, saveSettings, resetSettings }),
    [settings, loading, error, saveSettings, resetSettings]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const context = useContext(SettingsContext);
  if (!context) throw new Error('useSettings must be used inside SettingsProvider');
  return context;
}
