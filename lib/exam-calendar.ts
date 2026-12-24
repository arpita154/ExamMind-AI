import { supabase } from './supabase';

/**
 * Exam dates, countdowns, calendar links and reminders.
 *
 * The source of truth is `exam_profiles.exam_date` (added by
 * 20261214163000_security_pdf_and_admin.sql). If a deployment's table predates
 * that column, writes fall back to a per-user local override so the calendar
 * still works instead of failing silently.
 */

export interface ExamDateProfile {
  id: string;
  name: string;
  subject: string;
  class_or_degree?: string | null;
  total_marks?: number | null;
  duration_minutes?: number | null;
  exam_date?: string | null;
}

export type CountdownTone = 'today' | 'tomorrow' | 'soon' | 'upcoming' | 'past';

export interface ExamCountdown {
  days: number;
  label: string;
  tone: CountdownTone;
}

export interface ExamEvent {
  profile: ExamDateProfile;
  date: string;
}

const LOCAL_KEY_PREFIX = 'exammind.exam-dates.v1:';
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 86_400_000;

export function parseDateOnly(value: string): Date {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

export function toDateOnly(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

export function todayDateOnly(): string {
  return toDateOnly(new Date());
}

export function isDateOnly(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_ONLY.test(value)) return false;
  const parsed = parseDateOnly(value);
  return !Number.isNaN(parsed.getTime()) && toDateOnly(parsed) === value;
}

function localKey(userId: string): string {
  return `${LOCAL_KEY_PREFIX}${userId}`;
}

function readOverrides(userId: string | null | undefined): Record<string, string> {
  if (!userId || typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(localKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [profileId, date] of Object.entries(parsed as Record<string, unknown>)) {
      if (isDateOnly(date)) out[profileId] = date;
    }
    return out;
  } catch {
    return {};
  }
}

function writeOverrides(userId: string, overrides: Record<string, string>): void {
  if (typeof window === 'undefined') return;
  try {
    if (Object.keys(overrides).length === 0) {
      window.localStorage.removeItem(localKey(userId));
    } else {
      window.localStorage.setItem(localKey(userId), JSON.stringify(overrides));
    }
  } catch {
    // Storage blocked/full: the in-memory save still reports success for the session.
  }
}

/**
 * Effective exam date for a profile: a device-local override wins (used when
 * the cloud column is unavailable), otherwise the cloud value.
 */
export function resolveExamDate(
  userId: string | null | undefined,
  profile: { id?: string | null; exam_date?: string | null } | null | undefined
): string | null {
  if (!profile) return null;
  if (userId && profile.id) {
    const override = readOverrides(userId)[profile.id];
    if (override) return override;
  }
  return isDateOnly(profile.exam_date) ? profile.exam_date : null;
}

/**
 * Saves an exam date. Returns `localOnly: true` when the profile table has no
 * `exam_date` column yet and the value was kept on this device instead.
 */
export async function saveExamDate(
  userId: string,
  profileId: string,
  examDate: string | null
): Promise<{ error: string | null; localOnly: boolean }> {
  const clean = examDate && isDateOnly(examDate) ? examDate : null;
  try {
    const { error } = await supabase
      .from('exam_profiles')
      .update({ exam_date: clean })
      .eq('id', profileId);

    if (!error) {
      const overrides = readOverrides(userId);
      if (profileId in overrides) {
        delete overrides[profileId];
        writeOverrides(userId, overrides);
      }
      return { error: null, localOnly: false };
    }

    const missingColumn =
      error.code === 'PGRST204' ||
      error.code === '42703' ||
      /exam_date/i.test(error.message ?? '') ||
      /schema cache/i.test(error.message ?? '');

    if (!missingColumn) return { error: error.message, localOnly: false };

    const overrides = readOverrides(userId);
    if (clean) overrides[profileId] = clean;
    else delete overrides[profileId];
    writeOverrides(userId, overrides);
    return { error: null, localOnly: true };
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Could not save the exam date.', localOnly: false };
  }
}

/** Whole calendar days from today until the exam (negative once passed). */
export function daysUntilExam(examDate: string): number {
  const exam = parseDateOnly(examDate);
  if (Number.isNaN(exam.getTime())) return NaN;
  const today = parseDateOnly(todayDateOnly());
  return Math.round((exam.getTime() - today.getTime()) / MS_PER_DAY);
}

export function examCountdown(examDate: string): ExamCountdown {
  const days = daysUntilExam(examDate);
  if (Number.isNaN(days)) return { days: 0, label: 'Date not set', tone: 'upcoming' };
  if (days < 0) {
    const passed = Math.abs(days);
    return { days, label: `Passed ${passed} day${passed === 1 ? '' : 's'} ago`, tone: 'past' };
  }
  if (days === 0) return { days, label: 'Exam is today', tone: 'today' };
  if (days === 1) return { days, label: 'Exam is tomorrow', tone: 'tomorrow' };
  if (days <= 7) return { days, label: `In ${days} days`, tone: 'soon' };
  return { days, label: `In ${days} days`, tone: 'upcoming' };
}

export function formatExamDate(
  examDate: string,
  options: { weekday?: boolean; year?: boolean } = {}
): string {
  const date = parseDateOnly(examDate);
  if (Number.isNaN(date.getTime())) return examDate;
  const { weekday = true, year = true } = options;
  return new Intl.DateTimeFormat(undefined, {
    weekday: weekday ? 'long' : undefined,
    day: 'numeric',
    month: 'long',
    year: year ? 'numeric' : undefined,
  }).format(date);
}

/** Tailwind classes for a countdown badge tone. */
export function countdownBadgeClass(tone: CountdownTone): string {
  switch (tone) {
    case 'today':
    case 'tomorrow':
      return 'border-destructive/30 bg-destructive/10 text-destructive';
    case 'soon':
      return 'border-warning/30 bg-warning/10 text-warning';
    case 'past':
      return 'border-border bg-muted text-muted-foreground';
    default:
      return 'border-primary/25 bg-primary/10 text-primary';
  }
}

export interface CalendarCell {
  dateStr: string;
  day: number;
  inMonth: boolean;
  isToday: boolean;
}

/** Calendar grid for a month (Sunday-first), sized to whole weeks. */
export function buildMonthCells(year: number, month: number): CalendarCell[] {
  const first = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const totalCells = Math.ceil((first.getDay() + daysInMonth) / 7) * 7;
  const start = addDays(first, -first.getDay());
  const today = todayDateOnly();
  const cells: CalendarCell[] = [];
  for (let i = 0; i < totalCells; i += 1) {
    const date = addDays(start, i);
    const dateStr = toDateOnly(date);
    cells.push({
      dateStr,
      day: date.getDate(),
      inMonth: date.getMonth() === month && date.getFullYear() === year,
      isToday: dateStr === today,
    });
  }
  return cells;
}

function examEventDescription(profile: ExamDateProfile): string {
  return [
    `Subject: ${profile.subject}`,
    profile.class_or_degree ? `Class / Degree: ${profile.class_or_degree}` : null,
    profile.total_marks ? `Total marks: ${profile.total_marks}` : null,
    profile.duration_minutes ? `Duration: ${profile.duration_minutes} minutes` : null,
    '',
    'Scheduled with ExamMind AI.',
  ]
    .filter((line): line is string => line !== null)
    .join('\n');
}

/** Google Calendar "add event" link for an all-day exam. */
export function googleCalendarExamUrl(profile: ExamDateProfile, examDate: string): string {
  const start = examDate.replace(/-/g, '');
  const end = toDateOnly(addDays(parseDateOnly(examDate), 1)).replace(/-/g, '');
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `Exam: ${profile.name}`,
    dates: `${start}/${end}`,
    details: examEventDescription(profile),
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/** Builds a VCALENDAR with all-day exam events and built-in reminders. */
export function buildExamIcs(events: ExamEvent[]): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ExamMind//Exam Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  for (const { profile, date } of events) {
    const start = date.replace(/-/g, '');
    const end = toDateOnly(addDays(parseDateOnly(date), 1)).replace(/-/g, '');
    lines.push(
      'BEGIN:VEVENT',
      `UID:exam-${profile.id}@exammind`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${start}`,
      `DTEND;VALUE=DATE:${end}`,
      `SUMMARY:${escapeIcsText(`Exam: ${profile.name}`)}`,
      `DESCRIPTION:${escapeIcsText(examEventDescription(profile))}`,
      'TRANSP:OPAQUE',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcsText(`Exam tomorrow: ${profile.name}`)}`,
      'TRIGGER:-P1D',
      'END:VALARM',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcsText(`Exam today: ${profile.name}`)}`,
      'TRIGGER:-PT0S',
      'END:VALARM',
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function downloadExamIcs(events: ExamEvent[], filename = 'exammind-exams.ics'): boolean {
  if (typeof window === 'undefined' || events.length === 0) return false;
  const blob = new Blob([buildExamIcs(events)], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}
