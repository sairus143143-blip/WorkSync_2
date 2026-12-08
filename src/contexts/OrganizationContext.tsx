import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Position, PositionInput, RecordStatus } from '../types/organization';
import { newPositionId } from '../utils/organization';
import { supabase } from '../lib/supabase';
import { useActivity } from './ActivityContext';
import { useAuth } from './AuthContext';

interface OrganizationContextValue {
  positions: Position[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  createPosition: (input: PositionInput) => Promise<Position>;
  updatePosition: (id: string, input: PositionInput) => Promise<void>;
  setPositionStatus: (id: string, status: RecordStatus) => Promise<void>;
}

const OrganizationContext = createContext<OrganizationContextValue | null>(null);

function positionFields(input: PositionInput) {
  return {
    name: input.name.trim(),
    code: input.code.trim().toUpperCase(),
    description: input.description.trim(),
    status: (input.status || 'active') as RecordStatus
  };
}

export function OrganizationProvider({ children }: { children: React.ReactNode }) {
  const { record } = useActivity();
  const { user } = useAuth();
  const [positions, setPositions] = useState<Position[]>([]);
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
        setPositions([]);
        return;
      }
      const { data, error: queryError } = await supabase.from('positions').select('*').order('name');
      if (queryError) throw queryError;
      if (request === requestId.current) setPositions((data ?? []) as Position[]);
    } catch (failure) {
      if (request === requestId.current) {
        setError(failure instanceof Error ? failure.message : 'Unable to load positions from Supabase.');
        setPositions([]);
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
    void refresh();
    return () => {
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
      subscription.unsubscribe();
    };
  }, [refresh]);

  const createPosition = useCallback(async (input: PositionInput) => {
    const fields = positionFields(input);
    const row = { id: newPositionId(positions, fields.code), ...fields };
    const { data, error: insertError } = await supabase.from('positions').insert(row).select('*').single();
    if (insertError) {
      setError(insertError.message);
      throw insertError;
    }
    const created = data as Position;
    setPositions((current) => [...current, created]);
    if (user) await record({ action: 'position created', module: 'Positions', description: `Created position ${created.name}.`, relatedRecord: created.code });
    setError(null);
    return created;
  }, [positions, record, user]);

  const updatePosition = useCallback(async (id: string, input: PositionInput) => {
    const { data, error: updateError } = await supabase.from('positions')
      .update(positionFields(input)).eq('id', id).select('*').single();
    if (updateError) {
      setError(updateError.message);
      throw updateError;
    }
    setPositions((current) => current.map((position) => position.id === id ? data as Position : position));
    if (user) await record({ action: 'position updated', module: 'Positions', description: `Updated position ${data.name}.`, relatedRecord: data.code });
    setError(null);
  }, [record, user]);

  const setPositionStatus = useCallback(async (id: string, status: RecordStatus) => {
    const { data, error: updateError } = await supabase.from('positions')
      .update({ status }).eq('id', id).select('*').single();
    if (updateError) {
      setError(updateError.message);
      throw updateError;
    }
    setPositions((current) => current.map((position) => position.id === id ? data as Position : position));
    if (user) await record({ action: 'position status changed', module: 'Positions', description: `Changed position status to ${status}.`, relatedRecord: data.code });
    setError(null);
  }, [record, user]);

  const value = useMemo(() => ({
    positions, loading, error, refresh, createPosition, updatePosition, setPositionStatus
  }), [positions, loading, error, refresh, createPosition, updatePosition, setPositionStatus]);

  return <OrganizationContext.Provider value={value}>{children}</OrganizationContext.Provider>;
}

export function useOrganization(): OrganizationContextValue {
  const context = useContext(OrganizationContext);
  if (!context) throw new Error('useOrganization must be used inside OrganizationProvider');
  return context;
}
