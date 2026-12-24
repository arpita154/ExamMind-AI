'use client';

import { useEffect, useState } from 'react';
import {
  Map,
  Loader2,
  FileText,
  TrendingUp,
  Target,
  ChevronDown,
  ChevronRight,
  ShieldCheck,
  AlertCircle,
  Sparkles,
  ArrowRight,
} from 'lucide-react';
import Link from 'next/link';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { getDocuments, getTopicMap, getQuestionVariations } from '@/lib/api';
import type { PdfDocument, TopicMap, TopicNode, QuestionVariation } from '@/lib/types';

const importanceConfig = {
  high: { label: 'High', color: 'bg-destructive/10 text-destructive border-destructive/20', dot: 'bg-destructive' },
  medium: { label: 'Medium', color: 'bg-warning/10 text-warning border-warning/20', dot: 'bg-warning' },
  low: { label: 'Low', color: 'bg-success/10 text-success border-success/20', dot: 'bg-success' },
};

export default function TopicMapPage() {
  const [documents, setDocuments] = useState<PdfDocument[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [topicMap, setTopicMap] = useState<TopicMap | null>(null);
  const [expandedTopics, setExpandedTopics] = useState<Set<string>>(new Set());
  const [variations, setVariations] = useState<QuestionVariation[]>([]);
  const [showVariations, setShowVariations] = useState(false);
  const [loadingVariations, setLoadingVariations] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [variationsError, setVariationsError] = useState<string | null>(null);

  useEffect(() => {
    getDocuments().then((docs) => {
      const completed = docs.filter((d) => d.status === 'COMPLETED');
      setDocuments(completed);
      if (completed.length > 0) setSelectedDocId(completed[0].id);
      setLoading(false);
    });
  }, []);

  const handleAnalyze = async () => {
    if (!selectedDocId) return;
    setAnalyzing(true);
    setAnalyzeError(null);
    setTopicMap(null);
    setShowVariations(false);
    setVariationsError(null);
    try {
      const map = await getTopicMap(selectedDocId);
      setTopicMap(map);
    } catch (err) {
      setAnalyzeError(err instanceof Error ? err.message : 'Could not analyze this document.');
    } finally {
      setAnalyzing(false);
    }
  };

  const toggleTopic = (topicId: string) => {
    setExpandedTopics((prev) => {
      const next = new Set(prev);
      if (next.has(topicId)) next.delete(topicId);
      else next.add(topicId);
      return next;
    });
  };

  const handleShowVariations = async (topicName: string) => {
    setLoadingVariations(true);
    setVariationsError(null);
    setShowVariations(true);
    setVariations([]);
    try {
      const vars = await getQuestionVariations(selectedDocId, topicName);
      setVariations(vars);
    } catch (err) {
      setVariationsError(err instanceof Error ? err.message : 'Could not generate question variations.');
    } finally {
      setLoadingVariations(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-8">
          <h1 className="flex items-center gap-3 text-3xl font-bold tracking-tight">
            <Map className="h-8 w-8 text-primary" />
            Topic Map & Syllabus Analysis
          </h1>
          <p className="mt-2 text-muted-foreground">
            AI analyzes your entire PDF to build a topic map, estimate importance, and show how examiners can ask each concept in different ways.
          </p>
        </div>

        {/* Document selector */}
        <div className="mb-6">
          <p className="mb-3 text-sm font-semibold">Select study material to analyze</p>
          {loading ? (
            <div className="flex items-center gap-2 py-4">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
              <span className="text-sm text-muted-foreground">Loading...</span>
            </div>
          ) : documents.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="flex flex-col items-center justify-center py-10 text-center">
                <AlertCircle className="mb-2 h-6 w-6 text-muted-foreground" />
                <p className="text-sm font-semibold">No processed documents</p>
                <p className="mt-1 text-xs text-muted-foreground">Upload study material first</p>
              </CardContent>
            </Card>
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

        <Button onClick={handleAnalyze} disabled={!selectedDocId || analyzing} className="mb-6 gap-2" size="lg">
          {analyzing ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Analyzing entire document...
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              Analyze Document
            </>
          )}
        </Button>

        {analyzeError && !analyzing && (
          <Card className="mb-6 border-destructive/30 bg-destructive/5">
            <CardContent className="flex items-start gap-3 p-4">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <div>
                <p className="text-sm font-semibold text-destructive">Analysis failed</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{analyzeError}</p>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Topic map results */}
        {topicMap && !analyzing && (
          <div className="space-y-6 animate-slide-up">
            {/* Summary stats */}
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Card className="border-border/60">
                <CardContent className="p-4 text-center">
                  <FileText className="mx-auto mb-2 h-5 w-5 text-primary" />
                  <p className="text-xl font-bold">{topicMap.totalChapters}</p>
                  <p className="text-xs text-muted-foreground">Chapters</p>
                </CardContent>
              </Card>
              <Card className="border-border/60">
                <CardContent className="p-4 text-center">
                  <Target className="mx-auto mb-2 h-5 w-5 text-primary" />
                  <p className="text-xl font-bold">{topicMap.totalTopics}</p>
                  <p className="text-xs text-muted-foreground">Topics</p>
                </CardContent>
              </Card>
              <Card className="border-border/60">
                <CardContent className="p-4 text-center">
                  <TrendingUp className="mx-auto mb-2 h-5 w-5 text-primary" />
                  <p className="text-xl font-bold">{topicMap.formulasCount}</p>
                  <p className="text-xs text-muted-foreground">Formulas</p>
                </CardContent>
              </Card>
              <Card className="border-border/60">
                <CardContent className="p-4 text-center">
                  <ShieldCheck className="mx-auto mb-2 h-5 w-5 text-primary" />
                  <p className="text-xl font-bold">{topicMap.definitionsCount}</p>
                  <p className="text-xs text-muted-foreground">Definitions</p>
                </CardContent>
              </Card>
            </div>

            {/* Topic list */}
            <div>
              <h3 className="mb-4 text-sm font-bold uppercase tracking-wider text-muted-foreground">
                Document Knowledge Map
              </h3>
              <div className="space-y-3">
                {topicMap.topics.map((topic) => (
                  <TopicCard
                    key={topic.id}
                    topic={topic}
                    isExpanded={expandedTopics.has(topic.id)}
                    onToggle={() => toggleTopic(topic.id)}
                    onShowVariations={() => handleShowVariations(topic.name)}
                  />
                ))}
              </div>
            </div>

            {/* Question variations */}
            {showVariations && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
                    Examiner Perspective — Different Question Patterns
                  </h3>
                  <Button variant="ghost" size="sm" onClick={() => setShowVariations(false)}>
                    Close
                  </Button>
                </div>
                {loadingVariations ? (
                  <div className="flex items-center justify-center py-12">
                    <Loader2 className="h-6 w-6 animate-spin text-primary" />
                  </div>
                ) : variationsError ? (
                  <Card className="border-destructive/30 bg-destructive/5">
                    <CardContent className="flex items-start gap-3 p-4">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                      <div>
                        <p className="text-sm font-semibold text-destructive">Could not load question variations</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">{variationsError}</p>
                      </div>
                    </CardContent>
                  </Card>
                ) : variations.length === 0 ? (
                  <p className="py-8 text-center text-sm text-muted-foreground">No variations were generated. Try again.</p>
                ) : (
                  <div className="space-y-3">
                    {variations.map((v, i) => (
                      <Card key={v.id} className="border-border/60 animate-slide-up" style={{ animationDelay: `${i * 60}ms` }}>
                        <CardContent className="p-5">
                          <div className="mb-3 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2">
                              <Badge variant="secondary" className="text-xs">{v.patternLabel}</Badge>
                              <Badge variant="outline" className="text-xs">{v.marks} marks</Badge>
                            </div>
                            <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                              <FileText className="h-3 w-3" />
                              Page {v.pageNumber}
                            </span>
                          </div>
                          <p className="mb-3 text-sm font-semibold leading-relaxed">{v.question}</p>
                          <div className="rounded-lg bg-muted/50 p-3">
                            <p className="mb-2 text-xs font-semibold text-muted-foreground">Model Answer:</p>
                            <p className="text-sm leading-relaxed text-muted-foreground">{v.modelAnswer}</p>
                          </div>
                          <div className="mt-3 flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Structure:</span>
                            {v.answerStructure.map((step, si) => (
                              <span key={si} className="flex items-center gap-1">
                                <Badge variant="outline" className="text-[10px]">{step}</Badge>
                                {si < v.answerStructure.length - 1 && <ChevronRight className="h-3 w-3 text-muted-foreground" />}
                              </span>
                            ))}
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Quick actions */}
            <Card className="border-primary/20 bg-primary/5">
              <CardContent className="flex flex-col items-center gap-4 p-6 sm:flex-row sm:justify-between">
                <div>
                  <p className="text-sm font-semibold">Ready to practice?</p>
                  <p className="mt-1 text-xs text-muted-foreground">Generate MCQs, flashcards, or take a mock test from this material</p>
                </div>
                <div className="flex gap-2">
                  <Link href="/mcq"><Button variant="outline" size="sm" className="gap-1.5"><Target className="h-4 w-4" /> MCQs</Button></Link>
                  <Link href="/flashcards"><Button variant="outline" size="sm" className="gap-1.5"><Sparkles className="h-4 w-4" /> Flashcards</Button></Link>
                  <Link href="/written-exam"><Button variant="outline" size="sm" className="gap-1.5"><ArrowRight className="h-4 w-4" /> Written</Button></Link>
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      <div className="mt-16">
        <Footer />
      </div>
    </div>
  );
}

function TopicCard({
  topic,
  isExpanded,
  onToggle,
  onShowVariations,
}: {
  topic: TopicNode;
  isExpanded: boolean;
  onToggle: () => void;
  onShowVariations: () => void;
}) {
  const imp = importanceConfig[topic.importance];

  return (
    <Card className="border-border/60">
      <CardContent className="p-4">
        <button onClick={onToggle} className="flex w-full items-center gap-3 text-left">
          {isExpanded ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
          <div className={cn('h-2.5 w-2.5 shrink-0 rounded-full', imp.dot)} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{topic.name}</p>
            <p className="text-xs text-muted-foreground">{topic.pageRange}</p>
          </div>
          <Badge variant="outline" className={cn('text-xs', imp.color)}>{imp.label}</Badge>
        </button>

        {isExpanded && (
          <div className="mt-4 space-y-4 animate-slide-down">
            {/* Importance metrics */}
            <div className="grid gap-3 sm:grid-cols-3">
              <MetricBar label="PDF Coverage" value={topic.coverage} />
              <MetricBar label="PYQ Frequency" value={topic.pyqFrequency} />
              <MetricBar label="Concept Depth" value={topic.conceptDepth} />
            </div>

            {/* Subtopics */}
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Subtopics</p>
              <div className="flex flex-wrap gap-2">
                {topic.subtopics.map((sub) => {
                  const subImp = importanceConfig[sub.importance];
                  return (
                    <div key={sub.id} className="flex items-center gap-2 rounded-lg border border-border/60 px-2.5 py-1.5">
                      <div className={cn('h-2 w-2 rounded-full', subImp.dot)} />
                      <span className="text-xs font-medium">{sub.name}</span>
                      <span className="text-[10px] text-muted-foreground">{sub.pageCount}p</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Question patterns */}
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Question Patterns</p>
              <div className="flex flex-wrap gap-1.5">
                {topic.questionPatterns.map((pat) => (
                  <Badge key={pat} variant="secondary" className="text-xs">{pat}</Badge>
                ))}
              </div>
            </div>

            {/* Show variations button */}
            <Button variant="outline" size="sm" onClick={onShowVariations} className="gap-2">
              <Sparkles className="h-3.5 w-3.5" />
              Show how examiner can ask this ({topic.questionPatterns.length} patterns)
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function MetricBar({ label, value }: { label: string; value: number }) {
  const color = value >= 80 ? 'bg-success' : value >= 50 ? 'bg-warning' : 'bg-destructive';
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="text-[10px] font-medium text-muted-foreground">{label}</span>
        <span className="text-[10px] font-bold tabular-nums">{value}%</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
        <div className={cn('h-full rounded-full transition-all duration-500', color)} style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}
