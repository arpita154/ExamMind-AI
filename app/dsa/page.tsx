'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock3,
  Code2,
  ExternalLink,
  Info,
  Loader2,
  Lock,
  Map,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  StickyNote,
  Terminal,
  Trophy,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';
import {
  A2Z_ROADMAP_URL,
  dsaErrorText,
  loadDsaCentre,
  saveDsaProgress,
  type DsaDifficulty,
  type DsaProblemWithProgress,
  type DsaProgressStatus,
  type DsaTopic,
} from '@/lib/dsa-store';
import { runJavaScriptInSandbox, type SandboxResult } from '@/lib/js-sandbox';
import { supabase } from '@/lib/supabase';
import { askDsaMentor } from '@/lib/ai-client';

const DIFFICULTY_LABELS: Record<DsaDifficulty, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
};

const STATUS_LABELS: Record<DsaProgressStatus, string> = {
  not_started: 'Not started',
  attempted: 'Attempted',
  solved: 'Solved',
  revisit: 'Revisit',
};

const DIFFICULTY_CLASSES: Record<DsaDifficulty, string> = {
  easy: 'border-transparent bg-success/10 text-success',
  medium: 'border-transparent bg-warning/10 text-warning',
  hard: 'border-transparent bg-destructive/10 text-destructive',
};

const STATUS_ICONS: Record<DsaProgressStatus, typeof Circle> = {
  not_started: Circle,
  attempted: Clock3,
  solved: CheckCircle2,
  revisit: RefreshCw,
};

type RunLanguage = 'javascript' | 'python' | 'cpp';

function starterCode(problem: DsaProblemWithProgress, language: RunLanguage = 'javascript'): string {
  if (language === 'python') {
    return `# ${problem.title}
import sys

def solve() -> None:
    data = sys.stdin.read().strip().split()
    # TODO: parse data and print the result
    print(data)

if __name__ == "__main__":
    solve()
`;
  }
  if (language === 'cpp') {
    return `// ${problem.title}
#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    // TODO: read input with cin and print the result
    return 0;
}
`;
  }
  return `// ${problem.title}
// \`stdin\` contains the sample input (or your own input).
// Read it, compute the answer, and print with console.log.

const data = stdin.trim();

// TODO: parse \`data\` and print the result.
console.log(data);
`;
}

function stepLabel(topic: DsaTopic | null | undefined): string {
  if (!topic) return 'A2Z roadmap';
  return topic.a2zStep ? `A2Z step ${topic.a2zStep}` : 'A2Z roadmap';
}

export default function DsaPage() {
  const [topics, setTopics] = useState<DsaTopic[]>([]);
  const [problems, setProblems] = useState<DsaProblemWithProgress[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [topicSlug, setTopicSlug] = useState('');
  const [difficulty, setDifficulty] = useState<DsaDifficulty | ''>('');
  const [statusFilter, setStatusFilter] = useState<DsaProgressStatus | 'all'>('all');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [runLanguage, setRunLanguage] = useState<RunLanguage>('javascript');
  const [stdin, setStdin] = useState('');
  const [notes, setNotes] = useState('');
  const [result, setResult] = useState<SandboxResult | null>(null);
  const [running, setRunning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingNotes, setSavingNotes] = useState(false);

  const [question, setQuestion] = useState('');
  const [mentoring, setMentoring] = useState(false);
  const [mentorAnswer, setMentorAnswer] = useState<string | null>(null);
  const [mentorError, setMentorError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    loadDsaCentre()
      .then((data) => {
        if (!active) return;
        setTopics(data.topics);
        setProblems(data.problems);
        const first = data.problems[0];
        if (first) {
          setSelectedId(first.id);
          setCode(first.progress.lastCode ?? starterCode(first));
          setStdin(first.sampleInput);
          setNotes(first.progress.notes);
        }
      })
      .catch((err) => {
        if (active) setError(dsaErrorText(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const sortedTopics = useMemo(
    () => [...topics].sort((a, b) => a.sortOrder - b.sortOrder),
    [topics]
  );

  const selected = useMemo(
    () => problems.find((problem) => problem.id === selectedId) ?? null,
    [problems, selectedId]
  );

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase();
    return problems.filter((problem) => {
      if (topicSlug && problem.topicSlug !== topicSlug) return false;
      if (difficulty && problem.difficulty !== difficulty) return false;
      if (statusFilter !== 'all' && problem.progress.status !== statusFilter) return false;
      if (
        search &&
        !`${problem.title} ${problem.topicName} ${problem.prompt}`
          .toLowerCase()
          .includes(search)
      ) {
        return false;
      }
      return true;
    });
  }, [difficulty, problems, query, statusFilter, topicSlug]);

  const filteredGroups = useMemo(() => {
    return sortedTopics
      .map((topic) => {
        const all = problems.filter((problem) => problem.topicId === topic.id);
        const visible = filtered.filter((problem) => problem.topicId === topic.id);
        return {
          topic,
          visible,
          solved: all.filter((problem) => problem.progress.status === 'solved').length,
          total: all.length,
        };
      })
      .filter((group) => group.visible.length > 0);
  }, [filtered, problems, sortedTopics]);

  const topicStats = useMemo(() => {
    const map: Record<string, { solved: number; total: number }> = {};
    for (const topic of topics) {
      const rows = problems.filter((problem) => problem.topicId === topic.id);
      map[topic.id] = {
        solved: rows.filter((row) => row.progress.status === 'solved').length,
        total: rows.length,
      };
    }
    return map;
  }, [problems, topics]);

  const solved = problems.filter((problem) => problem.progress.status === 'solved').length;
  const attempted = problems.filter(
    (problem) => problem.progress.status === 'attempted'
  ).length;
  const revisit = problems.filter((problem) => problem.progress.status === 'revisit').length;
  const completion = problems.length ? Math.round((solved / problems.length) * 100) : 0;
  const hasFilters = Boolean(query || topicSlug || difficulty || statusFilter !== 'all');

  const nextUnsolved = useMemo(
    () => problems.find((problem) => problem.progress.status !== 'solved') ?? null,
    [problems]
  );
  const continueTarget = nextUnsolved ?? problems[0] ?? null;
  const continueTopic = useMemo(
    () => topics.find((topic) => topic.id === continueTarget?.topicId) ?? null,
    [continueTarget, topics]
  );
  const currentStep = continueTopic?.a2zStep ?? 1;
  const totalSteps = topics.length || 19;

  const selectedTopic = useMemo(
    () => topics.find((topic) => topic.id === selected?.topicId) ?? null,
    [selected, topics]
  );

  const filteredIndex = selected
    ? filtered.findIndex((problem) => problem.id === selected.id)
    : -1;
  const previousProblem = filteredIndex > 0 ? filtered[filteredIndex - 1] : null;
  const nextProblem =
    filteredIndex >= 0 && filteredIndex < filtered.length - 1
      ? filtered[filteredIndex + 1]
      : null;

  const handleSelect = (problem: DsaProblemWithProgress) => {
    setSelectedId(problem.id);
    setRunLanguage('javascript');
    setCode(problem.progress.lastCode ?? starterCode(problem, 'javascript'));
    setStdin(problem.sampleInput);
    setNotes(problem.progress.notes);
    setResult(null);
    setMentorAnswer(null);
    setMentorError(null);
    setQuestion('');
    setActionError(null);
  };

  const updateProgressLocally = (
    problemId: string,
    patch: Partial<DsaProblemWithProgress['progress']>
  ) => {
    setProblems((prev) =>
      prev.map((problem) =>
        problem.id === problemId
          ? { ...problem, progress: { ...problem.progress, ...patch } }
          : problem
      )
    );
  };

  const handleRun = async () => {
    if (running) return;
    setRunning(true);
    setResult(null);
    setActionError(null);
    try {
      let output: SandboxResult;
      if (runLanguage === 'javascript') {
        output = await runJavaScriptInSandbox(code, stdin, 3_000);
      } else {
        const { data: sessionData } = await supabase.auth.getSession();
        const res = await fetch('/api/dsa/run', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${sessionData.session?.access_token ?? ''}`,
          },
          body: JSON.stringify({ language: runLanguage, code, stdin }),
        });
        const payload = (await res.json().catch(() => ({}))) as {
          stdout?: string;
          stderr?: string;
          timedOut?: boolean;
          durationMs?: number;
          error?: string;
        };
        if (!res.ok) throw new Error(payload.error || 'The server runner is unavailable.');
        const logs: SandboxResult['logs'] = [];
        if (payload.stdout) logs.push({ level: 'log', text: payload.stdout.replace(/\n$/, '') });
        if (payload.stderr) logs.push({ level: 'error', text: payload.stderr.replace(/\n$/, '') });
        output = {
          logs,
          error: null,
          timedOut: Boolean(payload.timedOut),
          durationMs: payload.durationMs ?? 0,
        };
      }
      setResult(output);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'The browser sandbox could not run this code.'
      );
    } finally {
      setRunning(false);
    }
  };

  const handleSaveCode = async () => {
    if (!selected || saving) return;
    setSaving(true);
    setActionError(null);
    setNotice(null);
    try {
      await saveDsaProgress(selected.id, { lastCode: code });
      updateProgressLocally(selected.id, { lastCode: code });
      setNotice('Code saved to your account.');
    } catch (err) {
      setActionError(dsaErrorText(err));
    } finally {
      setSaving(false);
    }
  };

  const handleStatus = async (status: DsaProgressStatus) => {
    if (!selected) return;
    setActionError(null);
    setNotice(null);
    const previous = selected.progress.status;
    updateProgressLocally(selected.id, { status });
    try {
      await saveDsaProgress(selected.id, { status });
      setNotice(`Marked as ${STATUS_LABELS[status].toLowerCase()}.`);
    } catch (err) {
      updateProgressLocally(selected.id, { status: previous });
      setActionError(dsaErrorText(err));
    }
  };

  const handleSaveNotes = async () => {
    if (!selected || savingNotes) return;
    setSavingNotes(true);
    setActionError(null);
    setNotice(null);
    try {
      await saveDsaProgress(selected.id, { notes });
      updateProgressLocally(selected.id, { notes });
      setNotice('Notes saved.');
    } catch (err) {
      setActionError(dsaErrorText(err));
    } finally {
      setSavingNotes(false);
    }
  };

  const handleAskMentor = async (event: FormEvent) => {
    event.preventDefault();
    if (!selected || mentoring) return;
    const text = question.trim();
    if (!text) return;
    setMentoring(true);
    setMentorError(null);
    setMentorAnswer(null);
    try {
      const response = await askDsaMentor(selected.id, text, code);
      setMentorAnswer(response.feedback);
    } catch (err) {
      setMentorError(err instanceof Error ? err.message : 'The DSA mentor failed.');
    } finally {
      setMentoring(false);
    }
  };

  const resetFilters = () => {
    setQuery('');
    setTopicSlug('');
    setDifficulty('');
    setStatusFilter('all');
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-3xl font-bold tracking-tight">DSA practice</h1>
              <Badge variant="outline" className="gap-1 border-primary/30 bg-primary/5 text-primary">
                <Map className="h-3 w-3" />
                Striver A2Z roadmap
              </Badge>
            </div>
            <p className="mt-2 max-w-3xl text-muted-foreground">
              Follow the A2Z module order from sorting to tries and advanced strings. Each step
              has an ExamMind-authored practice problem, so the sheet stays a linked roadmap
              while every problem statement here remains original.
            </p>
          </div>
          <a href={A2Z_ROADMAP_URL} target="_blank" rel="noreferrer noopener">
            <Button variant="outline" className="gap-1.5">
              Official A2Z sheet
              <ExternalLink className="h-4 w-4" />
            </Button>
          </a>
        </div>

        {notice && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-success/30 bg-success/10 px-4 py-3 text-sm text-success">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
        {actionError && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{actionError}</span>
          </div>
        )}

        {continueTarget && (
          <Card className="mb-6 overflow-hidden border-primary/20 bg-gradient-to-br from-primary/10 via-background to-chart-2/5">
            <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                <Trophy className="h-7 w-7" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-bold">
                    {nextUnsolved ? 'Your next A2Z step' : 'Roadmap complete — time to revise'}
                  </p>
                  <Badge variant="secondary" className="text-[10px]">
                    Step {currentStep} of {totalSteps}
                  </Badge>
                  {continueTopic && (
                    <Badge variant="outline" className="text-[10px]">
                      {continueTopic.name}
                    </Badge>
                  )}
                </div>
                <p className="mt-1 truncate text-sm text-muted-foreground">
                  {nextUnsolved
                    ? `${continueTarget.title} · about ${continueTarget.estimatedMinutes} min`
                    : 'Pick any solved problem and rewrite the solution from memory.'}
                </p>
                <div className="mt-3 flex items-center gap-3">
                  <Progress value={completion} className="h-2 max-w-md" />
                  <span className="shrink-0 text-xs font-semibold text-muted-foreground">
                    {solved}/{problems.length || 0} solved
                  </span>
                </div>
              </div>
              <Button onClick={() => handleSelect(continueTarget)} className="shrink-0 gap-1.5">
                {nextUnsolved ? 'Continue' : 'Review'}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </CardContent>
          </Card>
        )}

        <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: 'A2Z problems', value: problems.length, icon: BookOpen },
            { label: 'Solved', value: solved, icon: CheckCircle2 },
            { label: 'Attempted', value: attempted, icon: Clock3 },
            { label: 'Completion', value: `${completion}%`, icon: RefreshCw },
          ].map((stat) => (
            <Card key={stat.label}>
              <CardContent className="flex items-center gap-3 p-4">
                <div className="rounded-lg bg-primary/10 p-2 text-primary">
                  <stat.icon className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">{stat.label}</p>
                  <p className="text-xl font-bold">{stat.value}</p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card className="mb-6">
          <CardContent className="p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  A2Z study path
                </p>
                <p className="text-xs text-muted-foreground">
                  Click a step to focus the problem list. Progress is saved per problem.
                </p>
              </div>
              {topicSlug && (
                <Button variant="ghost" size="sm" onClick={() => setTopicSlug('')}>
                  Show all steps
                </Button>
              )}
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {sortedTopics.map((topic, index) => {
                const stats = topicStats[topic.id] ?? { solved: 0, total: 0 };
                const percent = stats.total ? Math.round((stats.solved / stats.total) * 100) : 0;
                const active = topicSlug === topic.slug;
                return (
                  <button
                    key={topic.id}
                    type="button"
                    onClick={() => setTopicSlug(active ? '' : topic.slug)}
                    className={cn(
                      'min-w-[150px] rounded-xl border p-3 text-left transition-all',
                      active
                        ? 'border-primary/50 bg-primary/10 shadow-sm'
                        : 'border-border/60 bg-background hover:border-primary/30 hover:bg-muted/40'
                    )}
                    aria-pressed={active}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
                        Step {topic.a2zStep ?? index + 1}
                      </span>
                      {percent === 100 && <CheckCircle2 className="h-3.5 w-3.5 text-success" />}
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-xs font-semibold leading-snug">
                      {topic.name}
                    </p>
                    <div className="mt-2 flex items-center gap-2">
                      <Progress value={percent} className="h-1" />
                      <span className="shrink-0 text-[10px] text-muted-foreground">
                        {stats.solved}/{stats.total}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <Card className="mb-6">
          <CardContent className="p-4">
            <div className="grid gap-2 md:grid-cols-[1fr_180px_140px_150px_auto]">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search problems..."
                  className="pl-9"
                  aria-label="Search DSA problems"
                />
              </div>
              <select
                value={topicSlug}
                onChange={(event) => setTopicSlug(event.target.value)}
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                aria-label="Filter by A2Z step"
              >
                <option value="">All A2Z steps</option>
                {sortedTopics.map((topic, index) => (
                  <option key={topic.id} value={topic.slug}>
                    {topic.a2zStep ?? index + 1}. {topic.name}
                  </option>
                ))}
              </select>
              <select
                value={difficulty}
                onChange={(event) =>
                  setDifficulty(event.target.value as DsaDifficulty | '')
                }
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                aria-label="Filter by difficulty"
              >
                <option value="">All levels</option>
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
              <select
                value={statusFilter}
                onChange={(event) =>
                  setStatusFilter(event.target.value as DsaProgressStatus | 'all')
                }
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                aria-label="Filter by status"
              >
                <option value="all">All statuses</option>
                {Object.entries(STATUS_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                variant="outline"
                onClick={resetFilters}
                disabled={!hasFilters}
              >
                Reset
              </Button>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {filtered.length} of {problems.length} problems
              {loading && <Loader2 className="ml-2 inline h-3 w-3 animate-spin" />}
              {revisit > 0 && ` · ${revisit} marked for revisit`}
            </p>
          </CardContent>
        </Card>

        {error && (
          <Card className="mb-6 border-destructive/30 bg-destructive/5">
            <CardContent className="flex items-start gap-3 p-4">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <div>
                <p className="text-sm font-semibold text-destructive">
                  Could not load the DSA centre
                </p>
                <p className="mt-1 text-xs text-muted-foreground">{error}</p>
              </div>
            </CardContent>
          </Card>
        )}

        <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
          <aside className="lg:col-span-1">
            <Card className="lg:sticky lg:top-20">
              <CardContent className="p-2">
                {loading && problems.length === 0 && (
                  <div className="flex items-center justify-center py-12">
                    <Loader2 className="h-5 w-5 animate-spin text-primary" />
                  </div>
                )}
                {!loading && filtered.length === 0 && !error && (
                  <p className="px-3 py-8 text-center text-xs text-muted-foreground">
                    {hasFilters ? 'No problems match these filters.' : 'No problems available.'}
                  </p>
                )}
                <div className="max-h-[68vh] space-y-4 overflow-y-auto pr-1">
                  {filteredGroups.map(({ topic, visible, solved: topicSolved, total }) => (
                    <div key={topic.id}>
                      <div className="mb-1.5 flex items-center justify-between gap-2 px-2">
                        <div className="min-w-0">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-primary">
                            Step {topic.a2zStep ?? sortedTopics.indexOf(topic) + 1}
                          </p>
                          <p className="truncate text-xs font-semibold">{topic.name}</p>
                        </div>
                        <span className="shrink-0 text-[10px] text-muted-foreground">
                          {topicSolved}/{total}
                        </span>
                      </div>
                      <div className="space-y-1">
                        {visible.map((problem) => {
                          const StatusIcon = STATUS_ICONS[problem.progress.status];
                          return (
                            <button
                              key={problem.id}
                              type="button"
                              onClick={() => handleSelect(problem)}
                              className={cn(
                                'w-full rounded-lg border p-3 text-left transition-colors',
                                selectedId === problem.id
                                  ? 'border-primary/40 bg-primary/5'
                                  : 'border-transparent hover:bg-muted/50'
                              )}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span className="text-sm font-semibold leading-snug">
                                  {problem.title}
                                </span>
                                <StatusIcon
                                  className={cn(
                                    'mt-0.5 h-3.5 w-3.5 shrink-0',
                                    problem.progress.status === 'solved'
                                      ? 'text-success'
                                      : problem.progress.status === 'revisit'
                                        ? 'text-warning'
                                        : 'text-muted-foreground'
                                  )}
                                />
                              </div>
                              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    'px-1.5 py-0 text-[10px]',
                                    DIFFICULTY_CLASSES[problem.difficulty]
                                  )}
                                >
                                  {DIFFICULTY_LABELS[problem.difficulty]}
                                </Badge>
                                <span className="text-[10px] text-muted-foreground">
                                  ~{problem.estimatedMinutes} min
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </aside>

          <section className="min-w-0">
            {!selected ? (
              <Card className="border-dashed">
                <CardContent className="flex flex-col items-center justify-center py-20 text-center">
                  <Code2 className="mb-3 h-8 w-8 text-muted-foreground" />
                  <p className="text-sm font-semibold">Select a problem</p>
                  <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                    Select a problem from the list to view its statement and start practising.
                  </p>
                </CardContent>
              </Card>
            ) : (
              <Card>
                <CardContent className="p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={selected.a2zUrl || A2Z_ROADMAP_URL}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="inline-flex"
                      >
                        <Badge
                          variant="outline"
                          className="gap-1 border-primary/30 bg-primary/5 text-primary"
                        >
                          {stepLabel(selectedTopic)}
                          <ExternalLink className="h-3 w-3" />
                        </Badge>
                      </a>
                      <Badge variant="secondary">{selected.topicName}</Badge>
                      <Badge
                        variant="outline"
                        className={DIFFICULTY_CLASSES[selected.difficulty]}
                      >
                        {DIFFICULTY_LABELS[selected.difficulty]}
                      </Badge>
                      <Badge variant="outline">~{selected.estimatedMinutes} min</Badge>
                      <Badge variant="outline">ExamMind original</Badge>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => previousProblem && handleSelect(previousProblem)}
                        disabled={!previousProblem}
                        className="gap-1"
                      >
                        <ChevronLeft className="h-4 w-4" />
                        Prev
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => nextProblem && handleSelect(nextProblem)}
                        disabled={!nextProblem}
                        className="gap-1"
                      >
                        Next
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                  <h2 className="mt-3 text-2xl font-bold tracking-tight">{selected.title}</h2>
                  <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
                    {selected.prompt}
                  </p>

                  <details className="mt-4 rounded-lg border border-border/60 bg-muted/20 p-3">
                    <summary className="cursor-pointer text-xs font-semibold">
                      Show a hint
                    </summary>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {selected.hint ?? 'Try writing the smallest example by hand first.'}
                    </p>
                  </details>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div>
                      <p className="mb-1 text-xs font-semibold">Sample input</p>
                      <pre className="overflow-x-auto rounded-lg border border-border/60 bg-muted/40 p-3 text-xs">
                        {selected.sampleInput || '(none)'}
                      </pre>
                    </div>
                    <div>
                      <p className="mb-1 text-xs font-semibold">Sample output</p>
                      <pre className="overflow-x-auto rounded-lg border border-border/60 bg-muted/40 p-3 text-xs">
                        {selected.sampleOutput || '(none)'}
                      </pre>
                    </div>
                  </div>

                  <div className="mt-6 rounded-lg border border-primary/20 bg-primary/5 p-3">
                    <div className="flex items-start gap-2">
                      <Lock className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                      <div>
                        <p className="text-xs font-semibold">Sandboxed code runner</p>
                        <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                          JavaScript runs in a browser worker sandbox. Python and C++ run on the
                          server inside a one-shot Docker container with no network, memory/CPU
                          caps and a hard timeout. Results are not stored and cannot prove
                          correctness against hidden tests.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4">
                    <div className="mb-1 flex items-center justify-between">
                      <label htmlFor="dsa-code" className="text-xs font-semibold">
                        Solution (
                        {runLanguage === 'javascript' ? 'JavaScript' : runLanguage === 'python' ? 'Python' : 'C++'})
                      </label>
                      <span className="inline-flex items-center gap-2">
                        <select
                          aria-label="Programming language"
                          value={runLanguage}
                          onChange={(e) => {
                            const lang = e.target.value as RunLanguage;
                            setRunLanguage(lang);
                            setCode(starterCode(selected, lang));
                            setResult(null);
                          }}
                          className="rounded-md border bg-background px-2 py-1 text-[11px]"
                        >
                          <option value="javascript">JavaScript</option>
                          <option value="python">Python</option>
                          <option value="cpp">C++</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => setCode(starterCode(selected, runLanguage))}
                          className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Reset to starter
                        </button>
                      </span>
                    </div>
                    <Textarea
                      id="dsa-code"
                      value={code}
                      onChange={(event) => setCode(event.target.value)}
                      spellCheck={false}
                      rows={14}
                      className="min-h-[260px] font-mono text-xs leading-relaxed"
                      aria-label="Solution code"
                    />
                  </div>

                  <div className="mt-3">
                    <div className="mb-1 flex items-center justify-between">
                      <label htmlFor="dsa-stdin" className="text-xs font-semibold">
                        Input (stdin)
                      </label>
                      <button
                        type="button"
                        onClick={() => setStdin(selected.sampleInput)}
                        className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
                      >
                        Use sample input
                      </button>
                    </div>
                    <Textarea
                      id="dsa-stdin"
                      value={stdin}
                      onChange={(event) => setStdin(event.target.value)}
                      spellCheck={false}
                      rows={4}
                      className="font-mono text-xs"
                      aria-label="Standard input"
                    />
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button onClick={handleRun} disabled={running} className="gap-1.5">
                      {running ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Play className="h-4 w-4" />
                      )}
                      {running ? 'Running...' : 'Run in sandbox'}
                    </Button>
                    <Button
                      variant="outline"
                      onClick={handleSaveCode}
                      disabled={saving}
                      className="gap-1.5"
                    >
                      {saving ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="h-4 w-4" />
                      )}
                      Save code
                    </Button>
                  </div>

                  {result && (
                    <div className="mt-4 rounded-lg border border-border bg-slate-950 p-4 text-slate-100">
                      <div className="mb-2 flex items-center gap-2 text-xs font-semibold">
                        <Terminal className="h-3.5 w-3.5" />
                        Sandbox output
                        <span className="font-normal text-slate-400">
                          {result.durationMs} ms
                        </span>
                      </div>
                      {result.timedOut && (
                        <p className="mb-2 text-xs text-amber-300">
                          Stopped at the time limit. Check for an infinite loop.
                        </p>
                      )}
                      {result.logs.length > 0 && (
                        <pre className="max-h-64 overflow-auto whitespace-pre-wrap font-mono text-xs">
                          {result.logs
                            .map((log) =>
                              log.level === 'error'
                                ? `[error] ${log.text}`
                                : log.level === 'warn'
                                  ? `[warn] ${log.text}`
                                  : log.text
                            )
                            .join('\n')}
                        </pre>
                      )}
                      {result.error && (
                        <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap font-mono text-xs text-red-300">
                          {result.error}
                        </pre>
                      )}
                      {!result.timedOut && !result.error && result.logs.length === 0 && (
                        <p className="text-xs text-slate-400">
                          No output. Print your result (console.log / print / std::cout).
                        </p>
                      )}
                    </div>
                  )}

                  <div className="mt-6 border-t border-border pt-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold">Your progress</p>
                      <p className="text-[11px] text-muted-foreground">
                        Solving here also feeds Community effort points.
                      </p>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {(Object.keys(STATUS_LABELS) as DsaProgressStatus[]).map((status) => {
                        const StatusIcon = STATUS_ICONS[status];
                        return (
                          <Button
                            key={status}
                            size="sm"
                            variant={selected.progress.status === status ? 'default' : 'outline'}
                            onClick={() => handleStatus(status)}
                            className="gap-1.5 text-xs"
                          >
                            <StatusIcon className="h-3.5 w-3.5" />
                            {STATUS_LABELS[status]}
                          </Button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="mt-5">
                    <div className="mb-1 flex items-center gap-1.5">
                      <StickyNote className="h-4 w-4 text-primary" />
                      <label htmlFor="dsa-notes" className="text-xs font-semibold">
                        Private notes
                      </label>
                    </div>
                    <Textarea
                      id="dsa-notes"
                      value={notes}
                      onChange={(event) => setNotes(event.target.value)}
                      rows={3}
                      maxLength={20000}
                      placeholder="Key invariant, edge cases, or a reminder for your next attempt..."
                      className="text-sm"
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleSaveNotes}
                      disabled={savingNotes}
                      className="mt-2 gap-1.5"
                    >
                      {savingNotes && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Save notes
                    </Button>
                  </div>

                  <div className="mt-6 rounded-lg border border-border/60 p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <Sparkles className="h-4 w-4 text-primary" />
                      <p className="text-sm font-semibold">AI mentor</p>
                      <Badge variant="outline">Uses your AI provider</Badge>
                    </div>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Ask for a hint or a review of your approach. The mentor sees this problem
                      and your current editor code; it cannot run the code.
                    </p>
                    <form onSubmit={handleAskMentor} className="mt-3 flex flex-col gap-2 sm:flex-row">
                      <Input
                        value={question}
                        onChange={(event) => setQuestion(event.target.value)}
                        placeholder="e.g. My loop misses duplicates. What invariant should I track?"
                        maxLength={1000}
                        aria-label="Ask the DSA mentor"
                      />
                      <Button
                        type="submit"
                        disabled={mentoring || !question.trim()}
                        className="shrink-0 gap-1.5"
                      >
                        {mentoring ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Sparkles className="h-4 w-4" />
                        )}
                        {mentoring ? 'Thinking...' : 'Ask'}
                      </Button>
                    </form>
                    {mentorError && (
                      <p className="mt-2 flex items-start gap-1.5 text-xs text-destructive">
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        {mentorError}
                      </p>
                    )}
                    {mentorAnswer && (
                      <p className="mt-3 whitespace-pre-wrap rounded-lg border border-border/60 bg-muted/30 p-3 text-sm">
                        {mentorAnswer}
                      </p>
                    )}
                  </div>

                  <p className="mt-4 flex items-start gap-1.5 text-[11px] text-muted-foreground">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    Progress, saved code, and notes are private to your account. Running code
                    does not mark a problem solved; use the progress buttons. The A2Z sheet is
                    linked for the full third-party problem list; this page does not copy its
                    problem text.
                  </p>
                </CardContent>
              </Card>
            )}
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
