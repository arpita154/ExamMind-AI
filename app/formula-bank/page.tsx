'use client';

import { useEffect, useState } from 'react';
import {
  Calculator,
  Loader2,
  FileText,
  BookOpen,
  Sparkles,
  AlertCircle,
  Search,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { getDocuments, getFormulaBank } from '@/lib/api';
import type { PdfDocument, FormulaBank as FormulaBankType } from '@/lib/types';

export default function FormulaBankPage() {
  const [documents, setDocuments] = useState<PdfDocument[]>([]);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [bank, setBank] = useState<FormulaBankType | null>(null);
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<'formulas' | 'definitions'>('formulas');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getDocuments().then((docs) => {
      const completed = docs.filter((d) => d.status === 'COMPLETED');
      setDocuments(completed);
      if (completed.length > 0) setSelectedDocIds([completed[0].id]);
      setLoading(false);
    });
  }, []);

  const toggleDocument = (id: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(id) ? prev.filter((d) => d !== id) : [...prev, id]
    );
  };

  const handleGenerate = async () => {
    if (selectedDocIds.length === 0) return;
    setGenerating(true);
    setError(null);
    try {
      const result = await getFormulaBank(selectedDocIds);
      setBank(result);
    } catch (err) {
      setBank(null);
      setError(err instanceof Error ? err.message : 'Could not extract formulas and definitions.');
    } finally {
      setGenerating(false);
    }
  };

  const filteredFormulas = bank?.formulas.filter(
    (f) =>
      f.formula.toLowerCase().includes(search.toLowerCase()) ||
      f.name.toLowerCase().includes(search.toLowerCase()) ||
      f.topic.toLowerCase().includes(search.toLowerCase())
  ) ?? [];

  const filteredDefinitions = bank?.definitions.filter(
    (d) =>
      d.term.toLowerCase().includes(search.toLowerCase()) ||
      d.definition.toLowerCase().includes(search.toLowerCase()) ||
      d.topic.toLowerCase().includes(search.toLowerCase())
  ) ?? [];

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-8">
          <h1 className="flex items-center gap-3 text-3xl font-bold tracking-tight">
            <Calculator className="h-8 w-8 text-primary" />
            Formula & Definition Bank
          </h1>
          <p className="mt-2 text-muted-foreground">
            Auto-extract all formulas and definitions from your study material for quick revision before exams.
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
            <div className="grid gap-2 sm:grid-cols-2">
              {documents.map((doc) => {
                const isSelected = selectedDocIds.includes(doc.id);
                return (
                  <button
                    key={doc.id}
                    onClick={() => toggleDocument(doc.id)}
                    className={cn(
                      'flex items-center gap-3 rounded-lg border p-3 text-left transition-all',
                      isSelected ? 'border-primary/40 bg-primary/5' : 'border-border/60 hover:bg-muted/50'
                    )}
                  >
                    <div className={cn('flex h-9 w-9 items-center justify-center rounded-md', isSelected ? 'bg-primary/15' : 'bg-muted')}>
                      <FileText className={cn('h-5 w-5', isSelected ? 'text-primary' : 'text-muted-foreground')} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold">{doc.filename}</p>
                      <p className="text-[10px] text-muted-foreground">{doc.subject}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <Button onClick={handleGenerate} disabled={selectedDocIds.length === 0 || generating} className="mb-6 gap-2" size="lg">
          {generating ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Extracting formulas & definitions...
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              Extract Formula Bank
            </>
          )}
        </Button>

        {error && !generating && (
          <Card className="mb-6 border-destructive/30 bg-destructive/5">
            <CardContent className="flex items-start gap-3 p-4">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <div>
                <p className="text-sm font-semibold text-destructive">Could not extract formula bank</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{error}</p>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Results */}
        {bank && !generating && (
          <div className="space-y-4 animate-slide-up">
            {/* Tab switcher */}
            <div className="flex gap-2">
              <button
                onClick={() => setActiveTab('formulas')}
                className={cn(
                  'flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold transition-all',
                  activeTab === 'formulas' ? 'border-primary/40 bg-primary/5 text-primary' : 'border-border/60 text-muted-foreground'
                )}
              >
                <Calculator className="h-4 w-4" />
                Formulas ({bank.formulas.length})
              </button>
              <button
                onClick={() => setActiveTab('definitions')}
                className={cn(
                  'flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold transition-all',
                  activeTab === 'definitions' ? 'border-primary/40 bg-primary/5 text-primary' : 'border-border/60 text-muted-foreground'
                )}
              >
                <BookOpen className="h-4 w-4" />
                Definitions ({bank.definitions.length})
              </button>
            </div>

            {/* Search */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder={activeTab === 'formulas' ? 'Search formulas...' : 'Search definitions...'}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-10"
              />
            </div>

            {/* Formula list */}
            {activeTab === 'formulas' && (
              <div className="space-y-3">
                {filteredFormulas.map((f, i) => (
                  <Card key={f.id} className="border-border/60 animate-slide-up" style={{ animationDelay: `${i * 50}ms` }}>
                    <CardContent className="p-4">
                      <div className="flex items-start gap-4">
                        <div className="flex shrink-0 items-center justify-center rounded-lg bg-primary/10 px-4 py-3">
                          <span className="font-mono text-sm font-bold text-primary">{f.formula}</span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-semibold">{f.name}</p>
                            <Badge variant="secondary" className="text-xs">{f.subject}</Badge>
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{f.explanation}</p>
                          <div className="mt-2 flex items-center gap-2 text-[10px] text-muted-foreground">
                            <FileText className="h-3 w-3" />
                            <span>{f.documentName} • Page {f.pageNumber} • {f.topic}</span>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
                {filteredFormulas.length === 0 && (
                  <p className="py-8 text-center text-sm text-muted-foreground">No formulas match your search</p>
                )}
              </div>
            )}

            {/* Definition list */}
            {activeTab === 'definitions' && (
              <div className="space-y-3">
                {filteredDefinitions.map((d, i) => (
                  <Card key={d.id} className="border-border/60 animate-slide-up" style={{ animationDelay: `${i * 50}ms` }}>
                    <CardContent className="p-4">
                      <div className="flex items-start gap-3">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-chart-2/10">
                          <BookOpen className="h-4 w-4 text-chart-2" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-semibold">{d.term}</p>
                            <Badge variant="secondary" className="text-xs">{d.subject}</Badge>
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{d.definition}</p>
                          <div className="mt-2 flex items-center gap-2 text-[10px] text-muted-foreground">
                            <FileText className="h-3 w-3" />
                            <span>{d.documentName} • Page {d.pageNumber} • {d.topic}</span>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
                {filteredDefinitions.length === 0 && (
                  <p className="py-8 text-center text-sm text-muted-foreground">No definitions match your search</p>
                )}
              </div>
            )}
          </div>
        )}

        {(!bank || bank.formulas.length === 0) && !generating && documents.length > 0 && (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <Calculator className="mb-3 h-8 w-8 text-muted-foreground" />
              <p className="text-sm font-semibold">No formula bank yet</p>
              <p className="mt-1 text-xs text-muted-foreground">Click extract to pull formulas and definitions from your material</p>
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
