import { supabase } from './supabase';

export type LibraryResourceType = 'course' | 'book' | 'video' | 'article' | 'notes' | 'link';
export type LibraryProgressStatus = 'not_started' | 'reading' | 'completed';

export interface LibraryCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  icon: string | null;
}

export interface LibraryResource {
  id: string;
  title: string;
  description: string;
  url: string;
  type: LibraryResourceType;
  subject: string;
  author: string | null;
  year: number | null;
  exam: string | null;
  tags: string[];
  categoryId: string | null;
  categoryName: string | null;
  isPublic: boolean;
  isApproved: boolean;
  createdBy: string | null;
  createdAt: string;
  bookmarked: boolean;
  progressStatus: LibraryProgressStatus;
  progressPercent: number;
}

export interface LibraryAnnotation {
  id: string;
  resourceId: string;
  pageNumber: number | null;
  quote: string | null;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface LibraryFilters {
  query?: string;
  categoryId?: string;
  type?: LibraryResourceType | '';
  subject?: string;
}

export interface CreateLibraryResourceInput {
  title: string;
  url: string;
  description?: string;
  type: LibraryResourceType;
  subject?: string;
  author?: string;
  year?: number | null;
  exam?: string;
  tags?: string[];
  categoryId?: string | null;
}

interface ResourceRow {
  id: string;
  title: string;
  description: string | null;
  url: string;
  resource_type: string;
  subject: string | null;
  author: string | null;
  year: number | null;
  exam: string | null;
  tags: string[] | null;
  category_id: string | null;
  is_public: boolean;
  is_approved: boolean;
  created_by: string | null;
  created_at: string;
  library_categories: { name: string } | { name: string }[] | null;
}

const RESOURCE_COLUMNS = [
  'id',
  'title',
  'description',
  'url',
  'resource_type',
  'subject',
  'author',
  'year',
  'exam',
  'tags',
  'category_id',
  'is_public',
  'is_approved',
  'created_by',
  'created_at',
  'library_categories(name)',
].join(', ');

const RESOURCE_TYPES: LibraryResourceType[] = [
  'course',
  'book',
  'video',
  'article',
  'notes',
  'link',
];

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object') {
    const e = error as { message?: string; details?: string; code?: string };
    return [e.message, e.details, e.code].filter(Boolean).join(' — ');
  }
  return 'Unknown error';
}

/** True when the E-Library migration has not been applied yet. */
export function isLibraryMigrationMissing(error: unknown): boolean {
  const e = error as { code?: string; message?: string } | null;
  const message = errorText(error);
  return (
    e?.code === '42P01' ||
    e?.code === 'PGRST205' ||
    /library_(categories|resources|bookmarks|reading_progress|annotations)|schema cache|does not exist/i.test(
      message
    )
  );
}

export function libraryErrorText(error: unknown): string {
  if (isLibraryMigrationMissing(error)) {
    return 'E-Library is not available right now. Please try again later.';
  }
  return errorText(error);
}

function categoryName(embed: ResourceRow['library_categories']): string | null {
  if (!embed) return null;
  if (Array.isArray(embed)) return embed[0]?.name ?? null;
  return embed.name ?? null;
}

function mapResource(
  row: ResourceRow,
  bookmarks: Set<string>,
  progress: Map<string, { status: LibraryProgressStatus; percent: number }>
): LibraryResource {
  const type = RESOURCE_TYPES.includes(row.resource_type as LibraryResourceType)
    ? (row.resource_type as LibraryResourceType)
    : 'link';
  const p = progress.get(row.id);
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    url: row.url,
    type,
    subject: row.subject || 'General',
    author: row.author,
    year: row.year,
    exam: row.exam,
    tags: row.tags ?? [],
    categoryId: row.category_id,
    categoryName: categoryName(row.library_categories),
    isPublic: row.is_public,
    isApproved: row.is_approved,
    createdBy: row.created_by,
    createdAt: row.created_at,
    bookmarked: bookmarks.has(row.id),
    progressStatus: p?.status ?? 'not_started',
    progressPercent: p?.percent ?? 0,
  };
}

// ---------------------------------------------------------------------------
// Local fallback (used while the library tables are not in the database).
// The starter catalog below mirrors the reviewed seed links; your own
// resources, bookmarks, progress and notes are kept per signed-in user in
// localStorage and upload automatically once the cloud tables exist.
// ---------------------------------------------------------------------------

interface LocalLibraryData {
  resources: LibraryResource[];
  annotations: LibraryAnnotation[];
  seeded: boolean;
}

const LOCAL_PREFIX = 'exammind.library.v1:';

const LOCAL_CATEGORIES: LibraryCategory[] = [
  { id: 'a1111111-1111-4111-8111-111111111111', name: 'Open courseware', slug: 'open-courseware', description: 'Free university and school courses with lectures and practice.', icon: 'GraduationCap' },
  { id: 'a2222222-2222-4222-8222-222222222222', name: 'Textbooks', slug: 'textbooks', description: 'Openly licensed or officially free textbooks.', icon: 'BookOpen' },
  { id: 'a3333333-3333-4333-8333-333333333333', name: 'Exam preparation', slug: 'exam-prep', description: 'Syllabi, past papers, and revision resources.', icon: 'Target' },
  { id: 'a4444444-4444-4444-8444-444444444444', name: 'Reference', slug: 'reference', description: 'Encyclopedias, glossaries, and quick-reference material.', icon: 'Library' },
  { id: 'a5555555-5555-4555-8555-555555555555', name: 'Video lectures', slug: 'video-lectures', description: 'Free recorded lectures and explainers.', icon: 'Video' },
];

const LOCAL_CATEGORY_SLUG_BY_ID = new Map(
  LOCAL_CATEGORIES.map((c) => [c.id, c.slug] as const)
);

function seedResources(): LibraryResource[] {
  const now = new Date().toISOString();
  const base = {
    year: null,
    exam: null,
    isPublic: true,
    isApproved: true,
    createdBy: null,
    bookmarked: false,
    progressStatus: 'not_started' as LibraryProgressStatus,
    progressPercent: 0,
  };
  return [
    { ...base, id: 'b1111111-1111-4111-8111-111111111111', title: 'Khan Academy', description: 'Free online lessons and practice exercises covering math, science, computing, economics, and more.', url: 'https://www.khanacademy.org/', type: 'course', subject: 'General', author: 'Khan Academy', tags: ['math', 'science', 'practice'], categoryId: LOCAL_CATEGORIES[0].id, categoryName: 'Open courseware', createdAt: now },
    { ...base, id: 'b2222222-2222-4222-8222-222222222222', title: 'NPTEL', description: 'Free engineering, science, humanities, and management courses from Indian institutes, with video lectures and assignments.', url: 'https://nptel.ac.in/', type: 'course', subject: 'Engineering', author: 'NPTEL', tags: ['engineering', 'video', 'india'], categoryId: LOCAL_CATEGORIES[0].id, categoryName: 'Open courseware', createdAt: now },
    { ...base, id: 'b3333333-3333-4333-8333-333333333333', title: 'MIT OpenCourseWare', description: 'Free, openly licensed course materials from MIT, including lecture notes, problem sets, exams, and videos.', url: 'https://ocw.mit.edu/', type: 'course', subject: 'Engineering', author: 'MIT', tags: ['engineering', 'science', 'video'], categoryId: LOCAL_CATEGORIES[0].id, categoryName: 'Open courseware', createdAt: now },
    { ...base, id: 'b4444444-4444-4444-8444-444444444444', title: 'OpenStax', description: 'Peer-reviewed, openly licensed textbooks for university and advanced high-school courses.', url: 'https://openstax.org/', type: 'book', subject: 'General', author: 'OpenStax', tags: ['textbooks', 'university'], categoryId: LOCAL_CATEGORIES[1].id, categoryName: 'Textbooks', createdAt: now },
    { ...base, id: 'b5555555-5555-4555-8555-555555555555', title: 'NCERT Textbooks', description: 'Official NCERT textbooks for classes I–XII, available as free PDFs from the NCERT website.', url: 'https://ncert.nic.in/textbook.php', type: 'book', subject: 'General', author: 'NCERT', tags: ['school', 'india', 'textbooks'], categoryId: LOCAL_CATEGORIES[1].id, categoryName: 'Textbooks', createdAt: now },
  ];
}

function newLocalId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `local-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

async function getUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
}

function readLocalLibrary(userId: string): LocalLibraryData {
  if (typeof window === 'undefined') return { resources: [], annotations: [], seeded: false };
  try {
    const raw = window.localStorage.getItem(`${LOCAL_PREFIX}${userId}`);
    if (!raw) return { resources: [], annotations: [], seeded: false };
    const parsed = JSON.parse(raw) as Partial<LocalLibraryData>;
    return {
      resources: Array.isArray(parsed.resources) ? parsed.resources : [],
      annotations: Array.isArray(parsed.annotations) ? parsed.annotations : [],
      seeded: Boolean(parsed.seeded),
    };
  } catch {
    return { resources: [], annotations: [], seeded: false };
  }
}

function writeLocalLibrary(userId: string, data: LocalLibraryData): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${LOCAL_PREFIX}${userId}`, JSON.stringify(data));
  } catch {
    // Storage full or blocked; callers still receive their result.
  }
}

function ensureLocalLibrary(userId: string): LocalLibraryData {
  const data = readLocalLibrary(userId);
  if (!data.seeded) {
    const seeded = { ...data, resources: [...seedResources(), ...data.resources], seeded: true };
    writeLocalLibrary(userId, seeded);
    return seeded;
  }
  return data;
}

function localLibraryList(userId: string, filters: LibraryFilters): LibraryResource[] {
  const data = ensureLocalLibrary(userId);
  const q = (filters.query ?? '').trim().toLowerCase();
  return data.resources
    .filter((r) => {
      if (filters.categoryId && r.categoryId !== filters.categoryId) return false;
      if (filters.type && r.type !== filters.type) return false;
      if (filters.subject?.trim() && !r.subject.toLowerCase().includes(filters.subject.trim().toLowerCase())) return false;
      if (q) {
        const hay = `${r.title} ${r.description} ${r.subject} ${r.tags.join(' ')}`.toLowerCase();
        if (!q.split(/\s+/).every((term) => hay.includes(term))) return false;
      }
      return true;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 120);
}

function findLocalResource(userId: string, resourceId: string): LibraryResource | null {
  return ensureLocalLibrary(userId).resources.find((r) => r.id === resourceId) ?? null;
}

/** Best-effort upload of your own local library data once cloud tables exist. */
async function syncLocalLibrary(userId: string): Promise<boolean> {
  const local = readLocalLibrary(userId);
  const own = local.resources.filter((r) => r.createdBy === userId);
  const touched =
    own.length > 0 ||
    local.resources.some((r) => r.bookmarked || r.progressPercent > 0) ||
    local.annotations.length > 0;
  if (!touched) return false;
  try {
    const { data: cloudCats, error: catError } = await supabase
      .from('library_categories')
      .select('id, slug');
    if (catError) return false;
    const cloudCatBySlug = new Map(
      (cloudCats ?? []).map((c) => [c.slug as string, c.id as string] as const)
    );

    const idMap = new Map<string, string>();
    if (own.length > 0) {
      const { error } = await supabase.from('library_resources').insert(
        own.map((r) => ({
          id: r.id,
          created_by: userId,
          title: r.title,
          description: r.description,
          url: r.url,
          resource_type: r.type,
          subject: r.subject,
          author: r.author,
          year: r.year,
          exam: r.exam,
          tags: r.tags,
          category_id: r.categoryId
            ? cloudCatBySlug.get(LOCAL_CATEGORY_SLUG_BY_ID.get(r.categoryId) ?? '') ?? null
            : null,
          is_public: false,
          is_approved: false,
          created_at: r.createdAt,
        }))
      );
      if (error) return false;
      for (const r of own) idMap.set(r.id, r.id);
    }

    const { data: cloudResources } = await supabase.from('library_resources').select('id, url');
    const cloudByUrl = new Map(
      (cloudResources ?? []).map((r) => [r.url as string, r.id as string] as const)
    );
    for (const r of local.resources) {
      if (!idMap.has(r.id)) {
        const cloudId = cloudByUrl.get(r.url);
        if (cloudId) idMap.set(r.id, cloudId);
      }
    }

    const bookmarkRows = local.resources
      .filter((r) => r.bookmarked && idMap.has(r.id))
      .map((r) => ({ user_id: userId, resource_id: idMap.get(r.id) as string, created_at: r.createdAt }));
    if (bookmarkRows.length > 0) {
      const { error } = await supabase.from('library_bookmarks').upsert(bookmarkRows, {
        onConflict: 'user_id,resource_id',
      });
      if (error) return false;
    }

    const progressRows = local.resources
      .filter((r) => idMap.has(r.id) && r.progressStatus !== 'not_started')
      .map((r) => ({
        user_id: userId,
        resource_id: idMap.get(r.id) as string,
        status: r.progressStatus,
        progress_percent: r.progressPercent,
        updated_at: r.createdAt,
      }));
    if (progressRows.length > 0) {
      const { error } = await supabase.from('library_reading_progress').upsert(progressRows, {
        onConflict: 'user_id,resource_id',
      });
      if (error) return false;
    }

    const annotationRows = local.annotations
      .filter((a) => idMap.has(a.resourceId))
      .map((a) => ({
        id: a.id,
        user_id: userId,
        resource_id: idMap.get(a.resourceId) as string,
        page_number: a.pageNumber,
        quote: a.quote,
        note: a.note,
        created_at: a.createdAt,
        updated_at: a.updatedAt,
      }));
    if (annotationRows.length > 0) {
      const { error } = await supabase.from('library_annotations').insert(annotationRows);
      if (error) return false;
    }

    writeLocalLibrary(userId, { resources: [], annotations: [], seeded: true });
    return true;
  } catch {
    return false;
  }
}

export async function listLibraryCategories(): Promise<LibraryCategory[]> {
  const { data, error } = await supabase
    .from('library_categories')
    .select('id, name, slug, description, icon')
    .order('name', { ascending: true });

  if (error && isLibraryMigrationMissing(error)) {
    return LOCAL_CATEGORIES;
  }
  if (error) throw new Error(libraryErrorText(error));
  return (data ?? []).map((row) => ({
    id: row.id as string,
    name: row.name as string,
    slug: row.slug as string,
    description: (row.description as string | null) ?? null,
    icon: (row.icon as string | null) ?? null,
  }));
}

export async function listLibraryResources(
  filters: LibraryFilters = {}
): Promise<LibraryResource[]> {
  let query = supabase.from('library_resources').select(RESOURCE_COLUMNS);

  if (filters.query?.trim()) {
    query = query.textSearch('search_vector', filters.query.trim(), {
      type: 'websearch',
      config: 'english',
    });
  }
  if (filters.categoryId) query = query.eq('category_id', filters.categoryId);
  if (filters.type) query = query.eq('resource_type', filters.type);
  if (filters.subject?.trim()) query = query.ilike('subject', `%${filters.subject.trim()}%`);

  const { data, error } = await query
    .order('created_at', { ascending: false })
    .limit(120);

  if (error && isLibraryMigrationMissing(error)) {
    const userId = await getUserId();
    return userId ? localLibraryList(userId, filters) : [];
  }
  if (error) throw new Error(libraryErrorText(error));

  const syncUserId = await getUserId();
  if (syncUserId) await syncLocalLibrary(syncUserId);

  const rows = (data ?? []) as unknown as ResourceRow[];
  const ids = rows.map((row) => row.id);

  const [{ data: bookmarkRows }, { data: progressRows }] = await Promise.all([
    supabase.from('library_bookmarks').select('resource_id'),
    supabase
      .from('library_reading_progress')
      .select('resource_id, status, progress_percent')
      .in('resource_id', ids.length > 0 ? ids : ['00000000-0000-0000-0000-000000000000']),
  ]);

  const bookmarks = new Set(
    (bookmarkRows ?? []).map((row) => row.resource_id as string)
  );
  const progress = new Map<string, { status: LibraryProgressStatus; percent: number }>();
  for (const row of progressRows ?? []) {
    const status =
      row.status === 'reading' || row.status === 'completed'
        ? (row.status as LibraryProgressStatus)
        : 'not_started';
    progress.set(row.resource_id as string, {
      status,
      percent: Number(row.progress_percent) || 0,
    });
  }

  return rows.map((row) => mapResource(row, bookmarks, progress));
}

export async function createLibraryResource(
  input: CreateLibraryResourceInput
): Promise<string> {
  const title = input.title.trim();
  if (title.length < 2) throw new Error('Enter a resource title.');
  if (title.length > 300) throw new Error('The title is too long (max 300 characters).');

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(input.url.trim());
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      throw new Error('unsupported protocol');
    }
  } catch {
    throw new Error('Enter a valid http(s) link.');
  }

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Sign in required to add a resource.');

  const tags = Array.from(
    new Set(
      (input.tags ?? [])
        .map((tag) => tag.trim().slice(0, 40))
        .filter(Boolean)
    )
  ).slice(0, 12);

  const { data, error } = await supabase
    .from('library_resources')
    .insert({
      created_by: auth.user.id,
      title,
      description: (input.description ?? '').trim().slice(0, 2000),
      url: parsedUrl.toString(),
      resource_type: RESOURCE_TYPES.includes(input.type) ? input.type : 'link',
      subject: (input.subject ?? 'General').trim().slice(0, 120) || 'General',
      author: (input.author ?? '').trim().slice(0, 160) || null,
      year:
        typeof input.year === 'number' && Number.isFinite(input.year)
          ? Math.min(2100, Math.max(1400, Math.round(input.year)))
          : null,
      exam: (input.exam ?? '').trim().slice(0, 120) || null,
      tags,
      category_id: input.categoryId || null,
      is_public: false,
      is_approved: false,
    })
    .select('id')
    .single();

  if (error && isLibraryMigrationMissing(error)) {
    const category = input.categoryId
      ? LOCAL_CATEGORIES.find((c) => c.id === input.categoryId) ?? null
      : null;
    const resource: LibraryResource = {
      id: newLocalId(),
      title,
      description: (input.description ?? '').trim().slice(0, 2000),
      url: parsedUrl.toString(),
      type: RESOURCE_TYPES.includes(input.type) ? input.type : 'link',
      subject: (input.subject ?? 'General').trim().slice(0, 120) || 'General',
      author: (input.author ?? '').trim().slice(0, 160) || null,
      year:
        typeof input.year === 'number' && Number.isFinite(input.year)
          ? Math.min(2100, Math.max(1400, Math.round(input.year)))
          : null,
      exam: (input.exam ?? '').trim().slice(0, 120) || null,
      tags,
      categoryId: input.categoryId || null,
      categoryName: category?.name ?? null,
      isPublic: false,
      isApproved: false,
      createdBy: auth.user.id,
      createdAt: new Date().toISOString(),
      bookmarked: false,
      progressStatus: 'not_started',
      progressPercent: 0,
    };
    const local = ensureLocalLibrary(auth.user.id);
    writeLocalLibrary(auth.user.id, { ...local, resources: [resource, ...local.resources] });
    return resource.id;
  }
  if (error) throw new Error(libraryErrorText(error));
  return data.id as string;
}

export async function deleteLibraryResource(resourceId: string): Promise<void> {
  const userId = await getUserId();
  if (userId && findLocalResource(userId, resourceId)) {
    const local = ensureLocalLibrary(userId);
    writeLocalLibrary(userId, {
      resources: local.resources.filter((r) => r.id !== resourceId),
      annotations: local.annotations.filter((a) => a.resourceId !== resourceId),
      seeded: local.seeded,
    });
    return;
  }
  const { error } = await supabase.from('library_resources').delete().eq('id', resourceId);
  if (error && isLibraryMigrationMissing(error)) {
    if (userId) {
      const local = ensureLocalLibrary(userId);
      writeLocalLibrary(userId, {
        resources: local.resources.filter((r) => r.id !== resourceId),
        annotations: local.annotations.filter((a) => a.resourceId !== resourceId),
        seeded: local.seeded,
      });
    }
    return;
  }
  if (error) throw new Error(libraryErrorText(error));
}

export async function toggleLibraryBookmark(
  resourceId: string,
  currentlyBookmarked: boolean
): Promise<boolean> {
  const userId = await getUserId();
  if (userId && findLocalResource(userId, resourceId)) {
    const next = !currentlyBookmarked;
    const local = ensureLocalLibrary(userId);
    writeLocalLibrary(userId, {
      ...local,
      resources: local.resources.map((r) =>
        r.id === resourceId ? { ...r, bookmarked: next } : r
      ),
    });
    return next;
  }
  if (currentlyBookmarked) {
    const { error } = await supabase
      .from('library_bookmarks')
      .delete()
      .eq('resource_id', resourceId);
    if (error && isLibraryMigrationMissing(error) && userId) {
      const local = ensureLocalLibrary(userId);
      writeLocalLibrary(userId, {
        ...local,
        resources: local.resources.map((r) =>
          r.id === resourceId ? { ...r, bookmarked: false } : r
        ),
      });
      return false;
    }
    if (error) throw new Error(libraryErrorText(error));
    return false;
  }

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Sign in required to bookmark a resource.');
  const { error } = await supabase
    .from('library_bookmarks')
    .insert({ user_id: auth.user.id, resource_id: resourceId });
  if (error && isLibraryMigrationMissing(error)) {
    const local = ensureLocalLibrary(auth.user.id);
    writeLocalLibrary(auth.user.id, {
      ...local,
      resources: local.resources.map((r) =>
        r.id === resourceId ? { ...r, bookmarked: true } : r
      ),
    });
    return true;
  }
  if (error) throw new Error(libraryErrorText(error));
  return true;
}

export async function setLibraryProgress(
  resourceId: string,
  status: LibraryProgressStatus
): Promise<number> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Sign in required to save progress.');
  const percent = status === 'completed' ? 100 : status === 'reading' ? 50 : 0;

  if (findLocalResource(auth.user.id, resourceId)) {
    const local = ensureLocalLibrary(auth.user.id);
    writeLocalLibrary(auth.user.id, {
      ...local,
      resources: local.resources.map((r) =>
        r.id === resourceId
          ? { ...r, progressStatus: status, progressPercent: percent }
          : r
      ),
    });
    return percent;
  }

  const { error } = await supabase.from('library_reading_progress').upsert(
    {
      user_id: auth.user.id,
      resource_id: resourceId,
      status,
      progress_percent: percent,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id,resource_id' }
  );

  if (error && isLibraryMigrationMissing(error)) {
    const local = ensureLocalLibrary(auth.user.id);
    writeLocalLibrary(auth.user.id, {
      ...local,
      resources: local.resources.map((r) =>
        r.id === resourceId
          ? { ...r, progressStatus: status, progressPercent: percent }
          : r
      ),
    });
    return percent;
  }
  if (error) throw new Error(libraryErrorText(error));
  return percent;
}

export async function listLibraryAnnotations(
  resourceId: string
): Promise<LibraryAnnotation[]> {
  const userId = await getUserId();
  if (userId && findLocalResource(userId, resourceId)) {
    return ensureLocalLibrary(userId)
      .annotations.filter((a) => a.resourceId === resourceId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  const { data, error } = await supabase
    .from('library_annotations')
    .select('id, resource_id, page_number, quote, note, created_at, updated_at')
    .eq('resource_id', resourceId)
    .order('created_at', { ascending: false });

  if (error && isLibraryMigrationMissing(error)) {
    if (!userId) return [];
    return ensureLocalLibrary(userId)
      .annotations.filter((a) => a.resourceId === resourceId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  if (error) throw new Error(libraryErrorText(error));

  return (data ?? []).map((row) => ({
    id: row.id as string,
    resourceId: row.resource_id as string,
    pageNumber: (row.page_number as number | null) ?? null,
    quote: (row.quote as string | null) ?? null,
    note: row.note as string,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  }));
}

export async function addLibraryAnnotation(input: {
  resourceId: string;
  pageNumber?: number | null;
  quote?: string;
  note: string;
}): Promise<LibraryAnnotation> {
  const note = input.note.trim();
  if (!note) throw new Error('Write a note first.');
  if (note.length > 4000) throw new Error('Notes are limited to 4,000 characters.');

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Sign in required to save a note.');

  const localAnnotation: LibraryAnnotation = {
    id: newLocalId(),
    resourceId: input.resourceId,
    pageNumber:
      typeof input.pageNumber === 'number' && input.pageNumber > 0
        ? Math.round(input.pageNumber)
        : null,
    quote: (input.quote ?? '').trim().slice(0, 2000) || null,
    note,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  if (findLocalResource(auth.user.id, input.resourceId)) {
    const local = ensureLocalLibrary(auth.user.id);
    writeLocalLibrary(auth.user.id, {
      ...local,
      annotations: [localAnnotation, ...local.annotations],
    });
    return localAnnotation;
  }

  const { data, error } = await supabase
    .from('library_annotations')
    .insert({
      user_id: auth.user.id,
      resource_id: input.resourceId,
      page_number: localAnnotation.pageNumber,
      quote: localAnnotation.quote,
      note,
    })
    .select('id, resource_id, page_number, quote, note, created_at, updated_at')
    .single();

  if (error && isLibraryMigrationMissing(error)) {
    const local = ensureLocalLibrary(auth.user.id);
    writeLocalLibrary(auth.user.id, {
      ...local,
      annotations: [localAnnotation, ...local.annotations],
    });
    return localAnnotation;
  }
  if (error) throw new Error(libraryErrorText(error));

  return {
    id: data.id as string,
    resourceId: data.resource_id as string,
    pageNumber: (data.page_number as number | null) ?? null,
    quote: (data.quote as string | null) ?? null,
    note: data.note as string,
    createdAt: data.created_at as string,
    updatedAt: data.updated_at as string,
  };
}

export async function deleteLibraryAnnotation(id: string): Promise<void> {
  const userId = await getUserId();
  if (userId && ensureLocalLibrary(userId).annotations.some((a) => a.id === id)) {
    const local = ensureLocalLibrary(userId);
    writeLocalLibrary(userId, {
      ...local,
      annotations: local.annotations.filter((a) => a.id !== id),
    });
    return;
  }
  const { error } = await supabase.from('library_annotations').delete().eq('id', id);
  if (error && isLibraryMigrationMissing(error)) {
    if (userId) {
      const local = ensureLocalLibrary(userId);
      writeLocalLibrary(userId, {
        ...local,
        annotations: local.annotations.filter((a) => a.id !== id),
      });
    }
    return;
  }
  if (error) throw new Error(libraryErrorText(error));
}
