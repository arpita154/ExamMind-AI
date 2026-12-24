'use client';

import { useEffect, useState, useCallback } from 'react';
import {
  PenLine,
  Loader2,
  FileText,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  AlertCircle,
  BookOpen,
  ListOrdered,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { PixelSticker } from '@/components/PixelSticker';
import { ExamStationeryRow } from '@/components/ExamStationeryRow';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { getDocuments, generateWrittenQuestions, recordWrittenGrade } from '@/lib/api';
import { gradeAnswer } from '@/lib/ai-client';
import type { PdfDocument, WrittenQuestion } from '@/lib/types';

const marksOptions = [2, 4, 6, 8];

export default function WrittenExamPage() {
  const [documents, setDocuments] = useState<PdfDocument[]>([]);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [selectedMarks, setSelectedMarks] = useState(4);
  const [questions, setQuestions] = useState<WrittenQuestion[]>([]);
  const [revealedAnswers, setRevealedAnswers] = useState<Set<string>>(new Set());
  const [userAnswers, setUserAnswers] = useState<Record<string, string>>({});
  const [grades, setGrades] = useState<Record<string, { score: number; feedback: string; maxMarks: number }>>({});
  const [gradingId, setGradingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getDocuments().then((docs) => {
      const completed = docs.filter((d) => d.status === 'COMPLETED');
      setDocuments(completed);
      if (completed.length > 0) setSelectedDocIds([completed[0].id]);
      setLoading(false);
    });
  }, []);

  const toggleDocument = (id: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(id) ? prev.filter((d) => d !== id) : [...prev, id]
    );
  };

  const handleGenerate = useCallback(async () => {
    if (selectedDocIds.length === 0) return;
    setGenerating(true);
    setError(null);
    setRevealedAnswers(new Set());
    setUserAnswers({});
    setGrades({});
    try {
      const result = await generateWrittenQuestions(selectedDocIds, selectedMarks);
      setQuestions(result);
    } catch (err) {
      setQuestions([]);
      setError(err instanceof Error ? err.message : 'Could not generate written questions.');
    } finally {
      setGenerating(false);
    }
  }, [selectedDocIds, selectedMarks]);

  const toggleReveal = (qId: string) => {
    setRevealedAnswers((prev) => {
      const next = new Set(prev);
      if (next.has(qId)) next.delete(qId);
      else next.add(qId);
      return next;
    });
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3.5">
            <span className="moon-tile flex h-12 w-12 shrink-0 rotate-[-3deg] items-center justify-center rounded-xl border-2 border-foreground/20 shadow-[2px_2px_0_0_hsl(var(--foreground)/0.3)]">
              <PixelSticker art="pencil" size={28} />
            </span>
            <div>
              <p className="font-hand text-lg leading-none text-primary">write it like it&apos;s exam day.</p>
              <h1 className="mt-0.5 flex items-center gap-2 font-display text-3xl tracking-tight">
                Written Exam Practice
                <PenLine className="h-6 w-6 text-primary" />
              </h1>
              <p className="mt-2 max-w-2xl text-sm text-muted-foreground sm:text-base">
                Generate written questions by marks (2, 4, 6, 8) from your study material. Write your answer, then reveal the model answer to self-evaluate.
              </p>
            </div>
          </div>
          <ExamStationeryRow arts={['pencil', 'notebook', 'clock']} className="hidden shrink-0 sm:flex" />
        </div>

        {/* Document selector */}
        <div className="mb-6">
          <p className="mb-3 text-sm font-semibold">Select study material</p>
          {loading ? (
            <div className="flex items-center gap-2 py-4">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
            </div>
          ) : documents.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="flex flex-col items-center justify-center py-10 text-center">
                <AlertCircle className="mb-2 h-6 w-6 text-muted-foreground" />
                <p className="text-sm font-semibold">No processed documents</p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {documents.map((doc) => {
                const isSelected = selectedDocIds.includes(doc.id);
                return (
                  <button
                    key={doc.id}
                    onClick={() => toggleDocument(doc.id)}
                    className={cn(
                      'flex items-center gap-3 rounded-lg border p-3 text-left transition-all',
                      isSelected ? 'border-primary/40 bg-primary/5' : 'border-border/60 hover:bg-muted/50'
                    )}
                  >
                    <div className={cn('flex h-9 w-9 items-center justify-center rounded-md', isSelected ? 'bg-primary/15' : 'bg-muted')}>
                      <FileText className={cn('h-5 w-5', isSelected ? 'text-primary' : 'text-muted-foreground')} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold">{doc.filename}</p>
                      <p className="text-[10px] text-muted-foreground">{doc.subject}</p>
                    </div>
                    {isSelected && <CheckCircle2 className="h-4 w-4 text-primary" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Marks selector */}
        <div className="mb-6">
          <p className="mb-2 text-sm font-semibold">Select marks weightage</p>
          <div className="flex gap-2">
            {marksOptions.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setSelectedMarks(m)}
                aria-pressed={selectedMarks === m}
                className={cn(
                  'rounded-lg border-2 px-4 py-2 text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  selectedMarks === m
                    ? 'border-primary/45 bg-primary/5 text-primary shadow-[2px_2px_0_0_hsl(var(--primary)/0.2)]'
                    : 'border-foreground/10 text-muted-foreground hover:border-foreground/25'
                )}
              >
                {m} marks
              </button>
            ))}
          </div>
        </div>

        <Button onClick={handleGenerate} disabled={selectedDocIds.length === 0 || generating} className="mb-6 gap-2" size="lg">
          {generating ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Generating {selectedMarks}-mark questions...
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              Generate {selectedMarks}-Mark Questions
            </>
          )}
        </Button>

        {error && !generating && (
          <Card className="mb-6 border-destructive/30 bg-destructive/5">
            <CardContent className="flex items-start gap-3 p-4">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <div>
                <p className="text-sm font-semibold text-destructive">Could not generate questions</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{error}</p>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Questions */}
        {questions.length > 0 && !generating && (
          <div className="space-y-4 animate-slide-up">
            {questions.map((q, i) => {
              const isRevealed = revealedAnswers.has(q.id);
              return (
                <Card key={q.id} className="page-curl overflow-hidden border-2 border-foreground/10 shadow-[2px_3px_0_0_hsl(var(--foreground)/0.06)]">
                  <CardContent className="p-5">
                    {/* Question header */}
                    <div className="mb-4 flex items-start gap-3">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border-2 border-primary/15 bg-primary/10 text-sm font-bold text-primary">
                        {i + 1}
                      </span>
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-semibold leading-relaxed">{q.question}</p>
                        </div>
                        <div className="mt-2 flex items-center gap-2">
                          <Badge variant="secondary" className="text-xs">{q.marks} marks</Badge>
                          <Badge variant="outline" className="text-xs">{q.topic}</Badge>
                          <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                            <FileText className="h-3 w-3" /> Page {q.pageNumber} • {q.suggestedLength}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Answer structure guide */}
                    <div className="mb-4 rounded-lg bg-muted/30 p-3">
                      <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                        <ListOrdered className="h-3.5 w-3.5" />
                        Suggested Answer Structure:
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {q.answerStructure.map((step, si) => (
                          <span key={si} className="flex items-center gap-1">
                            <Badge variant="outline" className="text-[10px]">{si + 1}. {step}</Badge>
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Your answer textarea */}
                    <div className="mb-4">
                      <p className="mb-2 text-xs font-semibold text-muted-foreground">Your Answer:</p>
                      <Textarea
                        value={userAnswers[q.id] ?? ''}
                        onChange={(e) => setUserAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                        placeholder={`Write your ${q.marks}-mark answer here...`}
                        rows={q.marks >= 6 ? 8 : q.marks >= 4 ? 6 : 4}
                        className="resize-none border-2 border-foreground/10 bg-card"
                        disabled={isRevealed}
                      />
                    </div>

                    {/* Reveal button */}
                    {!isRevealed && (
                      <Button variant="outline" size="sm" onClick={() => toggleReveal(q.id)} className="gap-2 w-full">
                        <BookOpen className="h-4 w-4" />
                        Reveal Model Answer
                      </Button>
                    )}

                    {/* Model answer */}
                    {isRevealed && (
                      <div className="space-y-3 animate-fade-in">
                        <div className="rounded-lg border border-success/20 bg-success/5 p-4">
                          <div className="mb-2 flex items-center gap-1.5">
                            <ShieldCheck className="h-4 w-4 text-success" />
                            <p className="text-xs font-semibold text-success">Model Answer (from your material):</p>
                          </div>
                          <p className="text-sm leading-relaxed">{q.modelAnswer}</p>
                        </div>

                        {/* Self-evaluation checklist */}
                        <div className="rounded-lg border border-border bg-muted/30 p-3">
                          <p className="mb-2 text-xs font-semibold text-muted-foreground">Self-Evaluation Checklist:</p>
                          <div className="grid gap-1.5 sm:grid-cols-2">
                            {q.answerStructure.map((step, si) => (
                              <label key={si} className="flex items-center gap-2 text-xs">
                                <input type="checkbox" className="h-3.5 w-3.5 rounded accent-primary" />
                                <span className="text-muted-foreground">{step} covered</span>
                              </label>
                            ))}
                          </div>
                        </div>

                        <Button
                          variant="secondary"
                          size="sm"
                          className="w-full"
                          disabled={!userAnswers[q.id]?.trim() || gradingId === q.id}
                          onClick={async () => {
                            setGradingId(q.id);
                            try {
                              const result = await gradeAnswer(q.question, q.modelAnswer, userAnswers[q.id], q.marks);
                              setGrades((prev) => ({ ...prev, [q.id]: result }));
                              void recordWrittenGrade(result.score, result.maxMarks).catch(() => {
                                // Score is shown to the user regardless; stats sync can be retried next time.
                              });
                            } catch (err) {
                              setGrades((prev) => ({
                                ...prev,
                                [q.id]: {
                                  score: 0,
                                  maxMarks: q.marks,
                                  feedback: err instanceof Error ? err.message : 'Could not grade',
                                },
                              }));
                            } finally {
                              setGradingId(null);
                            }
                          }}
                        >
                          {gradingId === q.id ? 'Marking…' : 'Get marks and feedback'}
                        </Button>
                        {grades[q.id] && (
                          <div className="rounded-lg border p-3 text-sm">
                            <p className="font-semibold">
                              {grades[q.id].score}/{grades[q.id].maxMarks}
                            </p>
                            <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{grades[q.id].feedback}</p>
                          </div>
                        )}
                        <Button variant="ghost" size="sm" onClick={() => toggleReveal(q.id)} className="gap-2">
                          Hide model answer
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        {questions.length === 0 && !generating && documents.length > 0 && (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <PenLine className="mb-3 h-8 w-8 text-muted-foreground" />
              <p className="text-sm font-semibold">No questions generated yet</p>
              <p className="mt-1 text-xs text-muted-foreground">Select marks and click generate to create written questions</p>
            </CardContent>
          </Card>
        )}
      </div>

      <div className="mt-16">
        <Footer />
      </div>
    </div>
  );
}
