import { supabase } from './supabase';
import {
  listDocuments,
  getDocumentById,
  ingestPdf,
  removeDocument,
  type IngestPhase,
  type IngestProgress,
  type IngestResult,
} from './document-store';
import { askFromDocuments, generateFromDocuments, streamAskFromDocuments } from './ai-client';
import { loadConversations, loadConversationMessages } from './chat-store';
import {
  loadLatestFlashcardSet,
  recordFlashcardGrade,
  recordFlashcardReview,
  type FlashcardGrade,
  type SavedFlashcardSet,
  type FlashcardReviewResult,
} from './flashcard-store';
import { loadLatestMCQSet } from './mcq-store';
import type {
  PdfDocument,
  ChatMessage,
  Conversation,
  AnswerLength,
  KnowledgeMode,
  MCQQuestion,
  MCQSet,
  FlashcardSet,
  MockTest,
  TopicMap,
  QuestionVariation,
  WrittenQuestion,
  FormulaBank,
  PerformanceData,
  TopicPerformance,
  SmartNoteSet,
  VideoSearchResult,
  TopicIntelligence,
} from './types';

/* ------------------------------------------------------------------ */
/* Documents                                                           */
/* ------------------------------------------------------------------ */

export async function getDocuments(): Promise<PdfDocument[]> {
  return listDocuments();
}

export async function getDocument(id: string): Promise<PdfDocument | null> {
  return getDocumentById(id);
}

export async function uploadDocument(
  file: File,
  category: PdfDocument['category'] = 'NOTES',
  subject = 'General',
  onPhase?: (phase: IngestPhase, progress?: IngestProgress) => void
): Promise<IngestResult> {
  return ingestPdf(file, category, subject, onPhase);
}

export async function deleteDocument(id: string): Promise<void> {
  await removeDocument(id);
}

/* ------------------------------------------------------------------ */
/* Chat & conversations                                                */
/* ------------------------------------------------------------------ */

export async function askQuestion(
  question: string,
  documentIds: string[],
  answerLength: AnswerLength = 'medium',
  knowledgeMode: KnowledgeMode = 'strict'
): Promise<ChatMessage> {
  return askFromDocuments(question, documentIds, answerLength, knowledgeMode);
}

/** Streaming ask: onToken fires as text is generated; resolves with the final message. */
export async function askQuestionStreaming(
  question: string,
  documentIds: string[],
  answerLength: AnswerLength,
  knowledgeMode: KnowledgeMode,
  onToken: (delta: string) => void,
  options?: { style?: string; language?: string; tutorName?: string }
): Promise<ChatMessage> {
  return streamAskFromDocuments(question, documentIds, answerLength, knowledgeMode, onToken, options);
}

export async function getConversations(): Promise<Conversation[]> {
  return loadConversations();
}

export async function getConversationMessages(conversationId: string): Promise<ChatMessage[]> {
  return loadConversationMessages(conversationId);
}

/* ------------------------------------------------------------------ */
/* AI generation (all real calls to /api/generate — no fallback data)  */
/* ------------------------------------------------------------------ */

export async function generateMCQs(documentIds: string[], count = 5): Promise<MCQSet> {
  return generateFromDocuments<MCQSet>('mcq', documentIds, { count });
}

export async function getLatestMCQSet(): Promise<MCQSet | null> {
  return loadLatestMCQSet();
}

export async function generateFlashcards(documentIds: string[], count = 8): Promise<FlashcardSet> {
  return generateFromDocuments<FlashcardSet>('flashcards', documentIds, { count });
}

export async function getLatestFlashcardSet(): Promise<SavedFlashcardSet | null> {
  return loadLatestFlashcardSet();
}

export async function reviewFlashcard(
  flashcardId: string,
  known: boolean
): Promise<FlashcardReviewResult> {
  return recordFlashcardReview(flashcardId, known);
}

export async function reviewFlashcardGrade(
  flashcardId: string,
  grade: FlashcardGrade
): Promise<FlashcardReviewResult> {
  return recordFlashcardGrade(flashcardId, grade);
}

export type { FlashcardGrade };

export async function generateMockTest(documentIds: string[], durationMinutes = 30): Promise<MockTest> {
  return generateFromDocuments<MockTest>('mock', documentIds, { durationMinutes });
}

export async function generateWrittenQuestions(documentIds: string[], marks: number): Promise<WrittenQuestion[]> {
  return generateFromDocuments<WrittenQuestion[]>('written', documentIds, { marks });
}

export async function getFormulaBank(documentIds: string[]): Promise<FormulaBank> {
  return generateFromDocuments<FormulaBank>('formulas', documentIds);
}

export async function getTopicMap(documentId: string): Promise<TopicMap> {
  return generateFromDocuments<TopicMap>('topicmap', [documentId]);
}

export async function getQuestionVariations(
  documentId: string,
  topic: string
): Promise<QuestionVariation[]> {
  return generateFromDocuments<QuestionVariation[]>('questionvariations', [documentId], { topic });
}

export async function getSmartNotes(documentId: string): Promise<SmartNoteSet> {
  return generateFromDocuments<SmartNoteSet>('smartnotes', [documentId]);
}

export async function getTopicIntelligence(
  documentId: string,
  topic: string
): Promise<TopicIntelligence> {
  return generateFromDocuments<TopicIntelligence>('topicintelligence', [documentId], { topic });
}

/* ------------------------------------------------------------------ */
/* Videos: honest external search links (no fake embeds or scores)     */
/* ------------------------------------------------------------------ */

export async function getVideoRecommendations(topic: string): Promise<VideoSearchResult> {
  const clean = topic.trim();
  if (!clean) {
    throw new Error('Enter a topic to search for.');
  }
  const q = encodeURIComponent(clean);
  const plus = encodeURIComponent(`${clean} exam preparation`);

  return {
    topic: clean,
    links: [
      {
        id: 'youtube',
        title: `YouTube search: ${clean}`,
        platform: 'YouTube',
        description: 'Search across all YouTube educators and pick the explanation that fits you.',
        url: `https://www.youtube.com/results?search_query=${plus}`,
      },
      {
        id: 'khan-academy',
        title: `Khan Academy search: ${clean}`,
        platform: 'Khan Academy',
        description: 'Free, structured lessons and practice exercises.',
        url: `https://www.khanacademy.org/search?page_search_query=${q}`,
      },
      {
        id: 'nptel',
        title: `NPTEL lectures: ${clean}`,
        platform: 'NPTEL',
        description: 'University-level engineering and science lectures from IITs/IISc on YouTube.',
        url: `https://www.youtube.com/results?search_query=${encodeURIComponent(`NPTEL ${clean}`)}`,
      },
      {
        id: 'mit-ocw',
        title: `MIT OpenCourseWare: ${clean}`,
        platform: 'MIT OpenCourseWare',
        description: 'Free MIT course lectures and materials.',
        url: `https://www.youtube.com/results?search_query=${encodeURIComponent(`MIT OpenCourseWare ${clean}`)}`,
      },
    ],
  };
}

/* ------------------------------------------------------------------ */
/* Practice tracking — writes real rows used by the performance page   */
/* ------------------------------------------------------------------ */

export async function recordMCQAttempts(
  questions: MCQQuestion[],
  answers: Record<string, string>
): Promise<void> {
  if (questions.length === 0) return;
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const rows = questions.map((q) => ({
    // Persisted sets have real UUIDs; older/ephemeral sets leave this null.
    mcq_question_id: uuid.test(q.id) ? q.id : null,
    selected_option_id: answers[q.id] ?? null,
    is_correct: answers[q.id] === q.correctOptionId,
    topic: q.topic?.trim() || 'General',
  }));
  const { error } = await supabase.from('mcq_attempts').insert(rows);
  if (error) throw new Error(error.message);
}

export async function recordMockTestResult(
  test: MockTest,
  answers: Record<string, string>
): Promise<void> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Sign in required');

  const { data: testRow, error: testError } = await supabase
    .from('mock_tests')
    .insert({
      title: test.title,
      duration_minutes: test.durationMinutes,
      total_marks: test.totalMarks,
    })
    .select('id')
    .single();
  if (testError || !testRow) throw new Error(testError?.message ?? 'Could not save the test');

  const questionRows = test.questions.map((q, position) => ({
    mock_test_id: testRow.id,
    question: q.question,
    type: q.type,
    options: q.options ?? null,
    correct_option_id: q.correctOptionId ?? null,
    model_answer: q.modelAnswer ?? null,
    marks: q.marks,
    page_number: q.pageNumber,
    document_name: q.documentName,
    topic: q.topic,
    position,
  }));

  const { data: insertedQuestions, error: questionError } = await supabase
    .from('mock_test_questions')
    .insert(questionRows)
    .select('id, position');
  if (questionError) throw new Error(questionError.message);

  const idByPosition = new Map<number, string>();
  for (const row of insertedQuestions ?? []) {
    idByPosition.set(Number(row.position), String(row.id));
  }

  const questionResults = test.questions.map((q, position) => ({
    questionId: idByPosition.get(position) ?? q.id,
    correct: q.type === 'mcq' ? answers[q.id] === q.correctOptionId : null,
    userAnswer: answers[q.id] ?? '',
    correctAnswer: q.type === 'mcq' ? q.correctOptionId ?? '' : q.modelAnswer ?? '',
    explanation:
      q.type === 'mcq'
        ? (q as { explanation?: string }).explanation ?? ''
        : q.modelAnswer ?? '',
  }));

  const score = test.questions
    .filter((q) => q.type === 'mcq' && answers[q.id] === q.correctOptionId)
    .reduce((sum, q) => sum + q.marks, 0);

  const { error: resultError } = await supabase.from('test_results').insert({
    mock_test_id: testRow.id,
    answers,
    score,
    total_marks: test.totalMarks,
    question_results: questionResults,
  });
  if (resultError) throw new Error(resultError.message);

  const links = Array.from(new Set(test.documentIds)).map((documentId) => ({
    mock_test_id: testRow.id,
    document_id: documentId,
  }));
  if (links.length > 0) {
    await supabase.from('mock_test_documents').upsert(links, {
      onConflict: 'mock_test_id,document_id',
    });
  }
}

/** Track written answers on an 8-mark scale (the app's default maximum). */
export async function recordWrittenGrade(score: number, maxMarks: number): Promise<void> {
  if (maxMarks <= 0) return;
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return;

  const { data: stats } = await supabase
    .from('performance_stats')
    .select('written_avg_score, written_attempts')
    .maybeSingle();

  const previousAttempts = Number(stats?.written_attempts ?? 0);
  const previousAvg = Number(stats?.written_avg_score ?? 0);
  const normalized = (Math.max(0, Math.min(score, maxMarks)) / maxMarks) * 8;
  const attempts = previousAttempts + 1;
  const nextAvg = (previousAvg * previousAttempts + normalized) / attempts;

  const { error } = await supabase.from('performance_stats').upsert(
    {
      user_id: auth.user.id,
      written_avg_score: Math.round(nextAvg * 10) / 10,
      written_attempts: attempts,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' }
  );
  if (error) throw new Error(error.message);
}

/* ------------------------------------------------------------------ */
/* Performance — computed from the signed-in user's real activity      */
/* ------------------------------------------------------------------ */

function accuracyOf(correct: number, total: number): number {
  return total > 0 ? Math.round((correct / total) * 100) : 0;
}

function statusOf(accuracy: number): TopicPerformance['status'] {
  if (accuracy >= 80) return 'strong';
  if (accuracy >= 60) return 'moderate';
  return 'weak';
}

function dateKey(iso: string): string {
  return iso.slice(0, 10);
}

export async function getPerformanceData(): Promise<PerformanceData> {
  const [attemptsRes, testsRes, flashRes, statsRes] = await Promise.all([
    supabase.from('mcq_attempts').select('is_correct, topic, created_at').order('created_at', { ascending: false }).limit(2000),
    supabase.from('test_results').select('score, total_marks, created_at').order('created_at', { ascending: false }).limit(200),
    supabase.from('flashcard_progress').select('is_known, reviewed_at').order('reviewed_at', { ascending: false }).limit(2000),
    supabase.from('performance_stats').select('written_avg_score, written_attempts').maybeSingle(),
  ]);

  const firstError = attemptsRes.error || testsRes.error || flashRes.error || statsRes.error;
  if (firstError) {
    throw new Error(firstError.message || 'Could not load performance data');
  }

  const attempts = (attemptsRes.data ?? []) as { is_correct: boolean; topic: string | null; created_at: string }[];
  const tests = (testsRes.data ?? []) as { score: number; total_marks: number; created_at: string }[];
  const flash = (flashRes.data ?? []) as { is_known: boolean; reviewed_at: string }[];
  const stats = (statsRes.data ?? null) as { written_avg_score: number | null; written_attempts: number | null } | null;

  const totalQuestionsAttempted = attempts.length;
  const totalCorrect = attempts.filter((a) => a.is_correct).length;
  const overallAccuracy = accuracyOf(totalCorrect, totalQuestionsAttempted);

  // Topic-wise breakdown
  const byTopic = new Map<string, { total: number; correct: number }>();
  for (const a of attempts) {
    const topic = (a.topic ?? '').trim() || 'General';
    const entry = byTopic.get(topic) ?? { total: 0, correct: 0 };
    entry.total += 1;
    if (a.is_correct) entry.correct += 1;
    byTopic.set(topic, entry);
  }
  const topicPerformance: TopicPerformance[] = Array.from(byTopic.entries())
    .map(([topic, v]) => {
      const accuracy = accuracyOf(v.correct, v.total);
      return {
        topic,
        totalAttempts: v.total,
        correctCount: v.correct,
        accuracy,
        status: statusOf(accuracy),
      };
    })
    .sort((a, b) => b.totalAttempts - a.totalAttempts);

  // Recent activity — grouped per day and activity type
  const activity: PerformanceData['recentActivity'] = [];

  const mcqByDay = new Map<string, { total: number; correct: number }>();
  for (const a of attempts) {
    const day = dateKey(a.created_at);
    const entry = mcqByDay.get(day) ?? { total: 0, correct: 0 };
    entry.total += 1;
    if (a.is_correct) entry.correct += 1;
    mcqByDay.set(day, entry);
  }
  for (const [date, v] of Array.from(mcqByDay.entries())) {
    activity.push({ date, type: 'MCQ Practice', score: `${v.correct}/${v.total}` });
  }

  for (const t of tests.slice(0, 20)) {
    activity.push({
      date: dateKey(t.created_at),
      type: 'Mock Test',
      score: `${t.score}/${t.total_marks}`,
    });
  }

  const flashByDay = new Map<string, { total: number; known: number }>();
  for (const f of flash) {
    const day = dateKey(f.reviewed_at);
    const entry = flashByDay.get(day) ?? { total: 0, known: 0 };
    entry.total += 1;
    if (f.is_known) entry.known += 1;
    flashByDay.set(day, entry);
  }
  for (const [date, v] of Array.from(flashByDay.entries())) {
    activity.push({ date, type: 'Flashcards', score: `${v.known}/${v.total} known` });
  }

  activity.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  return {
    totalQuestionsAttempted,
    totalCorrect,
    overallAccuracy,
    mcqAccuracy: overallAccuracy,
    writtenAvgScore: Number(stats?.written_avg_score ?? 0),
    writtenAttempts: Number(stats?.written_attempts ?? 0),
    mockTestsTaken: tests.length,
    topicPerformance,
    recentActivity: activity.slice(0, 10),
  };
}
