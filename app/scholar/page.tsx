'use client';

import { useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  ExternalLink,
  FileText,
  GraduationCap,
  Loader2,
  Quote,
  Search,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { supabase } from '@/lib/supabase';

interface ScholarPaper {
  id: string;
  title: string;
  authors: string[];
  year: number | null;
  venue: string | null;
  citations: number | null;
  url: string | null;
  pdfUrl: string | null;
  source: 'OpenAlex' | 'Semantic Scholar';
}

export default function ScholarPage() {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [papers, setPapers] = useState<ScholarPaper[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sourceNote, setSourceNote] = useState<string | null>(null);

  const handleSearch = async () => {
    const q = query.trim();
    if (q.length < 2 || loading) return;
    setLoading(true);
    setError(null);
    setPapers(null);
    setSourceNote(null);

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const res = await fetch('/api/scholar', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session?.access_token ?? ''}`,
        },
        body: JSON.stringify({ query: q }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        papers?: ScholarPaper[];
        failedSources?: string[];
        error?: string;
      };
      if (!res.ok || !payload.papers || payload.papers.length === 0) {
        throw new Error(payload.error || 'Scholar search failed. Please try again.');
      }
      setPapers(payload.papers);
      if (payload.failedSources && payload.failedSources.length === 1) {
        const failedOne = payload.failedSources[0];
        setSourceNote(`Showing results from ${failedOne === 'OpenAlex' ? 'Semantic Scholar' : 'OpenAlex'} only ? ${failedOne} was unreachable.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Scholar search failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-8">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="flex items-center gap-3 text-3xl font-bold tracking-tight">
              <GraduationCap className="h-8 w-8 text-primary" />
              Scholar Search
            </h1>
            <Badge variant="outline" className="border-primary/30 bg-primary/5 text-primary">
              OpenAlex + Semantic Scholar
            </Badge>
          </div>
          <p className="mt-2 max-w-3xl text-muted-foreground">
            Search real scholarly papers by title, author or keyword. Results come live from the
            OpenAlex and Semantic Scholar indexes — with authors, year, venue, citation counts and
            open-access PDF links where available. (Google Scholar itself blocks embedding and has
            no public API, so this integrates the open scholarly indexes instead of scraping it.)
          </p>
        </div>

        <div className="mb-6">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search papers, e.g. photosynthesis, transformer attention, dropout regularization…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void handleSearch()}
              className="pl-10 pr-24"
            />
            <Button
              onClick={() => void handleSearch()}
              disabled={loading || query.trim().length < 2}
              size="sm"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 gap-1.5"
            >
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
              {loading ? 'Searching…' : 'Search'}
            </Button>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <span className="text-xs text-muted-foreground">Try:</span>
            {['attention is all you need', 'CRISPR gene editing', 'climate change mitigation', 'quantum computing error correction'].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setQuery(s)}
                className="rounded-md border border-border/60 px-2 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-muted/50"
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <Card className="mb-6 border-destructive/30 bg-destructive/5">
            <CardContent className="flex items-start gap-3 p-4">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <p className="text-sm text-destructive">{error}</p>
            </CardContent>
          </Card>
        )}

        {sourceNote && (
          <p className="mb-4 rounded-lg border border-warning/30 bg-warning/5 px-3 py-2 text-xs text-muted-foreground">
            {sourceNote}
          </p>
        )}

        {loading && (
          <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" />
            Searching scholarly indexes…
          </div>
        )}

        {papers && !loading && (
          <div className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {papers.length} result{papers.length === 1 ? '' : 's'} — ranked by citations
            </p>
            {papers.map((paper) => (
              <Card key={paper.id} className="border-border/60">
                <CardContent className="p-4">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className="text-[10px]">{paper.source}</Badge>
                    {paper.year && <Badge variant="secondary" className="text-[10px]">{paper.year}</Badge>}
                    {paper.citations !== null && (
                      <Badge variant="outline" className="gap-1 text-[10px]">
                        <Quote className="h-3 w-3" />
                        {paper.citations.toLocaleString()} citations
                      </Badge>
                    )}
                    {paper.venue && <Badge variant="outline" className="text-[10px]">{paper.venue}</Badge>}
                  </div>
                  <p className="mt-2 text-sm font-semibold leading-snug">{paper.title}</p>
                  {paper.authors.length > 0 && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {paper.authors.join(', ')}{paper.authors.length === 5 ? ' et al.' : ''}
                    </p>
                  )}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {paper.url && (
                      <a href={paper.url} target="_blank" rel="noopener noreferrer">
                        <Button variant="outline" size="sm" className="gap-1.5">
                          <BookOpen className="h-3.5 w-3.5" />
                          View paper <ExternalLink className="h-3 w-3" />
                        </Button>
                      </a>
                    )}
                    {paper.pdfUrl && (
                      <a href={paper.pdfUrl} target="_blank" rel="noopener noreferrer">
                        <Button variant="default" size="sm" className="gap-1.5">
                          <FileText className="h-3.5 w-3.5" />
                          Open PDF
                        </Button>
                      </a>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        {!papers && !loading && !error && (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center py-16 text-center">
              <BookOpen className="mb-3 h-8 w-8 text-muted-foreground" />
              <p className="text-sm font-semibold">Search 200M+ scholarly works</p>
              <p className="mt-1 max-w-md text-xs text-muted-foreground">
                OpenAlex indexes 240M+ works; Semantic Scholar adds citation graphs and open-access
                PDFs. Results are merged, de-duplicated and ranked by citations.
              </p>
            </CardContent>
          </Card>
        )}
      </main>
      <Footer />
    </div>
  );
}
