'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  AlertCircle,
  Bell,
  BellOff,
  BellRing,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  ListTodo,
  Loader2,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { PixelSticker } from '@/components/PixelSticker';
import { StickyNote } from '@/components/StickyNote';
import { useAuth } from '@/components/AuthProvider';
import { supabase } from '@/lib/supabase';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { listTasks, type StudyTask } from '@/lib/task-store';
import {
  buildMonthCells,
  countdownBadgeClass,
  daysUntilExam,
  downloadExamIcs,
  examCountdown,
  formatExamDate,
  googleCalendarExamUrl,
  isDateOnly,
  parseDateOnly,
  resolveExamDate,
  todayDateOnly,
} from '@/lib/exam-calendar';
import {
  getNotificationPermission,
  showExamNotification,
  type ExamNotificationPermission,
} from '@/lib/exam-notify';

interface ProfileRow {
  id: string;
  name: string;
  subject: string;
  class_or_degree?: string | null;
  total_marks?: number | null;
  duration_minutes?: number | null;
  exam_date?: string | null;
}

interface CalendarExam {
  profile: ProfileRow;
  date: string;
  days: number;
  label: string;
  tone: ReturnType<typeof examCountdown>['tone'];
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const PRIORITY_STYLES: Record<string, string> = {
  high: 'border-destructive/30 bg-destructive/10 text-destructive',
  medium: 'border-warning/30 bg-warning/10 text-warning',
  low: 'border-border bg-muted text-muted-foreground',
};

function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'exam';
}

export default function ExamCalendarPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [profiles, setProfiles] = useState<ProfileRow[]>([]);
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);
  const [tasks, setTasks] = useState<StudyTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [viewDate, setViewDate] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState(() => todayDateOnly());
  const [jumpedToExam, setJumpedToExam] = useState(false);

  const [permission, setPermission] = useState<ExamNotificationPermission>('default');
  const [reminderNote, setReminderNote] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !user) router.push('/signin');
  }, [authLoading, user, router]);

  useEffect(() => {
    setPermission(getNotificationPermission());
  }, []);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setLoadError(null);

    const [profilesResult, selectionResult, tasksResult] = await Promise.all([
      supabase.from('exam_profiles').select('*').order('created_at', { ascending: false }),
      supabase.from('user_exam_selection').select('exam_profile_id').maybeSingle(),
      listTasks(),
    ]);

    if (profilesResult.error) {
      setLoadError(profilesResult.error.message);
    }
    setProfiles((profilesResult.data as ProfileRow[] | null) ?? []);
    setSelectedProfileId(selectionResult.data?.exam_profile_id ?? null);
    setTasks(tasksResult.tasks ?? []);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  const exams = useMemo<CalendarExam[]>(
    () =>
      profiles
        .map((profile) => ({ profile, date: resolveExamDate(user?.id, profile) }))
        .filter((entry): entry is { profile: ProfileRow; date: string } => Boolean(entry.date))
        .map((entry) => {
          const info = examCountdown(entry.date);
          return { ...entry, days: daysUntilExam(entry.date), label: info.label, tone: info.tone };
        })
        .sort((a, b) => a.date.localeCompare(b.date)),
    [profiles, user?.id]
  );

  const upcoming = useMemo(() => exams.filter((exam) => exam.days >= 0), [exams]);
  const selectedExam = useMemo(
    () => exams.find((exam) => exam.profile.id === selectedProfileId) ?? null,
    [exams, selectedProfileId]
  );
  const focusExam = useMemo(() => {
    if (selectedExam && selectedExam.days >= 0) return selectedExam;
    return upcoming[0] ?? selectedExam ?? exams[0] ?? null;
  }, [selectedExam, upcoming, exams]);

  const examsByDate = useMemo(() => {
    const map = new Map<string, CalendarExam[]>();
    for (const exam of exams) {
      const list = map.get(exam.date) ?? [];
      list.push(exam);
      map.set(exam.date, list);
    }
    return map;
  }, [exams]);

  const tasksByDate = useMemo(() => {
    const map = new Map<string, StudyTask[]>();
    for (const task of tasks) {
      if (!task.dueDate || task.completed || !isDateOnly(task.dueDate)) continue;
      const list = map.get(task.dueDate) ?? [];
      list.push(task);
      map.set(task.dueDate, list);
    }
    return map;
  }, [tasks]);

  // Land on the month of the next exam the first time data arrives.
  useEffect(() => {
    if (loading || jumpedToExam) return;
    if (focusExam) {
      const date = parseDateOnly(focusExam.date);
      setViewDate(new Date(date.getFullYear(), date.getMonth(), 1));
      setSelectedDate(focusExam.date);
    }
    setJumpedToExam(true);
  }, [loading, jumpedToExam, focusExam]);

  const cells = useMemo(
    () => buildMonthCells(viewDate.getFullYear(), viewDate.getMonth()),
    [viewDate]
  );
  const monthLabel = useMemo(
    () => new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(viewDate),
    [viewDate]
  );

  const selectedExams = examsByDate.get(selectedDate) ?? [];
  const selectedTasks = tasksByDate.get(selectedDate) ?? [];
  const today = todayDateOnly();

  const shiftMonth = (delta: number) => {
    setViewDate((prev) => new Date(prev.getFullYear(), prev.getMonth() + delta, 1));
  };

  const goToday = () => {
    const now = new Date();
    setViewDate(new Date(now.getFullYear(), now.getMonth(), 1));
    setSelectedDate(todayDateOnly());
  };

  const selectDay = (dateStr: string, inMonth: boolean) => {
    setSelectedDate(dateStr);
    if (!inMonth) {
      const date = parseDateOnly(dateStr);
      setViewDate(new Date(date.getFullYear(), date.getMonth(), 1));
    }
  };

  const toggleReminders = async () => {
    setReminderNote(null);
    if (permission === 'unsupported') {
      setReminderNote('This browser does not support notifications.');
      return;
    }
    if (permission === 'denied') {
      setReminderNote('Notifications are blocked for this site. Allow them in your browser settings, then reload.');
      return;
    }
    if (permission === 'granted') {
      const shown = await showExamNotification(
        'ExamMind reminders are working',
        focusExam
          ? `Next up: ${focusExam.profile.name} on ${formatExamDate(focusExam.date)}.`
          : 'We will notify you about upcoming exams while ExamMind is open.'
      );
      setReminderNote(shown ? 'Test reminder sent.' : 'This browser could not show the test notification.');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result === 'granted') {
        const shown = await showExamNotification(
          'Exam reminders are on',
          focusExam
            ? `${focusExam.profile.name} is on ${formatExamDate(focusExam.date)}. We will remind you before the exam while ExamMind is open.`
            : 'We will remind you about upcoming exams while ExamMind is open.'
        );
        setReminderNote(shown ? 'Reminders enabled. We will notify you each day during the final 3 days and on exam day while ExamMind is open.' : null);
      } else if (result === 'denied') {
        setReminderNote('Notifications are blocked for this site. Allow them in your browser settings, then reload.');
      }
    } catch {
      setReminderNote('Could not request notification permission in this browser.');
    }
  };

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }
  if (!user) return null;

  const reminderLabel =
    permission === 'granted'
      ? 'Reminders on'
      : permission === 'denied'
        ? 'Notifications blocked'
        : permission === 'unsupported'
          ? 'Notifications unsupported'
          : 'Enable reminders';
  const ReminderIcon =
    permission === 'granted' ? BellRing : permission === 'denied' || permission === 'unsupported' ? BellOff : Bell;

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        {/* Header */}
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <span className="sticker-chip mb-2 gap-1.5">
              <PixelSticker art="clock" size={15} />
              exam calendar
            </span>
            <h1 className="font-display text-3xl tracking-tight sm:text-4xl">
              Know exactly when your exam is
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              The weekday and date, a live countdown, reminders while ExamMind is open, and
              one-click Google Calendar or .ics export.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={goToday}>
              Today
            </Button>
            <Link href="/exam-profile">
              <Button variant="outline" size="sm" className="gap-1.5">
                <CalendarPlus className="h-4 w-4" />
                Manage exam dates
              </Button>
            </Link>
          </div>
        </div>

        {loadError && (
          <div className="mb-6 flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>Could not load exam profiles: {loadError}</span>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        ) : (
          <>
            {/* Countdown / empty state */}
            {focusExam ? (
              <div className="mb-6">
                <Card className="paper-card overflow-hidden">
                  <CardContent className="flex flex-col gap-5 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex items-start gap-4">
                      <div
                        className={cn(
                          'flex h-16 w-16 shrink-0 rotate-[-3deg] flex-col items-center justify-center rounded-xl border-2 border-foreground/70 text-primary-foreground shadow-[2px_3px_0_0_hsl(var(--foreground)/0.7)]',
                          focusExam.days < 0 ? 'bg-muted-foreground' : 'bg-primary'
                        )}
                      >
                        <span className="text-2xl font-extrabold leading-none">
                          {Math.abs(focusExam.days)}
                        </span>
                        <span className="mt-0.5 text-[9px] font-bold uppercase tracking-wider">
                          {focusExam.days < 0
                            ? Math.abs(focusExam.days) === 1
                              ? 'day ago'
                              : 'days ago'
                            : focusExam.days === 1
                              ? 'day left'
                              : 'days left'}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="flex items-center gap-1.5 font-display text-lg font-semibold tracking-tight">
                            <PixelSticker art="notebook" size={18} />
                            {focusExam.profile.name}
                          </p>
                          <Badge variant="outline" className={countdownBadgeClass(focusExam.tone)}>
                            {focusExam.label}
                          </Badge>
                          {focusExam.profile.id === selectedProfileId && (
                            <Badge variant="outline" className="border-border bg-muted text-muted-foreground">
                              Active exam
                            </Badge>
                          )}
                        </div>
                        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">
                          <span className="inline-flex items-center gap-1.5">
                            <CalendarDays className="h-4 w-4 text-primary" />
                            {formatExamDate(focusExam.date)}
                          </span>
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {focusExam.profile.subject}
                          {focusExam.profile.class_or_degree ? ` • ${focusExam.profile.class_or_degree}` : ''}
                          {focusExam.days >= 0 ? ` • ${focusExam.days === 0 ? 'Today is the day — revise lightly and rest.' : `${focusExam.days} day${focusExam.days === 1 ? '' : 's'} to prepare.`}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col gap-2 sm:items-end">
                      <div className="flex flex-wrap gap-2">
                        <a
                          href={googleCalendarExamUrl(focusExam.profile, focusExam.date)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={cn(buttonVariants({ variant: 'default', size: 'sm' }), 'gap-1.5')}
                        >
                          <ExternalLink className="h-4 w-4" />
                          Add to Google Calendar
                        </a>
                        <Button
                          variant="outline"
                          size="sm"
                          className="gap-1.5"
                          onClick={() =>
                            downloadExamIcs(
                              [{ profile: focusExam.profile, date: focusExam.date }],
                              `exammind-exam-${slugify(focusExam.profile.name)}.ics`
                            )
                          }
                        >
                          <Download className="h-4 w-4" />
                          Download .ics
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="gap-1.5"
                          onClick={toggleReminders}
                          disabled={permission === 'unsupported'}
                        >
                          <ReminderIcon className={cn('h-4 w-4', permission === 'granted' && 'text-success')} />
                          {reminderLabel}
                        </Button>
                      </div>
                      {reminderNote && (
                        <p className="flex max-w-sm items-start gap-1.5 text-[11px] text-muted-foreground sm:justify-end sm:text-right">
                          <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-primary" />
                          <span>{reminderNote}</span>
                        </p>
                      )}
                    </div>
                  </CardContent>
                </Card>
                <p className="mt-2 flex items-start gap-1.5 px-1 text-[11px] text-muted-foreground">
                  <Bell className="mt-0.5 h-3 w-3 shrink-0" />
                  Browser reminders appear while ExamMind is open — each day during the final 3 days and on exam day. Events added to Google Calendar or your device calendar also alert you through that app.
                </p>
              </div>
            ) : (
              <StickyNote tone="yellow" pin className="mb-9 p-5 pt-6 sm:p-6">
                <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[hsl(var(--note-ink)/0.08)]">
                    <CalendarDays className="h-6 w-6 text-primary" />
                  </span>
                  <div className="flex-1">
                    <p className="font-display text-base font-bold">No exam date set yet</p>
                    <p className="sticky-muted mt-0.5 text-sm">
                      Open your exam profile, pick your exam&apos;s date, and it will show up here with a countdown, calendar export and reminders.
                    </p>
                  </div>
                  <Link href="/exam-profile">
                    <Button className="gap-1.5">
                      Set exam date
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </Link>
                </div>
              </StickyNote>
            )}

            <div className="grid gap-6 lg:grid-cols-5">
              {/* Month calendar */}
              <section className="lg:col-span-3">
                <Card className="overflow-hidden">
                  <div className="flex items-center justify-between gap-2 border-b border-border/70 px-4 py-3 sm:px-5">
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-9 w-9"
                        onClick={() => shiftMonth(-1)}
                        aria-label="Previous month"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-9 w-9"
                        onClick={() => shiftMonth(1)}
                        aria-label="Next month"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                    </div>
                    <h2 className="text-sm font-bold tracking-tight sm:text-base">{monthLabel}</h2>
                    <span className="w-[76px] text-right text-[11px] font-medium text-muted-foreground">
                      {exams.length > 0 ? `${exams.length} exam${exams.length === 1 ? '' : 's'} tracked` : 'No exams yet'}
                    </span>
                  </div>

                  <div className="grid grid-cols-7 border-b border-border/70 bg-muted/40">
                    {WEEKDAYS.map((day) => (
                      <div
                        key={day}
                        className="py-2 text-center text-[10px] font-bold uppercase tracking-wider text-muted-foreground sm:text-[11px]"
                      >
                        <span className="sm:hidden">{day.slice(0, 1)}</span>
                        <span className="hidden sm:inline">{day}</span>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-7">
                    {cells.map((cell, index) => {
                      const dayExams = examsByDate.get(cell.dateStr) ?? [];
                      const dayTasks = tasksByDate.get(cell.dateStr) ?? [];
                      const isSelected = selectedDate === cell.dateStr;
                      const isLastRow = index >= cells.length - 7;
                      const ariaParts = [formatExamDate(cell.dateStr)];
                      if (dayExams.length) ariaParts.push(`exam: ${dayExams.map((exam) => exam.profile.name).join(', ')}`);
                      if (dayTasks.length) ariaParts.push(`${dayTasks.length} task${dayTasks.length === 1 ? '' : 's'} due`);
                      return (
                        <button
                          type="button"
                          key={cell.dateStr}
                          onClick={() => selectDay(cell.dateStr, cell.inMonth)}
                          aria-label={ariaParts.join(', ')}
                          aria-pressed={isSelected}
                          className={cn(
                            'relative flex min-h-[74px] flex-col gap-1 border-r border-border/60 p-1 text-left align-top transition-colors last:border-r-0 sm:min-h-[106px] sm:p-1.5',
                            'focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                            !isLastRow && 'border-b',
                            index % 7 === 6 && 'border-r-0',
                            cell.inMonth ? 'bg-card hover:bg-accent/40' : 'bg-muted/30 text-muted-foreground',
                            isSelected && 'z-[5] ring-2 ring-inset ring-primary/70'
                          )}
                        >
                          <span className="flex items-center justify-between">
                            <span
                              className={cn(
                                'flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold',
                                cell.isToday
                                  ? 'bg-primary text-primary-foreground shadow-sm shadow-primary/30'
                                  : cell.inMonth
                                    ? 'text-foreground'
                                    : 'text-muted-foreground/70'
                              )}
                            >
                              {cell.day}
                            </span>
                            {cell.isToday && (
                              <span className="hidden text-[9px] font-bold uppercase tracking-wider text-primary sm:inline">
                                Today
                              </span>
                            )}
                          </span>

                          {dayExams.map((exam) => (
                            <span
                              key={exam.profile.id}
                              title={`Exam: ${exam.profile.name} (${exam.profile.subject})`}
                              className="block truncate rounded-md bg-primary px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-primary-foreground shadow-sm sm:text-[10px]"
                            >
                              <span className="sm:hidden">Exam</span>
                              <span className="hidden sm:inline">Exam · {exam.profile.subject || exam.profile.name}</span>
                            </span>
                          ))}

                          {dayTasks.length > 0 && (
                            <span
                              title={dayTasks.map((task) => task.title).join(', ')}
                              className="mt-auto flex items-center gap-1 text-[9px] font-medium text-chart-2 sm:text-[10px]"
                            >
                              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-chart-2" />
                              <span className="truncate">
                                {dayTasks.length} task{dayTasks.length === 1 ? '' : 's'}
                              </span>
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </Card>

                <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 px-1 text-[11px] text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-primary" /> Exam day
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-chart-2" /> Task due
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-primary" /> Today
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-accent ring-2 ring-primary/70" /> Selected
                  </span>
                </div>
              </section>

              {/* Side panels */}
              <aside className="space-y-6 lg:col-span-2">
                {/* Selected day */}
                <Card>
                  <CardContent className="p-5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="section-label">Selected day</p>
                        <h2 className="mt-0.5 text-base font-bold tracking-tight">
                          {formatExamDate(selectedDate)}
                        </h2>
                      </div>
                      {selectedDate === today && (
                        <Badge variant="outline" className="border-primary/25 bg-primary/10 text-primary">
                          Today
                        </Badge>
                      )}
                    </div>

                    <div className="mt-4 space-y-3">
                      {selectedExams.length === 0 && selectedTasks.length === 0 && (
                        <div className="rounded-xl border border-dashed border-border/80 px-4 py-6 text-center">
                          <p className="text-sm font-medium">Nothing scheduled</p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            No exam or task due on this day. Pick another date on the calendar.
                          </p>
                        </div>
                      )}

                      {selectedExams.map((exam) => (
                        <div
                          key={exam.profile.id}
                          className="rounded-xl border border-primary/25 bg-primary/5 p-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="flex items-center gap-1.5 text-sm font-semibold">
                                <CalendarDays className="h-4 w-4 shrink-0 text-primary" />
                                <span className="truncate">{exam.profile.name}</span>
                              </p>
                              <p className="mt-0.5 pl-6 text-xs text-muted-foreground">
                                {exam.profile.subject} • {exam.profile.total_marks ?? '—'} marks
                              </p>
                            </div>
                            <Badge variant="outline" className={countdownBadgeClass(exam.tone)}>
                              {exam.label}
                            </Badge>
                          </div>
                          <div className="mt-2.5 flex flex-wrap gap-2 pl-6">
                            <a
                              href={googleCalendarExamUrl(exam.profile, exam.date)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'h-8 gap-1.5 px-2.5 text-xs')}
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              Google Calendar
                            </a>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 gap-1.5 px-2.5 text-xs"
                              onClick={() =>
                                downloadExamIcs(
                                  [{ profile: exam.profile, date: exam.date }],
                                  `exammind-exam-${slugify(exam.profile.name)}.ics`
                                )
                              }
                            >
                              <Download className="h-3.5 w-3.5" />
                              .ics
                            </Button>
                          </div>
                        </div>
                      ))}

                      {selectedTasks.length > 0 && (
                        <div className="rounded-xl border border-border/70 p-3">
                          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                            <ListTodo className="h-3.5 w-3.5 text-chart-2" />
                            Tasks due
                          </p>
                          <ul className="space-y-2">
                            {selectedTasks.map((task) => (
                              <li key={task.id} className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-medium">{task.title}</p>
                                  <p className="truncate text-xs text-muted-foreground">{task.subject}</p>
                                </div>
                                <Badge
                                  variant="outline"
                                  className={cn('shrink-0 capitalize', PRIORITY_STYLES[task.priority])}
                                >
                                  {task.priority}
                                </Badge>
                              </li>
                            ))}
                          </ul>
                          <Link
                            href="/tasks"
                            className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                          >
                            Open to-do list <ChevronRight className="h-3.5 w-3.5" />
                          </Link>
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>

                {/* All exams */}
                <Card>
                  <CardContent className="p-5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="section-label">Your exams</p>
                        <h2 className="mt-0.5 text-base font-bold tracking-tight">Exam dates</h2>
                      </div>
                      <Link
                        href="/exam-profile"
                        className="text-xs font-semibold text-primary hover:underline"
                      >
                        Edit dates
                      </Link>
                    </div>

                    {exams.length === 0 ? (
                      <p className="mt-4 rounded-xl border border-dashed border-border/80 px-4 py-5 text-center text-xs text-muted-foreground">
                        No exam dates yet. Add a date on your exam profile to see it here.
                      </p>
                    ) : (
                      <ul className="mt-4 space-y-3">
                        {[...upcoming, ...exams.filter((exam) => exam.days < 0)].map((exam) => (
                          <li
                            key={exam.profile.id}
                            className={cn(
                              'rounded-xl border p-3 transition-colors',
                              exam.profile.id === selectedProfileId
                                ? 'border-primary/30 bg-primary/5'
                                : 'border-border/70'
                            )}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                                  <span className="truncate">{exam.profile.name}</span>
                                  {exam.profile.id === selectedProfileId && (
                                    <Badge variant="outline" className="border-primary/25 bg-primary/10 text-[10px] text-primary">
                                      Active
                                    </Badge>
                                  )}
                                </div>
                                <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                                  <CalendarDays className="h-3.5 w-3.5 shrink-0" />
                                  {formatExamDate(exam.date)}
                                </p>
                              </div>
                              <Badge variant="outline" className={cn('shrink-0', countdownBadgeClass(exam.tone))}>
                                {exam.label}
                              </Badge>
                            </div>
                            <div className="mt-2.5 flex flex-wrap gap-2">
                              <a
                                href={googleCalendarExamUrl(exam.profile, exam.date)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'h-8 gap-1.5 px-2.5 text-xs')}
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                                Google Calendar
                              </a>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 gap-1.5 px-2.5 text-xs"
                                onClick={() =>
                                  downloadExamIcs(
                                    [{ profile: exam.profile, date: exam.date }],
                                    `exammind-exam-${slugify(exam.profile.name)}.ics`
                                  )
                                }
                              >
                                <Download className="h-3.5 w-3.5" />
                                .ics
                              </Button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}

                    {exams.length > 1 && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="mt-4 w-full gap-1.5"
                        onClick={() => downloadExamIcs(exams.map((exam) => ({ profile: exam.profile, date: exam.date })))}
                      >
                        <Download className="h-4 w-4" />
                        Download all exams (.ics)
                      </Button>
                    )}
                  </CardContent>
                </Card>
              </aside>
            </div>
          </>
        )}
      </main>
      <Footer />
    </div>
  );
}
