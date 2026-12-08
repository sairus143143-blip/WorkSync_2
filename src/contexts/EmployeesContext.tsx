import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import type { Employee } from '../types/employees';
import { supabase } from '../lib/supabase';

export interface EmployeeUpdate {
  fullName: string;
  jobTitle: string | null;
  team: string | null;
}

export interface EmployeeCreateInput extends EmployeeUpdate {
  employeeId: string;
  email: string | null;
}

interface EmployeesContextValue {
  employees: Employee[];
  pendingRegistrationIds: string[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  createEmployee: (values: EmployeeCreateInput) => Promise<Employee>;
  updateEmployee: (employeeId: string, values: EmployeeUpdate) => Promise<void>;
  issueInvitation: (employeeId: string) => Promise<string>;
  recoverRegistration: (employeeId: string) => Promise<void>;
}

const EmployeesContext = createContext<EmployeesContextValue | null>(null);

interface EmployeeRow {
  employee_id: string | number;
  full_name: string;
  job_title: string | null;
  team: string | null;
}

interface EmployeeAccountLink {
  employee_id: string;
  auth_user_id: string;
}

interface PendingRegistrationRow {
  employee_id: string;
}

function mapEmployee(row: EmployeeRow, userId: string | null = null): Employee {
  return {
    id: String(row.employee_id),
    userId,
    fullName: row.full_name,
    jobTitle: row.job_title,
    team: row.team
  };
}

export function EmployeesProvider({ children }: { children: React.ReactNode }) {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [pendingRegistrationIds, setPendingRegistrationIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);
  const isMounted = useRef(false);

  const loadForSession = useCallback(async (session: Session | null, currentRequestId: number) => {
    if (!session) {
      if (isMounted.current && requestId.current === currentRequestId) {
        setEmployees([]);
        setPendingRegistrationIds([]);
        setError(null);
        setLoading(false);
      }
      return;
    }

    try {
      const { data: rows, error: directoryError } = await supabase
        .from('employee_directory')
        .select('employee_id, full_name, job_title, team')
        .order('full_name');
      if (directoryError) throw directoryError;

      const { data: currentEmployeeId, error: linkError } = await supabase.rpc('current_employee_id');
      if (linkError) throw linkError;

      const isAdmin = session.user.app_metadata.role === 'admin';
      let linkedUserIds = new Map<string, string>();
      let nextPendingRegistrationIds: string[] = [];

      if (isAdmin) {
        const [
          { data: links, error: linksError },
          { data: pending, error: pendingError }
        ] = await Promise.all([
          supabase.rpc('admin_employee_account_links'),
          supabase.rpc('admin_pending_employee_registrations')
        ]);
        if (linksError) throw linksError;
        if (pendingError) throw pendingError;
        linkedUserIds = new Map((links as EmployeeAccountLink[]).map((link) => [link.employee_id, link.auth_user_id]));
        nextPendingRegistrationIds = (pending as PendingRegistrationRow[]).map((row) => row.employee_id);
      } else if (currentEmployeeId) {
        linkedUserIds.set(String(currentEmployeeId), session.user.id);
      }

      if (!isMounted.current || requestId.current !== currentRequestId) return;
      setEmployees((rows as EmployeeRow[]).map((row) =>
        mapEmployee(row, linkedUserIds.get(String(row.employee_id)) ?? null)
      ));
      setPendingRegistrationIds(nextPendingRegistrationIds);
      setError(null);
    } catch (failure) {
      if (!isMounted.current || requestId.current !== currentRequestId) return;
      setError(failure instanceof Error ? failure.message : 'Unable to load employee records from Supabase.');
      setEmployees([]);
      setPendingRegistrationIds([]);
    } finally {
      if (isMounted.current && requestId.current === currentRequestId) setLoading(false);
    }
  }, []);

  const refresh = useCallback(async () => {
    const currentRequestId = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const { data, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      await loadForSession(data.session, currentRequestId);
    } catch (failure) {
      if (!isMounted.current || requestId.current !== currentRequestId) return;
      setError(failure instanceof Error ? failure.message : 'Unable to restore the Supabase session.');
      setEmployees([]);
      setPendingRegistrationIds([]);
      setLoading(false);
    }
  }, [loadForSession]);

  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    isMounted.current = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      const currentRequestId = ++requestId.current;
      if (timer !== undefined) window.clearTimeout(timer);
      setLoading(true);
      setError(null);
      timer = window.setTimeout(() => {
        if (active) void loadForSession(session, currentRequestId);
      }, 0);
    });

    void refresh();
    return () => {
      active = false;
      isMounted.current = false;
      if (timer !== undefined) window.clearTimeout(timer);
      subscription.unsubscribe();
    };
  }, [loadForSession, refresh]);

  const updateEmployee = useCallback(async (employeeId: string, values: EmployeeUpdate) => {
    const { data, error: updateError } = await supabase
      .from('employees')
      .update({
        full_name: values.fullName.trim(),
        job_title: values.jobTitle?.trim() || null,
        team: values.team?.trim() || null
      })
      .eq('employee_id', employeeId)
      .select('employee_id, full_name, job_title, team')
      .single();
    if (updateError) throw updateError;
    setEmployees((current) => current.map((employee) =>
      employee.id === employeeId ? mapEmployee(data as EmployeeRow, employee.userId) : employee
    ));
  }, []);

  const createEmployee = useCallback(async (values: EmployeeCreateInput) => {
    const { data, error: createError } = await supabase.rpc('admin_create_employee', {
      p_employee_id: values.employeeId.trim(),
      p_full_name: values.fullName.trim(),
      p_email: values.email?.trim() || null,
      p_job_title: values.jobTitle?.trim() || null,
      p_team: values.team?.trim() || null
    });
    if (createError) throw createError;
    const row = Array.isArray(data) ? data[0] as EmployeeRow | undefined : undefined;
    if (!row) throw new Error('Supabase did not return the created employee record.');
    const created = mapEmployee(row);
    setEmployees((current) => [...current, created].sort((a, b) => a.fullName.localeCompare(b.fullName)));
    return created;
  }, []);

  const issueInvitation = useCallback(async (employeeId: string) => {
    const { data, error: invokeError } = await supabase.functions.invoke<{ invitationCode: string }>('issue-employee-invitation', {
      body: { employeeId }
    });
    if (invokeError) throw invokeError;
    if (!data?.invitationCode) throw new Error('The invitation code was not returned by the server.');
    return data.invitationCode;
  }, []);

  const recoverRegistration = useCallback(async (employeeId: string) => {
    const { error: invokeError } = await supabase.functions.invoke('recover-employee-registration', {
      body: { employeeId }
    });
    if (invokeError) throw invokeError;
    await refresh();
  }, [refresh]);

  const value = useMemo(() => ({
    employees,
    pendingRegistrationIds,
    loading,
    error,
    refresh,
    createEmployee,
    updateEmployee,
    issueInvitation,
    recoverRegistration
  }), [employees, pendingRegistrationIds, error, issueInvitation, loading, recoverRegistration, refresh, createEmployee, updateEmployee]);
  return <EmployeesContext.Provider value={value}>{children}</EmployeesContext.Provider>;
}

export function useEmployees(): EmployeesContextValue {
  const context = useContext(EmployeesContext);
  if (!context) throw new Error('useEmployees must be used inside EmployeesProvider');
  return context;
}
