'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Filter,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Star,
  StickyNote,
  Trash2,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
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
import {
  addLibraryAnnotation,
  createLibraryResource,
  deleteLibraryAnnotation,
  deleteLibraryResource,
  libraryErrorText,
  listLibraryAnnotations,
  listLibraryCategories,
  listLibraryResources,
  setLibraryProgress,
  toggleLibraryBookmark,
  type LibraryAnnotation,
  type LibraryCategory,
  type LibraryProgressStatus,
  type LibraryResource,
  type LibraryResourceType,
} from '@/lib/library-store';
import {
  askLibraryAssistant,
  type LibraryAssistantResponse,
} from '@/lib/ai-client';

const TYPE_LABELS: Record<LibraryResourceType, string> = {
  course: 'Course',
  book: 'Book',
  video: 'Video',
  article: 'Article',
  notes: 'Notes',
  link: 'Link',
};

const PROGRESS_LABELS: Record<LibraryProgressStatus, string> = {
  not_started: 'Not started',
  reading: 'Reading',
  completed: 'Completed',
};

const EMPTY_FORM = {
  title: '',
  url: '',
  description: '',
  subject: '',
  type: 'link' as LibraryResourceType,
  author: '',
  year: '',
  exam: '',
  tags: '',
  categoryId: '',
};

function hostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString();
}

export default function LibraryPage() {
  const [categories, setCategories] = useState<LibraryCategory[]>([]);
  const [resources, setResources] = useState<LibraryResource[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [type, setType] = useState<LibraryResourceType | ''>('');
  const [bookmarksOnly, setBookmarksOnly] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [annotations, setAnnotations] = useState<LibraryAnnotation[]>([]);
  const [annotationsLoading, setAnnotationsLoading] = useState(false);
  const [annotationError, setAnnotationError] = useState<string | null>(null);
  const [annotationSaving, setAnnotationSaving] = useState(false);
  const [noteForm, setNoteForm] = useState({ page: '', quote: '', note: '' });

  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [assistant, setAssistant] = useState<LibraryAssistantResponse | null>(null);
  const [assistantError, setAssistantError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cats, list] = await Promise.all([
        listLibraryCategories(),
        listLibraryResources({
          query: appliedQuery,
          categoryId: categoryId || undefined,
          type: type || undefined,
        }),
      ]);
      setCategories(cats);
      setResources(list);
    } catch (err) {
      setError(libraryErrorText(err));
    } finally {
      setLoading(false);
    }
  }, [appliedQuery, categoryId, type]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (!selectedId) {
      setAnnotations([]);
      return;
    }
    let active = true;
    setAnnotationsLoading(true);
    setAnnotationError(null);
    listLibraryAnnotations(selectedId)
      .then((rows) => {
        if (active) setAnnotations(rows);
      })
      .catch((err) => {
        if (active) setAnnotationError(libraryErrorText(err));
      })
      .finally(() => {
        if (active) setAnnotationsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedId]);

  const selected = useMemo(
    () => resources.find((resource) => resource.id === selectedId) ?? null,
    [resources, selectedId]
  );

  const visible = useMemo(
    () => (bookmarksOnly ? resources.filter((resource) => resource.bookmarked) : resources),
    [bookmarksOnly, resources]
  );

  const hasFilters = Boolean(appliedQuery || categoryId || type || bookmarksOnly);

  const clearFilters = () => {
    setQuery('');
    setAppliedQuery('');
    setCategoryId('');
    setType('');
    setBookmarksOnly(false);
  };

  const handleBookmark = async (resource: LibraryResource) => {
    setActionError(null);
    setNotice(null);
    const next = !resource.bookmarked;
    setResources((prev) =>
      prev.map((row) => (row.id === resource.id ? { ...row, bookmarked: next } : row))
    );
    try {
      await toggleLibraryBookmark(resource.id, resource.bookmarked);
    } catch (err) {
      setResources((prev) =>
        prev.map((row) =>
          row.id === resource.id ? { ...row, bookmarked: resource.bookmarked } : row
        )
      );
      setActionError(libraryErrorText(err));
    }
  };

  const handleProgress = async (
    resource: LibraryResource,
    status: LibraryProgressStatus
  ) => {
    setActionError(null);
    setNotice(null);
    const percent = status === 'completed' ? 100 : status === 'reading' ? 50 : 0;
    setResources((prev) =>
      prev.map((row) =>
        row.id === resource.id
          ? { ...row, progressStatus: status, progressPercent: percent }
          : row
      )
    );
    try {
      await setLibraryProgress(resource.id, status);
    } catch (err) {
      setResources((prev) =>
        prev.map((row) =>
          row.id === resource.id
            ? {
                ...row,
                progressStatus: resource.progressStatus,
                progressPercent: resource.progressPercent,
              }
            : row
        )
      );
      setActionError(libraryErrorText(err));
    }
  };

  const handleAdd = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const id = await createLibraryResource({
        title: form.title,
        url: form.url,
        description: form.description,
        type: form.type,
        subject: form.subject,
        author: form.author,
        year: form.year.trim() ? Number(form.year) : null,
        exam: form.exam,
        tags: form.tags.split(',').map((tag) => tag.trim()).filter(Boolean),
        categoryId: form.categoryId || null,
      });
      setForm({ ...EMPTY_FORM });
      setAddOpen(false);
      clearFilters();
      setSelectedId(id);
      setNotice('Resource added to your private library.');
      const [cats, list] = await Promise.all([
        listLibraryCategories(),
        listLibraryResources({}),
      ]);
      setCategories(cats);
      setResources(list);
    } catch (err) {
      setFormError(libraryErrorText(err));
    } finally {
      setSaving(false);
    }
  };

  const handleNote = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected) return;
    setAnnotationSaving(true);
    setAnnotationError(null);
    try {
      const created = await addLibraryAnnotation({
        resourceId: selected.id,
        pageNumber: noteForm.page.trim() ? Number(noteForm.page) : null,
        quote: noteForm.quote,
        note: noteForm.note,
      });
      setAnnotations((prev) => [created, ...prev]);
      setNoteForm({ page: '', quote: '', note: '' });
    } catch (err) {
      setAnnotationError(libraryErrorText(err));
    } finally {
      setAnnotationSaving(false);
    }
  };

  const handleDeleteNote = async (id: string) => {
    setAnnotationError(null);
    const previous = annotations;
    setAnnotations((prev) => prev.filter((note) => note.id !== id));
    try {
      await deleteLibraryAnnotation(id);
    } catch (err) {
      setAnnotations(previous);
      setAnnotationError(libraryErrorText(err));
    }
  };

  const handleDeleteResource = async (resource: LibraryResource) => {
    if (!window.confirm(`Remove "${resource.title}" from your library?`)) return;
    setActionError(null);
    try {
      await deleteLibraryResource(resource.id);
      setResources((prev) => prev.filter((row) => row.id !== resource.id));
      if (selectedId === resource.id) setSelectedId(null);
      setNotice('Resource removed.');
    } catch (err) {
      setActionError(libraryErrorText(err));
    }
  };

  const handleAsk = async (event: React.FormEvent) => {
    event.preventDefault();
    const text = question.trim();
    if (!text) return;
    setAsking(true);
    setAssistantError(null);
    setAssistant(null);
    try {
      const result = await askLibraryAssistant(text);
      setAssistant(result);
    } catch (err) {
      setAssistantError(err instanceof Error ? err.message : 'The library assistant failed.');
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">E-Library</h1>
            <p className="mt-2 max-w-2xl text-muted-foreground">
              Link-only study resources with bookmarks, reading progress, and private notes. No
              copyrighted files are stored. Your own additions stay private until an admin
              publishes them.
            </p>
          </div>
          <Button onClick={() => setAddOpen(true)} className="gap-2">
            <Plus className="h-4 w-4" />
            Add resource
          </Button>
        </div>

        {notice && (
          <div className="mb-5 flex items-start gap-2 rounded-lg border border-success/30 bg-success/10 px-4 py-3 text-sm text-success">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {actionError && (
          <div className="mb-5 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{actionError}</span>
          </div>
        )}

        {/* AI catalog assistant */}
        <Card className="mb-6 border-primary/20 bg-gradient-to-br from-primary/5 via-background to-background">
          <CardContent className="p-5">
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="h-5 w-5 text-primary" />
              <h2 className="text-sm font-bold">Library assistant</h2>
              <Badge variant="outline">Metadata only</Badge>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Ask for a resource recommendation. The assistant sees only titles, descriptions,
              subjects, and links in your catalog — it never reads the external sites. Uses your
              configured AI provider (local Ollama by default).
            </p>

            <form onSubmit={handleAsk} className="mt-3 flex flex-col gap-2 sm:flex-row">
              <Input
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                placeholder="e.g. Which resource should I start with for calculus?"
                maxLength={1000}
                aria-label="Ask the library assistant"
              />
              <Button type="submit" disabled={asking || !question.trim()} className="shrink-0 gap-2">
                {asking ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {asking ? 'Thinking...' : 'Ask'}
              </Button>
            </form>

            {assistantError && (
              <p className="mt-3 flex items-start gap-2 text-xs text-destructive">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {assistantError}
              </p>
            )}

            {assistant && (
              <div className="mt-4 space-y-3">
                <p className="whitespace-pre-wrap rounded-lg border border-border/60 bg-background/80 p-4 text-sm">
                  {assistant.answer}
                </p>
                {assistant.recommendations.length > 0 && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {assistant.recommendations.map(({ resource, reason }) => (
                      <div
                        key={resource.id}
                        className="rounded-lg border border-border/60 bg-card p-3"
                      >
                        <p className="text-sm font-semibold">{resource.title}</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {reason || resource.description}
                        </p>
                        <a
                          href={resource.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                        >
                          Open {hostname(resource.url)}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    ))}
                  </div>
                )}
                <p className="text-[10px] text-muted-foreground">
                  Chosen from {assistant.catalogSize} visible catalog entr
                  {assistant.catalogSize === 1 ? 'y' : 'ies'}.
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Filters */}
        <Card className="mb-6">
          <CardContent className="p-4">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                setAppliedQuery(query.trim());
              }}
              className="grid gap-2 md:grid-cols-[1fr_180px_150px_auto]"
            >
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search titles, subjects, authors..."
                  className="pl-9"
                  aria-label="Search library"
                />
              </div>
              <select
                value={categoryId}
                onChange={(event) => setCategoryId(event.target.value)}
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                aria-label="Filter by category"
              >
                <option value="">All categories</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
              <select
                value={type}
                onChange={(event) => setType(event.target.value as LibraryResourceType | '')}
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                aria-label="Filter by type"
              >
                <option value="">All types</option>
                {Object.entries(TYPE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <Button type="submit" variant="secondary" className="gap-1.5">
                  <Filter className="h-4 w-4" />
                  Apply
                </Button>
                <Button
                  type="button"
                  variant={bookmarksOnly ? 'default' : 'outline'}
                  onClick={() => setBookmarksOnly((prev) => !prev)}
                  className="gap-1.5"
                >
                  <Star className={cn('h-4 w-4', bookmarksOnly && 'fill-current')} />
                  Saved
                </Button>
              </div>
            </form>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <span>
                {visible.length} resource{visible.length === 1 ? '' : 's'}
                {loading && <Loader2 className="ml-2 inline h-3 w-3 animate-spin" />}
              </span>
              {hasFilters && (
                <button onClick={clearFilters} className="font-medium text-primary hover:underline">
                  Clear filters
                </button>
              )}
            </div>
          </CardContent>
        </Card>

        {error && (
          <Card className="mb-6 border-destructive/30 bg-destructive/5">
            <CardContent className="flex items-start gap-3 p-4">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <div>
                <p className="text-sm font-semibold text-destructive">
                  Could not load the library
                </p>
                <p className="mt-1 text-xs text-muted-foreground">{error}</p>
              </div>
            </CardContent>
          </Card>
        )}

        <div className="grid gap-6 lg:grid-cols-3">
          {/* Resource list */}
          <section className="space-y-3 lg:col-span-2" aria-label="Library resources">
            {loading && resources.length === 0 && (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
              </div>
            )}

            {!loading && visible.length === 0 && !error && (
              <Card className="border-dashed">
                <CardContent className="flex flex-col items-center justify-center py-14 text-center">
                  <BookMarked className="mb-3 h-8 w-8 text-muted-foreground" />
                  <p className="text-sm font-semibold">
                    {hasFilters ? 'No resources match these filters' : 'Your library is empty'}
                  </p>
                  <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                    {hasFilters
                      ? 'Try a broader search or clear the filters.'
                      : 'Add a link-only resource to start building your library.'}
                  </p>
                </CardContent>
              </Card>
            )}

            {visible.map((resource) => (
              <Card
                key={resource.id}
                className={cn(
                  'transition-colors',
                  selectedId === resource.id && 'border-primary/40 bg-primary/5'
                )}
              >
                <CardContent className="p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="mb-2 flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline">{TYPE_LABELS[resource.type]}</Badge>
                        {resource.categoryName && (
                          <Badge variant="secondary">{resource.categoryName}</Badge>
                        )}
                        {!resource.isPublic && (
                          <Badge variant="outline" className="text-muted-foreground">
                            Private
                          </Badge>
                        )}
                        {resource.progressStatus !== 'not_started' && (
                          <Badge
                            className={cn(
                              'border-transparent',
                              resource.progressStatus === 'completed'
                                ? 'bg-success/10 text-success'
                                : 'bg-warning/10 text-warning'
                            )}
                          >
                            {PROGRESS_LABELS[resource.progressStatus]}
                          </Badge>
                        )}
                      </div>
                      <h2 className="text-base font-semibold leading-snug">{resource.title}</h2>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {resource.description || 'No description provided.'}
                      </p>
                      <p className="mt-2 flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                        <span>{hostname(resource.url)}</span>
                        <span>•</span>
                        <span>{resource.subject}</span>
                        {resource.author && (
                          <>
                            <span>•</span>
                            <span>{resource.author}</span>
                          </>
                        )}
                        {resource.tags.slice(0, 3).map((tag) => (
                          <span key={tag} className="rounded bg-muted px-1.5 py-0.5">
                            #{tag}
                          </span>
                        ))}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleBookmark(resource)}
                      aria-label={resource.bookmarked ? 'Remove bookmark' : 'Bookmark resource'}
                      title={resource.bookmarked ? 'Remove bookmark' : 'Bookmark resource'}
                    >
                      <Star
                        className={cn(
                          'h-4 w-4',
                          resource.bookmarked && 'fill-warning text-warning'
                        )}
                      />
                    </Button>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <a href={resource.url} target="_blank" rel="noopener noreferrer">
                      <Button size="sm" variant="outline" className="gap-1.5">
                        <ExternalLink className="h-3.5 w-3.5" />
                        Open resource
                      </Button>
                    </a>
                    <Button
                      size="sm"
                      variant={selectedId === resource.id ? 'secondary' : 'ghost'}
                      onClick={() => setSelectedId(resource.id)}
                      className="gap-1.5"
                    >
                      <StickyNote className="h-3.5 w-3.5" />
                      Progress &amp; notes
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </section>

          {/* Detail panel */}
          <aside className="lg:col-span-1">
            <Card className="lg:sticky lg:top-20">
              <CardContent className="p-5">
                {!selected ? (
                  <div className="py-8 text-center">
                    <BookOpen className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
                    <p className="text-sm font-semibold">Select a resource</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Track reading status and keep private page/quote notes tied to a catalog
                      entry.
                    </p>
                    <p className="mt-4 text-xs text-muted-foreground">
                      Bookmarked: {resources.filter((resource) => resource.bookmarked).length}
                    </p>
                  </div>
                ) : (
                  <div>
                    <div className="mb-3 flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          {TYPE_LABELS[selected.type]}
                        </p>
                        <h2 className="mt-1 text-lg font-bold leading-snug">{selected.title}</h2>
                      </div>
                      {!selected.isPublic && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleDeleteResource(selected)}
                          aria-label="Delete private resource"
                          title="Delete private resource"
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      )}
                    </div>

                    <p className="text-sm text-muted-foreground">
                      {selected.description || 'No description provided.'}
                    </p>

                    <dl className="mt-4 space-y-1.5 text-xs">
                      <div className="flex justify-between gap-3">
                        <dt className="text-muted-foreground">Subject</dt>
                        <dd className="text-right font-medium">{selected.subject}</dd>
                      </div>
                      {selected.author && (
                        <div className="flex justify-between gap-3">
                          <dt className="text-muted-foreground">Author</dt>
                          <dd className="text-right font-medium">{selected.author}</dd>
                        </div>
                      )}
                      {selected.categoryName && (
                        <div className="flex justify-between gap-3">
                          <dt className="text-muted-foreground">Category</dt>
                          <dd className="text-right font-medium">{selected.categoryName}</dd>
                        </div>
                      )}
                      <div className="flex justify-between gap-3">
                        <dt className="text-muted-foreground">Link</dt>
                        <dd className="truncate text-right font-medium text-primary">
                          {hostname(selected.url)}
                        </dd>
                      </div>
                    </dl>

                    <a
                      href={selected.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-4 block"
                    >
                      <Button variant="outline" size="sm" className="w-full gap-1.5">
                        <ExternalLink className="h-3.5 w-3.5" />
                        Open resource
                      </Button>
                    </a>

                    <div className="mt-5">
                      <p className="text-xs font-semibold">Reading status</p>
                      <div className="mt-2 grid grid-cols-3 gap-1">
                        {(Object.keys(PROGRESS_LABELS) as LibraryProgressStatus[]).map(
                          (status) => (
                            <Button
                              key={status}
                              size="sm"
                              variant={
                                selected.progressStatus === status ? 'default' : 'outline'
                              }
                              className="px-1 text-[11px]"
                              onClick={() => handleProgress(selected, status)}
                            >
                              {PROGRESS_LABELS[status]}
                            </Button>
                          )
                        )}
                      </div>
                    </div>

                    <div className="mt-6 border-t border-border pt-4">
                      <div className="mb-2 flex items-center gap-1.5">
                        <StickyNote className="h-4 w-4 text-primary" />
                        <p className="text-sm font-semibold">Private notes</p>
                      </div>

                      {annotationsLoading ? (
                        <div className="flex justify-center py-4">
                          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                        </div>
                      ) : (
                        <>
                          {annotationError && (
                            <p className="mb-2 text-xs text-destructive">{annotationError}</p>
                          )}

                          <form onSubmit={handleNote} className="space-y-2">
                            <div className="grid grid-cols-2 gap-2">
                              <Input
                                type="number"
                                min={1}
                                value={noteForm.page}
                                onChange={(event) =>
                                  setNoteForm((prev) => ({ ...prev, page: event.target.value }))
                                }
                                placeholder="Page (optional)"
                                aria-label="Page number"
                              />
                              <Input
                                value={noteForm.quote}
                                onChange={(event) =>
                                  setNoteForm((prev) => ({ ...prev, quote: event.target.value }))
                                }
                                placeholder="Quote (optional)"
                                aria-label="Quote"
                                maxLength={2000}
                              />
                            </div>
                            <Textarea
                              value={noteForm.note}
                              onChange={(event) =>
                                setNoteForm((prev) => ({ ...prev, note: event.target.value }))
                              }
                              placeholder="What do you want to remember?"
                              rows={3}
                              maxLength={4000}
                              aria-label="Note"
                            />
                            <Button
                              type="submit"
                              size="sm"
                              className="w-full"
                              disabled={annotationSaving || !noteForm.note.trim()}
                            >
                              {annotationSaving && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
                              Save note
                            </Button>
                          </form>

                          <div className="mt-3 space-y-2">
                            {annotations.length === 0 && (
                              <p className="text-xs text-muted-foreground">
                                No notes yet. Notes are private and tied to this resource.
                              </p>
                            )}
                            {annotations.map((annotation) => (
                              <div
                                key={annotation.id}
                                className="rounded-lg border border-border/60 bg-muted/30 p-3"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    {annotation.pageNumber && (
                                      <Badge variant="outline" className="mb-1 text-[10px]">
                                        Page {annotation.pageNumber}
                                      </Badge>
                                    )}
                                    {annotation.quote && (
                                      <p className="text-xs italic text-muted-foreground">
                                        “{annotation.quote}”
                                      </p>
                                    )}
                                    <p className="mt-1 whitespace-pre-wrap text-xs">
                                      {annotation.note}
                                    </p>
                                    <p className="mt-1 text-[10px] text-muted-foreground">
                                      {formatDate(annotation.createdAt)}
                                    </p>
                                  </div>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => handleDeleteNote(annotation.id)}
                                    aria-label="Delete note"
                                    title="Delete note"
                                  >
                                    <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                                  </Button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </aside>
        </div>
      </main>

      <Footer />

      {/* Add resource dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add a library resource</DialogTitle>
            <DialogDescription>
              Links only — do not upload copyrighted files. This entry is private to your account
              until an admin publishes it.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAdd} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="resource-title">Title *</Label>
              <Input
                id="resource-title"
                value={form.title}
                onChange={(event) => setForm((prev) => ({ ...prev, title: event.target.value }))}
                required
                maxLength={300}
                placeholder="e.g. Calculus lecture notes"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="resource-url">Link *</Label>
              <Input
                id="resource-url"
                type="url"
                value={form.url}
                onChange={(event) => setForm((prev) => ({ ...prev, url: event.target.value }))}
                required
                placeholder="https://..."
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label htmlFor="resource-type">Type</Label>
                <select
                  id="resource-type"
                  value={form.type}
                  onChange={(event) =>
                    setForm((prev) => ({
                      ...prev,
                      type: event.target.value as LibraryResourceType,
                    }))
                  }
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {Object.entries(TYPE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="resource-category">Category</Label>
                <select
                  id="resource-category"
                  value={form.categoryId}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, categoryId: event.target.value }))
                  }
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="">None</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label htmlFor="resource-subject">Subject</Label>
                <Input
                  id="resource-subject"
                  value={form.subject}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, subject: event.target.value }))
                  }
                  maxLength={120}
                  placeholder="e.g. Physics"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="resource-author">Author / source</Label>
                <Input
                  id="resource-author"
                  value={form.author}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, author: event.target.value }))
                  }
                  maxLength={160}
                  placeholder="e.g. MIT"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label htmlFor="resource-year">Year</Label>
                <Input
                  id="resource-year"
                  type="number"
                  min={1400}
                  max={2100}
                  value={form.year}
                  onChange={(event) => setForm((prev) => ({ ...prev, year: event.target.value }))}
                  placeholder="Optional"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="resource-exam">Exam</Label>
                <Input
                  id="resource-exam"
                  value={form.exam}
                  onChange={(event) => setForm((prev) => ({ ...prev, exam: event.target.value }))}
                  maxLength={120}
                  placeholder="e.g. GATE"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="resource-tags">Tags</Label>
              <Input
                id="resource-tags"
                value={form.tags}
                onChange={(event) => setForm((prev) => ({ ...prev, tags: event.target.value }))}
                placeholder="calculus, limits, practice (comma separated)"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="resource-description">Description</Label>
              <Textarea
                id="resource-description"
                value={form.description}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, description: event.target.value }))
                }
                rows={3}
                maxLength={2000}
                placeholder="What is this resource useful for?"
              />
            </div>

            {formError && (
              <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving} className="gap-2">
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Add resource
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
