'use client';

import { useEffect, useState } from 'react';
import {
  Brain,
  Loader2,
  FileText,
  Calculator,
  BookOpen,
  StickyNote,
  Layers,
  FileQuestion,
  PenLine,
  PlayCircle,
  Target,
  TrendingUp,
  ChevronRight,
  ArrowRight,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import Link from 'next/link';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { getDocuments, getTopicIntelligence } from '@/lib/api';
import type { PdfDocument, TopicIntelligence, TopicImportance } from '@/lib/types';

const importanceConfig: Record<TopicImportance, { label: string; color: string; bg: string; dot: string }> = {
  high: { label: 'High Priority', color: 'text-destructive', bg: 'bg-destructive/10', dot: 'bg-destructive' },
  medium: { label: 'Medium Priority', color: 'text-warning', bg: 'bg-warning/10', dot: 'bg-warning' },
  low: { label: 'Low Priority', color: 'text-success', bg: 'bg-success/10', dot: 'bg-success' },
};

const masteryConfig = (mastery: number) => {
  if (mastery >= 80) return { label: 'Strong', color: 'text-success', bar: 'bg-success' };
  if (mastery >= 50) return { label: 'Moderate', color: 'text-warning', bar: 'bg-warning' };
  return { label: 'Weak', color: 'text-destructive', bar: 'bg-destructive' };
};

export default function TopicIntelligencePage() {
  const [documents, setDocuments] = useState<PdfDocument[]>([]);
  const [selectedDocId, setSelectedDocId] = useState('');
  const [topic, setTopic] = useState('');
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<TopicIntelligence | null>(null);

  useEffect(() => {
    let cancelled = false;
    getDocuments().then((docs) => {
      if (cancelled) return;
      const completed = docs.filter((d) => d.status === 'COMPLETED');
      setDocuments(completed);
      if (completed.length > 0) setSelectedDocId(completed[0].id);
      setLoadingDocs(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleAnalyze = async () => {
    if (!selectedDocId || !topic.trim()) return;
    setAnalyzing(true);
    setError(null);
    setData(null);
    try {
      setData(await getTopicIntelligence(selectedDocId, topic.trim()));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not analyze this topic.');
    } finally {
      setAnalyzing(false);
    }
  };

  const mastery = data?.mastery != null ? masteryConfig(data.mastery) : null;

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-8">
          <h1 className="flex items-center gap-3 text-3xl font-bold tracking-tight">
            <Brain className="h-8 w-8 text-primary" />
            Topic Intelligence
          </h1>
          <p className="mt-2 text-muted-foreground">
            Pick a document, name a topic, and get a grounded brief: key concepts, formulas, definitions,
            flashcards, and written questions — with your real practice accuracy.
          </p>
        </div>

        {/* Selector */}
        <Card className="mb-6 border-border/60">
          <CardContent className="space-y-4 p-5">
            <div>
              <p className="mb-2 text-sm font-semibold">Study material</p>
              {loadingDocs ? (
                <div className="flex items-center gap-2 py-2">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  <span className="text-xs text-muted-foreground">Loading documents...</span>
                </div>
              ) : documents.length === 0 ? (
                <div className="flex items-center gap-2 rounded-lg border border-dashed px-3 py-3">
                  <AlertCircle className="h-4 w-4 text-muted-foreground" />
                  <p className="text-xs text-muted-foreground">
                    No processed documents. <Link href="/documents" className="text-primary underline">Upload a PDF</Link> first.
                  </p>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {documents.map((doc) => (
                    <button
                      key={doc.id}
                      onClick={() => setSelectedDocId(doc.id)}
                      className={cn(
                        'flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-all',
                        selectedDocId === doc.id
                          ? 'border-primary/40 bg-primary/5 text-foreground'
                          : 'border-border/60 text-muted-foreground hover:border-border'
                      )}
                    >
                      <FileText className="h-4 w-4" />
                      {doc.filename}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <p className="mb-2 text-sm font-semibold">Topic</p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  placeholder="e.g. Newton's Laws of Motion"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleAnalyze();
                  }}
                />
                <Button
                  onClick={handleAnalyze}
                  disabled={!selectedDocId || !topic.trim() || analyzing}
                  className="gap-2 sm:w-48"
                >
                  {analyzing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Analyzing...
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      Analyze Topic
                    </>
                  )}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {error && !analyzing && (
          <Card className="mb-6 border-destructive/30 bg-destructive/5">
            <CardContent className="flex items-start gap-3 p-4">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <div>
                <p className="text-sm font-semibold text-destructive">Could not build the topic brief</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{error}</p>
              </div>
            </CardContent>
          </Card>
        )}

        {!data && !analyzing && !error && (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center py-14 text-center">
              <Brain className="mb-3 h-8 w-8 text-muted-foreground" />
              <p className="text-sm font-semibold">No topic selected</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Choose a document and enter a topic to generate a grounded brief.
              </p>
            </CardContent>
          </Card>
        )}

        {data && !analyzing && (
          <div className="space-y-6 animate-slide-up">
            {/* Header */}
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10">
                <Brain className="h-6 w-6 text-primary" />
              </div>
              <div>
                <h2 className="text-2xl font-bold tracking-tight">{data.topicName}</h2>
                <p className="text-sm text-muted-foreground">{data.chapter}</p>
              </div>
            </div>

            {/* Overview cards */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {/* Importance */}
              <Card className={cn('border-border/60', importanceConfig[data.importance].bg, 'border')}>
                <CardContent className="p-5">
                  <div className="mb-2 flex items-center gap-2">
                    <Target className="h-4 w-4 text-muted-foreground" />
                    <span className="text-xs font-medium text-muted-foreground">Importance</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className={cn('h-2.5 w-2.5 rounded-full', importanceConfig[data.importance].dot)} />
                    <p className={cn('text-lg font-bold', importanceConfig[data.importance].color)}>
                      {importanceConfig[data.importance].label}
                    </p>
                  </div>
                </CardContent>
              </Card>

              {/* Mastery */}
              <Card className="border-border/60">
                <CardContent className="p-5">
                  <div className="mb-2 flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-muted-foreground" />
                    <span className="text-xs font-medium text-muted-foreground">Your Mastery</span>
                  </div>
                  {data.mastery == null ? (
                    <div>
                      <p className="text-lg font-bold text-muted-foreground">Not attempted yet</p>
                      <p className="mt-1 text-[10px] text-muted-foreground">
                        Mastery comes from your real MCQ attempts on this topic.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between">
                        <p className={cn('text-lg font-bold', mastery!.color)}>{data.mastery}%</p>
                        <Badge variant="outline" className={cn('text-xs', mastery!.color)}>{mastery!.label}</Badge>
                      </div>
                      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted">
                        <div className={cn('h-full rounded-full', mastery!.bar)} style={{ width: `${data.mastery}%` }} />
                      </div>
                      <p className="mt-1 text-[10px] text-muted-foreground">
                        Based on {data.masteryAttempts} MCQ attempt{data.masteryAttempts === 1 ? '' : 's'}
                      </p>
                    </>
                  )}
                </CardContent>
              </Card>

              {/* Practice resources */}
              <Card className="border-border/60">
                <CardContent className="p-5">
                  <div className="mb-2 flex items-center gap-2">
                    <FileText className="h-4 w-4 text-muted-foreground" />
                    <span className="text-xs font-medium text-muted-foreground">Practice</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <Link href="/mcq" className="flex items-center gap-1 text-xs">
                      <FileQuestion className="h-3.5 w-3.5 text-chart-5" />
                      <span className="font-semibold">MCQs</span>
                    </Link>
                    <Link href="/pyq-analysis" className="flex items-center gap-1 text-xs">
                      <FileText className="h-3.5 w-3.5 text-chart-4" />
                      <span className="font-semibold">PYQs</span>
                    </Link>
                    <Link href="/videos" className="flex items-center gap-1 text-xs">
                      <PlayCircle className="h-3.5 w-3.5 text-destructive" />
                      <span className="font-semibold">Videos</span>
                    </Link>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Description */}
            <Card className="border-border/60">
              <CardContent className="p-5">
                <p className="text-sm leading-relaxed">{data.description}</p>
              </CardContent>
            </Card>

            {/* Key concepts */}
            {data.keyConcepts.length > 0 && (
              <div>
                <h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-muted-foreground">Key Concepts</h3>
                <div className="flex flex-wrap gap-2">
                  {data.keyConcepts.map((concept) => (
                    <Badge key={concept} variant="secondary" className="text-xs">{concept}</Badge>
                  ))}
                </div>
              </div>
            )}

            {/* Two column layout */}
            <div className="grid gap-6 lg:grid-cols-2">
              {/* Left column */}
              <div className="space-y-6">
                {data.formulas.length > 0 && (
                  <div>
                    <h3 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-muted-foreground">
                      <Calculator className="h-4 w-4" /> Formulas
                    </h3>
                    <div className="space-y-2">
                      {data.formulas.map((f, i) => (
                        <Card key={i} className="border-border/60">
                          <CardContent className="flex items-center gap-3 p-3">
                            <span className="font-mono text-sm font-bold text-primary">{f.formula}</span>
                            <span className="text-xs text-muted-foreground">{f.name}</span>
                            <span className="ml-auto text-[10px] text-muted-foreground">Page {f.pageNumber}</span>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  </div>
                )}

                {data.definitions.length > 0 && (
                  <div>
                    <h3 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-muted-foreground">
                      <BookOpen className="h-4 w-4" /> Definitions
                    </h3>
                    <div className="space-y-2">
                      {data.definitions.map((d, i) => (
                        <Card key={i} className="border-border/60">
                          <CardContent className="p-3">
                            <p className="text-sm font-semibold">{d.term}</p>
                            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{d.definition}</p>
                            <span className="mt-1 block text-[10px] text-muted-foreground">Page {d.pageNumber}</span>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  </div>
                )}

                {data.smartNotes.length > 0 && (
                  <div>
                    <h3 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-muted-foreground">
                      <StickyNote className="h-4 w-4" /> Smart Notes
                    </h3>
                    <div className="space-y-2">
                      {data.smartNotes.map((note) => (
                        <Card key={note.id} className="border-border/60">
                          <CardContent className="p-3">
                            <div className="flex items-center gap-2">
                              <Badge variant="outline" className="text-[10px] capitalize">{note.type.replace('_', ' ')}</Badge>
                              <span className="text-[10px] text-muted-foreground">Page {note.pageNumber}</span>
                            </div>
                            <p className="mt-1.5 text-sm font-semibold">{note.title}</p>
                            <p className="mt-0.5 text-xs text-muted-foreground">{note.content}</p>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Right column */}
              <div className="space-y-6">
                {data.flashcards.length > 0 && (
                  <div>
                    <h3 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-muted-foreground">
                      <Layers className="h-4 w-4" /> Flashcards
                    </h3>
                    <div className="space-y-2">
                      {data.flashcards.map((card, i) => (
                        <Card key={i} className="border-border/60">
                          <CardContent className="p-3">
                            <p className="text-sm font-semibold">{card.front}</p>
                            <p className="mt-1 text-xs text-muted-foreground">{card.back}</p>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                    <Link href="/flashcards" className="mt-2 inline-block">
                      <Button variant="ghost" size="sm" className="gap-1 text-xs">
                        Open flashcards <ChevronRight className="h-3 w-3" />
                      </Button>
                    </Link>
                  </div>
                )}

                {data.writtenQuestions.length > 0 && (
                  <div>
                    <h3 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-muted-foreground">
                      <PenLine className="h-4 w-4" /> Written Questions
                    </h3>
                    <div className="space-y-2">
                      {data.writtenQuestions.map((q, i) => (
                        <Card key={i} className="border-border/60">
                          <CardContent className="flex items-center gap-3 p-3">
                            <Badge variant="secondary" className="shrink-0 text-xs">{q.marks}M</Badge>
                            <p className="text-xs">{q.question}</p>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                    <Link href="/written-exam" className="mt-2 inline-block">
                      <Button variant="ghost" size="sm" className="gap-1 text-xs">
                        Practice written answers <ChevronRight className="h-3 w-3" />
                      </Button>
                    </Link>
                  </div>
                )}

                <Card className="border-primary/20 bg-primary/5">
                  <CardContent className="p-4">
                    <p className="mb-3 text-sm font-semibold">Practice this topic</p>
                    <div className="flex flex-wrap gap-2">
                      <Link href="/mcq"><Button variant="outline" size="sm" className="gap-1.5"><FileQuestion className="h-3.5 w-3.5" /> MCQs</Button></Link>
                      <Link href="/videos"><Button variant="outline" size="sm" className="gap-1.5"><PlayCircle className="h-3.5 w-3.5" /> Videos</Button></Link>
                      <Link href="/chat"><Button variant="outline" size="sm" className="gap-1.5">Ask AI <ArrowRight className="h-3.5 w-3.5" /></Button></Link>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="mt-16">
        <Footer />
      </div>
    </div>
  );
}
