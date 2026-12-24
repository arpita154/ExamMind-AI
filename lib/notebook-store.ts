import { supabase } from './supabase';
import { generateFromDocuments, type GenerateKind } from './ai-client';

/**
 * Notebooks group a student's documents per exam or subject and keep their own
 * notes next to saved AI insights.
 *
 * The mental model is deliberately borrowed from the Open Notebook project
 * (github.com/lfnovo/open-notebook), which is MIT licensed and inspired this
 * feature set:
 *
 *   notebooks        one project / exam / subject
 *   sources          documents inside a notebook, each with a context mode
 *   notes + insights what the student wrote, and what the AI produced
 *
 * Nothing from that repository is copied: this is an independent implementation
 * against this project's own Supabase schema and existing AI routes.
 */

export type NotebookContextMode = 'excluded' | 'insights' | 'full';
export type NotebookNoteKind = 'note' | 'insight';

export const NOTEBOOK_MIGRATION = 'supabase/migrations/20261215160000_notebooks.sql';

export const CONTEXT_MODE_LABELS: Record<NotebookContextMode, string> = {
  excluded: 'Excluded',
  insights: 'Insights only',
  full: 'Full content',
};

export const CONTEXT_MODE_HINTS: Record<NotebookContextMode, string> = {
  excluded: 'Never sent to the AI for this notebook.',
  insights: 'Only the saved insights for this source are sent.',
  full: 'The source text itself is sent for answers and generation.',
};

/** One-click actions that turn a source into a saved insight. */
export interface NotebookTransformation {
  kind: GenerateKind;
  label: string;
  hint: string;
  icon: 'notes' | 'formula' | 'cards' | 'quiz';
}

export const NOTEBOOK_TRANSFORMATIONS: NotebookTransformation[] = [
  {
    kind: 'smartnotes',
    label: 'Revision notes',
    hint: 'Condensed notes you can revise from in one sitting.',
    icon: 'notes',
  },
  {
    kind: 'formulas',
    label: 'Formula list',
    hint: 'Formulas and definitions pulled out of the source.',
    icon: 'formula',
  },
  {
    kind: 'flashcards',
    label: 'Flashcard set',
    hint: 'A recall set you can flip through before the exam.',
    icon: 'cards',
  },
  {
    kind: 'mcq',
    label: 'Practice MCQs',
    hint: 'Questions to test whether the revision stuck.',
    icon: 'quiz',
  },
];

export interface Notebook {
  id: string;
  title: string;
  description: string;
  subject: string;
  color: string;
  createdAt: string;
  updatedAt: string;
  sourceCount: number;
  noteCount: number;
}

export interface NotebookSource {
  documentId: string;
  contextMode: NotebookContextMode;
  addedAt: string;
  filename?: string;
  subject?: string;
  pageCount?: number;
}

export interface NotebookNote {
  id: string;
  notebookId: string;
  documentId: string | null;
  kind: NotebookNoteKind;
  title: string;
  body: string;
  transformation: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotebookDetail extends Notebook {
  sources: NotebookSource[];
  notes: NotebookNote[];
}

interface NotebookRow {
  id: string;
  title: string;
  description: string | null;
  subject: string | null;
  color: string | null;
  created_at: string;
  updated_at: string;
  notebook_sources?: { count: number }[] | { count: number } | null;
  notebook_notes?: { count: number }[] | { count: number } | null;
}

interface SourceRow {
  notebook_id: string;
  document_id: string;
  context_mode: string;
  added_at: string;
}

interface NoteRow {
  id: string;
  notebook_id: string;
  document_id: string | null;
  kind: string;
  title: string | null;
  body: string;
  transformation: string | null;
  created_at: string;
  updated_at: string;
}

const NOTE_COLUMNS =
  'id, notebook_id, document_id, kind, title, body, transformation, created_at, updated_at';

function isMissing(error: unknown): boolean {
  const e = error as { code?: string; message?: string } | null;
  const message = `${e?.message ?? ''}`;
  return (
    e?.code === '42P01' ||
    e?.code === 'PGRST205' ||
    /notebooks|notebook_sources|notebook_notes|schema cache|does not exist/i.test(message)
  );
}

export function notebookErrorText(error: unknown): string {
  if (isMissing(error)) {
    return 'Notebooks are not available right now. Please try again later.';
  }
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object') {
    const e = error as { message?: string; details?: string };
    return [e.message, e.details].filter(Boolean).join(' — ');
  }
  return 'Unknown error';
}

function countOf(value: NotebookRow['notebook_sources']): number {
  if (!value) return 0;
  if (Array.isArray(value)) return Number(value[0]?.count) || 0;
  return Number(value.count) || 0;
}

function mapNotebook(row: NotebookRow): Notebook {
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    subject: row.subject || 'General',
    color: row.color || 'primary',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    sourceCount: countOf(row.notebook_sources),
    noteCount: countOf(row.notebook_notes),
  };
}

function mapNote(row: NoteRow): NotebookNote {
  return {
    id: row.id,
    notebookId: row.notebook_id,
    documentId: row.document_id,
    kind: row.kind === 'insight' ? 'insight' : 'note',
    title: row.title ?? '',
    body: row.body,
    transformation: row.transformation,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// ---------------------------------------------------------------------------
// Local fallback (used while the notebooks tables are not in the database).
// Data is keyed per signed-in user in localStorage and uploads automatically
// (best effort) the first time the cloud tables answer successfully.
// ---------------------------------------------------------------------------

interface LocalNotebook {
  id: string;
  title: string;
  description: string;
  subject: string;
  color: string;
  createdAt: string;
  updatedAt: string;
}

interface LocalNotebookSource {
  notebookId: string;
  documentId: string;
  contextMode: NotebookContextMode;
  addedAt: string;
}

interface LocalNotebookData {
  notebooks: LocalNotebook[];
  sources: LocalNotebookSource[];
  notes: NotebookNote[];
}

const LOCAL_PREFIX = 'exammind.notebooks.v1:';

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

function readLocalData(userId: string): LocalNotebookData {
  const empty: LocalNotebookData = { notebooks: [], sources: [], notes: [] };
  if (typeof window === 'undefined') return empty;
  try {
    const raw = window.localStorage.getItem(`${LOCAL_PREFIX}${userId}`);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<LocalNotebookData>;
    return {
      notebooks: Array.isArray(parsed.notebooks) ? parsed.notebooks : [],
      sources: Array.isArray(parsed.sources) ? parsed.sources : [],
      notes: Array.isArray(parsed.notes) ? parsed.notes : [],
    };
  } catch {
    return empty;
  }
}

function writeLocalData(userId: string, data: LocalNotebookData): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${LOCAL_PREFIX}${userId}`, JSON.stringify(data));
  } catch {
    // Storage full or blocked; the in-memory result is still returned.
  }
}

function localList(userId: string): Notebook[] {
  const data = readLocalData(userId);
  return data.notebooks
    .map((nb) => ({
      ...nb,
      sourceCount: data.sources.filter((s) => s.notebookId === nb.id).length,
      noteCount: data.notes.filter((n) => n.notebookId === nb.id).length,
    }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

async function localGet(userId: string, id: string): Promise<NotebookDetail> {
  const data = readLocalData(userId);
  const notebook = data.notebooks.find((nb) => nb.id === id);
  if (!notebook) throw new Error('Notebook not found.');

  const sources = data.sources.filter((s) => s.notebookId === id);
  const docsById = new Map<string, { filename: string; subject: string; page_count: number }>();
  const documentIds = sources.map((s) => s.documentId);
  if (documentIds.length > 0) {
    try {
      const { data: docs } = await supabase
        .from('documents')
        .select('id, filename, subject, page_count')
        .in('id', documentIds);
      for (const doc of docs ?? []) {
        docsById.set(doc.id as string, {
          filename: doc.filename as string,
          subject: (doc.subject as string) || 'General',
          page_count: Number(doc.page_count) || 0,
        });
      }
    } catch {
      // Filenames are decorative here; the notebook still loads.
    }
  }

  return {
    ...notebook,
    sourceCount: sources.length,
    noteCount: data.notes.filter((n) => n.notebookId === id).length,
    sources: sources.map((s) => {
      const doc = docsById.get(s.documentId);
      return {
        documentId: s.documentId,
        contextMode: s.contextMode,
        addedAt: s.addedAt,
        filename: doc?.filename,
        subject: doc?.subject,
        pageCount: doc?.page_count,
      };
    }),
    notes: data.notes
      .filter((n) => n.notebookId === id)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
  };
}

/** Best-effort upload of local notebooks once the cloud tables exist. */
async function syncLocalNotebooks(userId: string): Promise<boolean> {
  const local = readLocalData(userId);
  if (local.notebooks.length === 0) return false;
  try {
    const { error: nbError } = await supabase.from('notebooks').insert(
      local.notebooks.map((nb) => ({
        id: nb.id,
        user_id: userId,
        title: nb.title,
        description: nb.description,
        subject: nb.subject,
        color: nb.color,
        created_at: nb.createdAt,
        updated_at: nb.updatedAt,
      }))
    );
    if (nbError) return false;

    if (local.sources.length > 0) {
      const { error } = await supabase.from('notebook_sources').upsert(
        local.sources.map((s) => ({
          notebook_id: s.notebookId,
          document_id: s.documentId,
          context_mode: s.contextMode,
          added_at: s.addedAt,
        })),
        { onConflict: 'notebook_id,document_id' }
      );
      if (error) return false;
    }

    if (local.notes.length > 0) {
      const { error } = await supabase.from('notebook_notes').insert(
        local.notes.map((n) => ({
          id: n.id,
          notebook_id: n.notebookId,
          document_id: n.documentId,
          kind: n.kind,
          title: n.title,
          body: n.body,
          transformation: n.transformation,
          created_at: n.createdAt,
          updated_at: n.updatedAt,
        }))
      );
      if (error) return false;
    }

    writeLocalData(userId, { notebooks: [], sources: [], notes: [] });
    return true;
  } catch {
    return false;
  }
}

export async function listNotebooks(): Promise<Notebook[]> {
  const runQuery = () =>
    supabase
      .from('notebooks')
      .select(
        'id, title, description, subject, color, created_at, updated_at, notebook_sources(count), notebook_notes(count)'
      )
      .order('updated_at', { ascending: false });

  const { data, error } = await runQuery();

  if (error && isMissing(error)) {
    const userId = await getUserId();
    return userId ? localList(userId) : [];
  }
  if (error) throw new Error(notebookErrorText(error));

  const userId = await getUserId();
  if (userId && (await syncLocalNotebooks(userId))) {
    const refreshed = await runQuery();
    if (!refreshed.error) {
      return ((refreshed.data ?? []) as unknown as NotebookRow[]).map(mapNotebook);
    }
  }

  return ((data ?? []) as unknown as NotebookRow[]).map(mapNotebook);
}

export async function getNotebook(id: string): Promise<NotebookDetail> {
  const [notebookResult, sourcesResult, notesResult] = await Promise.all([
    supabase.from('notebooks').select('*').eq('id', id).maybeSingle(),
    supabase
      .from('notebook_sources')
      .select('notebook_id, document_id, context_mode, added_at')
      .eq('notebook_id', id)
      .order('added_at', { ascending: true }),
    supabase
      .from('notebook_notes')
      .select(NOTE_COLUMNS)
      .eq('notebook_id', id)
      .order('updated_at', { ascending: false }),
  ]);

  if (notebookResult.error && isMissing(notebookResult.error)) {
    const userId = await getUserId();
    if (userId) return localGet(userId, id);
  }
  if (notebookResult.error) throw new Error(notebookErrorText(notebookResult.error));
  if (sourcesResult.error) throw new Error(notebookErrorText(sourcesResult.error));
  if (notesResult.error) throw new Error(notebookErrorText(notesResult.error));
  if (!notebookResult.data) throw new Error('Notebook not found.');

  const sourceRows = (sourcesResult.data ?? []) as SourceRow[];

  // Join the document metadata in one extra query (RLS already guarantees
  // ownership of both the notebook and the documents).
  const documentIds = sourceRows.map((row) => row.document_id);
  let docsById = new Map<string, { filename: string; subject: string; page_count: number }>();
  if (documentIds.length > 0) {
    const { data: docs, error: docsError } = await supabase
      .from('documents')
      .select('id, filename, subject, page_count')
      .in('id', documentIds);
    if (docsError) throw new Error(docsError.message);
    docsById = new Map(
      (docs ?? []).map((doc) => [
        doc.id as string,
        {
          filename: doc.filename as string,
          subject: (doc.subject as string) || 'General',
          page_count: Number(doc.page_count) || 0,
        },
      ])
    );
  }

  return {
    ...mapNotebook(notebookResult.data as unknown as NotebookRow),
    sources: sourceRows.map((row) => {
      const doc = docsById.get(row.document_id);
      return {
        documentId: row.document_id,
        contextMode:
          row.context_mode === 'excluded' || row.context_mode === 'insights'
            ? row.context_mode
            : 'full',
        addedAt: row.added_at,
        filename: doc?.filename,
        subject: doc?.subject,
        pageCount: doc?.page_count,
      };
    }),
    notes: ((notesResult.data ?? []) as NoteRow[]).map(mapNote),
  };
}

export async function createNotebook(input: {
  title: string;
  description: string;
  subject: string;
  color: string;
}): Promise<string> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Sign in required to create a notebook.');

  const title = input.title.trim();
  if (!title) throw new Error('A notebook needs a title.');

  const { data, error } = await supabase
    .from('notebooks')
    .insert({
      user_id: auth.user.id,
      title,
      description: input.description.trim(),
      subject: input.subject.trim() || 'General',
      color: input.color,
    })
    .select('id')
    .single();

  if (error && isMissing(error)) {
    const now = new Date().toISOString();
    const notebook: LocalNotebook = {
      id: newLocalId(),
      title,
      description: input.description.trim(),
      subject: input.subject.trim() || 'General',
      color: input.color,
      createdAt: now,
      updatedAt: now,
    };
    const local = readLocalData(auth.user.id);
    writeLocalData(auth.user.id, { ...local, notebooks: [...local.notebooks, notebook] });
    return notebook.id;
  }
  if (error) throw new Error(notebookErrorText(error));
  return data.id as string;
}

export async function updateNotebook(
  id: string,
  input: { title?: string; description?: string; subject?: string; color?: string }
): Promise<void> {
  const patch: Record<string, unknown> = {};
  if (input.title !== undefined) {
    const title = input.title.trim();
    if (!title) throw new Error('A notebook needs a title.');
    patch.title = title;
  }
  if (input.description !== undefined) patch.description = input.description.trim();
  if (input.subject !== undefined) patch.subject = input.subject.trim() || 'General';
  if (input.color !== undefined) patch.color = input.color;

  const { error } = await supabase.from('notebooks').update(patch).eq('id', id);
  if (error && isMissing(error)) {
    const userId = await getUserId();
    if (!userId) throw new Error('Sign in required to update this notebook.');
    const local = readLocalData(userId);
    writeLocalData(userId, {
      ...local,
      notebooks: local.notebooks.map((nb) =>
        nb.id === id
          ? {
              ...nb,
              title: (patch.title as string) ?? nb.title,
              description: (patch.description as string) ?? nb.description,
              subject: (patch.subject as string) ?? nb.subject,
              color: (patch.color as string) ?? nb.color,
              updatedAt: new Date().toISOString(),
            }
          : nb
      ),
    });
    return;
  }
  if (error) throw new Error(notebookErrorText(error));
}

export async function deleteNotebook(id: string): Promise<void> {
  const { error } = await supabase.from('notebooks').delete().eq('id', id);
  if (error && isMissing(error)) {
    const userId = await getUserId();
    if (!userId) return;
    const local = readLocalData(userId);
    writeLocalData(userId, {
      notebooks: local.notebooks.filter((nb) => nb.id !== id),
      sources: local.sources.filter((s) => s.notebookId !== id),
      notes: local.notes.filter((n) => n.notebookId !== id),
    });
    return;
  }
  if (error) throw new Error(notebookErrorText(error));
}

/** Adds a document to a notebook, or changes how much of it the AI may see. */
export async function setNotebookSource(
  notebookId: string,
  documentId: string,
  contextMode: NotebookContextMode
): Promise<void> {
  const { error } = await supabase
    .from('notebook_sources')
    .upsert(
      { notebook_id: notebookId, document_id: documentId, context_mode: contextMode },
      { onConflict: 'notebook_id,document_id' }
    );

  if (error && isMissing(error)) {
    const userId = await getUserId();
    if (!userId) throw new Error('Sign in required to add a source.');
    const local = readLocalData(userId);
    const without = local.sources.filter(
      (s) => !(s.notebookId === notebookId && s.documentId === documentId)
    );
    writeLocalData(userId, {
      ...local,
      sources: [
        ...without,
        { notebookId, documentId, contextMode, addedAt: new Date().toISOString() },
      ],
    });
    return;
  }
  if (error) throw new Error(notebookErrorText(error));
}

export async function removeNotebookSource(
  notebookId: string,
  documentId: string
): Promise<void> {
  const { error } = await supabase
    .from('notebook_sources')
    .delete()
    .eq('notebook_id', notebookId)
    .eq('document_id', documentId);

  if (error && isMissing(error)) {
    const userId = await getUserId();
    if (!userId) return;
    const local = readLocalData(userId);
    writeLocalData(userId, {
      ...local,
      sources: local.sources.filter(
        (s) => !(s.notebookId === notebookId && s.documentId === documentId)
      ),
    });
    return;
  }
  if (error) throw new Error(notebookErrorText(error));
}

export async function createNotebookNote(input: {
  notebookId: string;
  documentId?: string | null;
  kind: NotebookNoteKind;
  title: string;
  body: string;
  transformation?: string | null;
}): Promise<string> {
  const body = input.body.trim();
  if (!body) throw new Error('A note needs some text.');

  const { data, error } = await supabase
    .from('notebook_notes')
    .insert({
      notebook_id: input.notebookId,
      document_id: input.documentId ?? null,
      kind: input.kind,
      title: input.title.trim(),
      body,
      transformation: input.transformation ?? null,
    })
    .select('id')
    .single();

  if (error && isMissing(error)) {
    const userId = await getUserId();
    if (!userId) throw new Error('Sign in required to save a note.');
    const now = new Date().toISOString();
    const note: NotebookNote = {
      id: newLocalId(),
      notebookId: input.notebookId,
      documentId: input.documentId ?? null,
      kind: input.kind,
      title: input.title.trim(),
      body,
      transformation: input.transformation ?? null,
      createdAt: now,
      updatedAt: now,
    };
    const local = readLocalData(userId);
    writeLocalData(userId, { ...local, notes: [note, ...local.notes] });
    return note.id;
  }
  if (error) throw new Error(notebookErrorText(error));
  return data.id as string;
}

export async function updateNotebookNote(
  id: string,
  input: { title?: string; body?: string }
): Promise<void> {
  const patch: Record<string, unknown> = {};
  if (input.body !== undefined) {
    const body = input.body.trim();
    if (!body) throw new Error('A note needs some text.');
    patch.body = body;
  }
  if (input.title !== undefined) patch.title = input.title.trim();

  const { error } = await supabase.from('notebook_notes').update(patch).eq('id', id);
  if (error && isMissing(error)) {
    const userId = await getUserId();
    if (!userId) return;
    const local = readLocalData(userId);
    writeLocalData(userId, {
      ...local,
      notes: local.notes.map((n) =>
        n.id === id
          ? {
              ...n,
              title: (patch.title as string) ?? n.title,
              body: (patch.body as string) ?? n.body,
              updatedAt: new Date().toISOString(),
            }
          : n
      ),
    });
    return;
  }
  if (error) throw new Error(notebookErrorText(error));
}

export async function deleteNotebookNote(id: string): Promise<void> {
  const { error } = await supabase.from('notebook_notes').delete().eq('id', id);
  if (error && isMissing(error)) {
    const userId = await getUserId();
    if (!userId) return;
    const local = readLocalData(userId);
    writeLocalData(userId, {
      ...local,
      notes: local.notes.filter((n) => n.id !== id),
    });
    return;
  }
  if (error) throw new Error(notebookErrorText(error));
}

/**
 * Runs a saved transformation over the given sources and stores the result as
 * an insight. The AI call goes through the existing, authenticated
 * /api/generate route, so no new provider plumbing is introduced.
 */
export async function runNotebookTransformation(
  notebookId: string,
  transformation: NotebookTransformation,
  documentIds: string[],
  maxChars = 6000
): Promise<{ id: string; body: string }> {
  if (documentIds.length === 0) {
    throw new Error('Pick at least one source for this action.');
  }

  const result = await generateFromDocuments<Record<string, unknown>>(
    transformation.kind,
    documentIds
  );

  const body = stringifyInsight(result, maxChars);
  if (!body) {
    throw new Error('The AI returned nothing for this action. Try a different source.');
  }

  const id = await createNotebookNote({
    notebookId,
    documentId: documentIds[0],
    kind: 'insight',
    title: transformation.label,
    body,
    transformation: transformation.kind,
  });

  return { id, body };
}

/**
 * Turns whatever the generate route returned into readable text. The shapes
 * differ per kind (arrays of questions, cards, formulas), so this renders the
 * common ones honestly and falls back to JSON for anything new.
 */
function stringifyInsight(value: unknown, maxChars: number): string {
  const lines: string[] = [];

  const push = (text: string) => {
    if (text.trim()) lines.push(text.trim());
  };

  const collection =
    (value as { questions?: unknown[] })?.questions ??
    (value as { cards?: unknown[] })?.cards ??
    (value as { entries?: unknown[] })?.entries ??
    (value as { formulas?: unknown[] })?.formulas ??
    (value as { notes?: unknown })?.notes ??
    (Array.isArray(value) ? value : null);

  if (Array.isArray(collection)) {
    collection.forEach((item, index) => {
      if (typeof item === 'string') {
        push(`${index + 1}. ${item}`);
        return;
      }
      if (!item || typeof item !== 'object') return;
      const row = item as Record<string, unknown>;
      const title = String(row.question ?? row.term ?? row.front ?? row.title ?? '');
      const answer = String(
        row.explanation ??
          row.answer ??
          row.definition ??
          row.back ??
          row.model_answer ??
          row.correct_answer ??
          row.formula ??
          ''
      );
      if (title) push(`${index + 1}. ${title}`);
      if (answer && answer !== title) push(`   ${answer}`);
      const options = row.options as unknown[] | undefined;
      if (Array.isArray(options) && options.length > 0) {
        const texts = options.map((option) => {
          if (typeof option === 'string') return option;
          const o = option as Record<string, unknown>;
          return String(o.text ?? o.label ?? o.id ?? '');
        });
        push(`   Options: ${texts.join(' / ')}`);
      }
    });
  } else if (typeof collection === 'string') {
    push(collection);
  }

  if (lines.length === 0) {
    const fallback = JSON.stringify(value, null, 2);
    if (fallback && fallback !== '{}') lines.push(fallback);
  }

  return lines.join('\n').slice(0, maxChars);
}

/** Sends a note or insight text to the browser's built-in speech engine. */
export function speakInsight(
  text: string,
  options: { onEnd?: () => void; onError?: (message: string) => void } = {}
): () => void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    options.onError?.('This browser cannot read text aloud.');
    return () => {};
  }

  const clean = text.replace(/```/g, '').slice(0, 4000);
  const utterance = new SpeechSynthesisUtterance(clean);
  utterance.rate = 1;
  utterance.pitch = 1;
  utterance.onend = () => options.onEnd?.();
  utterance.onerror = () => options.onError?.('Playback stopped.');

  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);

  return () => window.speechSynthesis.cancel();
}