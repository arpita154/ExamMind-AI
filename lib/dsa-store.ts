import { supabase } from './supabase';
import {
  LOCAL_DSA_PROBLEMS,
  LOCAL_DSA_TOPICS,
  isLocalDsaProblemId,
} from './dsa-local-data';

export type DsaDifficulty = 'easy' | 'medium' | 'hard';
export type DsaProgressStatus = 'not_started' | 'attempted' | 'solved' | 'revisit';

/** Public roadmap used for ordering/labels only. Problem text is original. */
export const A2Z_ROADMAP_URL =
  'https://takeuforward.org/prep-hub/strivers-a2z-dsa-sheet';

export interface DsaTopic {
  id: string;
  name: string;
  slug: string;
  description: string;
  sortOrder: number;
  a2zStep: number | null;
  a2zUrl: string;
}

export interface DsaProgress {
  status: DsaProgressStatus;
  notes: string;
  lastCode: string | null;
  language: 'javascript';
  updatedAt: string | null;
}

export interface DsaProblem {
  id: string;
  topicId: string;
  topicName: string;
  topicSlug: string;
  title: string;
  slug: string;
  prompt: string;
  difficulty: DsaDifficulty;
  sampleInput: string;
  sampleOutput: string;
  hint: string | null;
  estimatedMinutes: number;
  sortOrder: number;
  a2zStep: number | null;
  a2zUrl: string;
}

export interface DsaProblemWithProgress extends DsaProblem {
  progress: DsaProgress;
}

export interface DsaCentreData {
  topics: DsaTopic[];
  problems: DsaProblemWithProgress[];
}

export interface DsaProgressPatch {
  status?: DsaProgressStatus;
  notes?: string;
  lastCode?: string | null;
  language?: 'javascript';
}

const STATUSES: DsaProgressStatus[] = [
  'not_started',
  'attempted',
  'solved',
  'revisit',
];

const DIFFICULTIES: DsaDifficulty[] = ['easy', 'medium', 'hard'];

interface TopicRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  sort_order: number;
  a2z_step: number | null;
  a2z_url: string | null;
}

interface LegacyTopicRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  sort_order: number;
}

interface ProblemRow {
  id: string;
  topic_id: string;
  title: string;
  slug: string;
  prompt: string;
  difficulty: string;
  sample_input: string | null;
  sample_output: string | null;
  hint: string | null;
  estimated_minutes: number;
  sort_order: number;
  dsa_topics: { name: string; slug: string } | { name: string; slug: string }[] | null;
}

interface ProgressRow {
  problem_id: string;
  status: string;
  notes: string | null;
  last_code: string | null;
  language: string | null;
  updated_at: string;
}

const EMPTY_PROGRESS: DsaProgress = {
  status: 'not_started',
  notes: '',
  lastCode: null,
  language: 'javascript',
  updatedAt: null,
};

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object') {
    const e = error as { message?: string; details?: string; code?: string };
    return [e.message, e.details, e.code].filter(Boolean).join(' — ');
  }
  return 'Unknown error';
}

/** True when the DSA migration has not been applied yet. */
export function isDsaMigrationMissing(error: unknown): boolean {
  const e = error as { code?: string; message?: string } | null;
  const message = errorText(error);
  return (
    e?.code === '42P01' ||
    e?.code === 'PGRST205' ||
    /dsa_(topics|problems|progress)|schema cache|does not exist/i.test(message)
  );
}

export function dsaErrorText(error: unknown): string {
  if (isDsaMigrationMissing(error)) {
    return 'DSA practice is not available right now. Please try again later.';
  }
  return errorText(error);
}

function relatedTopic(
  embed: ProblemRow['dsa_topics']
): { name: string; slug: string } | null {
  if (!embed) return null;
  if (Array.isArray(embed)) return embed[0] ?? null;
  return embed;
}

function normalizeStatus(value: string | null | undefined): DsaProgressStatus {
  return STATUSES.includes(value as DsaProgressStatus)
    ? (value as DsaProgressStatus)
    : 'not_started';
}

function normalizeDifficulty(value: string): DsaDifficulty {
  return DIFFICULTIES.includes(value as DsaDifficulty)
    ? (value as DsaDifficulty)
    : 'medium';
}

// ---------------------------------------------------------------------------
// Local fallback (used while the dsa_* tables are not in the database).
// The starter catalogue in dsa-local-data.ts mirrors the reviewed migration
// seed; progress (status, notes, saved code) is kept per signed-in user in
// localStorage and uploads automatically once the cloud tables exist.
// ---------------------------------------------------------------------------

const LOCAL_PREFIX = 'exammind.dsa-progress.v1:';

async function getUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
}

function readLocalProgress(userId: string): Record<string, DsaProgress> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(`${LOCAL_PREFIX}${userId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, DsaProgress>;
  } catch {
    return {};
  }
}

function writeLocalProgress(userId: string, record: Record<string, DsaProgress>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${LOCAL_PREFIX}${userId}`, JSON.stringify(record));
  } catch {
    // Storage full or blocked; callers still receive their result.
  }
}

function mergeProgress(base: DsaProgress, patch: DsaProgressPatch): DsaProgress {
  return {
    status: patch.status ? normalizeStatus(patch.status) : base.status,
    notes: (patch.notes !== undefined ? patch.notes : base.notes).slice(0, 20000),
    lastCode:
      patch.lastCode !== undefined
        ? patch.lastCode === null
          ? null
          : patch.lastCode.slice(0, 40000)
        : base.lastCode,
    language: 'javascript',
    updatedAt: new Date().toISOString(),
  };
}

function localCentreData(userId: string | null): DsaCentreData {
  const record = userId ? readLocalProgress(userId) : {};
  return {
    topics: LOCAL_DSA_TOPICS,
    problems: LOCAL_DSA_PROBLEMS.map((problem) => ({
      ...problem,
      progress: record[problem.id] ?? { ...EMPTY_PROGRESS },
    })),
  };
}

/** Best-effort upload of local progress once the cloud tables exist. */
async function syncLocalProgress(
  userId: string,
  cloudIdBySlug: Map<string, string>
): Promise<boolean> {
  const record = readLocalProgress(userId);
  const rows = LOCAL_DSA_PROBLEMS.flatMap((problem) => {
    const local = record[problem.id];
    const cloudId = cloudIdBySlug.get(problem.slug);
    if (!local || !cloudId) return [];
    return [
      {
        user_id: userId,
        problem_id: cloudId,
        status: local.status,
        notes: local.notes,
        last_code: local.lastCode,
        language: 'javascript',
        updated_at: local.updatedAt ?? new Date().toISOString(),
      },
    ];
  });
  if (rows.length === 0) return false;
  const { error } = await supabase
    .from('dsa_progress')
    .upsert(rows, { onConflict: 'user_id,problem_id' });
  if (error) return false;
  writeLocalProgress(userId, {});
  return true;
}

export async function loadDsaCentre(): Promise<DsaCentreData> {
  const topicsQuery = supabase
    .from('dsa_topics')
    .select('id, name, slug, description, sort_order, a2z_step, a2z_url')
    .order('sort_order', { ascending: true });

  const [initialTopics, problemsResult] = await Promise.all([
    topicsQuery,
    supabase
      .from('dsa_problems')
      .select(
        'id, topic_id, title, slug, prompt, difficulty, sample_input, sample_output, hint, estimated_minutes, sort_order, dsa_topics(name, slug)'
      )
      .eq('is_active', true)
      .order('sort_order', { ascending: true }),
  ]);

  // If an earlier draft of the DSA migration was applied, the A2Z metadata
  // columns may not exist yet. Keep the centre usable and derive the step from
  // the existing sort order until the reviewed migration is applied.
  let topicsData = initialTopics.data as unknown as TopicRow[] | null;
  let topicsError = initialTopics.error;
  if (
    topicsError &&
    /a2z_step|a2z_url|column|schema cache/i.test(
      `${topicsError.message ?? ''} ${topicsError.details ?? ''}`
    )
  ) {
    const legacy = await supabase
      .from('dsa_topics')
      .select('id, name, slug, description, sort_order')
      .order('sort_order', { ascending: true });
    topicsData = (legacy.data ?? []).map((row) => {
      const topic = row as unknown as LegacyTopicRow;
      return {
        ...topic,
        a2z_step: topic.sort_order > 0 ? Math.round(topic.sort_order / 10) : null,
        a2z_url: A2Z_ROADMAP_URL,
      };
    });
    topicsError = legacy.error;
  }

  if (
    (topicsError && isDsaMigrationMissing(topicsError)) ||
    (problemsResult.error && isDsaMigrationMissing(problemsResult.error))
  ) {
    return localCentreData(await getUserId());
  }
  if (topicsError) throw new Error(dsaErrorText(topicsError));
  if (problemsResult.error) throw new Error(dsaErrorText(problemsResult.error));

  // Upload any locally saved progress now that the cloud tables answer.
  const syncUserId = await getUserId();
  if (syncUserId) {
    const cloudIdBySlug = new Map(
      ((problemsResult.data ?? []) as unknown as Array<{ id: string; slug: string }>).map(
        (row) => [row.slug, row.id] as const
      )
    );
    await syncLocalProgress(syncUserId, cloudIdBySlug);
  }

  const { data: progressRows, error: progressError } = await supabase
    .from('dsa_progress')
    .select('problem_id, status, notes, last_code, language, updated_at');

  if (progressError && isDsaMigrationMissing(progressError)) {
    return localCentreData(syncUserId);
  }
  if (progressError) throw new Error(dsaErrorText(progressError));

  const progress = new Map<string, DsaProgress>();
  for (const row of (progressRows ?? []) as ProgressRow[]) {
    progress.set(row.problem_id, {
      status: normalizeStatus(row.status),
      notes: row.notes ?? '',
      lastCode: row.last_code,
      language: 'javascript',
      updatedAt: row.updated_at,
    });
  }

  const topics: DsaTopic[] = (topicsData ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description ?? '',
    sortOrder: row.sort_order,
    a2zStep: typeof row.a2z_step === 'number' ? row.a2z_step : null,
    a2zUrl: row.a2z_url || A2Z_ROADMAP_URL,
  }));

  const topicById = new Map(topics.map((topic) => [topic.id, topic]));

  const problems: DsaProblemWithProgress[] = (
    (problemsResult.data ?? []) as unknown as ProblemRow[]
  ).map((row) => {
    const topic = relatedTopic(row.dsa_topics);
    const fullTopic = topicById.get(row.topic_id);
    return {
      id: row.id,
      topicId: row.topic_id,
      topicName: topic?.name ?? fullTopic?.name ?? 'General',
      topicSlug: topic?.slug ?? fullTopic?.slug ?? '',
      title: row.title,
      slug: row.slug,
      prompt: row.prompt,
      difficulty: normalizeDifficulty(row.difficulty),
      sampleInput: row.sample_input ?? '',
      sampleOutput: row.sample_output ?? '',
      hint: row.hint,
      estimatedMinutes: row.estimated_minutes,
      sortOrder: row.sort_order,
      a2zStep: fullTopic?.a2zStep ?? null,
      a2zUrl: fullTopic?.a2zUrl ?? A2Z_ROADMAP_URL,
      progress: progress.get(row.id) ?? { ...EMPTY_PROGRESS },
    };
  });

  return { topics, problems };
}

export async function saveDsaProgress(
  problemId: string,
  patch: DsaProgressPatch
): Promise<DsaProgress> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Sign in required to save DSA progress.');
  const userId = auth.user.id;

  const saveLocal = (): DsaProgress => {
    const record = readLocalProgress(userId);
    const merged = mergeProgress(record[problemId] ?? { ...EMPTY_PROGRESS }, patch);
    writeLocalProgress(userId, { ...record, [problemId]: merged });
    return merged;
  };

  const { data: existing, error: existingError } = await supabase
    .from('dsa_progress')
    .select('problem_id, status, notes, last_code, language, updated_at')
    .eq('problem_id', problemId)
    .maybeSingle();

  if (existingError && isDsaMigrationMissing(existingError)) {
    return saveLocal();
  }
  if (existingError) throw new Error(dsaErrorText(existingError));

  const baseRow = (existing as ProgressRow | null) ?? null;
  const base: DsaProgress = {
    status: normalizeStatus(baseRow?.status),
    notes: baseRow?.notes ?? '',
    lastCode: baseRow?.last_code ?? null,
    language: 'javascript',
    updatedAt: baseRow?.updated_at ?? null,
  };
  const merged = mergeProgress(base, patch);

  const { error } = await supabase.from('dsa_progress').upsert(
    {
      user_id: userId,
      problem_id: problemId,
      status: merged.status,
      notes: merged.notes,
      last_code: merged.lastCode,
      language: 'javascript',
      updated_at: merged.updatedAt,
    },
    { onConflict: 'user_id,problem_id' }
  );

  if (error && (isDsaMigrationMissing(error) || isLocalDsaProblemId(problemId))) {
    return saveLocal();
  }
  if (error) throw new Error(dsaErrorText(error));

  return merged;
}
