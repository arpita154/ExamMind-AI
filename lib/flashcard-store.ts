import { supabase } from './supabase';
import type { FlashcardSet } from './types';

export interface FlashcardProgressRow {
  cardId: string;
  isKnown: boolean;
  intervalDays: number;
  ease: number;
  nextReviewAt: string;
  reviewedAt: string;
}

export interface SavedFlashcardSet {
  set: FlashcardSet;
  progress: FlashcardProgressRow[];
}

interface SetRow {
  id: string;
  title: string;
  created_at: string;
}

interface CardRow {
  id: string;
  front: string;
  back: string;
  page_number: number | null;
  document_name: string | null;
  topic: string | null;
}

interface ProgressRow {
  flashcard_id: string;
  is_known: boolean;
  interval_days: number;
  ease: number;
  next_review_at: string;
  reviewed_at: string;
}

/** Latest saved flashcard set for the signed-in user, with review state. */
export async function loadLatestFlashcardSet(): Promise<SavedFlashcardSet | null> {
  const { data: setRow, error: setError } = await supabase
    .from('flashcard_sets')
    .select('id, title, created_at')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (setError || !setRow) return null;
  const set = setRow as SetRow;

  const [{ data: cardRows }, { data: links }] = await Promise.all([
    supabase
      .from('flashcards')
      .select('id, front, back, page_number, document_name, topic')
      .eq('flashcard_set_id', set.id)
      .order('position', { ascending: true }),
    supabase
      .from('flashcard_set_documents')
      .select('document_id')
      .eq('flashcard_set_id', set.id),
  ]);

  const cards = (cardRows ?? []) as CardRow[];
  if (cards.length === 0) return null;

  const cardIds = cards.map((c) => c.id);
  const progressQuery = await supabase
    .from('flashcard_progress')
    .select('flashcard_id, is_known, interval_days, ease, next_review_at, reviewed_at')
    .in('flashcard_id', cardIds);

  // Older deployments may not have the SM-2 columns yet: fall back to the
  // basic columns so known/reviewed state still loads.
  let progressRows: ProgressRow[] = [];
  if (!progressQuery.error) {
    progressRows = (progressQuery.data ?? []) as ProgressRow[];
  } else {
    const basic = await supabase
      .from('flashcard_progress')
      .select('flashcard_id, is_known, reviewed_at')
      .in('flashcard_id', cardIds);
    progressRows = ((basic.data ?? []) as Array<{
      flashcard_id: string;
      is_known: boolean;
      reviewed_at: string;
    }>).map((row) => ({
      flashcard_id: row.flashcard_id,
      is_known: row.is_known,
      interval_days: 0,
      ease: 2.5,
      next_review_at: row.reviewed_at,
      reviewed_at: row.reviewed_at,
    }));
  }

  return {
    set: {
      id: set.id,
      title: set.title,
      documentIds: (links ?? []).map((l) => l.document_id as string),
      cards: cards.map((c) => ({
        id: c.id,
        front: c.front,
        back: c.back,
        pageNumber: c.page_number,
        documentName: c.document_name || 'Document',
        topic: c.topic || 'General',
      })),
      createdAt: set.created_at,
    },
    progress: progressRows.map((p) => ({
      cardId: p.flashcard_id,
      isKnown: p.is_known,
      intervalDays: p.interval_days,
      ease: p.ease,
      nextReviewAt: p.next_review_at,
      reviewedAt: p.reviewed_at,
    })),
  };
}

export interface FlashcardReviewResult {
  intervalDays: number;
  ease: number;
  nextReviewAt: string;
}

export type FlashcardGrade = 'again' | 'hard' | 'good' | 'easy';

const GRADE_QUALITY: Record<FlashcardGrade, number> = {
  again: 1,
  hard: 3,
  good: 4,
  easy: 5,
};

/**
 * SM-2 spaced-repetition review write.
 * Again (<3): lapses — due again in 10 minutes, ease drops.
 * Hard/Good/Easy: interval grows (first success 1–3 days depending on grade,
 * then interval × ease, hard ×1.2, easy ×1.3). Ease is floored at 1.3.
 */
export async function recordFlashcardGrade(
  flashcardId: string,
  grade: FlashcardGrade
): Promise<FlashcardReviewResult> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Sign in required to save reviews.');

  const { data: existing } = await supabase
    .from('flashcard_progress')
    .select('interval_days, ease')
    .eq('flashcard_id', flashcardId)
    .maybeSingle();

  const quality = GRADE_QUALITY[grade];
  const previousEase = Number(existing?.ease ?? 2.5);
  const previousInterval = Number(existing?.interval_days ?? 0);
  const ease = Math.max(
    1.3,
    previousEase + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02))
  );

  let intervalDays: number;
  let nextReviewAt: string;
  if (quality < 3) {
    intervalDays = 0;
    nextReviewAt = new Date(Date.now() + 10 * 60_000).toISOString();
  } else if (previousInterval <= 1) {
    intervalDays = grade === 'easy' ? 4 : grade === 'good' ? 3 : 1;
    nextReviewAt = new Date(Date.now() + intervalDays * 86_400_000).toISOString();
  } else {
    const multiplier = grade === 'hard' ? 1.2 : grade === 'easy' ? ease * 1.3 : ease;
    intervalDays = Math.max(2, Math.round(previousInterval * multiplier));
    nextReviewAt = new Date(Date.now() + intervalDays * 86_400_000).toISOString();
  }
  const reviewedAt = new Date().toISOString();

  const { error } = await supabase.from('flashcard_progress').upsert(
    {
      user_id: auth.user.id,
      flashcard_id: flashcardId,
      is_known: quality >= 3,
      interval_days: intervalDays,
      ease,
      next_review_at: nextReviewAt,
      reviewed_at: reviewedAt,
    },
    { onConflict: 'user_id,flashcard_id' }
  );

  if (error) {
    // Older schema without the SM-2 columns: persist the basic review state
    // (the computed schedule still applies for this session).
    const { error: basicError } = await supabase.from('flashcard_progress').upsert(
      {
        user_id: auth.user.id,
        flashcard_id: flashcardId,
        is_known: quality >= 3,
        reviewed_at: reviewedAt,
      },
      { onConflict: 'user_id,flashcard_id' }
    );
    if (basicError) throw new Error(basicError.message);
  }
  return { intervalDays, ease, nextReviewAt };
}

/** Legacy boolean review (known = Good, unknown = Again). */
export async function recordFlashcardReview(
  flashcardId: string,
  known: boolean
): Promise<FlashcardReviewResult> {
  return recordFlashcardGrade(flashcardId, known ? 'good' : 'again');
}
