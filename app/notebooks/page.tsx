'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  FileText,
  Loader2,
  NotebookPen,
  Plus,
  StickyNote,
  Trash2,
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
import { Progress } from '@/components/ui/progress';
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
  createNotebook,
  deleteNotebook,
  listNotebooks,
  notebookErrorText,
  type Notebook,
} from '@/lib/notebook-store';

const COLORS = ['primary', 'chart-2', 'chart-4', 'chart-5', 'warning'] as const;

const COLOR_CLASSES: Record<string, string> = {
  primary: 'from-primary/20 to-primary/5 text-primary',
  'chart-2': 'from-chart-2/20 to-chart-2/5 text-chart-2',
  'chart-4': 'from-chart-4/20 to-chart-4/5 text-chart-4',
  'chart-5': 'from-chart-5/20 to-chart-5/5 text-chart-5',
  warning: 'from-warning/20 to-warning/5 text-warning',
};

const emptyForm = {
  title: '',
  description: '',
  subject: 'General',
  color: 'primary',
};

export default function NotebooksPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Notebook | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setNotebooks(await listNotebooks());
    } catch (err) {
      setError(notebookErrorText(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/signin');
      return;
    }
    if (user) void load();
  }, [authLoading, user, router, load]);

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const id = await createNotebook(form);
      setNotice(`Created “${form.title.trim()}”.`);
      setDialogOpen(false);
      setForm(emptyForm);
      await load();
      router.push(`/notebooks/${id}`);
    } catch (err) {
      setError(notebookErrorText(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setNotice(null);
    try {
      await deleteNotebook(deleteTarget.id);
      setNotice(`Deleted “${deleteTarget.title}”.`);
      setDeleteTarget(null);
      await load();
    } catch (err) {
      setError(notebookErrorText(err));
    }
  };

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <div className="flex flex-col items-center justify-center gap-3 py-28">
          <Loader2 className="h-7 w-7 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">Opening your notebooks…</p>
        </div>
        <Footer />
      </div>
    );
  }

  if (!user) return null;

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-3xl font-bold tracking-tight">Notebooks</h1>
              <Badge variant="outline" className="gap-1 border-primary/30 bg-primary/5 text-primary">
                <NotebookPen className="h-3 w-3" />
                One per exam or subject
              </Badge>
            </div>
            <p className="mt-2 max-w-2xl text-muted-foreground">
              Group your uploaded material, write your own notes beside it, and save AI
              insights next to the source they came from. You choose how much of each source
              the AI is allowed to see.
            </p>
          </div>
          <Button onClick={() => setDialogOpen(true)} className="gap-1.5">
            <Plus className="h-4 w-4" />
            New notebook
          </Button>
        </div>

        {notice && (
          <div className="mb-4 rounded-lg border border-success/30 bg-success/10 px-4 py-3 text-sm text-success">
            {notice}
          </div>
        )}
        {error && (
          <Card className="mb-6 border-destructive/30 bg-destructive/5">
            <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-start">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
              <div className="flex-1">
                <p className="text-sm font-semibold text-destructive">
                  Could not load notebooks
                </p>
                <p className="mt-1 text-xs text-muted-foreground">{error}</p>
              </div>
              <Button variant="outline" size="sm" onClick={() => void load()}>
                Retry
              </Button>
            </CardContent>
          </Card>
        )}

        {!error && notebooks.length === 0 && (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center py-16 text-center">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10">
                <BookOpen className="h-8 w-8 text-primary" />
              </div>
              <h3 className="text-lg font-semibold">Start your first notebook</h3>
              <p className="mt-1 max-w-md text-sm text-muted-foreground">
                A notebook keeps one exam or subject together: the documents you rely on, the
                notes you write, and the AI insights you want to keep.
              </p>
              <Button className="mt-6 gap-2" onClick={() => setDialogOpen(true)}>
                <Plus className="h-4 w-4" />
                Create a notebook
              </Button>
            </CardContent>
          </Card>
        )}

        {!error && notebooks.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {notebooks.map((notebook) => (
              <Card key={notebook.id} className="group flex flex-col">
                <CardContent className="flex flex-1 flex-col p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div
                      className={cn(
                        'flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br',
                        COLOR_CLASSES[notebook.color] ?? COLOR_CLASSES.primary
                      )}
                    >
                      <NotebookPen className="h-5 w-5" />
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100"
                      onClick={() => setDeleteTarget(notebook)}
                      aria-label={`Delete ${notebook.title}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>

                  <h2 className="mt-3 line-clamp-2 text-base font-semibold leading-snug">
                    {notebook.title}
                  </h2>
                  <Badge variant="secondary" className="mt-2 w-fit text-[10px]">
                    {notebook.subject}
                  </Badge>
                  {notebook.description && (
                    <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                      {notebook.description}
                    </p>
                  )}

                  <div className="mt-4 grid grid-cols-2 gap-2 text-center">
                    <div className="rounded-lg border border-border/50 px-2 py-2">
                      <p className="flex items-center justify-center gap-1 text-sm font-bold">
                        <FileText className="h-3.5 w-3.5 text-muted-foreground" />
                        {notebook.sourceCount}
                      </p>
                      <p className="text-[10px] text-muted-foreground">sources</p>
                    </div>
                    <div className="rounded-lg border border-border/50 px-2 py-2">
                      <p className="flex items-center justify-center gap-1 text-sm font-bold">
                        <StickyNote className="h-3.5 w-3.5 text-muted-foreground" />
                        {notebook.noteCount}
                      </p>
                      <p className="text-[10px] text-muted-foreground">notes</p>
                    </div>
                  </div>

                  <div className="mt-auto pt-4">
                    <Link href={`/notebooks/${notebook.id}`}>
                      <Button variant="outline" size="sm" className="w-full gap-1.5">
                        Open notebook
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                    </Link>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        {!error && notebooks.length > 0 && (
          <Card className="mt-8">
            <CardContent className="p-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                <div className="flex-1">
                  <p className="text-sm font-semibold">How a notebook works</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    Add documents as sources, then decide for each one whether the AI sees its
                    full text, only the insights you saved, or nothing at all. Insights are
                    labelled so you can always tell AI output from your own notes, and every
                    note can be read aloud with your browser&apos;s voice.
                  </p>
                </div>
                <Progress value={100} className="h-1.5 sm:w-32" />
              </div>
            </CardContent>
          </Card>
        )}
      </main>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New notebook</DialogTitle>
            <DialogDescription>
              One notebook per exam, subject, or revision goal.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-3">
            <div>
              <Label htmlFor="notebook-title">Title</Label>
              <Input
                id="notebook-title"
                value={form.title}
                onChange={(event) =>
                  setForm((current) => ({ ...current, title: event.target.value }))
                }
                maxLength={120}
                placeholder="e.g. DBMS semester exam"
                required
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="notebook-subject">Subject</Label>
              <Input
                id="notebook-subject"
                value={form.subject}
                onChange={(event) =>
                  setForm((current) => ({ ...current, subject: event.target.value }))
                }
                maxLength={80}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="notebook-description">What is this notebook for?</Label>
              <Textarea
                id="notebook-description"
                value={form.description}
                onChange={(event) =>
                  setForm((current) => ({ ...current, description: event.target.value }))
                }
                maxLength={2000}
                rows={3}
                placeholder="Optional: chapters covered, exam date, weak areas…"
                className="mt-1"
              />
            </div>
            <div>
              <Label>Colour</Label>
              <div className="mt-2 flex flex-wrap gap-2">
                {COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setForm((current) => ({ ...current, color }))}
                    className={cn(
                      'h-8 w-8 rounded-full bg-gradient-to-br ring-offset-2 ring-offset-background transition-all',
                      COLOR_CLASSES[color],
                      form.color === color ? 'ring-2 ring-foreground' : 'ring-0'
                    )}
                    aria-label={`Use ${color} colour`}
                    aria-pressed={form.color === color}
                  />
                ))}
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving || !form.title.trim()} className="gap-1.5">
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Create notebook
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this notebook?</DialogTitle>
            <DialogDescription>
              {deleteTarget?.title} and its notes will be removed. Your uploaded documents are
              not deleted.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Keep it
            </Button>
            <Button variant="destructive" onClick={() => void handleDelete()}>
              Delete notebook
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Footer />
    </div>
  );
}