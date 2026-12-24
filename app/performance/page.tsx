'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Loader2,
  TrendingUp,
  Target,
  Award,
  Activity,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Calendar,
  AlertCircle,
} from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { getPerformanceData } from '@/lib/api';
import type { PerformanceData } from '@/lib/types';

const statusConfig = {
  strong: { label: 'Strong', icon: CheckCircle2, color: 'text-success', bg: 'bg-success/10', bar: 'bg-success' },
  moderate: { label: 'Moderate', icon: AlertTriangle, color: 'text-warning', bg: 'bg-warning/10', bar: 'bg-warning' },
  weak: { label: 'Weak', icon: XCircle, color: 'text-destructive', bg: 'bg-destructive/10', bar: 'bg-destructive' },
};

export default function PerformancePage() {
  const [data, setData] = useState<PerformanceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await getPerformanceData());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load performance data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <div className="flex items-center justify-center py-24">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <div className="mx-auto max-w-3xl px-4 py-16">
          <Card className="border-destructive/30">
            <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
              <AlertCircle className="h-7 w-7 text-destructive" />
              <p className="text-sm font-semibold">Could not load your performance</p>
              <p className="text-xs text-muted-foreground">{error ?? 'Please try again.'}</p>
              <Button size="sm" variant="outline" onClick={load}>Retry</Button>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  const hasActivity = data.totalQuestionsAttempted > 0 || data.mockTestsTaken > 0 || data.recentActivity.length > 0;
  const weakTopics = data.topicPerformance.filter((t) => t.status === 'weak');
  const strongTopics = data.topicPerformance.filter((t) => t.status === 'strong');

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-8">
          <h1 className="flex items-center gap-3 text-3xl font-bold tracking-tight">
            <BarChart3 className="h-8 w-8 text-primary" />
            Performance Dashboard
          </h1>
          <p className="mt-2 text-muted-foreground">
            Track your accuracy across topics, identify weak areas, and get an AI-recommended revision plan.
          </p>
        </div>

        {!hasActivity && (
          <Card className="mb-8 border-dashed">
            <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
              <BarChart3 className="h-7 w-7 text-muted-foreground" />
              <p className="text-sm font-semibold">No activity recorded yet</p>
              <p className="max-w-md text-xs text-muted-foreground">
                Your accuracy and topic breakdown are calculated from real MCQ attempts, mock tests, and flashcard reviews. Practice a set to see your stats here.
              </p>
              <Link href="/mcq"><Button size="sm" variant="outline">Practice MCQs</Button></Link>
            </CardContent>
          </Card>
        )}

        {/* Top stats */}
        <div className="mb-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Card className="border-border/60">
            <CardContent className="p-5">
              <div className="mb-2 flex items-center gap-2">
                <Target className="h-4 w-4 text-primary" />
                <span className="text-xs font-medium text-muted-foreground">Overall Accuracy</span>
              </div>
              <p className="text-2xl font-bold">{data.overallAccuracy}%</p>
              <p className="mt-1 text-xs text-muted-foreground">{data.totalCorrect}/{data.totalQuestionsAttempted} questions</p>
            </CardContent>
          </Card>
          <Card className="border-border/60">
            <CardContent className="p-5">
              <div className="mb-2 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-success" />
                <span className="text-xs font-medium text-muted-foreground">MCQ Accuracy</span>
              </div>
              <p className="text-2xl font-bold">{data.mcqAccuracy}%</p>
            </CardContent>
          </Card>
          <Card className="border-border/60">
            <CardContent className="p-5">
              <div className="mb-2 flex items-center gap-2">
                <Award className="h-4 w-4 text-warning" />
                <span className="text-xs font-medium text-muted-foreground">Written Avg</span>
              </div>
              <p className="text-2xl font-bold">{data.writtenAvgScore}<span className="text-sm text-muted-foreground">/8</span></p>
              <p className="mt-1 text-xs text-muted-foreground">{data.writtenAttempts} attempts</p>
            </CardContent>
          </Card>
          <Card className="border-border/60">
            <CardContent className="p-5">
              <div className="mb-2 flex items-center gap-2">
                <Activity className="h-4 w-4 text-primary" />
                <span className="text-xs font-medium text-muted-foreground">Mock Tests</span>
              </div>
              <p className="text-2xl font-bold">{data.mockTestsTaken}</p>
              <p className="mt-1 text-xs text-muted-foreground">tests taken</p>
            </CardContent>
          </Card>
        </div>

        <div className="grid gap-8 lg:grid-cols-2">
          {/* Topic performance */}
          <div>
            <h3 className="mb-4 text-sm font-bold uppercase tracking-wider text-muted-foreground">
              Topic-wise Performance
            </h3>
            <div className="space-y-3">
              {data.topicPerformance.length === 0 && (
                <Card className="border-dashed">
                  <CardContent className="py-8 text-center text-xs text-muted-foreground">
                    No topic data yet. Attempt MCQs to see topic-wise accuracy.
                  </CardContent>
                </Card>
              )}
              {data.topicPerformance.map((topic) => {
                const config = statusConfig[topic.status];
                const Icon = config.icon;
                return (
                  <Card key={topic.topic} className="border-border/60">
                    <CardContent className="p-4">
                      <div className="mb-2 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <div className={cn('flex h-7 w-7 items-center justify-center rounded-md', config.bg)}>
                            <Icon className={cn('h-3.5 w-3.5', config.color)} />
                          </div>
                          <span className="text-sm font-semibold">{topic.topic}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className={cn('text-sm font-bold tabular-nums', config.color)}>{topic.accuracy}%</span>
                          <Badge variant="outline" className={cn('text-xs', config.color)}>{config.label}</Badge>
                        </div>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className={cn('h-full rounded-full transition-all duration-500', config.bar)}
                          style={{ width: `${topic.accuracy}%` }}
                        />
                      </div>
                      <p className="mt-1.5 text-[10px] text-muted-foreground">
                        {topic.correctCount}/{topic.totalAttempts} correct
                      </p>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>

          {/* Right column: AI revision plan + recent activity */}
          <div className="space-y-6">
            {/* AI Revision Plan */}
            <div>
              <h3 className="mb-4 text-sm font-bold uppercase tracking-wider text-muted-foreground">
                AI Revision Plan
              </h3>
              <Card className="border-primary/20 bg-primary/5">
                <CardContent className="p-5">
                  <div className="mb-3 flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-primary" />
                    <p className="text-sm font-semibold">Recommended Focus Areas</p>
                  </div>

                  {weakTopics.length > 0 && (
                    <div className="mb-4">
                      <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-destructive">
                        <XCircle className="h-3.5 w-3.5" /> Priority — Weak Topics
                      </p>
                      <div className="space-y-2">
                        {weakTopics.map((t) => (
                          <div key={t.topic} className="flex items-center justify-between rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2">
                            <span className="text-xs font-medium">{t.topic}</span>
                            <span className="text-xs font-bold tabular-nums text-destructive">{t.accuracy}%</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {data.topicPerformance.filter((t) => t.status === 'moderate').length > 0 && (
                    <div className="mb-4">
                      <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-warning">
                        <AlertTriangle className="h-3.5 w-3.5" /> Review — Moderate Topics
                      </p>
                      <div className="space-y-2">
                        {data.topicPerformance.filter((t) => t.status === 'moderate').map((t) => (
                          <div key={t.topic} className="flex items-center justify-between rounded-lg border border-warning/20 bg-warning/5 px-3 py-2">
                            <span className="text-xs font-medium">{t.topic}</span>
                            <span className="text-xs font-bold tabular-nums text-warning">{t.accuracy}%</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {strongTopics.length > 0 && (
                    <div>
                      <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-success">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Maintain — Strong Topics
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {strongTopics.map((t) => (
                          <Badge key={t.topic} variant="outline" className="text-xs text-success border-success/20">
                            {t.topic} ({t.accuracy}%)
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  {data.topicPerformance.length === 0 && (
                    <p className="text-xs text-muted-foreground">
                      Focus areas will appear once you have attempted some questions.
                    </p>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Recent activity */}
            <div>
              <h3 className="mb-4 text-sm font-bold uppercase tracking-wider text-muted-foreground">
                Recent Activity
              </h3>
              <Card className="border-border/60">
                <CardContent className="p-4">
                  <div className="space-y-2">
                    {data.recentActivity.length === 0 && (
                      <p className="py-4 text-center text-xs text-muted-foreground">
                        No recent activity yet.
                      </p>
                    )}
                    {data.recentActivity.map((act, i) => (
                      <div key={i} className="flex items-center gap-3 rounded-lg border border-border/40 px-3 py-2">
                        <Calendar className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        <div className="flex-1">
                          <p className="text-xs font-semibold">{act.type}</p>
                          <p className="text-[10px] text-muted-foreground">{act.date}</p>
                        </div>
                        <Badge variant="secondary" className="text-xs">{act.score}</Badge>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-16">
        <Footer />
      </div>
    </div>
  );
}
