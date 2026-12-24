'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Loader2,
  Upload,
  MessageSquare,
  FileQuestion,
  Layers,
  ClipboardCheck,
  BarChart3,
  Map,
  PenLine,
  Calculator,
  Target,
  TrendingUp,
  Award,
  BookOpen,
  ArrowRight,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Users,
  Video,
  GraduationCap,
  Wrench,
  PlayCircle,
  Brain,
  ListTodo,
  CalendarDays,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { PixelSticker } from '@/components/PixelSticker';
import { STICKY_TONES, StickyNote } from '@/components/StickyNote';
import { useAuth } from '@/components/AuthProvider';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import {
  countdownBadgeClass,
  examCountdown,
  formatExamDate,
  resolveExamDate,
} from '@/lib/exam-calendar';

interface ExamProfile {
  id: string;
  name: string;
  education_level: string;
  class_or_degree: string | null;
  subject: string;
  total_marks: number;
  duration_minutes: number;
  exam_date?: string | null;
}

interface DocCount {
  count: number;
}

const quickActions = [
  { href: '/documents', label: 'Upload Material', icon: Upload, desc: 'Add PDFs, notes, PYQs' },
  { href: '/chat', label: 'Ask AI', icon: MessageSquare, desc: 'Get grounded answers' },
  { href: '/learn', label: 'Learn', icon: Brain, desc: 'Guided Q&A that streams' },
  { href: '/mcq', label: 'Practice MCQs', icon: FileQuestion, desc: 'Test your knowledge' },
  { href: '/flashcards', label: 'Flashcards', icon: Layers, desc: 'Spaced repetition review' },
  { href: '/written-exam', label: 'Written Practice', icon: PenLine, desc: '2/4/8 mark questions' },
  { href: '/mock-test', label: 'Mock Test', icon: ClipboardCheck, desc: 'Take a timed exam' },
  { href: '/dsa', label: 'DSA Practice', icon: Calculator, desc: 'Code, run, and revise' },
];

const exploreActions = [
  { href: '/calendar', label: 'Exam Calendar', icon: CalendarDays, desc: 'Exam day, countdown & reminders' },
  { href: '/community', label: 'Community', icon: Users, desc: 'Study groups & challenges' },
  { href: '/meet', label: 'Meet', icon: Video, desc: 'Face-to-face study rooms' },
  { href: '/classes', label: 'Classes', icon: GraduationCap, desc: 'Teach or join a class' },
  { href: '/tools', label: 'Tools', icon: Wrench, desc: 'Plans, summaries & more' },
  { href: '/videos', label: 'Watch', icon: PlayCircle, desc: 'In-app video lessons' },
  { href: '/tasks', label: 'To-Do', icon: ListTodo, desc: 'Everything due, in order' },
];

export default function DashboardPage() {
  const { user, fullName, loading: authLoading } = useAuth();
  const router = useRouter();
  const [examProfile, setExamProfile] = useState<ExamProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [docCount, setDocCount] = useState(0);
  const [hasSelection, setHasSelection] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/signin');
    }
  }, [authLoading, user, router]);

  useEffect(() => {
    if (!user) return;
    loadProfile(user.id);
  }, [user]);

  const loadProfile = async (userId: string) => {
    setLoadingProfile(true);
    const { data: selection } = await supabase
      .from('user_exam_selection')
      .select('exam_profile_id')
      .maybeSingle();

    if (selection) {
      setHasSelection(true);
      const { data: profile } = await supabase
        .from('exam_profiles')
        .select('*')
        .eq('id', selection.exam_profile_id)
        .maybeSingle();
      setExamProfile(
        profile
          ? {
              ...(profile as ExamProfile),
              exam_date: resolveExamDate(userId, profile),
            }
          : null
      );
    } else {
      setHasSelection(false);
    }

    const { count } = await supabase
      .from('documents')
      .select('*', { count: 'exact', head: true });

    setDocCount(count ?? 0);
    setLoadingProfile(false);
  };

  const examDate = examProfile?.exam_date ?? null;
  const countdown = examDate ? examCountdown(examDate) : null;

  if (authLoading || loadingProfile) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <div className="flex items-center justify-center py-24">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      </div>
    );
  }

  if (!user) return null;

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        {/* Hero */}
        <section className="paper-card tape-top relative mb-8 overflow-hidden p-6 sm:p-8">
          <div className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-primary/10 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-accent/40 blur-3xl" />
          <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <span className="sticker-chip mb-3 gap-1.5">
                <PixelSticker art="notebook" size={14} />
                your exam desk
              </span>
              <h1 className="font-display text-3xl leading-tight tracking-tight sm:text-4xl">
                Welcome back{fullName ? `, ${fullName.split(' ')[0]}` : ''}.
              </h1>
              <p className="mt-1.5 text-sm text-muted-foreground">{user.email}</p>
              <p className="mt-2 max-w-md font-hand text-lg leading-snug text-primary">
                one topic at a time — the rest can wait.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:items-start lg:items-end">
              <div aria-hidden="true" className="flex items-center gap-2">
                {(['notebook', 'clock', 'student', 'pencil'] as const).map((art) => (
                  <span
                    key={art}
                    className="flex h-9 w-9 items-center justify-center rounded-lg border-2 border-foreground/10 bg-card/90 shadow-[2px_2px_0_0_hsl(var(--foreground)/0.08)]"
                  >
                    <PixelSticker art={art} size={22} />
                  </span>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <Link href="/chat">
                  <Button className="gap-1.5">
                    <MessageSquare className="h-4 w-4" />
                    Ask AI
                  </Button>
                </Link>
                <Link href="/documents">
                  <Button variant="outline" className="gap-1.5">
                    <Upload className="h-4 w-4" />
                    Upload material
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Exam profile banner */}
        {examProfile ? (
          <Card className="card-lift mb-8 overflow-hidden">
            <CardContent className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-center gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-primary/20 to-primary/5 text-primary">
                  <Target className="h-6 w-6" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-base font-bold">{examProfile.name}</p>
                    <Badge variant="outline" className="text-[10px] capitalize">{examProfile.education_level}</Badge>
                    {countdown && examDate && (
                      <Badge variant="outline" className={cn('text-[10px]', countdownBadgeClass(countdown.tone))}>
                        {countdown.label}
                      </Badge>
                    )}
                  </div>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    {examProfile.subject} • {examProfile.total_marks} marks • {examProfile.duration_minutes} min
                    {examProfile.class_or_degree && ` • ${examProfile.class_or_degree}`}
                  </p>
                  {examDate ? (
                    <p className="mt-1.5 flex items-center gap-1.5 text-sm font-medium">
                      <CalendarDays className="h-4 w-4 text-primary" />
                      Exam on {formatExamDate(examDate)}
                    </p>
                  ) : (
                    <p className="mt-1.5 text-xs text-muted-foreground">
                      No exam date set yet.{' '}
                      <Link href="/exam-profile" className="font-semibold text-primary hover:underline">
                        Add your exam date
                      </Link>{' '}
                      to get a countdown, calendar reminders and alerts.
                    </p>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link href="/calendar">
                  <Button variant={examDate ? 'default' : 'outline'} size="sm" className="gap-1.5">
                    <CalendarDays className="h-4 w-4" />
                    Exam calendar
                  </Button>
                </Link>
                <Link href="/exam-profile">
                  <Button variant="outline" size="sm">Change exam</Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card className="mb-8 border-warning/30 bg-warning/5">
            <CardContent className="flex flex-col items-center gap-3 p-6 text-center sm:flex-row sm:text-left">
              <AlertTriangle className="h-8 w-8 shrink-0 text-warning" />
              <div className="flex-1">
                <p className="text-sm font-semibold">No exam profile selected</p>
                <p className="text-xs text-muted-foreground">Choose an exam to personalize your study experience</p>
              </div>
              <Link href="/exam-profile">
                <Button size="sm" className="gap-1.5">
                  Select exam <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            </CardContent>
          </Card>
        )}

        {/* Quick stats — pinned sticky notes */}
        <div className="mb-10 grid grid-cols-2 gap-5 lg:grid-cols-4">
          {[
            {
              label: 'Materials',
              value: String(docCount),
              hint: docCount === 0 ? 'Upload to start' : 'documents uploaded',
              icon: Upload,
              tone: 'bg-primary/15 text-primary',
            },
            {
              label: 'Status',
              value: examProfile ? 'Ready' : 'Setup',
              hint: hasSelection ? 'profile active' : 'select exam',
              icon: CheckCircle2,
              tone: 'bg-success/15 text-success',
            },
            {
              label: 'Exam Time',
              value: examProfile ? `${Math.floor(examProfile.duration_minutes / 60)}h ${examProfile.duration_minutes % 60}m` : '--',
              hint: 'duration',
              icon: Clock,
              tone: 'bg-warning/20 text-warning',
            },
            {
              label: 'Total Marks',
              value: examProfile ? String(examProfile.total_marks) : '--',
              hint: 'max score',
              icon: Award,
              tone: 'bg-chart-4/15 text-chart-4',
            },
          ].map((stat, index) => {
            const Icon = stat.icon;
            return (
              <StickyNote
                key={stat.label}
                tone={STICKY_TONES[index % 4]}
                tilt={index % 2 === 0 ? 'left' : 'right'}
                pin
                className="p-5 pt-6"
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className="sticky-muted text-xs font-semibold">{stat.label}</span>
                  <span className={cn('flex h-8 w-8 items-center justify-center rounded-lg border border-[hsl(var(--note-ink)/0.1)]', stat.tone)}>
                    <Icon className="h-4 w-4" />
                  </span>
                </div>
                <p className="font-display text-2xl font-semibold capitalize tracking-tight">{stat.value}</p>
                <p className="sticky-muted mt-0.5 text-xs">{stat.hint}</p>
              </StickyNote>
            );
          })}
        </div>

        {/* Empty state or quick actions */}
        {docCount === 0 ? (
          <Card className="notebook-page binder-holes overflow-hidden border-2 border-foreground/10 shadow-[4px_5px_0_0_hsl(var(--foreground)/0.08)]">
            <CardContent className="flex flex-col items-center justify-center py-14 pl-10 pr-5 text-center sm:py-16">
              <div aria-hidden="true" className="mb-4 flex items-center gap-2">
                <span className="flex h-11 w-11 rotate-[-4deg] items-center justify-center rounded-xl border-2 border-foreground/10 bg-card shadow-[2px_2px_0_0_hsl(var(--foreground)/0.08)]">
                  <PixelSticker art="notebook" size={28} />
                </span>
                <span className="flex h-11 w-11 rotate-[3deg] items-center justify-center rounded-xl border-2 border-foreground/10 bg-card shadow-[2px_2px_0_0_hsl(var(--foreground)/0.08)]">
                  <PixelSticker art="pencil" size={28} />
                </span>
                <span className="flex h-11 w-11 rotate-[-2deg] items-center justify-center rounded-xl border-2 border-foreground/10 bg-card shadow-[2px_2px_0_0_hsl(var(--foreground)/0.08)]">
                  <PixelSticker art="clock" size={28} />
                </span>
              </div>
              <h3 className="font-display text-xl font-semibold tracking-tight">Start by uploading study material</h3>
              <p className="mt-1 max-w-md text-sm text-muted-foreground">
                Upload your textbooks, class notes, or previous year question papers. The AI will analyze them and unlock all features.
              </p>
              <Link href="/documents" className="mt-6">
                <Button className="gap-2" size="lg">
                  <Upload className="h-4 w-4" />
                  Upload Study Material
                </Button>
              </Link>
            </CardContent>
          </Card>
        ) : (
          <>
            {/* Quick actions grid */}
            <div className="mb-8">
              <div className="mb-4 flex items-end justify-between gap-3">
                <div>
                  <p className="section-label">Quick actions</p>
                  <h2 className="mt-0.5 font-display text-xl tracking-tight">Pick up where you left off</h2>
                </div>
              </div>
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
                {quickActions.map((action, index) => {
                  const Icon = action.icon;
                  return (
                    <Link key={action.href} href={action.href} className="block h-full">
                      <StickyNote
                        tone={STICKY_TONES[index % STICKY_TONES.length]}
                        tilt={index % 2 === 0 ? 'left' : 'right'}
                        className="group h-full p-5"
                      >
                        <div className="flex items-start justify-between">
                          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[hsl(var(--note-ink)/0.08)] transition-transform duration-300 group-hover:scale-110">
                            <Icon className="h-5 w-5 text-[hsl(var(--note-ink))]" />
                          </div>
                          <ArrowRight className="h-4 w-4 -translate-x-1 text-[hsl(var(--note-ink)/0.5)] opacity-0 transition-all duration-300 group-hover:translate-x-0 group-hover:opacity-100" />
                        </div>
                        <p className="mt-3.5 font-display text-base font-semibold">{action.label}</p>
                        <p className="sticky-muted mt-0.5 text-xs">{action.desc}</p>
                      </StickyNote>
                    </Link>
                  );
                })}
              </div>
            </div>

            {/* Explore more features */}
            <div className="mb-8">
              <p className="section-label mb-4">Explore more</p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {exploreActions.map((action) => {
                  const Icon = action.icon;
                  return (
                    <Link key={action.href} href={action.href}>
                      <div className="card-lift group flex items-center gap-3 rounded-2xl border-2 border-foreground/10 bg-card p-4 shadow-[2px_3px_0_0_hsl(var(--foreground)/0.06)]">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground transition-colors group-hover:bg-accent/60 group-hover:text-accent-foreground">
                          <Icon className="h-5 w-5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold">{action.label}</span>
                          <span className="block truncate text-xs text-muted-foreground">{action.desc}</span>
                        </span>
                        <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>

            {/* Continue learning + recommended — two ruled notebook pages */}
            <div className="grid gap-6 lg:grid-cols-2">
              <Card className="notebook-page binder-holes page-curl overflow-hidden border-2 border-foreground/10 shadow-[4px_5px_0_0_hsl(var(--foreground)/0.08)]">
                <CardContent className="p-5 pb-7 pl-11 sm:pl-12">
                  <div className="mb-3 flex items-center gap-2">
                    <TrendingUp className="h-5 w-5 text-primary" />
                    <h3 className="font-display text-base font-bold tracking-tight">Continue Learning</h3>
                    <span className="ml-auto font-hand text-base leading-none text-primary">pick up here</span>
                  </div>
                  <div>
                    <Link href="/chat">
                      <div className="flex items-center gap-3 border-b-2 border-dashed border-foreground/10 px-1.5 py-3 transition-colors hover:bg-primary/5">
                        <MessageSquare className="h-4 w-4 text-muted-foreground" />
                        <span className="flex-1 text-sm font-medium">Ask a question about your material</span>
                        <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                      </div>
                    </Link>
                    <Link href="/topic-map">
                      <div className="flex items-center gap-3 border-b-2 border-dashed border-foreground/10 px-1.5 py-3 transition-colors hover:bg-primary/5">
                        <Map className="h-4 w-4 text-muted-foreground" />
                        <span className="flex-1 text-sm font-medium">View your topic map</span>
                        <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                      </div>
                    </Link>
                    <Link href="/performance">
                      <div className="flex items-center gap-3 px-1.5 py-3 transition-colors hover:bg-primary/5">
                        <BarChart3 className="h-4 w-4 text-muted-foreground" />
                        <span className="flex-1 text-sm font-medium">Check your performance</span>
                        <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                      </div>
                    </Link>
                  </div>
                </CardContent>
              </Card>

              <Card className="notebook-page binder-holes page-curl overflow-hidden border-2 border-foreground/10 shadow-[4px_5px_0_0_hsl(var(--foreground)/0.08)]">
                <CardContent className="p-5 pb-7 pl-11 sm:pl-12">
                  <div className="mb-3 flex items-center gap-2">
                    <BookOpen className="h-5 w-5 text-chart-2" />
                    <h3 className="font-display text-base font-bold tracking-tight">Recommended Next Steps</h3>
                    <span className="ml-auto font-hand text-base leading-none text-chart-2">next up</span>
                  </div>
                  <div>
                    <Link href="/mcq">
                      <div className="flex items-center gap-3 border-b-2 border-dashed border-foreground/10 px-1.5 py-3 transition-colors hover:bg-chart-2/5">
                        <FileQuestion className="h-4 w-4 text-muted-foreground" />
                        <span className="flex-1 text-sm font-medium">Generate MCQs from your material</span>
                        <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                      </div>
                    </Link>
                    <Link href="/written-exam">
                      <div className="flex items-center gap-3 border-b-2 border-dashed border-foreground/10 px-1.5 py-3 transition-colors hover:bg-chart-2/5">
                        <PenLine className="h-4 w-4 text-muted-foreground" />
                        <span className="flex-1 text-sm font-medium">Practice written answers</span>
                        <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                      </div>
                    </Link>
                    <Link href="/mock-test">
                      <div className="flex items-center gap-3 px-1.5 py-3 transition-colors hover:bg-chart-2/5">
                        <ClipboardCheck className="h-4 w-4 text-muted-foreground" />
                        <span className="flex-1 text-sm font-medium">Take a mock test</span>
                        <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                      </div>
                    </Link>
                  </div>
                </CardContent>
              </Card>
            </div>
          </>
        )}
      </div>

      <div className="mt-16">
        <Footer />
      </div>
    </div>
  );
}
