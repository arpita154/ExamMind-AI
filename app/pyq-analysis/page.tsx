'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { getDocuments } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import type { PdfDocument } from '@/lib/types';

export default function PyqAnalysisPage() {
  const [docs, setDocs] = useState<PdfDocument[]>([]);
  const [docId, setDocId] = useState('');
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState('');
  const [topics, setTopics] = useState<{ topic: string; frequency: number; notes: string }[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getDocuments().then((list) => {
      const pyq = list.filter((d) => d.category === 'PYQ' || d.status === 'COMPLETED');
      setDocs(pyq);
      const prefer = pyq.find((d) => d.category === 'PYQ') ?? pyq[0];
      if (prefer) setDocId(prefer.id);
    });
  }, []);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data } = await supabase.auth.getSession();
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${data.session?.access_token}`,
        },
        body: JSON.stringify({ kind: 'pyq', documentIds: [docId] }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error);
      setSummary(payload.summary);
      setTopics(payload.topics ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <div className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-3xl font-bold">Previous-year paper analysis</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Upload a PYQ PDF, then see which topics repeat.
        </p>
        <div className="mt-6 flex gap-2">
          <select
            className="flex-1 rounded-md border bg-background px-3 py-2 text-sm"
            value={docId}
            onChange={(e) => setDocId(e.target.value)}
          >
            {docs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.filename} {d.category === 'PYQ' ? '(PYQ)' : ''}
              </option>
            ))}
          </select>
          <Button onClick={run} disabled={busy || !docId}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Analyze'}
          </Button>
        </div>
        {error && <p className="mt-4 text-sm text-destructive">{error}</p>}
        {summary && <p className="mt-6 text-sm leading-relaxed">{summary}</p>}
        <div className="mt-6 space-y-3">
          {topics.map((t) => (
            <Card key={t.topic}>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <p className="font-semibold">{t.topic}</p>
                  <p className="text-xs text-primary">{t.frequency}% repeat signal</p>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{t.notes}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
      <Footer />
    </div>
  );
}
