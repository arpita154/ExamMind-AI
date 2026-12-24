'use client';

import { useEffect, useState } from 'react';
import {
  StickyNote,
  Loader2,
  FileText,
  AlertTriangle,
  Zap,
  BookOpen,
  Calculator,
  RefreshCw,
  Lightbulb,
  Pin,
  AlertCircle,
  Sparkles,
  Filter,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { StickyNote as StickyNoteCard, type StickyTone } from '@/components/StickyNote';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { getDocuments, getSmartNotes } from '@/lib/api';
import type { PdfDocument, SmartNoteSet, SmartNote, NoteType } from '@/lib/types';

const noteTypeConfig: Record<
  NoteType,
  { label: string; icon: typeof StickyNote; color: string; bg: string; border: string; tone: StickyTone }
> = {
  exam_alert: { label: 'Exam Alert', icon: AlertCircle, color: 'text-destructive', bg: 'bg-destructive/5', border: 'border-destructive/20', tone: 'pink' },
  common_mistake: { label: 'Common Mistake', icon: AlertTriangle, color: 'text-warning', bg: 'bg-warning/5', border: 'border-warning/20', tone: 'yellow' },
  formula: { label: 'Formula', icon: Calculator, color: 'text-primary', bg: 'bg-primary/5', border: 'border-primary/20', tone: 'blue' },
  definition: { label: 'Definition', icon: BookOpen, color: 'text-chart-2', bg: 'bg-chart-2/5', border: 'border-chart-2/20', tone: 'mint' },
  difference: { label: 'Difference', icon: RefreshCw, color: 'text-chart-4', bg: 'bg-chart-4/5', border: 'border-chart-4/20', tone: 'lavender' },
  shortcut: { label: 'Shortcut', icon: Lightbulb, color: 'text-warning', bg: 'bg-warning/5', border: 'border-warning/20', tone: 'cream' },
  remember: { label: 'Remember', icon: Zap, color: 'text-primary', bg: 'bg-primary/5', border: 'border-primary/20', tone: 'yellow' },
  revision: { label: 'Revision', icon: Pin, color: 'text-chart-5', bg: 'bg-chart-5/5', border: 'border-chart-5/20', tone: 'blue' },
};

const filterOptions: { value: NoteType | 'all'; label: string }[] = [
  { value: 'all', label: 'All Notes' },
  { value: 'exam_alert', label: 'Exam Alerts' },
  { value: 'formula', label: 'Formulas' },
  { value: 'definition', label: 'Definitions' },
  { value: 'common_mistake', label: 'Common Mistakes' },
  { value: 'difference', label: 'Differences' },
  { value: 'shortcut', label: 'Shortcuts' },
  { value: 'remember', label: 'Remember' },
  { value: 'revision', label: 'Revision' },
];

export default function SmartNotesPage() {
  const [documents, setDocuments] = useState<PdfDocument[]>([]);
  const [selectedDocId, setSelectedDocId] = useState('');
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [noteSet, setNoteSet] = useState<SmartNoteSet | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<NoteType | 'all'>('all');

  useEffect(() => {
    getDocuments().then((docs) => {
      const completed = docs.filter((d) => d.status === 'COMPLETED');
      setDocuments(completed);
      if (completed.length > 0) setSelectedDocId(completed[0].id);
      setLoading(false);
    });
  }, []);

  const handleGenerate = async () => {
    if (!selectedDocId) return;
    setGenerating(true);
    setError(null);
    setNoteSet(null);
    try {
      const result = await getSmartNotes(selectedDocId);
      setNoteSet(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate smart notes.');
    } finally {
      setGenerating(false);
    }
  };

  const filteredNotes = noteSet?.notes.filter((n) => filter === 'all' || n.type === filter) ?? [];
  const typeCounts = noteSet?.notes.reduce((acc, n) => {
    acc[n.type] = (acc[n.type] ?? 0) + 1;
    return acc;
  }, {} as Record<string, number>) ?? {};

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-8">
          <h1 className="flex items-center gap-3 text-3xl font-bold tracking-tight">
            <StickyNote className="h-8 w-8 text-primary" />
            Smart Study Notes
          </h1>
          <p className="mt-2 text-muted-foreground">
            AI-extracted high-value notes from your study material. Exam alerts, formulas, definitions, common mistakes, and shortcuts — each linked to its source page.
          </p>
        </div>

        {/* Document selector */}
        <div className="mb-6">
          <p className="mb-3 text-sm font-semibold">Select study material</p>
          {loading ? (
            <div className="flex items-center gap-2 py-4">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
            </div>
          ) : documents.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="flex flex-col items-center justify-center py-10 text-center">
                <AlertCircle className="mb-2 h-6 w-6 text-muted-foreground" />
                <p className="text-sm font-semibold">No processed documents</p>
              </CardContent>
            </Card>
          ) : (
            <div className="flex flex-wrap gap-2">
              {documents.map((doc) => (
                <button
                  key={doc.id}
                  onClick={() => setSelectedDocId(doc.id)}
                  className={cn(
                    'flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-all',
                    selectedDocId === doc.id ? 'border-primary/40 bg-primary/5 text-foreground' : 'border-border/60 text-muted-foreground hover:border-border'
                  )}
                >
                  <FileText className="h-4 w-4" />
                  {doc.filename}
                </button>
              ))}
            </div>
          )}
        </div>

        <Button onClick={handleGenerate} disabled={!selectedDocId || generating} className="mb-6 gap-2" size="lg">
          {generating ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Extracting smart notes...
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              Generate Smart Notes
            </>
          )}
        </Button>

        {/* Results */}
        {noteSet && !generating && (
          <div className="space-y-6 animate-slide-up">
            {/* Summary */}
            <div className="flex flex-wrap gap-2">
              {filterOptions.filter(o => o.value !== 'all').map((opt) => {
                const count = typeCounts[opt.value] ?? 0;
    if (count === 0) return null;
    const config = noteTypeConfig[opt.value as NoteType];
    return (
      <Badge key={opt.value} variant="outline" className={cn('gap-1.5', config.color)}>
        <config.icon className="h-3 w-3" />
        {opt.label} ({count})
      </Badge>
    );
  })}
            </div>

            {/* Filter tabs */}
            <div className="flex flex-wrap gap-1.5">
              {filterOptions.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => setFilter(opt.value)}
                  className={cn(
                    'rounded-lg border px-3 py-1.5 text-xs font-medium transition-all',
                    filter === opt.value ? 'border-primary/40 bg-primary/5 text-primary' : 'border-border/60 text-muted-foreground hover:bg-muted/50'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Notes — each smart note is a sticky note on the desk */}
            <div className="grid gap-4 sm:grid-cols-2">
              {filteredNotes.map((note, i) => {
                const config = noteTypeConfig[note.type];
                const Icon = config.icon;
                return (
                  <StickyNoteCard
                    key={note.id}
                    tone={config.tone}
                    tilt={i % 2 === 0 ? 'left' : 'right'}
                    pin
                    className="p-4 pt-6 animate-slide-up"
                  >
                    <div className="flex items-start gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[hsl(var(--note-ink)/0.08)]">
                        <Icon className="h-4.5 w-4.5 text-[hsl(var(--note-ink))]" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <Badge
                            variant="outline"
                            className="border-[hsl(var(--note-ink)/0.22)] bg-[hsl(var(--note-ink)/0.06)] text-[10px] text-[hsl(var(--note-ink)/0.85)]"
                          >
                            {config.label}
                          </Badge>
                          <span className="text-[10px] text-[hsl(var(--note-ink)/0.6)]">{note.chapter}</span>
                        </div>
                        <p className="mt-1.5 font-display text-sm font-semibold">{note.title}</p>
                        <p className="sticky-muted mt-1 text-sm leading-relaxed">{note.content}</p>
                        <div className="mt-2 flex items-center gap-1 text-[10px] text-[hsl(var(--note-ink)/0.6)]">
                          <FileText className="h-3 w-3" />
                          <span>{note.documentName} • Page {note.pageNumber} • {note.topic}</span>
                        </div>
                      </div>
                    </div>
                  </StickyNoteCard>
                );
              })}
            </div>
              {filteredNotes.length === 0 && (
                <p className="py-8 text-center text-sm text-muted-foreground">No notes match this filter</p>
              )}
          </div>
        )}

        {error && !generating && (
          <Card className="mb-6 border-destructive/30 bg-destructive/5">
            <CardContent className="flex items-start gap-3 p-4">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <div>
                <p className="text-sm font-semibold text-destructive">Could not generate smart notes</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{error}</p>
              </div>
            </CardContent>
          </Card>
        )}

        {(!noteSet || noteSet.notes.length === 0) && !generating && !error && documents.length > 0 && (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <StickyNote className="mb-3 h-8 w-8 text-muted-foreground" />
              <p className="text-sm font-semibold">No smart notes yet</p>
              <p className="mt-1 text-xs text-muted-foreground">Click generate to extract high-value notes from your material</p>
            </CardContent>
          </Card>
        )}
      </div>

      <div className="mt-16">
        <Footer />
      </div>
    </div>
  );
}
