'use client';

import { useEffect, useState, useCallback } from 'react';
import {
  Layers,
  Loader2,
  FileText,
  CheckCircle2,
  RotateCw,
  ChevronRight,
  ChevronLeft,
  Sparkles,
  AlertCircle,
  BookOpen,
  RotateCcw,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import {
  getDocuments,
  generateFlashcards,
  getLatestFlashcardSet,
  reviewFlashcardGrade,
  type FlashcardGrade,
} from '@/lib/api';
import type { PdfDocument, FlashcardSet } from '@/lib/types';

export default function FlashcardsPage() {
  const [documents, setDocuments] = useState<PdfDocument[]>([]);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [cardSet, setCardSet] = useState<FlashcardSet | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [knownCards, setKnownCards] = useState<Set<string>>(new Set());
  const [progressMap, setProgressMap] = useState<
    Record<string, { intervalDays: number; ease: number; nextReviewAt: string }>
  >({});
  const [grading, setGrading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [loadedSavedSet, setLoadedSavedSet] = useState(false);

  useEffect(() => {
    let active = true;

    Promise.all([
      getDocuments().catch(() => [] as PdfDocument[]),
      getLatestFlashcardSet().catch(() => null),
    ]).then(([docs, saved]) => {
      if (!active) return;
      const completed = docs.filter((d) => d.status === 'COMPLETED');
      setDocuments(completed);
      if (completed.length > 0) setSelectedDocIds([completed[0].id]);

      if (saved && saved.set.cards.length > 0) {
        const byId = new Map(saved.progress.map((pr) => [pr.cardId, pr]));
        setProgressMap(
          Object.fromEntries(
            saved.progress.map((pr) => [
              pr.cardId,
              { intervalDays: pr.intervalDays, ease: pr.ease, nextReviewAt: pr.nextReviewAt },
            ])
          )
        );
        // Spaced repetition: due cards first (never reviewed = due now),
        // then by earliest next review date.
        const now = Date.now();
        const sortedCards = [...saved.set.cards].sort((a, b) => {
          const ta = byId.get(a.id) ? new Date(byId.get(a.id)!.nextReviewAt).getTime() : 0;
          const tb = byId.get(b.id) ? new Date(byId.get(b.id)!.nextReviewAt).getTime() : 0;
          const dueA = ta <= now ? 0 : 1;
          const dueB = tb <= now ? 0 : 1;
          if (dueA !== dueB) return dueA - dueB;
          return ta - tb;
        });
        setCardSet({ ...saved.set, cards: sortedCards });
        setKnownCards(
          new Set(saved.progress.filter((p) => p.isKnown).map((p) => p.cardId))
        );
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
    setReviewError(null);
    setLoadedSavedSet(false);
    setIsFlipped(false);
    setCurrentIndex(0);
    setKnownCards(new Set());
    try {
      const result = await generateFlashcards(selectedDocIds, 8);
      setCardSet(result);
    } catch (err) {
      setCardSet(null);
      setError(err instanceof Error ? err.message : 'Could not generate flashcards.');
    } finally {
      setGenerating(false);
    }
  }, [selectedDocIds]);

  const handleNext = () => {
    if (!cardSet) return;
    setIsFlipped(false);
    setCurrentIndex((prev) => (prev + 1) % cardSet.cards.length);
  };

  const handlePrev = () => {
    if (!cardSet) return;
    setIsFlipped(false);
    setCurrentIndex((prev) => (prev - 1 + cardSet.cards.length) % cardSet.cards.length);
  };

  const previewInterval = (grade: FlashcardGrade): string => {
    if (!currentCard) return '';
    const prev = progressMap[currentCard.id];
    const prevInterval = prev?.intervalDays ?? 0;
    const ease = prev?.ease ?? 2.5;
    if (grade === 'again') return '<10m';
    if (prevInterval <= 1) return grade === 'easy' ? '4d' : grade === 'good' ? '3d' : '1d';
    const mult = grade === 'hard' ? 1.2 : grade === 'easy' ? ease * 1.3 : ease;
    return `${Math.max(2, Math.round(prevInterval * mult))}d`;
  };

  const handleGrade = async (grade: FlashcardGrade) => {
    if (!cardSet || grading) return;
    const card = cardSet.cards[currentIndex];
    const wasKnown = knownCards.has(card.id);
    const nowKnown = grade !== 'again';
    setReviewError(null);
    setGrading(true);
    setKnownCards((prev) => {
      const next = new Set(prev);
      if (nowKnown) next.add(card.id);
      else next.delete(card.id);
      return next;
    });
    try {
      const result = await reviewFlashcardGrade(card.id, grade);
      setProgressMap((prev) => ({
        ...prev,
        [card.id]: {
          intervalDays: result.intervalDays,
          ease: result.ease,
          nextReviewAt: result.nextReviewAt,
        },
      }));
      handleNext();
    } catch (err) {
      setKnownCards((prev) => {
        const next = new Set(prev);
        if (wasKnown) next.add(card.id);
        else next.delete(card.id);
        return next;
      });
      setReviewError(
        err instanceof Error
          ? `Review was not saved: ${err.message}`
          : 'Review was not saved to your account.'
      );
    } finally {
      setGrading(false);
    }
  };

  const handleReset = () => {
    setCurrentIndex(0);
    setIsFlipped(false);
    setKnownCards(new Set());
  };

  const currentCard = cardSet?.cards[currentIndex];
  const progress = cardSet ? ((currentIndex + 1) / cardSet.cards.length) * 100 : 0;
  const dueCount = cardSet
    ? cardSet.cards.filter((c) => {
        const p = progressMap[c.id];
        return !p || new Date(p.nextReviewAt).getTime() <= Date.now();
      }).length
    : 0;

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-8">
          <h1 className="flex items-center gap-3 text-3xl font-bold tracking-tight">
            <Layers className="h-8 w-8 text-primary" />
            Flashcards
          </h1>
          <p className="mt-2 text-muted-foreground">
            Auto-generate flashcards from definitions, formulas, and key concepts in your study material. Flip to test your recall.
          </p>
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
              Generating flashcards...
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              Generate Flashcards
            </>
          )}
        </Button>

        {error && !generating && (
          <Card className="mb-6 border-destructive/30 bg-destructive/5">
            <CardContent className="flex items-start gap-3 p-4">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <div>
                <p className="text-sm font-semibold text-destructive">Could not generate flashcards</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{error}</p>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Flashcard viewer */}
        {cardSet && !generating && currentCard && (
          <div className="space-y-4 animate-slide-up">
            {loadedSavedSet && (
              <p className="text-xs text-muted-foreground">
                Showing your latest saved set: <span className="font-medium">{cardSet.title}</span>
              </p>
            )}

            {/* Progress */}
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-muted-foreground">
                Card {currentIndex + 1} of {cardSet.cards.length}
              </span>
              <div className="flex items-center gap-3">
                <Badge variant="secondary" className="text-xs">
                  {knownCards.size} known
                </Badge>
                <Badge variant="outline" className="text-xs">
                  {cardSet.cards.length - knownCards.size} to review
                </Badge>
                <Badge variant="default" className="text-xs">
                  {dueCount} due now
                </Badge>
              </div>
            </div>

            {/* Progress bar */}
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>

            {reviewError && (
              <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{reviewError}</span>
              </div>
            )}

            {/* Flashcard */}
            <div
              className="relative cursor-pointer"
              style={{ perspective: '1000px' }}
              onClick={() => setIsFlipped(!isFlipped)}
            >
              <div
                className="relative w-full transition-transform duration-500"
                style={{
                  transformStyle: 'preserve-3d',
                  transform: isFlipped ? 'rotateY(180deg)' : '',
                  minHeight: '320px',
                }}
              >
                {/* Front */}
                <div
                  className="absolute inset-0 flex flex-col items-center justify-center rounded-2xl border-2 border-border bg-card p-8 shadow-lg"
                  style={{ backfaceVisibility: 'hidden' }}
                >
                  <div className="mb-4 flex items-center gap-2">
                    <BookOpen className="h-4 w-4 text-primary" />
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Question
                    </span>
                  </div>
                  <p className="text-center text-lg font-semibold leading-relaxed">
                    {currentCard.front}
                  </p>
                  <p className="mt-6 text-xs text-muted-foreground animate-pulse-soft">
                    Click to flip
                  </p>
                </div>

                {/* Back */}
                <div
                  className="absolute inset-0 flex flex-col items-center justify-center rounded-2xl border-2 border-primary/30 bg-primary/5 p-8 shadow-lg"
                  style={{
                    backfaceVisibility: 'hidden',
                    transform: 'rotateY(180deg)',
                  }}
                >
                  <div className="mb-4 flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-success" />
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Answer
                    </span>
                  </div>
                  <p className="text-center text-base leading-relaxed">
                    {currentCard.back}
                  </p>
                  <div className="mt-6 flex items-center gap-2 rounded-lg bg-card px-3 py-1.5">
                    <FileText className="h-3 w-3 text-primary" />
                    <span className="text-[10px] text-muted-foreground">
                      {currentCard.documentName}
                      {currentCard.pageNumber ? ` • Page ${currentCard.pageNumber}` : ''} •{' '}
                      {currentCard.topic}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Controls */}
            <div className="flex items-center justify-between gap-3">
              <Button variant="outline" onClick={handlePrev} className="gap-2">
                <ChevronLeft className="h-4 w-4" />
                Prev
              </Button>

              <div className="flex gap-2">
                <Button variant="outline" onClick={handleReset} size="sm" className="gap-2">
                  <RotateCcw className="h-4 w-4" />
                  Reset view
                </Button>
              </div>

              <Button variant="outline" onClick={handleNext} className="gap-2">
                Next
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>

            {/* Spaced-repetition grading */}
            <div className="rounded-xl border border-border bg-card p-3">
              <p className="mb-2 text-center text-xs text-muted-foreground">
                {isFlipped
                  ? 'How well did you recall it? Your answer schedules the next review.'
                  : 'Flip the card, then grade your recall to schedule the next review.'}
              </p>
              <div className="grid grid-cols-4 gap-2">
                {(
                  [
                    { grade: 'again' as FlashcardGrade, label: 'Again', cls: 'border-destructive/40 text-destructive hover:bg-destructive/10' },
                    { grade: 'hard' as FlashcardGrade, label: 'Hard', cls: 'border-warning/50 text-warning hover:bg-warning/10' },
                    { grade: 'good' as FlashcardGrade, label: 'Good', cls: 'border-success/50 text-success hover:bg-success/10' },
                    { grade: 'easy' as FlashcardGrade, label: 'Easy', cls: 'border-primary/50 text-primary hover:bg-primary/10' },
                  ]
                ).map(({ grade, label, cls }) => (
                  <Button
                    key={grade}
                    variant="outline"
                    disabled={!isFlipped || grading}
                    onClick={() => void handleGrade(grade)}
                    className={cn('flex-col gap-0.5 py-2', cls)}
                  >
                    <span className="text-sm font-semibold">{grading ? '…' : label}</span>
                    <span className="text-[10px] font-normal opacity-80">{previewInterval(grade)}</span>
                  </Button>
                ))}
              </div>
              <p className="mt-2 text-center text-[11px] text-muted-foreground">
                Reviews follow SM-2 spacing: again in ~10 minutes, then 1d → 3d → growing intervals by ease.
              </p>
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
