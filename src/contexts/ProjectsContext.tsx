import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Project, ProjectActivity, ProjectActivityAction, ProjectFormValues, ProjectMember, ProjectStatus } from '../types/projects';
import { employeeFullName } from '../utils/employees';
import { nextProjectId, projectNowIso, projectStatusLabels } from '../utils/projects';
import { useEmployees } from './EmployeesContext';
import { useAuth } from './AuthContext';
import { useActivity } from './ActivityContext';
import { supabase } from '../lib/supabase';

interface ProjectsContextValue {
  projects: Project[];
  members: ProjectMember[];
  activities: ProjectActivity[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  createProject: (values: ProjectFormValues) => Promise<Project>;
  updateProject: (id: string, values: ProjectFormValues) => Promise<void>;
  setProjectStatus: (id: string, status: ProjectStatus) => Promise<void>;
  addMembers: (projectId: string, employeeIds: string[]) => Promise<void>;
  removeMember: (memberId: string) => Promise<void>;
}

interface ProjectRow {
  id: string; name: string; code: string; description: string; start_date: string; deadline: string;
  status: ProjectStatus; progress: number; created_by: string; created_at: string; updated_at: string;
}
interface MemberRow { id: string; project_id: string; employee_id: string; assigned_at: string; status: 'active' | 'removed'; }
interface ActivityRow { id: string; project_id: string; action: ProjectActivityAction; description: string; performed_by: string; created_at: string; }

const ProjectsContext = createContext<ProjectsContextValue | null>(null);

function mapProject(row: ProjectRow): Project {
  return {
    id: row.id, name: row.name, code: row.code, description: row.description,
    startDate: row.start_date, deadline: row.deadline, status: row.status, progress: row.progress,
    createdBy: row.created_by, createdAt: row.created_at, updatedAt: row.updated_at
  };
}
function mapMember(row: MemberRow): ProjectMember {
  return { id: row.id, projectId: row.project_id, employeeId: row.employee_id, assignedAt: row.assigned_at, status: row.status };
}
function mapActivity(row: ActivityRow): ProjectActivity {
  return { id: row.id, projectId: row.project_id, action: row.action, description: row.description, performedBy: row.performed_by, createdAt: row.created_at };
}
function toFields(values: ProjectFormValues) {
  const status = values.status as ProjectStatus;
  return {
    name: values.name.trim(), code: values.code.trim().toUpperCase(), description: values.description.trim(),
    start_date: values.startDate, deadline: values.deadline, status,
    progress: status === 'completed' ? 100 : Number(values.progress)
  };
}

export function ProjectsProvider({ children }: { children: React.ReactNode }) {
  const { employees } = useEmployees();
  const { user } = useAuth();
  const { record } = useActivity();
  const [projects, setProjects] = useState<Project[]>([]);
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [activities, setActivities] = useState<ProjectActivity[]>([]);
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
        setProjects([]); setMembers([]); setActivities([]);
        return;
      }
      const [projectResult, memberResult, activityResult] = await Promise.all([
        supabase.from('projects').select('*').order('created_at', { ascending: false }),
        supabase.from('project_members').select('*'),
        supabase.from('project_activities').select('*').order('created_at', { ascending: false })
      ]);
      if (projectResult.error) throw projectResult.error;
      if (memberResult.error) throw memberResult.error;
      if (activityResult.error) throw activityResult.error;
      if (request === requestId.current) {
        setProjects(((projectResult.data ?? []) as ProjectRow[]).map(mapProject));
        setMembers(((memberResult.data ?? []) as MemberRow[]).map(mapMember));
        setActivities(((activityResult.data ?? []) as ActivityRow[]).map(mapActivity));
      }
    } catch (failure) {
      if (request === requestId.current) {
        setError(failure instanceof Error ? failure.message : 'Unable to load projects from Supabase.');
        setProjects([]); setMembers([]); setActivities([]);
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

  const saveActivities = useCallback(async (projectId: string, entries: Array<[ProjectActivityAction, string]>) => {
    if (!entries.length || !user) return;
    const records = entries.map(([action, description]) => ({
      id: `ACT-${crypto.randomUUID()}`, project_id: projectId, action, description,
      performed_by: user.id, created_at: projectNowIso()
    }));
    const { data, error: insertError } = await supabase.from('project_activities').insert(records).select('*');
    if (insertError) throw insertError;
    setActivities((current) => [...((data ?? []) as ActivityRow[]).map(mapActivity), ...current]);
    for (const [action, description] of entries) {
      await record({
        action: action.replace(/_/g, ' '),
        module: 'Projects',
        description,
        relatedRecord: projectId
      });
    }
  }, [record, user]);

  const createProject = useCallback(async (values: ProjectFormValues) => {
    if (user?.role !== 'admin') throw new Error('Only the administrator can create projects.');
    const now = new Date().toISOString();
    const row = { id: nextProjectId(projects), ...toFields(values), created_by: user.id, created_at: now, updated_at: now };
    const { data, error: insertError } = await supabase.from('projects').insert(row).select('*').single();
    if (insertError) { setError(insertError.message); throw insertError; }
    const created = mapProject(data as ProjectRow);
    await saveActivities(created.id, [['project_created', 'Admin created the project.']]);
    setProjects((current) => [created, ...current]);
    setError(null);
    return created;
  }, [projects, saveActivities, user]);

  const updateProject = useCallback(async (id: string, values: ProjectFormValues) => {
    if (user?.role !== 'admin') throw new Error('Only the administrator can update projects.');
    const existing = projects.find((project) => project.id === id);
    if (!existing) throw new Error('Project not found.');
    const fields = toFields(values);
    const { data, error: updateError } = await supabase.from('projects')
      .update({ ...fields, updated_at: new Date().toISOString() }).eq('id', id).select('*').single();
    if (updateError) { setError(updateError.message); throw updateError; }
    const entries: Array<[ProjectActivityAction, string]> = [];
    if (['name', 'code', 'description', 'startDate', 'deadline'].some((key) => existing[key as keyof Project] !== fields[key as keyof typeof fields])) {
      entries.push(['project_updated', 'Admin updated the project details.']);
    }
    if (existing.status !== fields.status) entries.push(['status_changed', `Admin changed status to ${projectStatusLabels[fields.status]}.`]);
    if (existing.progress !== fields.progress) entries.push(['progress_updated', `Admin updated project progress to ${fields.progress}%.`]);
    await saveActivities(id, entries);
    setProjects((current) => current.map((project) => project.id === id ? mapProject(data as ProjectRow) : project));
    setError(null);
  }, [projects, saveActivities, user]);

  const setProjectStatus = useCallback(async (id: string, status: ProjectStatus) => {
    if (user?.role !== 'admin') throw new Error('Only the administrator can change project status.');
    const existing = projects.find((project) => project.id === id);
    if (!existing || existing.status === status) return;
    const progress = status === 'completed' ? 100 : existing.progress;
    const { data, error: updateError } = await supabase.from('projects')
      .update({ status, progress, updated_at: new Date().toISOString() }).eq('id', id).select('*').single();
    if (updateError) { setError(updateError.message); throw updateError; }
    const entries: Array<[ProjectActivityAction, string]> = [['status_changed', `Admin changed status to ${projectStatusLabels[status]}.`]];
    if (progress !== existing.progress) entries.push(['progress_updated', `Admin updated project progress to ${progress}%.`]);
    await saveActivities(id, entries);
    setProjects((current) => current.map((project) => project.id === id ? mapProject(data as ProjectRow) : project));
    setError(null);
  }, [projects, saveActivities, user]);

  const addMembers = useCallback(async (projectId: string, employeeIds: string[]) => {
    if (user?.role !== 'admin') throw new Error('Only the administrator can manage project members.');
    const ids = employeeIds.filter((employeeId) => !members.some((item) => item.projectId === projectId && item.employeeId === employeeId && item.status === 'active'));
    if (!ids.length) return;
    const now = new Date().toISOString();
    const rows = ids.map((employeeId) => ({
      id: `PM-${crypto.randomUUID()}`, project_id: projectId, employee_id: employeeId, assigned_at: now, status: 'active'
    }));
    const { data, error: insertError } = await supabase.from('project_members')
      .upsert(rows, { onConflict: 'project_id,employee_id' }).select('*');
    if (insertError) { setError(insertError.message); throw insertError; }
    const activityNames = ids.length <= 2 ? ids.map(nameOf).join(' and ') : `${ids.length} employees`;
    await saveActivities(projectId, [['member_added', `Admin assigned ${activityNames}.`]]);
    setMembers((current) => {
      const updated = [...current];
      for (const row of (data ?? []) as MemberRow[]) {
        const index = updated.findIndex((member) => member.projectId === row.project_id && member.employeeId === row.employee_id);
        const member = mapMember(row);
        if (index >= 0) updated[index] = member; else updated.push(member);
      }
      return updated;
    });
    setProjects((current) => current.map((project) => project.id === projectId ? { ...project, updatedAt: now } : project));
  }, [members, nameOf, saveActivities, user]);

  const removeMember = useCallback(async (memberId: string) => {
    if (user?.role !== 'admin') throw new Error('Only the administrator can manage project members.');
    const member = members.find((item) => item.id === memberId);
    if (!member) return;
    const now = new Date().toISOString();
    const { data, error: updateError } = await supabase.from('project_members')
      .update({ status: 'removed' }).eq('id', memberId).select('*').single();
    if (updateError) { setError(updateError.message); throw updateError; }
    await saveActivities(member.projectId, [['member_removed', `Admin removed ${nameOf(member.employeeId)}.`]]);
    setMembers((current) => current.map((item) => item.id === memberId ? mapMember(data as MemberRow) : item));
    setProjects((current) => current.map((project) => project.id === member.projectId ? { ...project, updatedAt: now } : project));
  }, [members, nameOf, saveActivities, user]);

  const value = useMemo(() => ({
    projects, members, activities, loading, error, refresh,
    createProject, updateProject, setProjectStatus, addMembers, removeMember
  }), [projects, members, activities, loading, error, refresh, createProject, updateProject, setProjectStatus, addMembers, removeMember]);
  return <ProjectsContext.Provider value={value}>{children}</ProjectsContext.Provider>;
}

export function useProjects(): ProjectsContextValue {
  const context = useContext(ProjectsContext);
  if (!context) throw new Error('useProjects must be used inside ProjectsProvider');
  return context;
}
