'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  MessageSquare,
  Pause,
  Play,
  Plus,
  Save,
  Sparkles,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { useAuth } from '@/components/AuthProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { getDocuments } from '@/lib/api';
import {
  CONTEXT_MODE_HINTS,
  CONTEXT_MODE_LABELS,
  NOTEBOOK_TRANSFORMATIONS,
  createNotebookNote,
  deleteNotebookNote,
  getNotebook,
  notebookErrorText,
  removeNotebookSource,
  runNotebookTransformation,
  setNotebookSource,
  speakInsight,
  updateNotebookNote,
  type NotebookContextMode,
  type NotebookDetail,
  type NotebookNote,
} from '@/lib/notebook-store';

const CONTEXT_ICON = {
  excluded: EyeOff,
  insights: Sparkles,
  full: Eye,
} as const;

export default function NotebookDetailPage() {
  const params = useParams<{ id: string }>();
  const notebookId = params.id;
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();

  const [notebook, setNotebook] = useState<NotebookDetail | null>(null);
  const [available, setAvailable] = useState<{ id: string; filename: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [noteDraft, setNoteDraft] = useState({ title: '', body: '' });
  const [savingNote, setSavingNote] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState({ title: '', body: '' });

  const [runningKind, setRunningKind] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [busyDocument, setBusyDocument] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [stopSpeech, setStopSpeech] = useState<(() => void) | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [detail, documents] = await Promise.all([getNotebook(notebookId), getDocuments()]);
      setNotebook(detail);
      setAvailable(
        documents
          .filter((doc) => doc.status === 'COMPLETED')
          .map((doc) => ({ id: doc.id, filename: doc.filename }))
      );
    } catch (err) {
      setError(notebookErrorText(err));
    } finally {
      setLoading(false);
    }
  }, [notebookId]);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/signin');
      return;
    }
    if (user) void load();
  }, [authLoading, user, router, load]);

  useEffect(() => () => stopSpeech?.(), [stopSpeech]);

  // Sources the AI is allowed to read, honouring each source's context mode.
  const usableDocumentIds = useMemo(
    () =>
      (notebook?.sources ?? [])
        .filter((source) => source.contextMode !== 'excluded')
        .map((source) => source.documentId),
    [notebook?.sources]
  );

  const fullContextDocumentIds = useMemo(
    () =>
      (notebook?.sources ?? [])
        .filter((source) => source.contextMode === 'full')
        .map((source) => source.documentId),
    [notebook?.sources]
  );

  const handleAddSource = async (documentId: string) => {
    setBusyDocument(documentId);
    try {
      await setNotebookSource(notebookId, documentId, 'full');
      setNotice('Source added with full context.');
      await load();
    } catch (err) {
      setError(notebookErrorText(err));
    } finally {
      setBusyDocument(null);
    }
  };

  const handleContextMode = async (documentId: string, mode: NotebookContextMode) => {
    setBusyDocument(documentId);
    try {
      await setNotebookSource(notebookId, documentId, mode);
      await load();
    } catch (err) {
      setError(notebookErrorText(err));
    } finally {
      setBusyDocument(null);
    }
  };

  const handleRemoveSource = async (documentId: string) => {
    setBusyDocument(documentId);
    try {
      await removeNotebookSource(notebookId, documentId);
      setNotice('Source removed from this notebook.');
      await load();
    } catch (err) {
      setError(notebookErrorText(err));
    } finally {
      setBusyDocument(null);
    }
  };

  const handleCreateNote = async (event: FormEvent) => {
    event.preventDefault();
    if (savingNote) return;
    setSavingNote(true);
    setError(null);
    try {
      await createNotebookNote({
        notebookId,
        kind: 'note',
        title: noteDraft.title,
        body: noteDraft.body,
      });
      setNoteDraft({ title: '', body: '' });
      setNotice('Note saved.');
      await load();
    } catch (err) {
      setError(notebookErrorText(err));
    } finally {
      setSavingNote(false);
    }
  };

  const startEdit = (note: NotebookNote) => {
    setEditingId(note.id);
    setEditDraft({ title: note.title, body: note.body });
  };

  const handleSaveEdit = async () => {
    if (!editingId) return;
    try {
      await updateNotebookNote(editingId, editDraft);
      setEditingId(null);
      setNotice('Note updated.');
      await load();
    } catch (err) {
      setError(notebookErrorText(err));
    }
  };

  const handleDeleteNote = async (id: string) => {
    try {
      await deleteNotebookNote(id);
      setNotice('Note deleted.');
      await load();
    } catch (err) {
      setError(notebookErrorText(err));
    }
  };

  const handleRunTransformation = async (kind: string) => {
    const transformation = NOTEBOOK_TRANSFORMATIONS.find((item) => item.kind === kind);
    if (!transformation) return;
    const targets = transformation.kind === 'smartnotes' ? usableDocumentIds : fullContextDocumentIds;
    if (targets.length === 0) {
      setError(
        transformation.kind === 'smartnotes'
          ? 'No usable source. Add a document and set its context to at least "Insights only".'
          : 'This action needs a source set to "Full content".'
      );
      return;
    }

    setRunningKind(kind);
    setError(null);
    try {
      const result = await runNotebookTransformation(notebookId, transformation, targets);
      setNotice(`${transformation.label} saved as an insight.`);
      await load();
      return result;
    } catch (err) {
      setError(notebookErrorText(err));
      return null;
    } finally {
      setRunningKind(null);
    }
  };

  const handleSpeak = (note: NotebookNote) => {
    if (speakingId === note.id) {
      stopSpeech?.();
      setSpeakingId(null);
      setStopSpeech(null);
      return;
    }
    const stop = speakInsight(`${note.title ? `${note.title}. ` : ''}${note.body}`, {
      onEnd: () => {
        setSpeakingId(null);
        setStopSpeech(null);
      },
      onError: () => {
        setSpeakingId(null);
        setStopSpeech(null);
      },
    });
    setSpeakingId(note.id);
    setStopSpeech(() => stop);
  };

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <div className="flex flex-col items-center justify-center gap-3 py-28">
          <Loader2 className="h-7 w-7 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">Opening notebook…</p>
        </div>
        <Footer />
      </div>
    );
  }

  if (!user) return null;

  if (!notebook) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <main className="mx-auto max-w-3xl px-4 py-16">
          <Card className="border-destructive/30 bg-destructive/5">
            <CardContent className="flex flex-col items-start gap-3 p-6">
              <AlertCircle className="h-6 w-6 text-destructive" />
              <div>
                <p className="font-semibold text-destructive">Notebook unavailable</p>
                <p className="mt-1 text-sm text-muted-foreground">{error}</p>
              </div>
              <Link href="/notebooks">
                <Button variant="outline" size="sm" className="gap-1.5">
                  <ArrowLeft className="h-4 w-4" />
                  Back to notebooks
                </Button>
              </Link>
            </CardContent>
          </Card>
        </main>
        <Footer />
      </div>
    );
  }

  const notes = notebook.notes;
  const myNotes = notes.filter((note) => note.kind === 'note');
  const insights = notes.filter((note) => note.kind === 'insight');

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <Link href="/notebooks" className="mb-4 inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-3.5 w-3.5" />
          All notebooks
        </Link>

        <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-3xl font-bold tracking-tight">{notebook.title}</h1>
              <Badge variant="secondary">{notebook.subject}</Badge>
            </div>
            {notebook.description && (
              <p className="mt-2 max-w-2xl whitespace-pre-wrap text-sm text-muted-foreground">
                {notebook.description}
              </p>
            )}
          </div>
          {usableDocumentIds.length > 0 && (
            <Link href={`/chat?doc=${usableDocumentIds[0]}`}>
              <Button variant="outline" className="gap-1.5">
                <MessageSquare className="h-4 w-4" />
                Ask about this notebook
              </Button>
            </Link>
          )}
        </div>

        {notice && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-success/30 bg-success/10 px-4 py-3 text-sm text-success">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex-1">{notice}</span>
            <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        {error && (
          <Card className="mb-6 border-destructive/30 bg-destructive/5">
            <CardContent className="flex items-start gap-3 p-4">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <p className="flex-1 text-sm text-destructive">{error}</p>
              <button type="button" onClick={() => setError(null)} aria-label="Dismiss">
                <X className="h-4 w-4" />
              </button>
            </CardContent>
          </Card>
        )}

        <div className="grid gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
          {/* Sources + context control */}
          <aside className="space-y-4">
            <Card>
              <CardContent className="p-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold">Sources</p>
                    <p className="text-[11px] text-muted-foreground">
                      Choose what the AI may read.
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setAddOpen(true)}
                    className="gap-1.5"
                  >
                    <Plus className="h-4 w-4" />
                    Add
                  </Button>
                </div>

                {notebook.sources.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border/60 p-4 text-center text-xs text-muted-foreground">
                    No sources yet. Add a document to start asking questions about it.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {notebook.sources.map((source) => {
                      const Icon = CONTEXT_ICON[source.contextMode];
                      return (
                        <div
                          key={source.documentId}
                          className="rounded-lg border border-border/60 p-3"
                        >
                          <div className="flex items-start gap-2">
                            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-semibold">
                                {source.filename ?? 'Document'}
                              </p>
                              <p className="text-[10px] text-muted-foreground">
                                {source.subject ?? 'General'}
                                {source.pageCount ? ` · ${source.pageCount} pages` : ''}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleRemoveSource(source.documentId)}
                              disabled={busyDocument === source.documentId}
                              className="text-muted-foreground hover:text-destructive"
                              aria-label="Remove source"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <div className="mt-2">
                            <select
                              value={source.contextMode}
                              onChange={(event) =>
                                void handleContextMode(
                                  source.documentId,
                                  event.target.value as NotebookContextMode
                                )
                              }
                              disabled={busyDocument === source.documentId}
                              className="h-8 w-full rounded-md border border-input bg-background px-2 text-[11px]"
                              aria-label={`Context mode for ${source.filename ?? 'document'}`}
                            >
                              {(Object.keys(CONTEXT_MODE_LABELS) as NotebookContextMode[]).map(
                                (mode) => (
                                  <option key={mode} value={mode}>
                                    {CONTEXT_MODE_LABELS[mode]}
                                  </option>
                                )
                              )}
                            </select>
                            <p className="mt-1 flex items-start gap-1 text-[10px] leading-relaxed text-muted-foreground">
                              <Icon className="mt-0.5 h-3 w-3 shrink-0" />
                              {CONTEXT_MODE_HINTS[source.contextMode]}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <p className="mb-1 text-sm font-bold">AI context summary</p>
                <div className="mt-2 space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between rounded-md border border-border/50 px-2.5 py-1.5">
                    <span className="text-muted-foreground">Full text sent to the AI</span>
                    <span className="font-bold">{fullContextDocumentIds.length}</span>
                  </div>
                  <div className="flex items-center justify-between rounded-md border border-border/50 px-2.5 py-1.5">
                    <span className="text-muted-foreground">Insights-only sources</span>
                    <span className="font-bold">
                      {(notebook.sources ?? []).filter((s) => s.contextMode === 'insights').length}
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-md border border-border/50 px-2.5 py-1.5">
                    <span className="text-muted-foreground">Excluded sources</span>
                    <span className="font-bold">
                      {(notebook.sources ?? []).filter((s) => s.contextMode === 'excluded').length}
                    </span>
                  </div>
                </div>
                <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground">
                  The AI only ever receives the sources you allow, and every saved insight records
                  which action produced it.
                </p>
              </CardContent>
            </Card>
          </aside>

          {/* Transformations, notes and insights */}
          <section className="min-w-0 space-y-6">
            <Card>
              <CardContent className="p-5">
                <div className="mb-1 flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-primary" />
                  <h2 className="text-sm font-bold">Actions on your sources</h2>
                </div>
                <p className="mb-4 text-[11px] text-muted-foreground">
                  One click runs a saved prompt over your sources and stores the result as an
                  insight in this notebook.
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {NOTEBOOK_TRANSFORMATIONS.map((transformation) => (
                    <button
                      key={transformation.kind}
                      type="button"
                      onClick={() => void handleRunTransformation(transformation.kind)}
                      disabled={runningKind !== null}
                      className="rounded-lg border border-border/60 p-3 text-left transition-colors hover:border-primary/40 hover:bg-muted/40 disabled:opacity-60"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold">{transformation.label}</span>
                        {runningKind === transformation.kind ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5 text-primary" />
                        )}
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                        {transformation.hint}
                      </p>
                    </button>
                  ))}
                </div>
                {runningKind && (
                  <p className="mt-3 text-[11px] text-muted-foreground">
                    Running with {usableDocumentIds.length} usable source
                    {usableDocumentIds.length === 1 ? '' : 's'}… this can take a few seconds.
                  </p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-5">
                <div className="mb-4 flex items-center gap-2">
                  <StickyNote className="h-4 w-4 text-chart-2" />
                  <h2 className="text-sm font-bold">Your notes</h2>
                  <Badge variant="outline" className="text-[10px]">
                    Written by you
                  </Badge>
                </div>

                <form onSubmit={handleCreateNote} className="space-y-2">
                  <div>
                    <Label htmlFor="note-title" className="text-xs">
                      Title
                    </Label>
                    <Input
                      id="note-title"
                      value={noteDraft.title}
                      onChange={(event) =>
                        setNoteDraft((current) => ({ ...current, title: event.target.value }))
                      }
                      maxLength={200}
                      placeholder="e.g. Normalisation — key rule"
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label htmlFor="note-body" className="text-xs">
                      Note
                    </Label>
                    <Textarea
                      id="note-body"
                      value={noteDraft.body}
                      onChange={(event) =>
                        setNoteDraft((current) => ({ ...current, body: event.target.value }))
                      }
                      rows={4}
                      maxLength={20000}
                      placeholder="Write what matters for your revision…"
                      required
                      className="mt-1 text-sm"
                    />
                  </div>
                  <div className="flex justify-end">
                    <Button
                      type="submit"
                      size="sm"
                      disabled={savingNote || !noteDraft.body.trim()}
                      className="gap-1.5"
                    >
                      {savingNote ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="h-4 w-4" />
                      )}
                      Save note
                    </Button>
                  </div>
                </form>

                <div className="mt-5 space-y-2">
                  {myNotes.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-border/60 p-4 text-center text-xs text-muted-foreground">
                      No notes yet. Write the one rule you keep forgetting.
                    </p>
                  ) : (
                    myNotes.map((note) => (
                      <div key={note.id} className="rounded-lg border border-border/60 p-3">
                        {editingId === note.id ? (
                          <div className="space-y-2">
                            <Input
                              value={editDraft.title}
                              onChange={(event) =>
                                setEditDraft((current) => ({ ...current, title: event.target.value }))
                              }
                              maxLength={200}
                              aria-label="Note title"
                            />
                            <Textarea
                              value={editDraft.body}
                              onChange={(event) =>
                                setEditDraft((current) => ({ ...current, body: event.target.value }))
                              }
                              rows={5}
                              maxLength={20000}
                              aria-label="Note body"
                            />
                            <div className="flex gap-2">
                              <Button size="sm" onClick={() => void handleSaveEdit()} className="gap-1.5">
                                <Check className="h-4 w-4" />
                                Save
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setEditingId(null)}
                              >
                                Cancel
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-sm font-semibold">{note.title || 'Untitled note'}</p>
                              <div className="flex shrink-0 gap-1">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7"
                                  onClick={() => handleSpeak(note)}
                                  aria-label="Read this note aloud"
                                >
                                  {speakingId === note.id ? (
                                    <Pause className="h-3.5 w-3.5" />
                                  ) : (
                                    <Play className="h-3.5 w-3.5" />
                                  )}
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7"
                                  onClick={() => startEdit(note)}
                                  aria-label="Edit note"
                                >
                                  <StickyNote className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                  onClick={() => void handleDeleteNote(note.id)}
                                  aria-label="Delete note"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </div>
                            <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
                              {note.body}
                            </p>
                          </>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-5">
                <div className="mb-4 flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-primary" />
                  <h2 className="text-sm font-bold">Saved insights</h2>
                  <Badge variant="outline" className="text-[10px]">
                    AI generated
                  </Badge>
                </div>

                {insights.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border/60 p-4 text-center text-xs text-muted-foreground">
                    No insights yet. Run an action above to save one.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {insights.map((note) => (
                      <div
                        key={note.id}
                        className="rounded-lg border border-primary/20 bg-primary/5 p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-semibold">{note.title}</span>
                            {note.transformation && (
                              <Badge variant="secondary" className="text-[10px]">
                                {note.transformation}
                              </Badge>
                            )}
                          </div>
                          <div className="flex gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              onClick={() => handleSpeak(note)}
                              aria-label="Read this insight aloud"
                            >
                              {speakingId === note.id ? (
                                <Pause className="h-3.5 w-3.5" />
                              ) : (
                                <Play className="h-3.5 w-3.5" />
                              )}
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-destructive"
                              onClick={() => void handleDeleteNote(note.id)}
                              aria-label="Delete insight"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                        <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">
                          {note.body}
                        </p>
                        <p className="mt-2 text-[10px] text-muted-foreground">
                          AI output — verify anything you are unsure about against the source.
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </section>
        </div>
      </main>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add a source</DialogTitle>
            <DialogDescription>
              Only processed documents can be added. You can change how much of each source the
              AI sees at any time.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[50vh] space-y-2 overflow-y-auto">
            {available.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border/60 p-5 text-center text-xs text-muted-foreground">
                No processed documents yet. Upload one from the Materials page first.
              </p>
            ) : (
              available
                .filter((doc) => !notebook.sources.some((source) => source.documentId === doc.id))
                .map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border/60 px-3 py-2"
                  >
                    <span className="min-w-0 flex-1 truncate text-sm">{doc.filename}</span>
                    <Button
                      size="sm"
                      variant="outline"
                      className="shrink-0 gap-1.5"
                      disabled={busyDocument === doc.id}
                      onClick={() => void handleAddSource(doc.id)}
                    >
                      {busyDocument === doc.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Plus className="h-3.5 w-3.5" />
                      )}
                      Add
                    </Button>
                  </div>
                ))
            )}
            {available.length > 0 &&
              available.every((doc) => notebook.sources.some((s) => s.documentId === doc.id)) && (
                <p className="rounded-lg border border-dashed border-border/60 p-5 text-center text-xs text-muted-foreground">
                  Every processed document is already in this notebook.
                </p>
              )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddOpen(false)}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Footer />
    </div>
  );
}