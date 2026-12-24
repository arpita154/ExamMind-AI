'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import {
  ClipboardCheck,
  Loader2,
  FileText,
  CheckCircle2,
  XCircle,
  Sparkles,
  AlertCircle,
  Clock,
  Award,
  RotateCcw,
  ShieldCheck,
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
import { getDocuments, generateMockTest, recordMockTestResult } from '@/lib/api';
import type { PdfDocument, MockTest, MockTestQuestion } from '@/lib/types';

type TestPhase = 'setup' | 'taking' | 'results';

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export default function MockTestPage() {
  const [documents, setDocuments] = useState<PdfDocument[]>([]);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [test, setTest] = useState<MockTest | null>(null);
  const [phase, setPhase] = useState<TestPhase>('setup');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [timeLeft, setTimeLeft] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saveWarning, setSaveWarning] = useState<string | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const savedRef = useRef(false);

  useEffect(() => {
    getDocuments().then((docs) => {
      const completed = docs.filter((d) => d.status === 'COMPLETED');
      setDocuments(completed);
      if (completed.length > 0) setSelectedDocIds([completed[0].id]);
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    if (phase === 'taking' && timeLeft > 0) {
      timerRef.current = setInterval(() => {
        setTimeLeft((prev) => {
          if (prev <= 1) {
            setPhase('results');
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
      return () => {
        if (timerRef.current) clearInterval(timerRef.current);
      };
    }
  }, [phase, timeLeft]);

  const toggleDocument = (id: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(id) ? prev.filter((d) => d !== id) : [...prev, id]
    );
  };

  const handleGenerate = useCallback(async () => {
    if (selectedDocIds.length === 0) return;
    setGenerating(true);
    setError(null);
    try {
      const result = await generateMockTest(selectedDocIds, 30);
      savedRef.current = false;
      setSaveWarning(null);
      setTest(result);
      setTimeLeft(result.durationMinutes * 60);
      setAnswers({});
      setPhase('taking');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate the mock test.');
    } finally {
      setGenerating(false);
    }
  }, [selectedDocIds]);

  const handleAnswer = (questionId: string, value: string) => {
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
  };

  const handleSubmit = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    setPhase('results');
  };

  // Save the attempt once, whether the test was submitted manually or the timer ran out.
  useEffect(() => {
    if (phase !== 'results' || !test || savedRef.current) return;
    savedRef.current = true;
    recordMockTestResult(test, answers)
      .then(() => setSaveWarning(null))
      .catch((err) => {
        setSaveWarning(
          err instanceof Error
            ? `This attempt could not be saved to performance history: ${err.message}`
            : 'This attempt could not be saved to performance history.'
        );
      });
  }, [phase, test, answers]);

  const handleRestart = () => {
    savedRef.current = false;
    setSaveWarning(null);
    setTest(null);
    setPhase('setup');
    setAnswers({});
    setTimeLeft(0);
  };

  const mcqQuestions = test?.questions.filter((q) => q.type === 'mcq') ?? [];
  const writtenQuestions = test?.questions.filter((q) => q.type !== 'mcq') ?? [];
  const mcqScore = mcqQuestions.filter((q) => answers[q.id] === q.correctOptionId).length;
  const mcqMarks = mcqQuestions.filter((q) => answers[q.id] === q.correctOptionId).reduce((sum, q) => sum + q.marks, 0);
  const answeredCount = Object.keys(answers).filter((k) => answers[k]?.trim()).length;

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3.5">
            <span className="moon-tile flex h-12 w-12 shrink-0 rotate-[-3deg] items-center justify-center rounded-xl border-2 border-foreground/20 shadow-[2px_2px_0_0_hsl(var(--foreground)/0.3)]">
              <PixelSticker art="clock" size={28} />
            </span>
            <div>
              <p className="font-hand text-lg leading-none text-primary">pen down, timer on.</p>
              <h1 className="mt-0.5 flex items-center gap-2 font-display text-3xl tracking-tight">
                Mock Test
                <ClipboardCheck className="h-6 w-6 text-primary" />
              </h1>
              <p className="mt-2 max-w-2xl text-sm text-muted-foreground sm:text-base">
                Generate a complete timed test from your study material. Includes MCQs, short answers, and long answers with model answers for self-evaluation.
              </p>
            </div>
          </div>
          <ExamStationeryRow arts={['clock', 'pencil', 'notebook']} className="hidden shrink-0 sm:flex" />
        </div>

        {/* Setup phase */}
        {phase === 'setup' && (
          <>
            <div className="mb-6">
              <p className="mb-3 text-sm font-semibold">Select study material</p>
              {loading ? (
                <div className="flex items-center gap-2 py-4">
                  <Loader2 className="h-5 w-5 animate-spin text-primary" />
                  <span className="text-sm text-muted-foreground">Loading documents...</span>
                </div>
              ) : documents.length === 0 ? (
                <Card className="border-dashed">
                  <CardContent className="flex flex-col items-center justify-center py-10 text-center">
                    <AlertCircle className="mb-2 h-6 w-6 text-muted-foreground" />
                    <p className="text-sm font-semibold">No processed documents</p>
                    <p className="mt-1 text-xs text-muted-foreground">Upload and process study material first</p>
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
                          isSelected
                            ? 'border-primary/40 bg-primary/5'
                            : 'border-border/60 hover:border-border hover:bg-muted/50'
                        )}
                      >
                        <div className={cn(
                          'flex h-9 w-9 shrink-0 items-center justify-center rounded-md',
                          isSelected ? 'bg-primary/15' : 'bg-muted'
                        )}>
                          <FileText className={cn('h-5 w-5', isSelected ? 'text-primary' : 'text-muted-foreground')} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold">{doc.filename}</p>
                          <p className="text-[10px] text-muted-foreground">{doc.subject} • {doc.pageCount} pages</p>
                        </div>
                        {isSelected && <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {error && !generating && (
              <Card className="mb-4 border-destructive/30 bg-destructive/5">
                <CardContent className="flex items-start gap-3 p-4">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                  <div>
                    <p className="text-sm font-semibold text-destructive">Could not generate the test</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{error}</p>
                  </div>
                </CardContent>
              </Card>
            )}

            <Button
              onClick={handleGenerate}
              disabled={selectedDocIds.length === 0 || generating}
              className="gap-2"
              size="lg"
            >
              {generating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Generating test...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Generate Mock Test
                </>
              )}
            </Button>
          </>
        )}

        {/* Taking test phase */}
        {phase === 'taking' && test && (
          <div className="space-y-4">
            {/* Timer bar */}
            <Card className="sticky top-16 z-10 border-2 border-primary/25 bg-card/95 shadow-[3px_3px_0_0_hsl(var(--foreground)/0.08)] backdrop-blur">
              <CardContent className="flex items-center justify-between p-4">
                <div className="flex items-center gap-3">
                  <div className={cn(
                    'flex h-11 w-11 items-center justify-center rounded-xl border-2 border-foreground/10 shadow-[2px_2px_0_0_hsl(var(--foreground)/0.08)]',
                    timeLeft < 60 ? 'bg-destructive/10' : 'bg-card'
                  )}>
                    <PixelSticker art="clock" size={24} />
                  </div>
                  <div>
                    <p className={cn(
                      'font-mono text-xl font-bold tabular-nums',
                      timeLeft < 60 && 'animate-pulse text-destructive'
                    )}>
                      {formatTime(timeLeft)}
                    </p>
                    <p className="flex items-center gap-1 text-xs text-muted-foreground">
                      <Clock className="h-3 w-3" />
                      Time remaining
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <div className="text-right">
                    <p className="text-sm font-semibold">{answeredCount}/{test.questions.length}</p>
                    <p className="text-xs text-muted-foreground">Answered</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold">{test.totalMarks}</p>
                    <p className="text-xs text-muted-foreground">Total marks</p>
                  </div>
                  <Button onClick={handleSubmit} size="sm" className="gap-2">
                    <CheckCircle2 className="h-4 w-4" />
                    Submit
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* MCQ section */}
            {mcqQuestions.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
                    Section A: Multiple Choice ({mcqQuestions.length} questions)
                  </h3>
                  <Badge variant="secondary">{mcqQuestions.length * 2} marks</Badge>
                </div>
                {mcqQuestions.map((q, qi) => (
                  <TestMCQCard
                    key={q.id}
                    question={q}
                    index={qi}
                    selectedAnswer={answers[q.id]}
                    onAnswer={(optId) => handleAnswer(q.id, optId)}
                  />
                ))}
              </div>
            )}

            {/* Written section */}
            {writtenQuestions.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
                    Section B: Written Answers ({writtenQuestions.length} questions)
                  </h3>
                  <Badge variant="secondary">
                    {writtenQuestions.reduce((s, q) => s + q.marks, 0)} marks
                  </Badge>
                </div>
                {writtenQuestions.map((q, qi) => (
                  <TestWrittenCard
                    key={q.id}
                    question={q}
                    index={qi + mcqQuestions.length}
                    answer={answers[q.id] ?? ''}
                    onAnswer={(val) => handleAnswer(q.id, val)}
                  />
                ))}
              </div>
            )}

            <Button onClick={handleSubmit} className="w-full gap-2" size="lg">
              <CheckCircle2 className="h-4 w-4" />
              Submit Test
            </Button>
          </div>
        )}

        {/* Results phase */}
        {phase === 'results' && test && (
          <div className="space-y-4 animate-slide-up">
            {/* Score card */}
            <Card className="border-primary/20 bg-primary/5">
              <CardContent className="p-6">
                <div className="flex items-center gap-4">
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10">
                    <Award className="h-8 w-8 text-primary" />
                  </div>
                  <div className="flex-1">
                    <h2 className="text-2xl font-bold">Test Results</h2>
                    <p className="text-sm text-muted-foreground">
                      MCQ Score: {mcqScore}/{mcqQuestions.length} ({mcqMarks} marks) •
                      Written: Self-evaluate using model answers below
                    </p>
                  </div>
                  <Button variant="outline" onClick={handleRestart} className="gap-2">
                    <RotateCcw className="h-4 w-4" />
                    New Test
                  </Button>
                </div>
              </CardContent>
            </Card>

            {saveWarning && (
              <Card className="border-warning/30 bg-warning/5">
                <CardContent className="flex items-start gap-3 p-4">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                  <p className="text-xs text-muted-foreground">{saveWarning}</p>
                </CardContent>
              </Card>
            )}

            {/* MCQ Results */}
            {mcqQuestions.map((q, qi) => {
              const userAnswer = answers[q.id];
              const isCorrect = userAnswer === q.correctOptionId;
              return (
                <Card key={q.id} className="border-border/60">
                  <CardContent className="p-5">
                    <div className="mb-3 flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-sm font-bold text-primary">
                          {qi + 1}
                        </span>
                        <p className="text-sm font-semibold leading-relaxed">{q.question}</p>
                      </div>
                      {isCorrect
                        ? <CheckCircle2 className="h-5 w-5 shrink-0 text-success" />
                        : <XCircle className="h-5 w-5 shrink-0 text-destructive" />}
                    </div>
                    <div className="ml-10 space-y-1.5">
                      {q.options?.map((opt) => {
                        const isUserAnswer = userAnswer === opt.id;
                        const isCorrectAnswer = opt.id === q.correctOptionId;
                        return (
                          <div
                            key={opt.id}
                            className={cn(
                              'flex items-center gap-2 rounded-md border p-2 text-sm',
                              isCorrectAnswer && 'border-success/40 bg-success/5',
                              isUserAnswer && !isCorrectAnswer && 'border-destructive/40 bg-destructive/5',
                              !isUserAnswer && !isCorrectAnswer && 'border-border/60 opacity-60'
                            )}
                          >
                            <span className="font-bold">{opt.label}.</span>
                            <span>{opt.text}</span>
                            {isCorrectAnswer && <CheckCircle2 className="ml-auto h-3.5 w-3.5 text-success" />}
                            {isUserAnswer && !isCorrectAnswer && <XCircle className="ml-auto h-3.5 w-3.5 text-destructive" />}
                          </div>
                        );
                      })}
                      <div className="mt-2 rounded-lg bg-muted/50 p-2.5">
                        <p className="text-xs leading-relaxed text-muted-foreground">
                          <span className="font-semibold text-foreground">Explanation: </span>
                          {q.topic} • {q.documentName}, Page {q.pageNumber}
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}

            {/* Written results with model answers */}
            {writtenQuestions.map((q, qi) => (
              <Card key={q.id} className="border-border/60">
                <CardContent className="p-5">
                  <div className="mb-3 flex items-start gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-sm font-bold text-primary">
                      {qi + mcqQuestions.length + 1}
                    </span>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold leading-relaxed">{q.question}</p>
                        <Badge variant="secondary" className="text-xs">{q.marks} marks</Badge>
                        <Badge variant="outline" className="text-xs capitalize">{q.type}</Badge>
                      </div>
                    </div>
                  </div>

                  {/* User answer */}
                  <div className="ml-10 mb-3">
                    <p className="mb-1 text-xs font-semibold text-muted-foreground">Your Answer:</p>
                    <div className="rounded-lg border border-border bg-muted/30 p-3 text-sm text-muted-foreground min-h-[60px]">
                      {answers[q.id]?.trim() || <span className="italic opacity-50">Not answered</span>}
                    </div>
                  </div>

                  {/* Model answer */}
                  <div className="ml-10">
                    <div className="mb-1 flex items-center gap-1.5">
                      <ShieldCheck className="h-3.5 w-3.5 text-success" />
                      <p className="text-xs font-semibold text-success">Model Answer (from your material):</p>
                    </div>
                    <div className="rounded-lg border border-success/20 bg-success/5 p-3 text-sm leading-relaxed">
                      {q.modelAnswer}
                    </div>
                    <div className="mt-2 flex items-center gap-1.5 text-[10px] text-muted-foreground">
                      <FileText className="h-3 w-3" />
                      <span>Source: {q.documentName}, Page {q.pageNumber} • Topic: {q.topic}</span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      <div className="mt-16">
        <Footer />
      </div>
    </div>
  );
}

function TestMCQCard({
  question,
  index,
  selectedAnswer,
  onAnswer,
}: {
  question: MockTestQuestion;
  index: number;
  selectedAnswer?: string;
  onAnswer: (optionId: string) => void;
}) {
  return (
    <Card className="page-curl overflow-hidden border-2 border-foreground/10 shadow-[2px_3px_0_0_hsl(var(--foreground)/0.06)]">
      <CardContent className="p-5">
        <div className="mb-3 flex items-start gap-3">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border-2 border-primary/15 bg-primary/10 text-sm font-bold text-primary">
            {index + 1}
          </span>
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <p className="text-sm font-semibold leading-relaxed">{question.question}</p>
              <Badge variant="outline" className="text-xs">{question.marks} marks</Badge>
            </div>
          </div>
        </div>
        <div className="ml-10 space-y-2">
          {question.options?.map((opt) => {
            const isSelected = selectedAnswer === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onAnswer(opt.id)}
                aria-pressed={isSelected}
                className={cn(
                  'flex w-full items-center gap-3 rounded-lg border-2 p-2.5 text-left text-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  isSelected
                    ? 'border-primary/45 bg-primary/5'
                    : 'border-foreground/10 hover:border-foreground/25 hover:bg-muted/50'
                )}
              >
                <span className={cn(
                  'flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold',
                  isSelected ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'
                )}>
                  {opt.label}
                </span>
                <span>{opt.text}</span>
              </button>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

function TestWrittenCard({
  question,
  index,
  answer,
  onAnswer,
}: {
  question: MockTestQuestion;
  index: number;
  answer: string;
  onAnswer: (value: string) => void;
}) {
  return (
    <Card className="page-curl overflow-hidden border-2 border-foreground/10 shadow-[2px_3px_0_0_hsl(var(--foreground)/0.06)]">
      <CardContent className="p-5">
        <div className="mb-3 flex items-start gap-3">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border-2 border-primary/15 bg-primary/10 text-sm font-bold text-primary">
            {index + 1}
          </span>
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <p className="text-sm font-semibold leading-relaxed">{question.question}</p>
              <Badge variant="outline" className="text-xs">{question.marks} marks</Badge>
              <Badge variant="secondary" className="text-xs capitalize">{question.type} answer</Badge>
            </div>
          </div>
        </div>
        <div className="ml-10">
          <Textarea
            value={answer}
            onChange={(e) => onAnswer(e.target.value)}
            placeholder={`Write your ${question.type} answer here...`}
            rows={question.type === 'long' ? 8 : 4}
            className="resize-none border-2 border-foreground/10 bg-card"
          />
          <p className="mt-1.5 text-xs text-muted-foreground">
            Model answer will be shown after submission for self-evaluation.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
