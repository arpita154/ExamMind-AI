'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Circle,
  Clock,
  Flag,
  ListTodo,
  Loader2,
  CalendarPlus,
  Download,
  Plus,
  Trash2,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { StickyNote, type StickyTone, type StickyTilt } from '@/components/StickyNote';
import { useAuth } from '@/components/AuthProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import {
  createTask,
  deleteTask,
  listTasks,
  setTaskCompleted,
  type StudyTask,
  type TaskPriority,
} from '@/lib/task-store';

/* Badge tones use fixed dark ink so they read on the paper-coloured sticky notes in both themes. */
const PRIORITY_STYLES: Record<TaskPriority, string> = {
  high: 'border-[hsl(0_70%_40%/0.35)] bg-[hsl(0_75%_50%/0.12)] text-[hsl(0_70%_36%)]',
  medium: 'border-[hsl(30_90%_40%/0.35)] bg-[hsl(38_95%_55%/0.18)] text-[hsl(28_85%_30%)]',
  low: 'border-[hsl(var(--note-ink)/0.22)] bg-[hsl(var(--note-ink)/0.06)] text-[hsl(var(--note-ink)/0.75)]',
};

const PRIORITY_NOTE_TONE: Record<TaskPriority, StickyTone> = {
  high: 'pink',
  medium: 'yellow',
  low: 'mint',
};

function googleCalendarUrl(task: StudyTask): string | null {
  if (!task.dueDate) return null;
  const day = task.dueDate.replace(/-/g, '');
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: task.title,
    dates: `${day}T090000/${day}T100000`,
    details: [task.notes, `Subject: ${task.subject}`, `Priority: ${task.priority}`]
      .filter(Boolean)
      .join('\n'),
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function escapeIcs(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

function exportTasksIcs(tasks: StudyTask[]): void {
  const dated = tasks.filter((t) => t.dueDate && !t.completed);
  const stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const events = dated.map((task) => {
    const day = (task.dueDate as string).replace(/-/g, '');
    return [
      'BEGIN:VEVENT',
      `UID:${task.id}@exammind`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${day}T090000`,
      `DTEND:${day}T100000`,
      `SUMMARY:${escapeIcs(task.title)}`,
      `DESCRIPTION:${escapeIcs([task.notes, `Subject: ${task.subject}`, `Priority: ${task.priority}`].filter(Boolean).join('\n'))}`,
      'END:VEVENT',
    ].join('\r\n');
  });
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ExamMind//Study Tasks//EN', ...events, 'END:VCALENDAR'].join('\r\n');
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'exammind-study-tasks.ics';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function formatDue(dueDate: string | null): { label: string; overdue: boolean } | null {
  if (!dueDate) return null;
  const due = new Date(`${dueDate}T23:59:59`);
  if (Number.isNaN(due.getTime())) return null;
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const end = new Date(due.getFullYear(), due.getMonth(), due.getDate());
  const days = Math.round((end.getTime() - start.getTime()) / 86400000);
  if (days < 0) return { label: `Overdue by ${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'}`, overdue: true };
  if (days === 0) return { label: 'Due today', overdue: false };
  if (days === 1) return { label: 'Due tomorrow', overdue: false };
  return { label: `Due ${due.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`, overdue: false };
}

export default function TasksPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [tasks, setTasks] = useState<StudyTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'active' | 'done'>('all');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listTasks();
      if (result.error) {
        setError(result.error);
        setTasks([]);
      } else {
        setTasks(result.tasks);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load tasks');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/signin');
      return;
    }
    if (user) void load();
  }, [authLoading, user, router, load]);

  const counts = useMemo(() => {
    const done = tasks.filter((t) => t.completed).length;
    const active = tasks.length - done;
    const overdue = tasks.filter((t) => {
      if (t.completed) return false;
      return formatDue(t.dueDate)?.overdue ?? false;
    }).length;
    return { done, active, overdue };
  }, [tasks]);

  const visible = useMemo(() => {
    if (filter === 'active') return tasks.filter((t) => !t.completed);
    if (filter === 'done') return tasks.filter((t) => t.completed);
    return tasks;
  }, [tasks, filter]);

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || !title.trim()) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const result = await createTask({
        title,
        subject,
        priority,
        dueDate: dueDate || null,
        notes,
      });
      if (result.error) {
        setError(result.error);
        return;
      }
      setTitle('');
      setSubject('');
      setPriority('medium');
      setDueDate('');
      setNotes('');
      setNotice('Task added to your list.');
      await load();
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (task: StudyTask) => {
    setBusyId(task.id);
    setError(null);
    const result = await setTaskCompleted(task.id, !task.completed);
    if (result.error) setError(result.error);
    else setTasks((list) => list.map((t) => (t.id === task.id ? result.task ?? t : t)));
    setBusyId(null);
  };

  const handleDelete = async (task: StudyTask) => {
    setBusyId(task.id);
    setError(null);
    const result = await deleteTask(task.id);
    if (result.error) setError(result.error);
    else setTasks((list) => list.filter((t) => t.id !== task.id));
    setBusyId(null);
  };

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) return null;

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-3xl font-bold tracking-tight">Study To-Do List</h1>
              <Badge variant="outline" className="gap-1 border-primary/30 bg-primary/5 text-primary">
                <ListTodo className="h-3 w-3" />
                Private to your account
              </Badge>
            </div>
            <p className="mt-2 max-w-2xl text-muted-foreground">
              Plan what to revise next: add tasks with a due date and priority, then tick them
              off as you finish.
            </p>
            <div className="mt-3">
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                disabled={tasks.filter((t) => t.dueDate && !t.completed).length === 0}
                onClick={() => exportTasksIcs(tasks)}
              >
                <Download className="h-3.5 w-3.5" />
                Export due tasks (.ics calendar)
              </Button>
            </div>
          </div>
        </div>

        <div className="mb-8 grid grid-cols-3 gap-4 sm:gap-5">
          {(
            [
              { label: 'To do', value: counts.active, tone: 'yellow', tilt: 'left', valueClass: '' },
              { label: 'Done', value: counts.done, tone: 'mint', tilt: 'none', valueClass: 'text-success' },
              { label: 'Overdue', value: counts.overdue, tone: 'pink', tilt: 'right', valueClass: 'text-[hsl(0_70%_38%)]' },
            ] as { label: string; value: number; tone: StickyTone; tilt: StickyTilt; valueClass: string }[]
          ).map((stat) => (
            <StickyNote key={stat.label} tone={stat.tone} tilt={stat.tilt} pin className="px-4 pb-4 pt-6">
              <p className="font-hand text-sm leading-none text-[hsl(var(--note-ink)/0.7)]">{stat.label}</p>
              <p className={cn('mt-1 font-display text-2xl font-bold tracking-tight', stat.valueClass)}>
                {stat.value}
              </p>
            </StickyNote>
          ))}
        </div>

        {notice && (
          <div className="mb-4 rounded-lg border border-success/30 bg-success/10 px-4 py-3 text-sm text-success">
            {notice}
          </div>
        )}
        {error && (
          <Card className="mb-6 border-destructive/30 bg-destructive/5">
            <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-start">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
              <div className="flex-1">
                <p className="text-sm font-semibold text-destructive">Something went wrong</p>
                <p className="mt-1 text-xs text-muted-foreground">{error}</p>
              </div>
              <Button variant="outline" size="sm" onClick={() => void load()}>
                Retry
              </Button>
            </CardContent>
          </Card>
        )}

        <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
          <Card className="h-fit">
            <CardContent className="p-5">
              <h2 className="text-base font-semibold">Add a task</h2>
              <form onSubmit={handleCreate} className="mt-4 space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="task-title">Task</Label>
                  <Input
                    id="task-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Revise Java exception handling"
                    maxLength={200}
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="task-subject">Subject</Label>
                    <Input
                      id="task-subject"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="General"
                      maxLength={80}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="task-priority">Priority</Label>
                    <select
                      id="task-priority"
                      value={priority}
                      onChange={(e) => setPriority(e.target.value as TaskPriority)}
                      className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <option value="high">High</option>
                      <option value="medium">Medium</option>
                      <option value="low">Low</option>
                    </select>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="task-due">Due date (optional)</Label>
                  <Input
                    id="task-due"
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="task-notes">Notes (optional)</Label>
                  <Textarea
                    id="task-notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Chapters, page numbers, or a reminder"
                    rows={3}
                    maxLength={2000}
                  />
                </div>
                <Button type="submit" className="w-full gap-2" disabled={saving || !title.trim()}>
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  Add task
                </Button>
              </form>
            </CardContent>
          </Card>

          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-lg bg-muted p-1">
                {(['all', 'active', 'done'] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setFilter(option)}
                    className={cn(
                      'rounded-md px-3 py-1 text-xs font-medium capitalize transition-all',
                      filter === option ? 'bg-background shadow-sm' : 'text-muted-foreground'
                    )}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading your tasks…
              </div>
            ) : visible.length === 0 ? (
              <Card className="border-dashed">
                <CardContent className="flex flex-col items-center justify-center py-16 text-center">
                  <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10">
                    <ListTodo className="h-7 w-7 text-primary" />
                  </div>
                  <h3 className="text-base font-semibold">
                    {filter === 'done' ? 'Nothing finished yet' : filter === 'active' ? 'No tasks left' : 'Your list is empty'}
                  </h3>
                  <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                    {filter === 'all'
                      ? 'Add your first study task using the form to start planning.'
                      : 'Switch the filter to see your other tasks.'}
                  </p>
                </CardContent>
              </Card>
            ) : (
              <ul className="space-y-2.5">
                {visible.map((task, index) => {
                  const due = formatDue(task.dueDate);
                  const isBusy = busyId === task.id;
                  return (
                    <li key={task.id}>
                      <StickyNote
                        tone={task.completed ? 'cream' : PRIORITY_NOTE_TONE[task.priority]}
                        tilt={index % 2 === 0 ? 'left' : 'right'}
                        className={cn('p-4', task.completed && 'opacity-75')}
                      >
                        <div className="flex items-start gap-3">
                          <button
                            type="button"
                            onClick={() => void handleToggle(task)}
                            disabled={isBusy}
                            aria-label={task.completed ? `Mark ${task.title} as not done` : `Mark ${task.title} as done`}
                            className="mt-0.5 shrink-0 text-[hsl(var(--note-ink)/0.55)] transition-colors hover:text-primary"
                          >
                            {isBusy ? (
                              <Loader2 className="h-5 w-5 animate-spin" />
                            ) : task.completed ? (
                              <CheckCircle2 className="h-5 w-5 text-success" />
                            ) : (
                              <Circle className="h-5 w-5" />
                            )}
                          </button>
                          <div className="min-w-0 flex-1">
                            <p
                              className={cn(
                                'text-sm font-medium',
                                task.completed && 'sticky-muted line-through'
                              )}
                            >
                              {task.title}
                            </p>
                            {task.notes && (
                              <p className="sticky-muted mt-1 whitespace-pre-wrap text-xs">
                                {task.notes}
                              </p>
                            )}
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              <Badge
                                variant="outline"
                                className="border-[hsl(var(--note-ink)/0.22)] bg-[hsl(var(--note-ink)/0.06)] text-[10px] text-[hsl(var(--note-ink)/0.8)]"
                              >
                                {task.subject}
                              </Badge>
                              <Badge
                                variant="outline"
                                className={cn('gap-1 text-[10px]', PRIORITY_STYLES[task.priority])}
                              >
                                <Flag className="h-2.5 w-2.5" />
                                {task.priority}
                              </Badge>
                              {due && (
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    'gap-1 text-[10px]',
                                    due.overdue && !task.completed
                                      ? 'border-[hsl(0_70%_40%/0.35)] bg-[hsl(0_75%_50%/0.12)] text-[hsl(0_70%_36%)]'
                                      : 'border-[hsl(var(--note-ink)/0.22)] text-[hsl(var(--note-ink)/0.7)]'
                                  )}
                                >
                                  {due.overdue ? (
                                    <Clock className="h-2.5 w-2.5" />
                                  ) : (
                                    <CalendarDays className="h-2.5 w-2.5" />
                                  )}
                                  {due.label}
                                </Badge>
                              )}
                            </div>
                          </div>
                            <div className="flex shrink-0 items-center gap-1">
                              {task.dueDate && !task.completed && googleCalendarUrl(task) && (
                                <a
                                  href={googleCalendarUrl(task) as string}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label={`Add "${task.title}" to Google Calendar`}
                                  title="Add to Google Calendar"
                                  className="flex h-8 w-8 items-center justify-center rounded-md text-[hsl(var(--note-ink)/0.6)] transition-colors hover:bg-[hsl(var(--note-ink)/0.08)] hover:text-primary"
                                >
                                  <CalendarPlus className="h-4 w-4" />
                                </a>
                              )}
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 shrink-0 text-[hsl(var(--note-ink)/0.6)] hover:bg-[hsl(var(--note-ink)/0.08)] hover:text-destructive"
                                onClick={() => void handleDelete(task)}
                                disabled={isBusy}
                                aria-label={`Delete ${task.title}`}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                        </div>
                      </StickyNote>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
