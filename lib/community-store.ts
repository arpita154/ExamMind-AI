import { supabase } from './supabase';

export type CommunityResourceStatus = 'pending' | 'approved' | 'rejected';
export type CommunityChallengeStatus = 'joined' | 'submitted' | 'approved' | 'rejected';
export type CommunityChallengeDifficulty = 'easy' | 'medium' | 'hard';

export interface CommunityProfile {
  userId: string;
  handle: string;
  bio: string;
  leaderboardOptIn: boolean;
  showActivity: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CommunityStats {
  handle: string | null;
  leaderboardOptIn: boolean;
  weeklyPoints: number;
  totalPoints: number;
  effortLevel: string;
  performanceScore: number | null;
  performanceLevel: string;
}

export interface LeaderboardEntry {
  rank: number;
  handle: string;
  weeklyPoints: number;
  totalPoints: number;
  effortLevel: string;
  performanceScore: number | null;
  performanceLevel: string;
  isMe: boolean;
}

export interface CommunityChannel {
  id: string;
  slug: string;
  name: string;
  description: string;
  sortOrder: number;
  communityId?: string | null;
}

export interface StudyCommunity {
  id: string;
  name: string;
  description: string;
  inviteCode: string;
  ownerId: string;
  role: 'owner' | 'member';
  memberCount: number;
  createdAt: string;
}

export interface CommunityMessage {
  id: string;
  channelId: string;
  userId: string;
  handle: string;
  body: string;
  createdAt: string;
}

export interface CommunityResource {
  id: string;
  ownerId: string;
  ownerHandle: string | null;
  title: string;
  url: string;
  description: string;
  subject: string;
  status: CommunityResourceStatus;
  currentVersion: number;
  reviewNote: string;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CommunityResourceInput {
  title: string;
  url: string;
  description: string;
  subject: string;
}

export interface CommunityChallengeEntry {
  status: CommunityChallengeStatus;
  solutionUrl: string | null;
  solutionNotes: string;
  reviewNote: string;
  submittedAt: string | null;
  reviewedAt: string | null;
}

export interface CommunityChallenge {
  id: string;
  title: string;
  description: string;
  difficulty: CommunityChallengeDifficulty;
  points: number;
  startsAt: string;
  endsAt: string | null;
  isActive: boolean;
  createdAt: string;
  myEntry: CommunityChallengeEntry | null;
}

export interface CommunityChallengeEntryRow extends CommunityChallengeEntry {
  userId: string;
  handle: string;
}

export interface CreateChallengeInput {
  title: string;
  description: string;
  difficulty: CommunityChallengeDifficulty;
  points: number;
  startsAt: string;
  endsAt: string | null;
}

interface ProfileRow {
  user_id: string;
  handle: string;
  bio: string | null;
  leaderboard_opt_in: boolean;
  show_activity: boolean;
  created_at: string;
  updated_at: string;
}

interface ResourceRow {
  id: string;
  owner_id: string;
  title: string;
  url: string;
  description: string | null;
  subject: string | null;
  status: string;
  current_version: number;
  review_note: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
  community_profiles:
    | { handle: string }
    | { handle: string }[]
    | null;
}

interface ChallengeRow {
  id: string;
  title: string;
  description: string;
  difficulty: string;
  points: number;
  starts_at: string;
  ends_at: string | null;
  is_active: boolean;
  created_at: string;
}

interface ChallengeEntryRow {
  challenge_id: string;
  status: string;
  solution_url: string | null;
  solution_notes: string | null;
  review_note: string | null;
  submitted_at: string | null;
  reviewed_at: string | null;
}

interface ChallengeEntryAdminRow extends ChallengeEntryRow {
  user_id: string;
  community_profiles:
    | { handle: string }
    | { handle: string }[]
    | null;
}

const RESOURCE_STATUSES: CommunityResourceStatus[] = ['pending', 'approved', 'rejected'];
const CHALLENGE_STATUSES: CommunityChallengeStatus[] = [
  'joined',
  'submitted',
  'approved',
  'rejected',
];
const DIFFICULTIES: CommunityChallengeDifficulty[] = ['easy', 'medium', 'hard'];

export class CommunityApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'CommunityApiError';
    this.status = status;
  }
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object') {
    const e = error as { message?: string; details?: string; code?: string };
    return [e.message, e.details, e.code].filter(Boolean).join(' — ');
  }
  return 'Unknown error';
}

/** True when the Community migration has not been applied yet. */
export function isCommunityMigrationMissing(error: unknown): boolean {
  const e = error as { code?: string; message?: string } | null;
  const message = errorText(error);
  return (
    e?.code === '42P01' ||
    e?.code === 'PGRST205' ||
    /community_(profiles|messages|channels|resources|challenges)|schema cache|does not exist/i.test(
      message
    )
  );
}

export function communityErrorText(error: unknown): string {
  if (isCommunityMigrationMissing(error)) {
    return 'Community is not available right now. Please try again later.';
  }
  const message = errorText(error);
  if (/community_rate_limit/i.test(message)) {
    return 'You are posting too quickly. Wait about a minute before sending another message.';
  }
  if (/community_account_inactive/i.test(message)) {
    return 'This account is not active, so it cannot post yet.';
  }
  if (/handle.*(unique|duplicate)|duplicate key/i.test(message)) {
    return 'That handle is already taken. Try another one.';
  }
  if (/not authorized/i.test(message)) {
    return 'You do not have permission to do that.';
  }
  return message;
}

function normalizeResourceStatus(value: string): CommunityResourceStatus {
  return RESOURCE_STATUSES.includes(value as CommunityResourceStatus)
    ? (value as CommunityResourceStatus)
    : 'pending';
}

function normalizeChallengeStatus(value: string): CommunityChallengeStatus {
  return CHALLENGE_STATUSES.includes(value as CommunityChallengeStatus)
    ? (value as CommunityChallengeStatus)
    : 'joined';
}

function normalizeDifficulty(value: string): CommunityChallengeDifficulty {
  return DIFFICULTIES.includes(value as CommunityChallengeDifficulty)
    ? (value as CommunityChallengeDifficulty)
    : 'medium';
}

function relatedHandle(
  embed: ResourceRow['community_profiles'] | ChallengeEntryAdminRow['community_profiles']
): string | null {
  if (!embed) return null;
  if (Array.isArray(embed)) return embed[0]?.handle ?? null;
  return embed.handle ?? null;
}

function mapProfile(row: ProfileRow): CommunityProfile {
  return {
    userId: row.user_id,
    handle: row.handle,
    bio: row.bio ?? '',
    leaderboardOptIn: row.leaderboard_opt_in,
    showActivity: row.show_activity,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapResource(row: ResourceRow): CommunityResource {
  return {
    id: row.id,
    ownerId: row.owner_id,
    ownerHandle: relatedHandle(row.community_profiles),
    title: row.title,
    url: row.url,
    description: row.description ?? '',
    subject: row.subject || 'General',
    status: normalizeResourceStatus(row.status),
    currentVersion: Number(row.current_version) || 1,
    reviewNote: row.review_note ?? '',
    reviewedAt: row.reviewed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapEntry(row: ChallengeEntryRow): CommunityChallengeEntry {
  return {
    status: normalizeChallengeStatus(row.status),
    solutionUrl: row.solution_url,
    solutionNotes: row.solution_notes ?? '',
    reviewNote: row.review_note ?? '',
    submittedAt: row.submitted_at,
    reviewedAt: row.reviewed_at,
  };
}

// ---------------------------------------------------------------------------
// Local fallback (used while the community tables are not in the database).
// Profile, channel messages, shared resources, challenges and effort points
// are kept per signed-in user in localStorage so the whole community page
// works on this browser. When the cloud tables exist, the cloud path below
// is used unchanged.
// ---------------------------------------------------------------------------

interface LocalCommunityData {
  profile: CommunityProfile | null;
  messages: Record<string, CommunityMessage[]>;
  resources: CommunityResource[];
  challenges: CommunityChallenge[];
  entries: Record<string, CommunityChallengeEntryRow[]>;
  ledger: { points: number; at: string }[];
  lastClaimDate: string | null;
  seeded: boolean;
  communities: StudyCommunity[];
  customChannels: CommunityChannel[];
}

const LOCAL_PREFIX = 'exammind.community.v1:';
const REGISTRY_KEY = 'exammind.community.registry.v1';

interface RegistryEntry {
  id: string;
  name: string;
  description: string;
  inviteCode: string;
  ownerId: string;
  createdAt: string;
  channels: CommunityChannel[];
  memberIds: string[];
}

const LOCAL_CHANNELS: CommunityChannel[] = [
  { id: 'c1111111-1111-4111-8111-111111111111', slug: 'general', name: 'General', description: 'Introductions, study habits, and everyday questions.', sortOrder: 10 },
  { id: 'c2222222-2222-4222-8222-222222222222', slug: 'exam-prep', name: 'Exam Prep', description: 'Share strategies, resources, and revision plans.', sortOrder: 20 },
  { id: 'c3333333-3333-4333-8333-333333333333', slug: 'dsa', name: 'DSA Practice', description: 'Discuss approaches and learn from each other. Do not post full solutions to active challenges.', sortOrder: 30 },
];

function newLocalId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `local-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

async function currentUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
}

let cloudProbePromise: Promise<boolean> | null = null;

/** True when the community tables answer; probed once per page load. */
function communityCloudAvailable(): Promise<boolean> {
  if (!cloudProbePromise) {
    cloudProbePromise = (async () => {
      const { error } = await supabase.from('community_channels').select('id').limit(1);
      if (error && isCommunityMigrationMissing(error)) return false;
      return !error;
    })().catch(() => false);
  }
  return cloudProbePromise;
}

function emptyLocalCommunity(): LocalCommunityData {
  return {
    profile: null,
    messages: {},
    resources: [],
    challenges: [],
    entries: {},
    ledger: [],
    lastClaimDate: null,
    seeded: false,
    communities: [],
    customChannels: [],
  };
}

function readLocalCommunity(userId: string): LocalCommunityData {
  if (typeof window === 'undefined') return emptyLocalCommunity();
  try {
    const raw = window.localStorage.getItem(`${LOCAL_PREFIX}${userId}`);
    if (!raw) return emptyLocalCommunity();
    const parsed = JSON.parse(raw) as Partial<LocalCommunityData>;
    return { ...emptyLocalCommunity(), ...parsed };
  } catch {
    return emptyLocalCommunity();
  }
}

function writeLocalCommunity(userId: string, data: LocalCommunityData): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${LOCAL_PREFIX}${userId}`, JSON.stringify(data));
  } catch {
    // Storage full or blocked; callers still receive their result.
  }
}

function ensureLocalCommunity(userId: string): LocalCommunityData {
  const data = readLocalCommunity(userId);
  if (!data.seeded) {
    const now = new Date();
    const ends = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const resources: CommunityResource[] = [
      { id: 'd1111111-1111-4111-8111-111111111111', ownerId: userId, ownerHandle: 'ExamMind', title: 'Khan Academy', url: 'https://www.khanacademy.org/', description: 'Free online lessons and practice exercises covering math, science, computing, economics, and more.', subject: 'General', status: 'approved', currentVersion: 1, reviewNote: '', reviewedAt: now.toISOString(), createdAt: now.toISOString(), updatedAt: now.toISOString() },
      { id: 'd2222222-2222-4222-8222-222222222222', ownerId: userId, ownerHandle: 'ExamMind', title: 'NPTEL', url: 'https://nptel.ac.in/', description: 'Free engineering, science, humanities, and management courses from Indian institutes, with video lectures and assignments.', subject: 'Engineering', status: 'approved', currentVersion: 1, reviewNote: '', reviewedAt: now.toISOString(), createdAt: now.toISOString(), updatedAt: now.toISOString() },
      { id: 'd3333333-3333-4333-8333-333333333333', ownerId: userId, ownerHandle: 'ExamMind', title: 'MIT OpenCourseWare', url: 'https://ocw.mit.edu/', description: 'Free, openly licensed course materials from MIT, including lecture notes, problem sets, exams, and videos.', subject: 'Engineering', status: 'approved', currentVersion: 1, reviewNote: '', reviewedAt: now.toISOString(), createdAt: now.toISOString(), updatedAt: now.toISOString() },
    ];
    const challenges: CommunityChallenge[] = [
      { id: 'e1111111-1111-4111-8111-111111111111', title: 'Revise one topic end-to-end', description: 'Pick one topic from your notes, revise it fully, and write a short summary of what you covered. Submit the summary link or your notes page as your solution.', difficulty: 'easy', points: 20, startsAt: now.toISOString(), endsAt: ends.toISOString(), isActive: true, createdAt: now.toISOString(), myEntry: null },
      { id: 'e2222222-2222-4222-8222-222222222222', title: 'Teach-back explanation', description: 'Explain a concept you recently learned in your own words (a short post, note, or video link). Submit the link as your solution.', difficulty: 'medium', points: 40, startsAt: now.toISOString(), endsAt: ends.toISOString(), isActive: true, createdAt: now.toISOString(), myEntry: null },
    ];
    const seededData: LocalCommunityData = { ...data, resources, challenges, seeded: true };
    writeLocalCommunity(userId, seededData);
    return seededData;
  }
  return data;
}

function localProfile(userId: string, data: LocalCommunityData): CommunityProfile {
  if (data.profile) return data.profile;
  const now = new Date().toISOString();
  const profile: CommunityProfile = {
    userId,
    handle: `learner_${userId.replace(/-/g, '').slice(0, 12)}`,
    bio: '',
    leaderboardOptIn: false,
    showActivity: true,
    createdAt: now,
    updatedAt: now,
  };
  writeLocalCommunity(userId, { ...data, profile });
  return profile;
}

function effortLevelFor(total: number): string {
  if (total >= 500) return 'Scholar';
  if (total >= 250) return 'Achiever';
  if (total >= 100) return 'Explorer';
  if (total >= 25) return 'Contributor';
  return 'Newcomer';
}

function localStats(userId: string, data: LocalCommunityData): CommunityStats {
  const profile = localProfile(userId, data);
  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const total = data.ledger.reduce((sum, e) => sum + e.points, 0);
  const weekly = data.ledger
    .filter((e) => new Date(e.at).getTime() >= weekAgo)
    .reduce((sum, e) => sum + e.points, 0);
  return {
    handle: profile.handle,
    leaderboardOptIn: profile.leaderboardOptIn,
    weeklyPoints: weekly,
    totalPoints: total,
    effortLevel: effortLevelFor(total),
    performanceScore: null,
    performanceLevel: 'Unrated',
  };
}

function awardLocalPoints(userId: string, data: LocalCommunityData, points: number): LocalCommunityData {
  const next = {
    ...data,
    ledger: [...data.ledger, { points, at: new Date().toISOString() }],
  };
  writeLocalCommunity(userId, next);
  return next;
}

function syncMyEntry(data: LocalCommunityData, userId: string, handle: string): LocalCommunityData {
  const entries = { ...data.entries };
  for (const challenge of data.challenges) {
    if (!challenge.myEntry) continue;
    const rows = (entries[challenge.id] ?? []).filter((e) => e.userId !== userId);
    entries[challenge.id] = [
      ...rows,
      { ...challenge.myEntry, userId, handle },
    ].sort((a, b) => (a.submittedAt ?? '').localeCompare(b.submittedAt ?? ''));
  }
  return { ...data, entries };
}

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Sign in required.');
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = await authHeaders();
  const response = await fetch(path, {
    ...init,
    headers: { ...headers, ...(init.headers ?? {}) },
    cache: 'no-store',
  });

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message =
      payload && typeof payload === 'object' && 'error' in payload
        ? String((payload as { error: unknown }).error)
        : `Request failed (${response.status}).`;
    throw new CommunityApiError(message, response.status);
  }

  return payload as T;
}

async function fetchProfileRow(userId: string): Promise<ProfileRow | null> {
  const { data, error } = await supabase
    .from('community_profiles')
    .select(
      'user_id, handle, bio, leaderboard_opt_in, show_activity, created_at, updated_at'
    )
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw new Error(communityErrorText(error));
  return (data as ProfileRow | null) ?? null;
}

/**
 * Returns the caller's handle profile. The migration backfills existing users
 * and triggers on new profiles, but this fallback keeps the module usable if a
 * profile was created before the migration ran.
 */
export async function getMyCommunityProfile(): Promise<CommunityProfile> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Sign in required to open Community.');

  if (!(await communityCloudAvailable())) {
    return localProfile(auth.user.id, ensureLocalCommunity(auth.user.id));
  }

  let row = await fetchProfileRow(auth.user.id);
  if (!row) {
    const handle = `learner_${auth.user.id.replace(/-/g, '').slice(0, 12)}`;
    const { error } = await supabase.from('community_profiles').insert({
      user_id: auth.user.id,
      handle,
    });
    if (error && error.code !== '23505') {
      throw new Error(communityErrorText(error));
    }
    row = await fetchProfileRow(auth.user.id);
  }

  if (!row) throw new Error('Could not load your Community profile.');
  return mapProfile(row);
}

export async function updateCommunityProfile(input: {
  handle: string;
  bio: string;
  leaderboardOptIn: boolean;
  showActivity: boolean;
}): Promise<CommunityProfile> {
  const handle = input.handle.trim().toLowerCase();
  if (!/^[a-z0-9_]{3,24}$/.test(handle)) {
    throw new Error(
      'Handles use 3–24 lowercase letters, numbers, or underscores (no spaces).'
    );
  }
  const bio = input.bio.trim().slice(0, 280);

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Sign in required to update your profile.');

  if (!(await communityCloudAvailable())) {
    const data = ensureLocalCommunity(auth.user.id);
    const profile: CommunityProfile = {
      ...localProfile(auth.user.id, data),
      handle,
      bio,
      leaderboardOptIn: input.leaderboardOptIn,
      showActivity: input.showActivity,
      updatedAt: new Date().toISOString(),
    };
    writeLocalCommunity(auth.user.id, { ...data, profile });
    return profile;
  }

  const { data, error } = await supabase
    .from('community_profiles')
    .update({
      handle,
      bio,
      leaderboard_opt_in: input.leaderboardOptIn,
      show_activity: input.showActivity,
    })
    .eq('user_id', auth.user.id)
    .select(
      'user_id, handle, bio, leaderboard_opt_in, show_activity, created_at, updated_at'
    )
    .single();

  if (error) throw new Error(communityErrorText(error));
  return mapProfile(data as ProfileRow);
}

export async function getMyCommunityStats(): Promise<CommunityStats> {
  if (!(await communityCloudAvailable())) {
    const userId = await currentUserId();
    if (!userId) throw new Error('Sign in required to view Community stats.');
    return localStats(userId, ensureLocalCommunity(userId));
  }
  const { data, error } = await supabase.rpc('get_my_community_stats');
  if (error) throw new Error(communityErrorText(error));

  const row = (data ?? {}) as {
    handle?: string | null;
    leaderboardOptIn?: boolean;
    weeklyPoints?: number;
    totalPoints?: number;
    effortLevel?: string;
    performanceScore?: number | null;
    performanceLevel?: string;
  };

  return {
    handle: row.handle ?? null,
    leaderboardOptIn: Boolean(row.leaderboardOptIn),
    weeklyPoints: Number(row.weeklyPoints) || 0,
    totalPoints: Number(row.totalPoints) || 0,
    effortLevel: row.effortLevel || 'Newcomer',
    performanceScore:
      row.performanceScore === null || row.performanceScore === undefined
        ? null
        : Number(row.performanceScore),
    performanceLevel: row.performanceLevel || 'Unrated',
  };
}

export async function getCommunityLeaderboard(limit = 10): Promise<LeaderboardEntry[]> {
  if (!(await communityCloudAvailable())) {
    const userId = await currentUserId();
    if (!userId) return [];
    const data = ensureLocalCommunity(userId);
    const stats = localStats(userId, data);
    if (!stats.leaderboardOptIn) return [];
    return [
      {
        rank: 1,
        handle: stats.handle ?? 'learner',
        weeklyPoints: stats.weeklyPoints,
        totalPoints: stats.totalPoints,
        effortLevel: stats.effortLevel,
        performanceScore: null,
        performanceLevel: stats.performanceLevel,
        isMe: true,
      },
    ].slice(0, limit);
  }
  const { data, error } = await supabase.rpc('get_community_leaderboard', { p_limit: limit });
  if (error) throw new Error(communityErrorText(error));

  return ((data ?? []) as Array<{
    rank: number | string;
    handle: string;
    weekly_points: number | string;
    total_points: number | string;
    effort_level: string;
    performance_score: number | string | null;
    performance_level: string;
    is_me: boolean;
  }>).map((row) => ({
    rank: Number(row.rank) || 0,
    handle: row.handle,
    weeklyPoints: Number(row.weekly_points) || 0,
    totalPoints: Number(row.total_points) || 0,
    effortLevel: row.effort_level || 'Newcomer',
    performanceScore:
      row.performance_score === null || row.performance_score === undefined
        ? null
        : Number(row.performance_score),
    performanceLevel: row.performance_level || 'Unrated',
    isMe: Boolean(row.is_me),
  }));
}

export async function claimDailyLogin(): Promise<{
  awarded: number;
  total: number;
  reason?: string;
}> {
  if (!(await communityCloudAvailable())) {
    const userId = await currentUserId();
    if (!userId) throw new Error('Sign in required for daily check-in.');
    const data = ensureLocalCommunity(userId);
    const today = new Date().toISOString().slice(0, 10);
    if (data.lastClaimDate === today) return { awarded: 0, total: localStats(userId, data).totalPoints };
    const updated = { ...data, lastClaimDate: today };
    writeLocalCommunity(userId, updated);
    const after = awardLocalPoints(userId, updated, 10);
    return { awarded: 10, total: localStats(userId, after).totalPoints, reason: 'daily_login' };
  }
  const { data, error } = await supabase.rpc('claim_community_points', {
    p_action: 'daily_login',
    p_source_id: null,
  });
  if (error) throw new Error(communityErrorText(error));
  const row = (data ?? {}) as { awarded?: number; total?: number; reason?: string };
  return {
    awarded: Number(row.awarded) || 0,
    total: Number(row.total) || 0,
    reason: row.reason,
  };
}

// ---------------------------------------------------------------------------
// Custom study communities
//
// Each community owns its own set of channels. The built-in ExamMind channels
// are the global community (no community id). Cloud tables are used when the
// migration is applied; otherwise communities live in a per-browser registry
// so creating, joining by code, chatting, and owner controls all work locally.
// ---------------------------------------------------------------------------

function readRegistry(): Record<string, RegistryEntry> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(REGISTRY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, RegistryEntry>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeRegistry(registry: Record<string, RegistryEntry>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(REGISTRY_KEY, JSON.stringify(registry));
  } catch {
    // Storage full or blocked.
  }
}

function makeInviteCode(registry: Record<string, RegistryEntry>): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 24; attempt += 1) {
    let code = '';
    for (let i = 0; i < 6; i += 1) {
      code += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    if (!Object.values(registry).some((entry) => entry.inviteCode === code)) {
      return code;
    }
  }
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'community'
  );
}

function localChannelsFor(data: LocalCommunityData, communityId: string): CommunityChannel[] {
  return data.customChannels
    .filter((channel) => channel.communityId === communityId)
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

function buildCommunityChannels(communityId: string, name: string): CommunityChannel[] {
  const slug = slugify(name);
  return [
    {
      id: newLocalId(),
      slug: `${slug}-general`,
      name: 'General',
      description: `General chat for ${name}.`,
      sortOrder: 10,
      communityId,
    },
    {
      id: newLocalId(),
      slug: `${slug}-questions`,
      name: 'Questions',
      description: 'Ask and answer study questions.',
      sortOrder: 20,
      communityId,
    },
  ];
}

function localCommunityView(entry: RegistryEntry, role: 'owner' | 'member'): StudyCommunity {
  return {
    id: entry.id,
    name: entry.name,
    description: entry.description,
    inviteCode: entry.inviteCode,
    ownerId: entry.ownerId,
    role,
    memberCount: entry.memberIds.length || 1,
    createdAt: entry.createdAt,
  };
}

/** Communities the signed-in user belongs to. */
export async function listStudyCommunities(): Promise<StudyCommunity[]> {
  if (!(await communityCloudAvailable())) {
    const userId = await currentUserId();
    if (!userId) return [];
    const data = ensureLocalCommunity(userId);
    const registry = readRegistry();
    // Keep member counts and owner roles fresh from the registry.
    return data.communities.map((community) => {
      const entry = registry[community.id];
      return entry
        ? localCommunityView(entry, entry.ownerId === userId ? 'owner' : 'member')
        : community;
    });
  }

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return [];

  const { data, error } = await supabase
    .from('community_members')
    .select(
      'community_id, role, communities(id, name, description, invite_code, owner_id, created_at)'
    )
    .eq('user_id', auth.user.id)
    .order('joined_at', { ascending: true });

  if (error) {
    if (isCommunityMigrationMissing(error)) return [];
    throw new Error(communityErrorText(error));
  }

  const rows = (data ?? []) as Array<{
    community_id: string;
    role: string;
    communities:
      | {
          id: string;
          name: string;
          description: string | null;
          invite_code: string;
          owner_id: string;
          created_at: string;
        }
      | Array<{
          id: string;
          name: string;
          description: string | null;
          invite_code: string;
          owner_id: string;
          created_at: string;
        }>
      | null;
  }>;

  const communities = rows
    .map((row) => {
      const embed = Array.isArray(row.communities) ? row.communities[0] : row.communities;
      if (!embed) return null;
      return {
        id: embed.id,
        name: embed.name,
        description: embed.description ?? '',
        inviteCode: embed.invite_code,
        ownerId: embed.owner_id,
        role: row.role === 'owner' ? ('owner' as const) : ('member' as const),
        memberCount: 1,
        createdAt: embed.created_at,
      };
    })
    .filter((row): row is StudyCommunity => Boolean(row));

  if (communities.length === 0) return communities;

  // One extra query for real member counts.
  const { data: counts } = await supabase
    .from('community_members')
    .select('community_id')
    .in(
      'community_id',
      communities.map((community) => community.id)
    );

  if (counts) {
    const tally = new Map<string, number>();
    for (const row of counts as Array<{ community_id: string }>) {
      tally.set(row.community_id, (tally.get(row.community_id) ?? 0) + 1);
    }
    for (const community of communities) {
      community.memberCount = tally.get(community.id) ?? 1;
    }
  }

  return communities;
}

export async function createStudyCommunity(input: {
  name: string;
  description?: string;
}): Promise<StudyCommunity> {
  const name = input.name.trim().slice(0, 60);
  const description = (input.description ?? '').trim().slice(0, 240);
  if (name.length < 3) throw new Error('Community names need at least 3 characters.');

  const userId = await currentUserId();
  if (!userId) throw new Error('Sign in required to create a community.');

  if (!(await communityCloudAvailable())) {
    const registry = readRegistry();
    const id = newLocalId();
    const entry: RegistryEntry = {
      id,
      name,
      description,
      inviteCode: makeInviteCode(registry),
      ownerId: userId,
      createdAt: new Date().toISOString(),
      channels: buildCommunityChannels(id, name),
      memberIds: [userId],
    };
    registry[entry.inviteCode] = entry;
    writeRegistry(registry);

    const data = ensureLocalCommunity(userId);
    const community = localCommunityView(entry, 'owner');
    writeLocalCommunity(userId, {
      ...data,
      communities: [...data.communities.filter((row) => row.id !== id), community],
      customChannels: [
        ...data.customChannels.filter((channel) => channel.communityId !== id),
        ...entry.channels,
      ],
    });
    return community;
  }

  const { data, error } = await supabase.rpc('create_study_community', {
    p_name: name,
    p_description: description,
  });
  if (error) throw new Error(communityErrorText(error));

  const created = Array.isArray(data) ? data[0] : data;
  const createdId =
    created && typeof created === 'object' && 'id' in created
      ? String((created as { id: unknown }).id)
      : String(data ?? '');

  const rows = await listStudyCommunities();
  const match = rows.find((row) => row.id === createdId);
  return (
    match ?? {
      id: createdId,
      name,
      description,
      inviteCode: '',
      ownerId: userId,
      role: 'owner',
      memberCount: 1,
      createdAt: new Date().toISOString(),
    }
  );
}

export async function joinStudyCommunity(code: string): Promise<StudyCommunity> {
  const inviteCode = code.trim().toUpperCase();
  if (!/^[A-Z0-9]{4,12}$/.test(inviteCode)) {
    throw new Error('Enter the invite code exactly as your group shared it.');
  }

  const userId = await currentUserId();
  if (!userId) throw new Error('Sign in required to join a community.');

  if (!(await communityCloudAvailable())) {
    const registry = readRegistry();
    const entry = registry[inviteCode];
    if (!entry) throw new Error('No community found with that invite code.');

    if (!entry.memberIds.includes(userId)) entry.memberIds.push(userId);
    registry[inviteCode] = entry;
    writeRegistry(registry);

    const data = ensureLocalCommunity(userId);
    const community = localCommunityView(entry, entry.ownerId === userId ? 'owner' : 'member');
    writeLocalCommunity(userId, {
      ...data,
      communities: [...data.communities.filter((row) => row.id !== entry.id), community],
      customChannels: [
        ...data.customChannels.filter((channel) => channel.communityId !== entry.id),
        ...entry.channels,
      ],
    });
    return community;
  }

  const { data, error } = await supabase.rpc('join_study_community', {
    p_code: inviteCode,
  });
  if (error) throw new Error(communityErrorText(error));

  const joined = Array.isArray(data) ? data[0] : data;
  const joinedId =
    joined && typeof joined === 'object' && 'community_id' in joined
      ? String((joined as { community_id: unknown }).community_id)
      : joined && typeof joined === 'object' && 'id' in joined
        ? String((joined as { id: unknown }).id)
        : String(data ?? '');

  const rows = await listStudyCommunities();
  const match = rows.find((row) => row.id === joinedId);
  if (!match) throw new Error('Joined, but the community could not be loaded. Refresh the page.');
  return match;
}

export async function leaveStudyCommunity(communityId: string): Promise<void> {
  const userId = await currentUserId();
  if (!userId) throw new Error('Sign in required.');

  if (!(await communityCloudAvailable())) {
    const data = ensureLocalCommunity(userId);
    const target = data.communities.find((row) => row.id === communityId);
    if (target?.role === 'owner') {
      throw new Error('Owners must delete the community instead of leaving it.');
    }
    const registry = readRegistry();
    const entry = Object.values(registry).find((row) => row.id === communityId);
    if (entry) {
      entry.memberIds = entry.memberIds.filter((id) => id !== userId);
      writeRegistry(registry);
    }
    writeLocalCommunity(userId, {
      ...data,
      communities: data.communities.filter((row) => row.id !== communityId),
      customChannels: data.customChannels.filter((channel) => channel.communityId !== communityId),
    });
    return;
  }

  const { error } = await supabase
    .from('community_members')
    .delete()
    .eq('community_id', communityId)
    .eq('user_id', userId);
  if (error) throw new Error(communityErrorText(error));
}

export async function deleteStudyCommunity(communityId: string): Promise<void> {
  const userId = await currentUserId();
  if (!userId) throw new Error('Sign in required.');

  if (!(await communityCloudAvailable())) {
    const data = ensureLocalCommunity(userId);
    const target = data.communities.find((row) => row.id === communityId);
    if (!target || target.role !== 'owner') {
      throw new Error('Only the owner can delete this community.');
    }
    const registry = readRegistry();
    for (const [code, entry] of Object.entries(registry)) {
      if (entry.id === communityId) delete registry[code];
    }
    writeRegistry(registry);
    const channelIds = new Set(
      data.customChannels.filter((channel) => channel.communityId === communityId).map((c) => c.id)
    );
    const messages = { ...data.messages };
    channelIds.forEach((id) => {
      delete messages[id];
    });
    writeLocalCommunity(userId, {
      ...data,
      communities: data.communities.filter((row) => row.id !== communityId),
      customChannels: data.customChannels.filter((channel) => channel.communityId !== communityId),
      messages,
    });
    return;
  }

  const { error } = await supabase
    .from('communities')
    .delete()
    .eq('id', communityId)
    .eq('owner_id', userId);
  if (error) throw new Error(communityErrorText(error));
}

export async function regenerateCommunityInvite(communityId: string): Promise<string> {
  const userId = await currentUserId();
  if (!userId) throw new Error('Sign in required.');

  if (!(await communityCloudAvailable())) {
    const registry = readRegistry();
    const entry = Object.values(registry).find((row) => row.id === communityId);
    if (!entry || entry.ownerId !== userId) {
      throw new Error('Only the owner can change the invite code.');
    }
    const oldCode = entry.inviteCode;
    const nextCode = makeInviteCode(registry);
    entry.inviteCode = nextCode;
    delete registry[oldCode];
    registry[nextCode] = entry;
    writeRegistry(registry);

    const data = ensureLocalCommunity(userId);
    writeLocalCommunity(userId, {
      ...data,
      communities: data.communities.map((row) =>
        row.id === communityId ? { ...row, inviteCode: nextCode } : row
      ),
    });
    return nextCode;
  }

  const { data, error } = await supabase.rpc('regenerate_community_invite', {
    p_community_id: communityId,
  });
  if (error) throw new Error(communityErrorText(error));
  return String(data ?? '');
}

export async function listCommunityChannels(
  communityId?: string | null
): Promise<CommunityChannel[]> {
  if (!(await communityCloudAvailable())) {
    const userId = await currentUserId();
    if (!userId) return communityId ? [] : LOCAL_CHANNELS;
    const data = ensureLocalCommunity(userId);
    if (communityId) return localChannelsFor(data, communityId);
    return LOCAL_CHANNELS;
  }

  let query = supabase
    .from('community_channels')
    .select('id, slug, name, description, sort_order, community_id')
    .eq('is_active', true);

  query = communityId ? query.eq('community_id', communityId) : query.is('community_id', null);

  const { data, error } = await query.order('sort_order', { ascending: true });

  if (error) {
    // The community_id column may not exist until the migration is applied;
    // fall back to the original global channel query.
    if (/community_id/i.test(error.message ?? '')) {
      const fallback = await supabase
        .from('community_channels')
        .select('id, slug, name, description, sort_order')
        .eq('is_active', true)
        .order('sort_order', { ascending: true });
      if (fallback.error) throw new Error(communityErrorText(fallback.error));
      return ((fallback.data ?? []) as Array<{
        id: string;
        slug: string;
        name: string;
        description: string | null;
        sort_order: number;
      }>).map((row) => ({
        id: row.id,
        slug: row.slug,
        name: row.name,
        description: row.description ?? '',
        sortOrder: row.sort_order,
        communityId: null,
      }));
    }
    throw new Error(communityErrorText(error));
  }

  return ((data ?? []) as Array<{
    id: string;
    slug: string;
    name: string;
    description: string | null;
    sort_order: number;
    community_id: string | null;
  }>).map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description ?? '',
    sortOrder: row.sort_order,
    communityId: row.community_id,
  }));
}

export async function listCommunityMessages(
  channelId: string,
  limit = 80
): Promise<CommunityMessage[]> {
  if (!(await communityCloudAvailable())) {
    const userId = await currentUserId();
    if (!userId) return [];
    const data = ensureLocalCommunity(userId);
    const rows = [...(data.messages[channelId] ?? [])].sort((a, b) =>
      a.createdAt.localeCompare(b.createdAt)
    );
    return rows.slice(-limit);
  }
  const payload = await apiRequest<{ messages: CommunityMessage[] }>(
    `/api/community/messages?channelId=${encodeURIComponent(channelId)}&limit=${limit}`
  );
  return payload.messages;
}

export async function sendCommunityMessage(
  channelId: string,
  body: string
): Promise<CommunityMessage> {
  if (!(await communityCloudAvailable())) {
    const userId = await currentUserId();
    if (!userId) throw new Error('Sign in required to post.');
    const text = body.trim();
    if (!text) throw new Error('Write a message first.');
    if (text.length > 2000) throw new Error('Messages are limited to 2,000 characters.');
    const data = ensureLocalCommunity(userId);
    const profile = localProfile(userId, data);
    const message: CommunityMessage = {
      id: newLocalId(),
      channelId,
      userId,
      handle: profile.handle,
      body: text,
      createdAt: new Date().toISOString(),
    };
    const withMessage: LocalCommunityData = {
      ...data,
      messages: {
        ...data.messages,
        [channelId]: [...(data.messages[channelId] ?? []), message],
      },
    };
    writeLocalCommunity(userId, withMessage);
    awardLocalPoints(userId, withMessage, 2);
    return message;
  }
  const payload = await apiRequest<{ message: CommunityMessage }>(
    '/api/community/messages',
    {
      method: 'POST',
      body: JSON.stringify({ channelId, body }),
    }
  );
  return payload.message;
}

/** Subscribes to new rows only; callers refetch so handles stay current. */
export function subscribeToCommunityMessages(
  channelId: string,
  onInsert: () => void
): () => void {
  let remove: (() => void) | null = null;
  let disposed = false;
  void communityCloudAvailable().then((cloud) => {
    if (!cloud || disposed) return;
    const channel = supabase
      .channel(`community-messages-${channelId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'community_messages',
          filter: `channel_id=eq.${channelId}`,
        },
        () => onInsert()
      )
      .subscribe();
    remove = () => {
      void supabase.removeChannel(channel);
    };
  });
  return () => {
    disposed = true;
    remove?.();
  };
}

export async function listCommunityResources(filters: {
  status?: CommunityResourceStatus | 'all';
  subject?: string;
  query?: string;
} = {}): Promise<CommunityResource[]> {
  if (!(await communityCloudAvailable())) {
    const userId = await currentUserId();
    if (!userId) return [];
    const data = ensureLocalCommunity(userId);
    const q = (filters.query ?? '').trim().toLowerCase();
    return data.resources
      .filter((r) => {
        if (filters.status && filters.status !== 'all' && r.status !== filters.status) return false;
        if (filters.subject?.trim() && r.subject !== filters.subject.trim()) return false;
        if (q && !r.title.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 150);
  }
  let query = supabase
    .from('community_resources')
    .select(
      'id, owner_id, title, url, description, subject, status, current_version, review_note, reviewed_at, created_at, updated_at, community_profiles(handle)'
    );

  if (filters.status && filters.status !== 'all') {
    query = query.eq('status', filters.status);
  }
  if (filters.subject?.trim()) {
    query = query.eq('subject', filters.subject.trim());
  }
  if (filters.query?.trim()) {
    const safe = filters.query.trim().replace(/[%_]/g, '');
    query = query.ilike('title', `%${safe}%`);
  }

  const { data, error } = await query
    .order('created_at', { ascending: false })
    .limit(150);

  if (error) throw new Error(communityErrorText(error));
  return ((data ?? []) as unknown as ResourceRow[]).map(mapResource);
}

export async function createCommunityResource(
  input: CommunityResourceInput
): Promise<string> {
  if (!(await communityCloudAvailable())) {
    const userId = await currentUserId();
    if (!userId) throw new Error('Sign in required to share a resource.');
    let parsed: URL;
    try {
      parsed = new URL(input.url.trim());
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('bad');
    } catch {
      throw new Error('Enter a valid http(s) link.');
    }
    const data = ensureLocalCommunity(userId);
    const now = new Date().toISOString();
    const resource: CommunityResource = {
      id: newLocalId(),
      ownerId: userId,
      ownerHandle: localProfile(userId, data).handle,
      title: input.title.trim().slice(0, 300),
      url: parsed.toString(),
      description: input.description.trim().slice(0, 2000),
      subject: input.subject.trim().slice(0, 80) || 'General',
      status: 'pending',
      currentVersion: 1,
      reviewNote: '',
      reviewedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    const next = { ...data, resources: [resource, ...data.resources] };
    writeLocalCommunity(userId, next);
    awardLocalPoints(userId, next, 5);
    return resource.id;
  }
  const payload = await apiRequest<{ id: string }>('/api/community/resources', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return payload.id;
}

export async function updateCommunityResource(
  id: string,
  input: CommunityResourceInput
): Promise<void> {
  if (!(await communityCloudAvailable())) {
    const userId = await currentUserId();
    if (!userId) throw new Error('Sign in required to edit a resource.');
    const data = ensureLocalCommunity(userId);
    writeLocalCommunity(userId, {
      ...data,
      resources: data.resources.map((r) =>
        r.id === id
          ? {
              ...r,
              title: input.title.trim().slice(0, 300),
              url: input.url.trim(),
              description: input.description.trim().slice(0, 2000),
              subject: input.subject.trim().slice(0, 80) || 'General',
              status: 'pending',
              reviewNote: '',
              currentVersion: r.currentVersion + 1,
              updatedAt: new Date().toISOString(),
            }
          : r
      ),
    });
    return;
  }
  await apiRequest<{ ok: true }>('/api/community/resources', {
    method: 'PATCH',
    body: JSON.stringify({ id, ...input }),
  });
}

export async function deleteCommunityResource(id: string): Promise<void> {
  if (!(await communityCloudAvailable())) {
    const userId = await currentUserId();
    if (!userId) return;
    const data = ensureLocalCommunity(userId);
    writeLocalCommunity(userId, {
      ...data,
      resources: data.resources.filter((r) => r.id !== id),
    });
    return;
  }
  await apiRequest<{ ok: true }>(
    `/api/community/resources?id=${encodeURIComponent(id)}`,
    { method: 'DELETE' }
  );
}

export async function reviewCommunityResource(
  resourceId: string,
  approve: boolean,
  note: string
): Promise<void> {
  if (!(await communityCloudAvailable())) {
    const userId = await currentUserId();
    if (!userId) return;
    const data = ensureLocalCommunity(userId);
    writeLocalCommunity(userId, {
      ...data,
      resources: data.resources.map((r) =>
        r.id === resourceId
          ? {
              ...r,
              status: approve ? 'approved' : 'rejected',
              reviewNote: note.trim().slice(0, 1000),
              reviewedAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            }
          : r
      ),
    });
    return;
  }
  await apiRequest<{ ok: true }>('/api/community/resources/review', {
    method: 'POST',
    body: JSON.stringify({ resourceId, approve, note }),
  });
}

export async function listCommunityChallenges(): Promise<CommunityChallenge[]> {
  if (!(await communityCloudAvailable())) {
    const userId = await currentUserId();
    if (!userId) throw new Error('Sign in required to view challenges.');
    return ensureLocalCommunity(userId).challenges;
  }
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Sign in required to view challenges.');

  const [challengeResult, entryResult] = await Promise.all([
    supabase
      .from('community_challenges')
      .select(
        'id, title, description, difficulty, points, starts_at, ends_at, is_active, created_at'
      )
      .order('starts_at', { ascending: false })
      .limit(40),
    supabase
      .from('community_challenge_entries')
      .select(
        'challenge_id, status, solution_url, solution_notes, review_note, submitted_at, reviewed_at'
      )
      .eq('user_id', auth.user.id),
  ]);

  if (challengeResult.error) throw new Error(communityErrorText(challengeResult.error));
  if (entryResult.error) throw new Error(communityErrorText(entryResult.error));

  const entries = new Map<string, CommunityChallengeEntry>();
  for (const row of (entryResult.data ?? []) as ChallengeEntryRow[]) {
    entries.set(row.challenge_id, mapEntry(row));
  }

  return ((challengeResult.data ?? []) as ChallengeRow[]).map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description,
    difficulty: normalizeDifficulty(row.difficulty),
    points: Number(row.points) || 0,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    isActive: row.is_active,
    createdAt: row.created_at,
    myEntry: entries.get(row.id) ?? null,
  }));
}

export async function joinCommunityChallenge(challengeId: string): Promise<void> {
  if (!(await communityCloudAvailable())) {
    const userId = await currentUserId();
    if (!userId) throw new Error('Sign in required to join a challenge.');
    const data = ensureLocalCommunity(userId);
    const handle = localProfile(userId, data).handle;
    const challenges = data.challenges.map((c) =>
      c.id === challengeId && !c.myEntry
        ? {
            ...c,
            myEntry: {
              status: 'joined' as CommunityChallengeStatus,
              solutionUrl: null,
              solutionNotes: '',
              reviewNote: '',
              submittedAt: null,
              reviewedAt: null,
            },
          }
        : c
    );
    writeLocalCommunity(userId, syncMyEntry({ ...data, challenges }, userId, handle));
    return;
  }
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Sign in required to join a challenge.');

  const { error } = await supabase.from('community_challenge_entries').insert({
    challenge_id: challengeId,
    user_id: auth.user.id,
    status: 'joined',
  });

  if (error && error.code !== '23505') {
    throw new Error(communityErrorText(error));
  }
}

export async function submitCommunityChallenge(
  challengeId: string,
  solutionUrl: string,
  solutionNotes: string
): Promise<void> {
  if (!(await communityCloudAvailable())) {
    const userId = await currentUserId();
    if (!userId) throw new Error('Sign in required to submit a challenge.');
    const data = ensureLocalCommunity(userId);
    const handle = localProfile(userId, data).handle;
    const challenges = data.challenges.map((c) =>
      c.id === challengeId
        ? {
            ...c,
            myEntry: {
              status: 'submitted' as CommunityChallengeStatus,
              solutionUrl: solutionUrl.trim() || null,
              solutionNotes: solutionNotes.trim().slice(0, 2000),
              reviewNote: '',
              submittedAt: new Date().toISOString(),
              reviewedAt: null,
            },
          }
        : c
    );
    const next = syncMyEntry({ ...data, challenges }, userId, handle);
    writeLocalCommunity(userId, next);
    awardLocalPoints(userId, next, 5);
    return;
  }
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Sign in required to submit a challenge.');

  const { error } = await supabase
    .from('community_challenge_entries')
    .update({
      status: 'submitted',
      solution_url: solutionUrl.trim() || null,
      solution_notes: solutionNotes.trim().slice(0, 2000),
      submitted_at: new Date().toISOString(),
    })
    .eq('challenge_id', challengeId)
    .eq('user_id', auth.user.id);

  if (error) throw new Error(communityErrorText(error));
}

export async function listChallengeEntries(
  challengeId: string
): Promise<CommunityChallengeEntryRow[]> {
  if (!(await communityCloudAvailable())) {
    const userId = await currentUserId();
    if (!userId) return [];
    const data = ensureLocalCommunity(userId);
    const handle = localProfile(userId, data).handle;
    const synced = syncMyEntry(data, userId, handle);
    writeLocalCommunity(userId, synced);
    return synced.entries[challengeId] ?? [];
  }
  const { data, error } = await supabase
    .from('community_challenge_entries')
    .select(
      'user_id, status, solution_url, solution_notes, review_note, submitted_at, reviewed_at, community_profiles(handle)'
    )
    .eq('challenge_id', challengeId)
    .order('submitted_at', { ascending: true, nullsFirst: false });

  if (error) throw new Error(communityErrorText(error));

  return ((data ?? []) as unknown as ChallengeEntryAdminRow[]).map((row) => ({
    userId: row.user_id,
    handle: relatedHandle(row.community_profiles) ?? 'learner',
    ...mapEntry(row),
  }));
}

export async function createCommunityChallenge(input: CreateChallengeInput): Promise<string> {
  if (!(await communityCloudAvailable())) {
    const userId = await currentUserId();
    if (!userId) throw new Error('Sign in required to create a challenge.');
    const data = ensureLocalCommunity(userId);
    const challenge: CommunityChallenge = {
      id: newLocalId(),
      title: input.title.trim().slice(0, 200),
      description: input.description.trim().slice(0, 4000),
      difficulty: input.difficulty,
      points: input.points,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      isActive: true,
      createdAt: new Date().toISOString(),
      myEntry: null,
    };
    writeLocalCommunity(userId, { ...data, challenges: [challenge, ...data.challenges] });
    return challenge.id;
  }
  const { data, error } = await supabase.rpc('create_community_challenge', {
    p_title: input.title.trim(),
    p_description: input.description.trim(),
    p_difficulty: input.difficulty,
    p_points: input.points,
    p_starts_at: input.startsAt,
    p_ends_at: input.endsAt,
  });

  if (error) throw new Error(communityErrorText(error));
  return String(data);
}

export async function reviewCommunityChallengeEntry(
  challengeId: string,
  userId: string,
  approve: boolean,
  note: string
): Promise<void> {
  if (!(await communityCloudAvailable())) {
    const userId = await currentUserId();
    if (!userId) return;
    const data = ensureLocalCommunity(userId);
    const now = new Date().toISOString();
    let awarded = false;
    const entries = { ...data.entries };
    entries[challengeId] = (entries[challengeId] ?? []).map((e) => {
      if (e.userId !== userId) return e;
      if (approve && e.status !== 'approved') awarded = true;
      return {
        ...e,
        status: approve ? ('approved' as CommunityChallengeStatus) : ('rejected' as CommunityChallengeStatus),
        reviewNote: note.trim().slice(0, 1000),
        reviewedAt: now,
      };
    });
    const challenge = data.challenges.find((c) => c.id === challengeId);
    const challenges = data.challenges.map((c) =>
      c.id === challengeId && c.myEntry
        ? {
            ...c,
            myEntry: {
              ...c.myEntry,
              status: approve ? ('approved' as CommunityChallengeStatus) : ('rejected' as CommunityChallengeStatus),
              reviewNote: note.trim().slice(0, 1000),
              reviewedAt: now,
            },
          }
        : c
    );
    const next = { ...data, entries, challenges };
    writeLocalCommunity(userId, next);
    if (awarded && challenge) awardLocalPoints(userId, next, challenge.points);
    return;
  }
  const { error } = await supabase.rpc('review_community_challenge_entry', {
    p_challenge_id: challengeId,
    p_user_id: userId,
    p_approve: approve,
    p_note: note,
  });
  if (error) throw new Error(communityErrorText(error));
}
