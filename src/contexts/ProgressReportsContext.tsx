import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { TaskStatus } from '../types/tasks';
import type { ProgressReport, ProgressReportReviewEvent, ProgressReportVersion, ProgressReviewAction } from '../types/progressReports';
import { employeeFullName } from '../utils/employees';
import { getTaskReportPeriods, isPeriodElapsed } from '../utils/progressReports';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthContext';
import { useEmployees } from './EmployeesContext';
import { useTasks } from './TasksContext';
import { useNotifications } from './NotificationContext';

interface ProgressReportsContextValue {
  reports: ProgressReport[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  submitReport: (taskId: string, periodStart: string, summary: string) => Promise<string | null>;
  reviewReport: (reportId: string, action: ProgressReviewAction, feedback: string) => Promise<boolean>;
}

interface ReportRow {
  id: string;
  task_id: string;
  task_code: string;
  task_title: string;
  employee_id: string;
  employee_name: string;
  period_start: string;
  period_end: string;
  status: ProgressReport['status'];
}
interface VersionRow {
  id: string;
  report_id: string;
  summary: string;
  progress: number;
  task_status: TaskStatus;
  submitted_at: string;
}
interface ReviewRow {
  id: string;
  report_id: string;
  version_id: string;
  action: ProgressReviewAction;
  feedback: string;
  reviewer_user_id: string;
  reviewer_name: string;
  created_at: string;
}

interface ReportFailure {
  code?: unknown;
  message?: unknown;
  status?: unknown;
}

const ProgressReportsContext = createContext<ProgressReportsContextValue | null>(null);

function reportErrorMessage(failure: unknown, fallback: string): string {
  const error = failure && typeof failure === 'object' ? failure as ReportFailure : null;
  const message = typeof error?.message === 'string' ? error.message : failure instanceof Error ? failure.message : '';
  const code = typeof error?.code === 'string' ? error.code : '';
  const status = typeof error?.status === 'number' ? error.status : Number(error?.status);

  if (failure instanceof TypeError && /failed to fetch/i.test(message)) {
    return 'Unable to reach Supabase. Check your connection and try again.';
  }
  if (status === 401 || code === 'PGRST301' || code === 'invalid_jwt') {
    return 'Your Supabase session is no longer valid. Sign in again and retry.';
  }
  if (status === 403 || code === '42501') {
    return 'You do not have permission to access this weekly report.';
  }
  if (code === '42P01' || code === 'PGRST205') {
    return 'The weekly report database table is unavailable. Contact an administrator.';
  }
  if (code === '42703' || code === 'PGRST204') {
    return 'The weekly report database schema is out of date. Contact an administrator.';
  }
  if (code === '23505' || /already submitted|duplicate key/i.test(message)) {
    return 'This reporting period has already been submitted.';
  }
  return message || fallback;
}

function logReportFailure(operation: string, failure: unknown) {
  const error = failure && typeof failure === 'object' ? failure as ReportFailure : null;
  console.error(`[Weekly reports] ${operation} failed`, {
    code: error?.code,
    status: error?.status,
    message: error?.message ?? (failure instanceof Error ? failure.message : String(failure))
  });
}

function mapReports(reports: ReportRow[], versions: VersionRow[], reviews: ReviewRow[]): ProgressReport[] {
  return reports.map((report) => ({
    id: report.id,
    taskId: report.task_id,
    taskCode: report.task_code,
    taskTitle: report.task_title,
    employeeId: report.employee_id,
    employeeName: report.employee_name,
    periodStart: report.period_start,
    periodEnd: report.period_end,
    status: report.status,
    versions: versions.filter((version) => version.report_id === report.id).map((version): ProgressReportVersion => ({
      id: version.id,
      summary: version.summary,
      progress: version.progress,
      taskStatus: version.task_status,
      submittedAt: version.submitted_at
    })),
    reviewEvents: reviews.filter((review) => review.report_id === report.id).map((review): ProgressReportReviewEvent => ({
      id: review.id,
      versionId: review.version_id,
      action: review.action,
      feedback: review.feedback,
      reviewerUserId: review.reviewer_user_id,
      reviewerName: review.reviewer_name,
      createdAt: review.created_at
    }))
  }));
}

export function ProgressReportsProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { employees } = useEmployees();
  const { tasks } = useTasks();
  const { addNotification } = useNotifications();
  const [reports, setReports] = useState<ProgressReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);
  const refreshInFlight = useRef<Promise<void> | null>(null);

  const refresh = useCallback(async () => {
    if (refreshInFlight.current) return refreshInFlight.current;
    const request = ++requestId.current;
    setLoading(true);
    setError(null);
    const pending = (async () => {
      try {
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        if (!sessionData.session) {
          setReports([]);
          return;
        }
        const [reportResult, versionResult, reviewResult] = await Promise.all([
          supabase.from('weekly_reports').select('*').order('period_start', { ascending: false }),
          supabase.from('weekly_report_versions').select('*').order('submitted_at'),
          supabase.from('weekly_report_reviews').select('*').order('created_at')
        ]);
        if (reportResult.error) throw reportResult.error;
        if (versionResult.error) throw versionResult.error;
        if (reviewResult.error) throw reviewResult.error;
        if (request === requestId.current) {
          setReports(mapReports(
            (reportResult.data ?? []) as ReportRow[],
            (versionResult.data ?? []) as VersionRow[],
            (reviewResult.data ?? []) as ReviewRow[]
          ));
        }
      } catch (failure) {
        if (request === requestId.current) {
          logReportFailure('Synchronization', failure);
          setError(reportErrorMessage(failure, 'Unable to load weekly reports from Supabase.'));
        }
      } finally {
        if (request === requestId.current) setLoading(false);
      }
    })();
    refreshInFlight.current = pending;
    void pending.then(
      () => { if (refreshInFlight.current === pending) refreshInFlight.current = null; },
      () => { if (refreshInFlight.current === pending) refreshInFlight.current = null; }
    );
    return pending;
  }, []);

  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'INITIAL_SESSION') return;
      requestId.current += 1;
      refreshInFlight.current = null;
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

  const submitReport = useCallback(async (taskId: string, periodStart: string, summary: string): Promise<string | null> => {
    if (user?.role !== 'employee' || summary.trim().length < 10) return null;
    const employee = employees.find((item) => item.userId === user.id);
    const task = tasks.find((item) => item.id === taskId);
    if (!employee || !task || task.assignedEmployeeId !== employee.id) return null;
    const period = getTaskReportPeriods(task).find((item) => item.startDate === periodStart);
    if (!period || !isPeriodElapsed(period)) return null;

    setError(null);
    const { data: reportId, error: submitError } = await supabase.rpc('submit_weekly_report', {
      p_task_id: task.id,
      p_period_start: period.startDate,
      p_period_end: period.endDate,
      p_summary: summary.trim()
    });
    if (submitError) {
      logReportFailure('Submission', submitError);
      const message = reportErrorMessage(submitError, 'Unable to submit the report to Supabase.');
      setError(message);
      throw new Error(message);
    }
    await refresh();
    await addNotification({
      title: 'Weekly report submitted',
      message: `${employeeFullName(employee)} submitted ${task.taskCode} for ${period.startDate}.`,
      type: 'system',
      recipientId: 'admin',
      relatedEntityId: String(reportId),
      destination: '/weekly-reports'
    });
    return String(reportId);
  }, [addNotification, employees, refresh, tasks, user]);

  const reviewReport = useCallback(async (reportId: string, action: ProgressReviewAction, feedback: string): Promise<boolean> => {
    if (user?.role !== 'admin') return false;
    const report = reports.find((item) => item.id === reportId);
    if (!report || report.status === 'reviewed' || action === 'revision_requested' && !feedback.trim()) return false;

    setError(null);
    const { error: reviewError } = await supabase.rpc('review_weekly_report', {
      p_report_id: reportId,
      p_action: action,
      p_feedback: feedback.trim()
    });
    if (reviewError) {
      logReportFailure('Review', reviewError);
      const message = reportErrorMessage(reviewError, 'Unable to save the report review to Supabase.');
      setError(message);
      throw new Error(message);
    }
    await refresh();
    const employee = employees.find((item) => item.id === report.employeeId);
    if (employee?.userId) {
      await addNotification({
        title: action === 'reviewed' ? 'Weekly report reviewed' : 'Revision requested',
        message: `Your report for ${report.taskCode} (${report.periodStart}) was ${action === 'reviewed' ? 'reviewed' : 'returned for revision'}.${feedback.trim() ? ` ${feedback.trim()}` : ''}`,
        type: 'system',
        recipientId: employee.userId,
        relatedEntityId: report.id,
        destination: '/my-reports'
      });
    }
    return true;
  }, [addNotification, employees, refresh, reports, user]);

  const value = useMemo(() => ({ reports, loading, error, refresh, submitReport, reviewReport }),
    [reports, loading, error, refresh, submitReport, reviewReport]);
  return <ProgressReportsContext.Provider value={value}>{children}</ProgressReportsContext.Provider>;
}

export function useProgressReports(): ProgressReportsContextValue {
  const context = useContext(ProgressReportsContext);
  if (!context) throw new Error('useProgressReports must be used inside ProgressReportsProvider');
  return context;
}
