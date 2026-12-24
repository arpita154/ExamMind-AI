'use client';

import { useEffect, useState, useCallback } from 'react';
import {
  FileQuestion,
  Loader2,
  FileText,
  CheckCircle2,
  XCircle,
  RotateCcw,
  ChevronRight,
  ShieldCheck,
  Sparkles,
  AlertCircle,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { PixelSticker } from '@/components/PixelSticker';
import { ExamStationeryRow } from '@/components/ExamStationeryRow';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { getDocuments, generateMCQs, recordMCQAttempts, getLatestMCQSet } from '@/lib/api';
import type { PdfDocument, MCQSet, MCQQuestion } from '@/lib/types';

const difficultyConfig: Record<string, { label: string; color: string }> = {
  easy: { label: 'Easy', color: 'bg-success/10 text-success border-success/20' },
  medium: { label: 'Medium', color: 'bg-warning/10 text-warning border-warning/20' },
  hard: { label: 'Hard', color: 'bg-destructive/10 text-destructive border-destructive/20' },
};

export default function MCQPage() {
  const [documents, setDocuments] = useState<PdfDocument[]>([]);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [mcqSet, setMcqSet] = useState<MCQSet | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [showResults, setShowResults] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [loadedSavedSet, setLoadedSavedSet] = useState(false);

  useEffect(() => {
    let active = true;

    Promise.all([
      getDocuments().catch(() => [] as PdfDocument[]),
      getLatestMCQSet().catch(() => null),
    ]).then(([docs, saved]) => {
      if (!active) return;
      const completed = docs.filter((d) => d.status === 'COMPLETED');
      setDocuments(completed);
      if (completed.length > 0) setSelectedDocIds([completed[0].id]);

      if (saved && saved.questions.length > 0) {
        setMcqSet(saved);
        setLoadedSavedSet(true);
      }
      setLoading(false);
    });

    return () => {
      active = false;
    };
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
    setSaveError(null);
    setLoadedSavedSet(false);
    setShowResults(false);
    setAnswers({});
    try {
      const result = await generateMCQs(selectedDocIds, 5);
      setMcqSet(result);
    } catch (err) {
      setMcqSet(null);
      setError(err instanceof Error ? err.message : 'Could not generate MCQs.');
    } finally {
      setGenerating(false);
    }
  }, [selectedDocIds]);

  const handleAnswer = (questionId: string, optionId: string) => {
    if (showResults) return;
    setAnswers((prev) => ({ ...prev, [questionId]: optionId }));
  };

  const handleReset = () => {
    setAnswers({});
    setShowResults(false);
    setSaveError(null);
  };

  const handleSubmit = async () => {
    if (!mcqSet || submitting) return;
    setSubmitting(true);
    setSaveError(null);
    try {
      await recordMCQAttempts(mcqSet.questions, answers);
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? `Your score could not be saved to performance history: ${err.message}`
          : 'Your score could not be saved to performance history.'
      );
    } finally {
      setSubmitting(false);
      setShowResults(true);
    }
  };

  const score = mcqSet
    ? mcqSet.questions.filter((q) => answers[q.id] === q.correctOptionId).length
    : 0;

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3.5">
            <span className="moon-tile flex h-12 w-12 shrink-0 rotate-[-3deg] items-center justify-center rounded-xl border-2 border-foreground/20 shadow-[2px_2px_0_0_hsl(var(--foreground)/0.3)]">
              <PixelSticker art="notebook" size={28} />
            </span>
            <div>
              <p className="font-hand text-lg leading-none text-primary">five questions, one page at a time.</p>
              <h1 className="mt-0.5 flex items-center gap-2 font-display text-3xl tracking-tight">
                MCQ Generator
                <FileQuestion className="h-6 w-6 text-primary" />
              </h1>
              <p className="mt-2 max-w-2xl text-sm text-muted-foreground sm:text-base">
                Generate practice multiple-choice questions from your study material. Each question includes the correct answer, explanation, and page reference.
              </p>
            </div>
          </div>
          <ExamStationeryRow arts={['notebook', 'student', 'pencil']} className="hidden shrink-0 sm:flex" />
        </div>

        {/* Document selector */}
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

        {/* Generate button */}
        <Button
          onClick={handleGenerate}
          disabled={selectedDocIds.length === 0 || generating}
          className="mb-6 gap-2"
          size="lg"
        >
          {generating ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Generating questions...
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              Generate 5 MCQs
            </>
          )}
        </Button>

        {error && !generating && (
          <Card className="mb-6 border-destructive/30 bg-destructive/5">
            <CardContent className="flex items-start gap-3 p-4">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <div>
                <p className="text-sm font-semibold text-destructive">Could not generate MCQs</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{error}</p>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Results */}
        {mcqSet && !generating && (
          <div className="space-y-4 animate-slide-up">
            {loadedSavedSet && (
              <p className="text-xs text-muted-foreground">
                Loaded your latest saved set: <span className="font-medium">{mcqSet.title}</span>
              </p>
            )}

            {saveError && (
              <Card className="border-warning/30 bg-warning/5">
                <CardContent className="flex items-start gap-3 p-4">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                  <p className="text-xs text-muted-foreground">{saveError}</p>
                </CardContent>
              </Card>
            )}

            {/* Score bar */}
            {showResults && (
              <Card className="border-primary/20 bg-primary/5">
                <CardContent className="flex items-center justify-between p-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10">
                      <span className="text-lg font-bold text-primary">{score}/{mcqSet.questions.length}</span>
                    </div>
                    <div>
                      <p className="text-sm font-semibold">
                        You scored {Math.round((score / mcqSet.questions.length) * 100)}%
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {score === mcqSet.questions.length ? 'Perfect score!' : 'Review explanations below'}
                      </p>
                    </div>
                  </div>
                  <Button variant="outline" size="sm" onClick={handleReset} className="gap-2">
                    <RotateCcw className="h-4 w-4" />
                    Try Again
                  </Button>
                </CardContent>
              </Card>
            )}

            {/* Questions */}
            {mcqSet.questions.map((q, qi) => (
              <MCQCard
                key={q.id}
                question={q}
                index={qi}
                selectedAnswer={answers[q.id]}
                showResult={showResults}
                onAnswer={(optId) => handleAnswer(q.id, optId)}
              />
            ))}

            {/* Submit */}
            {!showResults && (
              <Button
                onClick={handleSubmit}
                disabled={submitting || Object.keys(answers).length < mcqSet.questions.length}
                className="w-full gap-2"
                size="lg"
              >
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                Submit Answers ({Object.keys(answers).length}/{mcqSet.questions.length})
              </Button>
            )}
          </div>
        )}
      </div>

      <div className="mt-16">
        <Footer />
      </div>
    </div>
  );
}

function MCQCard({
  question,
  index,
  selectedAnswer,
  showResult,
  onAnswer,
}: {
  question: MCQQuestion;
  index: number;
  selectedAnswer?: string;
  showResult: boolean;
  onAnswer: (optionId: string) => void;
}) {
  const diff = difficultyConfig[question.difficulty] ?? difficultyConfig.medium;
  const isCorrect = selectedAnswer === question.correctOptionId;

  return (
    <Card className="page-curl overflow-hidden border-2 border-foreground/10 shadow-[2px_3px_0_0_hsl(var(--foreground)/0.06)]">
      <CardContent className="p-5">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border-2 border-primary/15 bg-primary/10 text-sm font-bold text-primary">
              {index + 1}
            </span>
            <p className="text-sm font-semibold leading-relaxed">{question.question}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Badge variant="outline" className={cn('text-xs', diff.color)}>
              {diff.label}
            </Badge>
            {showResult && (
              isCorrect
                ? <CheckCircle2 className="h-5 w-5 text-success" />
                : <XCircle className="h-5 w-5 text-destructive" />
            )}
          </div>
        </div>

        <div className="space-y-2">
          {question.options.map((opt) => {
            const isSelected = selectedAnswer === opt.id;
            const isCorrectAnswer = opt.id === question.correctOptionId;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onAnswer(opt.id)}
                disabled={showResult}
                aria-pressed={showResult ? undefined : isSelected}
                className={cn(
                  'flex w-full items-center gap-3 rounded-lg border-2 p-3 text-left text-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  !showResult && isSelected && 'border-primary/45 bg-primary/5',
                  !showResult && !isSelected && 'border-foreground/10 hover:border-foreground/25 hover:bg-muted/50',
                  showResult && isCorrectAnswer && 'border-success/40 bg-success/5',
                  showResult && isSelected && !isCorrectAnswer && 'border-destructive/40 bg-destructive/5',
                  showResult && !isSelected && !isCorrectAnswer && 'border-border/60 opacity-60'
                )}
              >
                <span className={cn(
                  'flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold',
                  !showResult && isSelected && 'bg-primary text-primary-foreground',
                  !showResult && !isSelected && 'bg-muted text-muted-foreground',
                  showResult && isCorrectAnswer && 'bg-success text-success-foreground',
                  showResult && isSelected && !isCorrectAnswer && 'bg-destructive text-destructive-foreground',
                  showResult && !isSelected && !isCorrectAnswer && 'bg-muted text-muted-foreground'
                )}>
                  {opt.label}
                </span>
                <span>{opt.text}</span>
                {showResult && isCorrectAnswer && <CheckCircle2 className="ml-auto h-4 w-4 text-success" />}
                {showResult && isSelected && !isCorrectAnswer && <XCircle className="ml-auto h-4 w-4 text-destructive" />}
              </button>
            );
          })}
        </div>

        {/* Explanation */}
        {showResult && (
          <div className="mt-4 rounded-lg bg-muted/50 p-3 animate-fade-in">
            <div className="mb-1 flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-primary" />
              <span className="text-xs font-semibold text-primary">Explanation</span>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">{question.explanation}</p>
            <div className="mt-2 flex items-center gap-1.5 text-[10px] text-muted-foreground">
              <FileText className="h-3 w-3" />
              <span>
                Source: {question.documentName}
                {question.pageNumber ? `, Page ${question.pageNumber}` : ' (page not cited)'} • Topic:{' '}
                {question.topic}
              </span>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
