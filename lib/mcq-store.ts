import { supabase } from './supabase';
import type { MCQOption, MCQQuestion, MCQSet } from './types';

interface SetRow {
  id: string;
  title: string;
  created_at: string;
}

interface QuestionRow {
  id: string;
  question: string;
  options: unknown;
  correct_option_id: string;
  explanation: string | null;
  page_number: number | null;
  document_name: string | null;
  difficulty: string | null;
  topic: string | null;
}

function parseOptions(value: unknown): MCQOption[] {
  if (!Array.isArray(value)) return [];
  const out: MCQOption[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const option = item as { id?: unknown; label?: unknown; text?: unknown };
    if (
      typeof option.id === 'string' &&
      typeof option.label === 'string' &&
      typeof option.text === 'string' &&
      option.id &&
      option.text
    ) {
      out.push({ id: option.id, label: option.label || option.id.toUpperCase(), text: option.text });
    }
  }
  return out;
}

/** Latest persisted MCQ set for the signed-in user. */
export async function loadLatestMCQSet(): Promise<MCQSet | null> {
  const { data: setRow, error: setError } = await supabase
    .from('mcq_sets')
    .select('id, title, created_at')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (setError || !setRow) return null;
  const set = setRow as SetRow;

  const [{ data: questionRows }, { data: links }] = await Promise.all([
    supabase
      .from('mcq_questions')
      .select(
        'id, question, options, correct_option_id, explanation, page_number, document_name, difficulty, topic'
      )
      .eq('mcq_set_id', set.id)
      .order('page_number', { ascending: true, nullsFirst: false }),
    supabase
      .from('mcq_set_documents')
      .select('document_id')
      .eq('mcq_set_id', set.id),
  ]);

  const questions: MCQQuestion[] = [];
  for (const row of (questionRows ?? []) as QuestionRow[]) {
    const options = parseOptions(row.options);
    if (options.length < 2) continue;
    if (!options.some((o) => o.id === row.correct_option_id)) continue;
    questions.push({
      id: row.id,
      question: row.question,
      options,
      correctOptionId: row.correct_option_id,
      explanation: row.explanation ?? '',
      pageNumber: row.page_number,
      documentName: row.document_name || 'Document',
      difficulty:
        row.difficulty === 'easy' || row.difficulty === 'hard' ? row.difficulty : 'medium',
      topic: row.topic || 'General',
    });
  }

  if (questions.length === 0) return null;

  return {
    id: set.id,
    title: set.title,
    documentIds: (links ?? []).map((l) => l.document_id as string),
    questions,
    createdAt: set.created_at,
  };
}
