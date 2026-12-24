import { supabase } from './supabase';

/**
 * Personal study to-do list.
 *
 * Primary storage is the `study_tasks` table (owner-scoped RLS). Until
 * `20261215190000_study_tasks.sql` is applied to the Supabase project, the
 * list degrades honestly to device-local storage (localStorage, keyed per
 * user id) so the feature still works on this browser. As soon as the table
 * exists, device-only tasks are uploaded automatically and local storage is
 * cleared.
 */

export const TASKS_MIGRATION = 'supabase/migrations/20261215190000_study_tasks.sql';

export type TaskPriority = 'low' | 'medium' | 'high';
export type TaskStorageMode = 'cloud' | 'device';

export interface StudyTask {
  id: string;
  title: string;
  notes: string | null;
  subject: string;
  priority: TaskPriority;
  dueDate: string | null;
  completed: boolean;
  createdAt: string;
  completedAt: string | null;
}

interface TaskRow {
  id: string;
  title: string;
  notes: string | null;
  subject: string;
  priority: string;
  due_date: string | null;
  completed: boolean;
  created_at: string;
  completed_at: string | null;
}

const TASK_COLUMNS = 'id, title, notes, subject, priority, due_date, completed, created_at, completed_at';
const LOCAL_PREFIX = 'exammind.study-tasks.v1:';

function mapTask(row: TaskRow): StudyTask {
  const priority: TaskPriority =
    row.priority === 'high' || row.priority === 'low' ? row.priority : 'medium';
  return {
    id: row.id,
    title: row.title,
    notes: row.notes,
    subject: row.subject || 'General',
    priority,
    dueDate: row.due_date,
    completed: row.completed,
    createdAt: row.created_at,
    completedAt: row.completed_at,
  };
}

function isMissingRelation(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    error.code === 'PGRST204' ||
    /schema cache|does not exist/i.test(error.message ?? '')
  );
}

function localKey(userId: string): string {
  return `${LOCAL_PREFIX}${userId}`;
}

function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `local-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function readLocal(userId: string): StudyTask[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(localKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
      .map((item): StudyTask => ({
        id: typeof item.id === 'string' ? item.id : newId(),
        title: typeof item.title === 'string' ? item.title : '',
        notes: typeof item.notes === 'string' ? item.notes : null,
        subject: typeof item.subject === 'string' && item.subject ? item.subject : 'General',
        priority:
          item.priority === 'high' || item.priority === 'low' ? item.priority : 'medium',
        dueDate: typeof item.dueDate === 'string' ? item.dueDate : null,
        completed: Boolean(item.completed),
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
        completedAt: typeof item.completedAt === 'string' ? item.completedAt : null,
      }))
      .filter((item) => item.title.length > 0);
  } catch {
    return [];
  }
}

function writeLocal(userId: string, tasks: StudyTask[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(localKey(userId), JSON.stringify(tasks));
  } catch {
    // Storage full or blocked: the caller still gets the in-memory task.
  }
}

function sortTasks(tasks: StudyTask[]): StudyTask[] {
  return [...tasks].sort((a, b) => {
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
    if (a.dueDate && !b.dueDate) return -1;
    if (!a.dueDate && b.dueDate) return 1;
    return a.createdAt < b.createdAt ? 1 : -1;
  });
}

/** Upload device-only tasks once the cloud table exists. */
async function syncLocalToCloud(userId: string): Promise<boolean> {
  const local = readLocal(userId);
  if (local.length === 0) return false;

  const { error } = await supabase.from('study_tasks').insert(
    local.map((task) => ({
      id: task.id,
      user_id: userId,
      title: task.title.slice(0, 200),
      notes: task.notes ? task.notes.slice(0, 2000) : null,
      subject: task.subject.slice(0, 80),
      priority: task.priority,
      due_date: task.dueDate || null,
      completed: task.completed,
      completed_at: task.completedAt,
      created_at: task.createdAt,
    }))
  );

  if (error) return false;
  writeLocal(userId, []);
  return true;
}

async function getUserId(): Promise<string | null> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return data.user.id;
}

export async function listTasks(): Promise<{
  tasks: StudyTask[];
  migrationMissing: boolean;
  storage: TaskStorageMode;
  error: string | null;
}> {
  const userId = await getUserId();
  if (!userId) {
    return {
      tasks: [],
      migrationMissing: false,
      storage: 'device',
      error: 'Sign in to view your tasks.',
    };
  }

  const query = () =>
    supabase
      .from('study_tasks')
      .select(TASK_COLUMNS)
      .order('completed', { ascending: true })
      .order('due_date', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false })
      .limit(200);

  let { data, error } = await query();

  if (error && isMissingRelation(error)) {
    // Cloud table not installed yet: use device-local tasks instead of failing.
    return {
      tasks: sortTasks(readLocal(userId)),
      migrationMissing: true,
      storage: 'device',
      error: null,
    };
  }

  if (error) {
    return {
      tasks: [],
      migrationMissing: false,
      storage: 'cloud',
      error: error.message,
    };
  }

  if (await syncLocalToCloud(userId)) {
    const refreshed = await query();
    if (!refreshed.error) {
      data = refreshed.data;
      error = refreshed.error;
    }
  }

  return {
    tasks: ((data ?? []) as TaskRow[]).map(mapTask),
    migrationMissing: false,
    storage: 'cloud',
    error: null,
  };
}

export async function createTask(input: {
  title: string;
  notes?: string;
  subject?: string;
  priority?: TaskPriority;
  dueDate?: string | null;
}): Promise<{ task: StudyTask | null; error: string | null; storage?: TaskStorageMode }> {
  const userId = await getUserId();
  if (!userId) return { task: null, error: 'Sign in to add tasks.' };

  const title = input.title.trim();
  if (!title) return { task: null, error: 'Write what you need to do.' };

  const fields = {
    title: title.slice(0, 200),
    notes: input.notes?.trim() ? input.notes.trim().slice(0, 2000) : null,
    subject: (input.subject?.trim() || 'General').slice(0, 80),
    priority: input.priority ?? 'medium',
    due_date: input.dueDate || null,
  };

  const { data, error } = await supabase
    .from('study_tasks')
    .insert({ user_id: userId, ...fields })
    .select(TASK_COLUMNS)
    .single();

  if (!error) {
    return { task: mapTask(data as TaskRow), error: null, storage: 'cloud' };
  }

  if (isMissingRelation(error)) {
    const task: StudyTask = {
      id: newId(),
      title: fields.title,
      notes: fields.notes,
      subject: fields.subject,
      priority: fields.priority,
      dueDate: fields.due_date,
      completed: false,
      createdAt: new Date().toISOString(),
      completedAt: null,
    };
    writeLocal(userId, [...readLocal(userId), task]);
    return { task, error: null, storage: 'device' };
  }

  return { task: null, error: error.message };
}

export async function setTaskCompleted(
  id: string,
  completed: boolean
): Promise<{ task: StudyTask | null; error: string | null; storage?: TaskStorageMode }> {
  const { data, error } = await supabase
    .from('study_tasks')
    .update({
      completed,
      completed_at: completed ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select(TASK_COLUMNS)
    .single();

  if (!error) {
    return { task: mapTask(data as TaskRow), error: null, storage: 'cloud' };
  }

  if (isMissingRelation(error)) {
    const userId = await getUserId();
    if (!userId) return { task: null, error: 'Sign in to update tasks.' };
    const local = readLocal(userId);
    const existing = local.find((task) => task.id === id);
    if (!existing) return { task: null, error: 'Task not found.' };
    const updated: StudyTask = {
      ...existing,
      completed,
      completedAt: completed ? new Date().toISOString() : null,
    };
    writeLocal(
      userId,
      local.map((task) => (task.id === id ? updated : task))
    );
    return { task: updated, error: null, storage: 'device' };
  }

  return { task: null, error: error.message };
}

export async function deleteTask(id: string): Promise<{ error: string | null }> {
  const { error } = await supabase.from('study_tasks').delete().eq('id', id);

  if (!error) return { error: null };

  if (isMissingRelation(error)) {
    const userId = await getUserId();
    if (!userId) return { error: 'Sign in to delete tasks.' };
    writeLocal(
      userId,
      readLocal(userId).filter((task) => task.id !== id)
    );
    return { error: null };
  }

  return { error: error.message };
}
