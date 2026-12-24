'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  GraduationCap,
  Loader2,
  ArrowRight,
  Target,
  BookOpen,
  Award,
  Plus,
  Check,
  AlertCircle,
  CalendarDays,
} from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import {
  countdownBadgeClass,
  examCountdown,
  formatExamDate,
  isDateOnly,
  resolveExamDate,
  saveExamDate,
} from '@/lib/exam-calendar';

interface ExamProfile {
  id: string;
  name: string;
  education_level: string;
  class_or_degree: string | null;
  subject: string;
  total_marks: number;
  duration_minutes: number;
  language: string;
  is_active: boolean;
  exam_date?: string | null;
}

const presetProfiles = [
  { name: 'B.Tech CSE — Operating Systems', education_level: 'college', class_or_degree: 'B.Tech CSE', subject: 'Operating Systems', total_marks: 70, duration_minutes: 180 },
  { name: 'Class 12 — Physics', education_level: 'school', class_or_degree: 'Class 12', subject: 'Physics', total_marks: 80, duration_minutes: 180 },
  { name: 'JEE — Mathematics', education_level: 'competitive', class_or_degree: 'JEE Main', subject: 'Mathematics', total_marks: 100, duration_minutes: 180 },
  { name: 'GATE — Computer Science', education_level: 'competitive', class_or_degree: 'GATE CSE', subject: 'Computer Science', total_marks: 100, duration_minutes: 180 },
  { name: 'NEET — Biology', education_level: 'competitive', class_or_degree: 'NEET', subject: 'Biology', total_marks: 720, duration_minutes: 200 },
  { name: 'UPSC — General Studies', education_level: 'competitive', class_or_degree: 'UPSC CSE', subject: 'General Studies', total_marks: 200, duration_minutes: 120 },
];

const levelConfig = {
  school: { label: 'School', icon: BookOpen, color: 'text-chart-2' },
  college: { label: 'College', icon: GraduationCap, color: 'text-primary' },
  competitive: { label: 'Competitive', icon: Award, color: 'text-chart-5' },
};

export default function ExamProfilePage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [profiles, setProfiles] = useState<ExamProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showCustom, setShowCustom] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customSubject, setCustomSubject] = useState('');
  const [customLevel, setCustomLevel] = useState('college');
  const [customDegree, setCustomDegree] = useState('');
  const [customMarks, setCustomMarks] = useState(70);
  const [customDuration, setCustomDuration] = useState(180);
  const [customExamDate, setCustomExamDate] = useState('');
  const [creating, setCreating] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/signin');
    }
  }, [authLoading, user, router]);

  useEffect(() => {
    if (!user) return;
    loadProfiles();
  }, [user]);

  const loadProfiles = async () => {
    setLoading(true);
    const { data } = await supabase
      .from('exam_profiles')
      .select('*')
      .order('created_at', { ascending: false });
    setProfiles(data ?? []);

    const { data: selection } = await supabase
      .from('user_exam_selection')
      .select('exam_profile_id')
      .maybeSingle();
    if (selection) setSelectedProfileId(selection.exam_profile_id);

    setLoading(false);
  };

  const handleSelectProfile = async (profileId: string) => {
    setSaving(true);
    setPageError(null);
    const { error: deleteError } = await supabase
      .from('user_exam_selection')
      .delete()
      .eq('user_id', user!.id);
    if (deleteError) {
      setPageError(deleteError.message);
      setSaving(false);
      return;
    }

    const { error: insertError } = await supabase
      .from('user_exam_selection')
      .insert({ user_id: user!.id, exam_profile_id: profileId });
    if (insertError) {
      setPageError(insertError.message);
      setSaving(false);
      return;
    }
    setSelectedProfileId(profileId);
    setSaving(false);
    router.push('/dashboard');
  };

  const handleCreatePreset = async (preset: (typeof presetProfiles)[number]) => {
    setCreating(true);
    setPageError(null);
    const { data, error } = await supabase
      .from('exam_profiles')
      .insert({
        user_id: user!.id,
        name: preset.name,
        education_level: preset.education_level,
        class_or_degree: preset.class_or_degree,
        subject: preset.subject,
        total_marks: preset.total_marks,
        duration_minutes: preset.duration_minutes,
      })
      .select()
      .single();
    if (error || !data) {
      setPageError(error?.message ?? 'Could not create the exam profile.');
      setCreating(false);
      return;
    }
    await handleSelectProfile(data.id);
    setCreating(false);
  };

  const handleCreateCustom = async () => {
    if (!customName.trim() || !customSubject.trim()) return;
    setCreating(true);
    setPageError(null);
    const basePayload = {
      user_id: user!.id,
      name: customName.trim(),
      education_level: customLevel,
      class_or_degree: customDegree.trim() || null,
      subject: customSubject.trim(),
      total_marks: customMarks,
      duration_minutes: customDuration,
    };
    const cleanExamDate = isDateOnly(customExamDate) ? customExamDate : null;

    // Try saving the exam date directly; if this deployment's table predates
    // the `exam_date` column, create the profile first and keep the date on
    // this device instead of losing the whole profile.
    let { data, error } = await supabase
      .from('exam_profiles')
      .insert({ ...basePayload, exam_date: cleanExamDate })
      .select()
      .single();

    if (error && cleanExamDate && /exam_date/i.test(error.message ?? '')) {
      const retry = await supabase
        .from('exam_profiles')
        .insert(basePayload)
        .select()
        .single();
      data = retry.data;
      error = retry.error;
      if (data) await saveExamDate(user!.id, data.id, cleanExamDate);
    }

    if (error || !data) {
      setPageError(error?.message ?? 'Could not create the exam profile.');
      setCreating(false);
      return;
    }
    await handleSelectProfile(data.id);
    setCreating(false);
  };

  if (authLoading || loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) return null;

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="mb-8 text-center">
          <h1 className="flex items-center justify-center gap-3 text-3xl font-bold tracking-tight">
            <Target className="h-8 w-8 text-primary" />
            Choose Your Exam
          </h1>
          <p className="mt-2 text-muted-foreground">
            Select an exam profile to personalize your study experience. You can change this anytime.
          </p>
          <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-xs font-medium text-primary">
            <CalendarDays className="h-3.5 w-3.5" />
            Add each exam&apos;s date below to get a countdown, calendar reminders and alerts.
          </p>
        </div>

        {pageError && (
          <div className="mb-6 flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{pageError}</span>
          </div>
        )}

        {/* Existing profiles */}
        {profiles.length > 0 && (
          <div className="mb-8">
            <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-muted-foreground">Your Exam Profiles</h2>
            <div className="space-y-3">
              {profiles.map((p) => {
                const config = levelConfig[p.education_level as keyof typeof levelConfig] ?? levelConfig.college;
                const Icon = config.icon;
                const isSelected = selectedProfileId === p.id;
                return (
                  <Card key={p.id} className={cn('border-border/60 transition-all', isSelected && 'border-primary/40 bg-primary/5')}>
                    <CardContent className="p-4">
                      <div className="flex items-center gap-4">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                          <Icon className={cn('h-5 w-5', config.color)} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">{p.name}</p>
                          <p className="text-xs text-muted-foreground">{p.subject} • {p.total_marks} marks • {p.duration_minutes} min</p>
                        </div>
                        <Button
                          size="sm"
                          variant={isSelected ? 'secondary' : 'outline'}
                          onClick={() => handleSelectProfile(p.id)}
                          disabled={saving}
                          className="gap-1.5"
                        >
                          {isSelected ? <><Check className="h-3.5 w-3.5" /> Active</> : 'Select'}
                        </Button>
                      </div>
                      <ExamDateEditor
                        profile={p}
                        userId={user.id}
                        onSaved={(id, examDate) =>
                          setProfiles((prev) =>
                            prev.map((item) => (item.id === id ? { ...item, exam_date: examDate } : item))
                          )
                        }
                      />
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>
        )}

        {/* Preset profiles */}
        <div className="mb-8">
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-muted-foreground">Quick Start — Common Exams</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {presetProfiles.map((preset) => {
              const config = levelConfig[preset.education_level as keyof typeof levelConfig];
              const Icon = config.icon;
              return (
                <button
                  key={preset.name}
                  onClick={() => handleCreatePreset(preset)}
                  disabled={creating}
                  className="group flex items-start gap-3 rounded-xl border border-border/60 bg-card p-4 text-left transition-all hover:border-primary/30 hover:shadow-sm disabled:opacity-50"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                    <Icon className={cn('h-4.5 w-4.5', config.color)} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">{preset.name}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{preset.subject} • {preset.total_marks} marks</p>
                    <div className="mt-2 flex items-center gap-1.5">
                      <Badge variant="outline" className="text-[10px]">{config.label}</Badge>
                      <Plus className="h-3 w-3 text-muted-foreground" />
                      <span className="text-[10px] text-muted-foreground group-hover:text-primary">Click to create</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom profile */}
        <Card className="border-border/60">
          <CardContent className="p-5">
            <button
              onClick={() => setShowCustom(!showCustom)}
              className="flex w-full items-center gap-3 text-left"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-chart-4/10">
                <Plus className="h-5 w-5 text-chart-4" />
              </div>
              <div className="flex-1">
                <p className="text-sm font-semibold">Create Custom Exam Profile</p>
                <p className="text-xs text-muted-foreground">For any exam not listed above</p>
              </div>
            </button>

            {showCustom && (
              <div className="mt-6 space-y-4 animate-slide-down">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="customName">Exam Name</Label>
                    <Input id="customName" placeholder="e.g., SSC — General Awareness" value={customName} onChange={(e) => setCustomName(e.target.value)} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="customSubject">Subject</Label>
                    <Input id="customSubject" placeholder="e.g., General Awareness" value={customSubject} onChange={(e) => setCustomSubject(e.target.value)} />
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="customDegree">Class / Degree</Label>
                    <Input id="customDegree" placeholder="e.g., Class 10, B.Tech ECE" value={customDegree} onChange={(e) => setCustomDegree(e.target.value)} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="customLevel">Education Level</Label>
                    <select
                      id="customLevel"
                      value={customLevel}
                      onChange={(e) => setCustomLevel(e.target.value)}
                      className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <option value="school">School (Class 6-12)</option>
                      <option value="college">College (B.Tech, BCA, B.Sc.)</option>
                      <option value="competitive">Competitive (JEE, NEET, UPSC, GATE, etc.)</option>
                    </select>
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="customMarks">Total Marks</Label>
                    <Input id="customMarks" type="number" value={customMarks} onChange={(e) => setCustomMarks(Number(e.target.value))} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="customDuration">Duration (minutes)</Label>
                    <Input id="customDuration" type="number" value={customDuration} onChange={(e) => setCustomDuration(Number(e.target.value))} />
                  </div>
                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="customExamDate">Exam date (for the study plan)</Label>
                    <Input id="customExamDate" type="date" value={customExamDate} onChange={(e) => setCustomExamDate(e.target.value)} />
                  </div>
                </div>
                <Button onClick={handleCreateCustom} disabled={creating || !customName || !customSubject} className="gap-2">
                  {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
                  Create & Select Profile
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function ExamDateEditor({
  profile,
  userId,
  onSaved,
}: {
  profile: ExamProfile;
  userId: string;
  onSaved: (profileId: string, examDate: string | null) => void;
}) {
  const initial = resolveExamDate(userId, profile) ?? '';
  const [value, setValue] = useState(initial);
  const [savedValue, setSavedValue] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [localOnly, setLocalOnly] = useState(false);

  useEffect(() => {
    const next = resolveExamDate(userId, { id: profile.id, exam_date: profile.exam_date }) ?? '';
    setValue(next);
    setSavedValue(next);
  }, [userId, profile.id, profile.exam_date]);

  const dirty = value !== savedValue;
  const countdown = isDateOnly(savedValue) ? examCountdown(savedValue) : null;

  const save = async () => {
    if (!dirty) return;
    setSaving(true);
    setError(null);
    const result = await saveExamDate(userId, profile.id, value || null);
    setSaving(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    setSavedValue(value);
    setLocalOnly(result.localOnly);
    onSaved(profile.id, value || null);
  };

  return (
    <div className="mt-3 rounded-xl border border-border/60 bg-muted/30 p-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
            <CalendarDays className="h-4 w-4 text-primary" />
            Exam date
          </span>
          {isDateOnly(savedValue) ? (
            <>
              <span className="text-muted-foreground">{formatExamDate(savedValue)}</span>
              {countdown && (
                <Badge variant="outline" className={cn('text-[10px]', countdownBadgeClass(countdown.tone))}>
                  {countdown.label}
                </Badge>
              )}
            </>
          ) : (
            <span className="text-muted-foreground">Not set yet — pick the day your exam is on.</span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Input
            type="date"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setError(null);
            }}
            aria-label={`Exam date for ${profile.name}`}
            className="h-9 w-[158px] text-xs"
          />
          <Button
            type="button"
            size="sm"
            variant={dirty ? 'default' : 'outline'}
            onClick={save}
            disabled={!dirty || saving}
            className="h-9 gap-1.5"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : dirty ? (
              <Check className="h-3.5 w-3.5" />
            ) : null}
            {saving ? 'Saving…' : dirty ? 'Save date' : isDateOnly(savedValue) ? 'Saved' : 'Set date'}
          </Button>
        </div>
      </div>
      {(error || localOnly) && (
        <p
          className={cn(
            'mt-2 flex items-start gap-1.5 text-[11px]',
            error ? 'text-destructive' : 'text-muted-foreground'
          )}
        >
          {error ? (
            <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
          ) : (
            <Check className="mt-0.5 h-3 w-3 shrink-0 text-success" />
          )}
          <span>
            {error ??
              'Saved on this device. Your countdown, calendar export and reminders will use it right away.'}
          </span>
        </p>
      )}
    </div>
  );
}
