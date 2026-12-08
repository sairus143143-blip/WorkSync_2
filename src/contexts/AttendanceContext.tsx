import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { workSchedule } from '../data/attendanceSchedule';
import type { AttendanceFormValues, AttendanceRecord, AttendanceStatus, WorkSchedule } from '../types/attendance';
import { NO_TIME_STATUSES } from '../utils/attendance';
import { supabase } from '../lib/supabase';
import { useActivity } from './ActivityContext';
import { useAuth } from './AuthContext';

interface AttendanceContextValue {
  schedule: WorkSchedule;
  records: AttendanceRecord[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  saveRecord: (values: AttendanceFormValues, editingId?: string) => Promise<AttendanceRecord>;
}

interface AttendanceDbRow {
  id: string;
  employee_id: string;
  date: string;
  check_in: string | null;
  check_out: string | null;
  status: AttendanceStatus;
  notes: string;
}

const AttendanceContext = createContext<AttendanceContextValue | null>(null);

function mapRecord(row: AttendanceDbRow): AttendanceRecord {
  return {
    id: row.id,
    employeeId: row.employee_id,
    date: row.date,
    checkIn: row.check_in?.slice(0, 5) ?? null,
    checkOut: row.check_out?.slice(0, 5) ?? null,
    status: row.status,
    notes: row.notes
  };
}

function toFields(values: AttendanceFormValues) {
  const status = values.status as AttendanceStatus;
  const noTimes = NO_TIME_STATUSES.includes(status);
  return {
    employee_id: values.employeeId,
    date: values.date,
    status,
    check_in: noTimes ? null : values.checkIn || null,
    check_out: noTimes ? null : values.checkOut || null,
    notes: values.notes.trim()
  };
}

export function AttendanceProvider({ children }: { children: React.ReactNode }) {
  const { record } = useActivity();
  const { user } = useAuth();
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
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
        setRecords([]);
        return;
      }
      const { data, error: queryError } = await supabase.from('attendance_records').select('*').order('date', { ascending: false });
      if (queryError) throw queryError;
      if (request === requestId.current) setRecords(((data ?? []) as AttendanceDbRow[]).map(mapRecord));
    } catch (failure) {
      if (request === requestId.current) {
        setError(failure instanceof Error ? failure.message : 'Unable to load attendance from Supabase.');
        setRecords([]);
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

  const saveRecord = useCallback(async (values: AttendanceFormValues, editingId?: string) => {
    const id = editingId ?? `ATT-${crypto.randomUUID()}`;
    const { data, error: saveError } = await supabase.from('attendance_records')
      .upsert({ id, ...toFields(values) }, { onConflict: 'employee_id,date' })
      .select('*').single();
    if (saveError) {
      setError(saveError.message);
      throw saveError;
    }
    const saved = mapRecord(data as AttendanceDbRow);
    setRecords((current) => editingId || current.some((record) => record.employeeId === saved.employeeId && record.date === saved.date)
      ? current.map((record) => record.employeeId === saved.employeeId && record.date === saved.date ? saved : record)
      : [...current, saved]);
    setError(null);
    if (user) {
      await record({
        action: editingId ? 'attendance updated' : 'attendance recorded',
        module: 'Attendance',
        description: `${saved.status.replace(/_/g, ' ')} attendance for ${saved.employeeId} on ${saved.date}.`,
        relatedRecord: `${saved.employeeId} · ${saved.date}`
      });
    }
    return saved;
  }, [record, user]);

  const value = useMemo(() => ({ schedule: workSchedule, records, loading, error, refresh, saveRecord }),
    [records, loading, error, refresh, saveRecord]);
  return <AttendanceContext.Provider value={value}>{children}</AttendanceContext.Provider>;
}

export function useAttendance(): AttendanceContextValue {
  const context = useContext(AttendanceContext);
  if (!context) throw new Error('useAttendance must be used inside AttendanceProvider');
  return context;
}
