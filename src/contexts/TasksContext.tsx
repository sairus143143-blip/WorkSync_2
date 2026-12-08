import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ProjectMember } from '../types/projects';
import type { Task, TaskActivity, TaskActivityType, TaskFormValues, TaskPriority, TaskStatus } from '../types/tasks';
import { employeeFullName } from '../utils/employees';
import { normalizeTaskProgress, nextTaskId, taskPriorityLabels, taskStatusLabels } from '../utils/tasks';
import { useEmployees } from './EmployeesContext';
import { useProjects } from './ProjectsContext';
import { useActivity } from './ActivityContext';
import { useNotifications } from './NotificationContext';
import { useAuth } from './AuthContext';
import { supabase } from '../lib/supabase';

interface TasksContextValue {
  tasks: Task[];
  activities: TaskActivity[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  createTask: (values: TaskFormValues) => Promise<Task>;
  updateTask: (id: string, values: TaskFormValues) => Promise<void>;
  setTaskStatus: (id: string, status: TaskStatus) => Promise<void>;
  setTaskProgress: (id: string, progress: number) => Promise<void>;
  updateAssignedTask: (id: string, status: TaskStatus, progress: number) => Promise<boolean>;
  reassignTask: (id: string, employeeId: string) => Promise<void>;
}

interface TaskRow {
  id: string; task_code: string; project_id: string; title: string; description: string;
  assigned_employee_id: string; created_by_user_id: string; start_date: string; due_date: string;
  priority: TaskPriority; status: TaskStatus; progress: number; created_at: string; completed_at: string | null;
}
interface TaskActivityRow {
  id: string; task_id: string; type: TaskActivityType; description: string; created_by_user_id: string; created_at: string;
}

const TasksContext = createContext<TasksContextValue | null>(null);

function mapTask(row: TaskRow): Task {
  return {
    id: row.id, taskCode: row.task_code, projectId: row.project_id, title: row.title, description: row.description,
    assignedEmployeeId: row.assigned_employee_id, createdByUserId: row.created_by_user_id,
    startDate: row.start_date, dueDate: row.due_date, priority: row.priority, status: row.status,
    progress: row.progress, createdAt: row.created_at, completedAt: row.completed_at
  };
}
function mapActivity(row: TaskActivityRow): TaskActivity {
  return { id: row.id, taskId: row.task_id, type: row.type, description: row.description, createdByUserId: row.created_by_user_id, createdAt: row.created_at };
}
function toFields(values: TaskFormValues) {
  const normalized = normalizeTaskProgress(values.status as TaskStatus, Number(values.progress) || 0);
  return {
    task_code: values.taskCode.trim().toUpperCase(), project_id: values.projectId, title: values.title.trim(),
    description: values.description.trim(), assigned_employee_id: values.assignedEmployeeId,
    priority: values.priority as TaskPriority, status: normalized.status,
    start_date: values.startDate, due_date: values.dueDate, progress: normalized.progress
  };
}

export function TasksProvider({ children }: { children: React.ReactNode }) {
  const { employees } = useEmployees();
  const { record } = useActivity();
  const { addNotification } = useNotifications();
  const { user } = useAuth();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [activities, setActivities] = useState<TaskActivity[]>([]);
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
        setTasks([]); setActivities([]);
        return;
      }
      const [taskResult, activityResult] = await Promise.all([
        supabase.from('tasks').select('*').order('created_at', { ascending: false }),
        supabase.from('task_activities').select('*').order('created_at', { ascending: false })
      ]);
      if (taskResult.error) throw taskResult.error;
      if (activityResult.error) throw activityResult.error;
      if (request === requestId.current) {
        setTasks(((taskResult.data ?? []) as TaskRow[]).map(mapTask));
        setActivities(((activityResult.data ?? []) as TaskActivityRow[]).map(mapActivity));
      }
    } catch (failure) {
      if (request === requestId.current) {
        setError(failure instanceof Error ? failure.message : 'Unable to load tasks from Supabase.');
        setTasks([]); setActivities([]);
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
    void refresh();
    return () => {
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
      subscription.unsubscribe();
    };
  }, [refresh]);

  const nameOf = useCallback((employeeId: string) => {
    const employee = employees.find((item) => item.id === employeeId);
    return employee ? employeeFullName(employee) : 'an employee';
  }, [employees]);

  const log = useCallback(async (taskId: string, type: TaskActivityType, description: string) => {
    if (!user) throw new Error('You must be signed in to record task activity.');
    const row = {
      id: `TA-${crypto.randomUUID()}`, task_id: taskId, type, description,
      created_by_user_id: user.id, created_at: new Date().toISOString()
    };
    const { data, error: insertError } = await supabase.from('task_activities').insert(row).select('*').single();
    if (insertError) throw insertError;
    setActivities((current) => [mapActivity(data as TaskActivityRow), ...current]);
    await record({
      action: type.replace(/_/g, ' '),
      module: 'Tasks',
      description,
      relatedRecord: taskId
    });
  }, [record, user]);

  const createTask = useCallback(async (values: TaskFormValues) => {
    if (user?.role !== 'admin') throw new Error('Only the system administrator can create tasks.');
    const now = new Date().toISOString();
    const row = {
      id: nextTaskId(tasks), ...toFields(values), created_by_user_id: user.id, created_at: now,
      completed_at: values.status === 'completed' ? now : null
    };
    const { data, error: insertError } = await supabase.from('tasks').insert(row).select('*').single();
    if (insertError) { setError(insertError.message); throw insertError; }
    const created = mapTask(data as TaskRow);
    await log(created.id, 'created', 'Task created.');
    await log(created.id, 'assigned', `Task assigned to ${nameOf(created.assignedEmployeeId)}.`);
    setTasks((current) => [created, ...current]);
    const recipient = employees.find((employee) => employee.id === created.assignedEmployeeId)?.userId;
    if (recipient) addNotification({ title: 'Task assigned', message: `${created.title} (${created.taskCode}) was assigned to you.`, type: 'task', recipientId: recipient, relatedEntityId: created.id, destination: '/my-tasks' });
    setError(null);
    return created;
  }, [tasks, employees, addNotification, log, nameOf, user]);

  const updateTask = useCallback(async (id: string, values: TaskFormValues) => {
    if (user?.role !== 'admin') throw new Error('Only the system administrator can update tasks.');
    const existing = tasks.find((task) => task.id === id);
    if (!existing) throw new Error('Task not found.');
    const fields = toFields(values);
    const completedAt = fields.status === 'completed' ? existing.completedAt ?? new Date().toISOString() : null;
    const { data, error: updateError } = await supabase.from('tasks')
      .update({ ...fields, completed_at: completedAt }).eq('id', id).select('*').single();
    if (updateError) { setError(updateError.message); throw updateError; }
    const updated = mapTask(data as TaskRow);
    const entries: Array<[TaskActivityType, string]> = [];
    if (existing.assignedEmployeeId !== fields.assigned_employee_id) entries.push(['reassigned', `Task reassigned to ${nameOf(fields.assigned_employee_id)}.`]);
    if (existing.status !== fields.status) entries.push(['status_changed', `Status changed to ${taskStatusLabels[fields.status]}.`]);
    if (existing.priority !== fields.priority) entries.push(['priority_changed', `Priority changed to ${taskPriorityLabels[fields.priority]}.`]);
    if (existing.progress !== fields.progress) entries.push(['progress_updated', `Progress updated to ${fields.progress}%.`]);
    if (existing.startDate !== fields.start_date || existing.dueDate !== fields.due_date) entries.push(['deadline_updated', 'Task dates updated.']);
    for (const [type, description] of entries) await log(id, type, description);
    setTasks((current) => current.map((task) => task.id === id ? updated : task));
    setError(null);
  }, [tasks, nameOf, log, user]);

  const setTaskStatus = useCallback(async (id: string, status: TaskStatus) => {
    if (user?.role !== 'admin') throw new Error('Only the system administrator can change task status.');
    const task = tasks.find((item) => item.id === id);
    if (!task || task.status === status) return;
    const normalized = normalizeTaskProgress(status, task.progress);
    const completedAt = status === 'completed' ? task.completedAt ?? new Date().toISOString() : null;
    const { data, error: updateError } = await supabase.from('tasks')
      .update({ ...normalized, completed_at: completedAt }).eq('id', id).select('*').single();
    if (updateError) { setError(updateError.message); throw updateError; }
    await log(id, 'status_changed', `Status changed to ${taskStatusLabels[normalized.status]}.`);
    if (task.progress !== normalized.progress) await log(id, 'progress_updated', `Progress updated to ${normalized.progress}%.`);
    setTasks((current) => current.map((item) => item.id === id ? mapTask(data as TaskRow) : item));
  }, [tasks, log, user]);

  const setTaskProgress = useCallback(async (id: string, progress: number) => {
    if (user?.role !== 'admin') throw new Error('Only the system administrator can update task progress.');
    const task = tasks.find((item) => item.id === id);
    if (!task) throw new Error('Task not found.');
    const normalized = normalizeTaskProgress(task.status, progress);
    const { data, error: updateError } = await supabase.from('tasks')
      .update({ ...normalized }).eq('id', id).select('*').single();
    if (updateError) { setError(updateError.message); throw updateError; }
    await log(id, 'progress_updated', `Progress updated to ${normalized.progress}%.`);
    setTasks((current) => current.map((item) => item.id === id ? mapTask(data as TaskRow) : item));
  }, [tasks, log, user]);

  const updateAssignedTask = useCallback(async (id: string, status: TaskStatus, progress: number) => {
    if (user?.role !== 'employee') return false;
    const employee = employees.find((item) => item.userId === user.id);
    const task = tasks.find((item) => item.id === id);
    if (!employee || !task || task.assignedEmployeeId !== employee.id || !Number.isFinite(progress) || progress < 0 || progress > 100) return false;
    const normalized = normalizeTaskProgress(status, progress);
    const completedAt = status === 'completed' ? task.completedAt ?? new Date().toISOString() : null;
    const { data, error: updateError } = await supabase.from('tasks')
      .update({ ...normalized, completed_at: completedAt }).eq('id', id).select('*').single();
    if (updateError) { setError(updateError.message); throw updateError; }
    if (task.status !== normalized.status) await log(id, 'status_changed', `Status changed to ${taskStatusLabels[normalized.status]}.`);
    if (task.progress !== normalized.progress) await log(id, 'progress_updated', `Progress updated to ${normalized.progress}%.`);
    setTasks((current) => current.map((item) => item.id === id ? mapTask(data as TaskRow) : item));
    return true;
  }, [employees, tasks, log, user]);

  const reassignTask = useCallback(async (id: string, employeeId: string) => {
    if (user?.role !== 'admin') throw new Error('Only the system administrator can reassign tasks.');
    const task = tasks.find((item) => item.id === id);
    if (!task || task.assignedEmployeeId === employeeId) return;
    const { data, error: updateError } = await supabase.from('tasks')
      .update({ assigned_employee_id: employeeId }).eq('id', id).select('*').single();
    if (updateError) { setError(updateError.message); throw updateError; }
    await log(id, 'reassigned', `Task reassigned to ${nameOf(employeeId)}.`);
    setTasks((current) => current.map((item) => item.id === id ? mapTask(data as TaskRow) : item));
    const recipient = employees.find((employee) => employee.id === employeeId)?.userId;
    if (recipient) addNotification({ title: 'Task assigned', message: `${task.title} (${task.taskCode}) was assigned to you.`, type: 'task', recipientId: recipient, relatedEntityId: id, destination: '/my-tasks' });
  }, [tasks, log, nameOf, employees, addNotification, user]);

  const value = useMemo(() => ({
    tasks, activities, loading, error, refresh,
    createTask, updateTask, setTaskStatus, setTaskProgress, updateAssignedTask, reassignTask
  }), [tasks, activities, loading, error, refresh, createTask, updateTask, setTaskStatus, setTaskProgress, updateAssignedTask, reassignTask]);
  return <TasksContext.Provider value={value}>{children}</TasksContext.Provider>;
}

export function useTasks(): TasksContextValue {
  const context = useContext(TasksContext);
  if (!context) throw new Error('useTasks must be used inside TasksProvider');
  return context;
}

export function useProjectMembers(): ProjectMember[] {
  return useProjects().members;
}
