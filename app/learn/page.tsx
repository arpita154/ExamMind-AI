'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  BookOpen,
  Brain,
  Download,
  FileText,
  Layers,
  Link2,
  Loader2,
  Printer,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { useAuth } from '@/components/AuthProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { MarkdownAnswer } from '@/components/MarkdownAnswer';
import { cn } from '@/lib/utils';
import { getDocuments } from '@/lib/api';
import {
  analyzeDocumentTopics,
  streamGenerateTopicQuestion,
  type LearnQA,
  type LearnTopic,
} from '@/lib/ai-client';
import { useAiPreferences } from '@/lib/ai-preferences';
import { speakWithPrefs } from '@/lib/voice';
import type { PdfDocument } from '@/lib/types';

type Marks = 2 | 4 | 8;
const MARKS_OPTIONS: { marks: Marks; label: string; hint: string }[] = [
  { marks: 2, label: '2 marks', hint: 'Short answer' },
  { marks: 4, label: '4 marks', hint: 'Points + example' },
  { marks: 8, label: '8 marks', hint: 'Full answer + flowchart' },
];

type QaByTopic = Partial<Record<string, Partial<Record<Marks, LearnQA>>>>;

interface LearnSession {
  topics: LearnTopic[];
  qa: QaByTopic;
}

const LOCAL_PREFIX = 'exammind.learn.v1:';

function readSessions(userId: string): Record<string, LearnSession> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(`${LOCAL_PREFIX}${userId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, LearnSession>;
  } catch {
    return {};
  }
}

function writeSessions(userId: string, sessions: Record<string, LearnSession>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${LOCAL_PREFIX}${userId}`, JSON.stringify(sessions));
  } catch {
    // Storage full or blocked; the generated content stays on screen.
  }
}

function plainTextForSpeech(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_~|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export default function LearnPage() {
  const { user, loading: authLoading } = useAuth();
  const { prefs } = useAiPreferences(user?.id);
  const router = useRouter();

  const [docs, setDocs] = useState<PdfDocument[]>([]);
  const [docsLoading, setDocsLoading] = useState(true);
  const [docId, setDocId] = useState('');
  const [topics, setTopics] = useState<LearnTopic[]>([]);
  const [qaByTopic, setQaByTopic] = useState<QaByTopic>({});
  const [selectedTopic, setSelectedTopic] = useState<string | null>(null);
  const [marksTab, setMarksTab] = useState<Marks>(8);
  const [analysing, setAnalysing] = useState(false);
  const [generating, setGenerating] = useState<Marks | null>(null);
  const [generatingAll, setGeneratingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sharedSet, setSharedSet] = useState<{
    title: string;
    topics: { title: string; summary: string; qa: Partial<Record<Marks, LearnQA>> }[];
  } | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  // A shared study set arrives as #s=<base64url JSON> in the link.
  useEffect(() => {
    const hash = window.location.hash;
    if (!hash.startsWith('#s=')) return;
    try {
      const b64 = hash.slice(3).replace(/-/g, '+').replace(/_/g, '/');
      const json = decodeURIComponent(escape(atob(b64)));
      const parsed = JSON.parse(json) as {
        title?: string;
        topics?: { title: string; summary: string; qa: Partial<Record<Marks, LearnQA>> }[];
      };
      if (parsed.topics?.length) {
        setSharedSet({ title: parsed.title || 'Shared study set', topics: parsed.topics });
      }
    } catch {
      // Malformed share link: ignore and show the normal page.
    }
  }, []);

  useEffect(() => {
    if (!authLoading && !user) router.push('/signin');
  }, [authLoading, user, router]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    getDocuments()
      .then((list) => {
        if (cancelled) return;
        const done = list.filter((d) => d.status === 'COMPLETED');
        setDocs(done);
        const wanted = new URLSearchParams(window.location.search).get('doc');
        if (wanted && done.some((d) => d.id === wanted)) {
          setDocId(wanted);
        } else if (done[0]) {
          setDocId(done[0].id);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setDocsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  // Restore this document's saved analysis + questions, if any.
  useEffect(() => {
    if (!user || !docId) return;
    const session = readSessions(user.id)[docId];
    setTopics(session?.topics ?? []);
    setQaByTopic(session?.qa ?? {});
    setSelectedTopic(session?.topics?.[0]?.title ?? null);
    setError(null);
  }, [user, docId]);

  const persist = useCallback(
    (nextTopics: LearnTopic[], nextQa: QaByTopic) => {
      if (!user || !docId) return;
      const sessions = readSessions(user.id);
      sessions[docId] = { topics: nextTopics, qa: nextQa };
      writeSessions(user.id, sessions);
    },
    [user, docId]
  );

  const activeDoc = useMemo(() => docs.find((d) => d.id === docId) ?? null, [docs, docId]);
  const selectedQa = selectedTopic ? (qaByTopic[selectedTopic]?.[marksTab] ?? null) : null;

  const handleAnalyse = async () => {
    if (!docId || analysing) return;
    setAnalysing(true);
    setError(null);
    try {
      const result = await analyzeDocumentTopics([docId]);
      setTopics(result.topics);
      setSelectedTopic((current) =>
        current && result.topics.some((t) => t.title === current)
          ? current
          : result.topics[0]?.title ?? null
      );
      persist(result.topics, qaByTopic);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not analyse this document.');
    } finally {
      setAnalysing(false);
    }
  };

  // Streams one Q&A into state: question appears first, then answer tokens.
  const streamInto = useCallback(
    async (topic: string, marks: Marks, base: QaByTopic): Promise<QaByTopic> => {
      let accumulated: QaByTopic = base;
      let questionText = '';
      let answerText = '';
      const put = (qa: LearnQA) => {
        accumulated = {
          ...accumulated,
          [topic]: { ...(accumulated[topic] ?? {}), [marks]: qa },
        };
        setQaByTopic(accumulated);
      };
      const finalQa = await streamGenerateTopicQuestion(
        [docId],
        topic,
        marks,
        {
          style: prefs.style,
          language: prefs.responseLanguage,
          tutorName: prefs.tutorName,
        },
        {
          onQuestion: (question) => {
            questionText = question;
            put({ topic, marks, question, answer: '', citations: [] });
          },
          onToken: (delta) => {
            answerText += delta;
            if (questionText) {
              put({ topic, marks, question: questionText, answer: answerText, citations: [] });
            }
          },
        }
      );
      put(finalQa);
      persist(topics, accumulated);
      return accumulated;
    },
    [docId, persist, prefs.style, prefs.responseLanguage, prefs.tutorName, topics]
  );

  const handleGenerate = useCallback(
    async (marks: Marks, topicOverride?: string) => {
      const topic = topicOverride ?? selectedTopic;
      if (!docId || !topic) return;
      setGenerating(marks);
      setError(null);
      try {
        await streamInto(topic, marks, qaByTopic);
        setMarksTab(marks);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not generate the question and answer.');
      } finally {
        setGenerating(null);
      }
    },
    [docId, selectedTopic, qaByTopic, streamInto]
  );

  const handleGenerateAll = async () => {
    if (!selectedTopic || generatingAll) return;
    setGeneratingAll(true);
    setError(null);
    try {
      let accumulated: QaByTopic = qaByTopic;
      for (const { marks } of MARKS_OPTIONS) {
        if (accumulated[selectedTopic]?.[marks]) continue;
        setMarksTab(marks);
        accumulated = await streamInto(selectedTopic, marks, accumulated);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate all answers.');
    } finally {
      setGeneratingAll(false);
    }
  };

  const generatedEntries = topics.flatMap((topic) =>
    ([2, 4, 8] as Marks[])
      .map((marks) => ({ topic, marks, qa: qaByTopic[topic.title]?.[marks] }))
      .filter((e) => e.qa)
  );

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const escapeHtml = (text: string) =>
    text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const exportPdf = () => {
    setExportNotice(null);
    if (generatedEntries.length === 0) return;
    const win = window.open('', '_blank');
    if (!win) {
      setExportNotice('Popup blocked — allow popups for this site to export the PDF.');
      return;
    }
    const sections = generatedEntries
      .map(({ topic, marks, qa }) => {
        if (!qa) return '';
        return `<h2>${escapeHtml(topic.title)} — ${marks} marks</h2>
<p><strong>Q.</strong> ${escapeHtml(qa.question)}</p>
<pre>${escapeHtml(qa.answer)}</pre>`;
      })
      .join('\n');
    win.document.write(`<!doctype html><html><head><meta charset="utf-8">
<title>ExamMind Learn — ${escapeHtml(activeDoc?.filename ?? 'Study set')}</title>
<style>body{font-family:Arial,sans-serif;margin:32px;color:#111827}h1{font-size:22px}h2{font-size:16px;margin-top:28px;border-bottom:1px solid #e5e7eb;padding-bottom:6px}pre{white-space:pre-wrap;font-family:Arial,sans-serif;font-size:13px;line-height:1.55}</style>
</head><body><h1>ExamMind Learn — ${escapeHtml(activeDoc?.filename ?? 'Study set')}</h1>${sections}</body></html>`);
    win.document.close();
    win.focus();
    win.print();
  };

  const exportAnki = () => {
    if (generatedEntries.length === 0) return;
    const field = (text: string) =>
      text.replace(/\t/g, ' ').replace(/\r/g, '').replace(/\n/g, '<br>');
    const lines = generatedEntries.map(({ topic, marks, qa }) => {
      if (!qa) return '';
      const front = field(`[${topic.title} · ${marks} marks] ${qa.question}`);
      const back = field(qa.answer);
      return `${front}\t${back}`;
    });
    downloadBlob(
      new Blob([lines.join('\n')], { type: 'text/tab-separated-values;charset=utf-8' }),
      'exammind-flashcards-anki.tsv'
    );
    setExportNotice('Anki file downloaded — in Anki choose File → Import and select it (tab-separated).');
  };

  const copyShareLink = async () => {
    setExportNotice(null);
    const payload = {
      title: activeDoc?.filename ?? 'Study set',
      topics: topics
        .map((topic) => ({
          title: topic.title,
          summary: topic.summary,
          qa: qaByTopic[topic.title] ?? {},
        }))
        .filter((t) => Object.keys(t.qa as Record<string, unknown>).length > 0),
    };
    if (payload.topics.length === 0) {
      setExportNotice('Generate at least one answer first, then share the set.');
      return;
    }
    const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(payload))))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    const link = `${window.location.origin}/learn#s=${encoded}`;
    if (link.length > 6000) {
      setExportNotice('This set is too large for a share link — export the PDF or Anki file instead.');
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      setExportNotice('Share link copied — anyone opening it sees this study set (read-only).');
    } catch {
      setExportNotice(link);
    }
  };

  const speakAnswer = (qa: LearnQA) => {
    speakWithPrefs(plainTextForSpeech(qa.answer).slice(0, 4000), {
      language: prefs.responseLanguage,
      voiceGender: prefs.voiceGender,
      rate: prefs.voiceRate,
      pitch: prefs.voicePitch,
    });
  };

  if (authLoading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-8">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-3xl font-bold tracking-tight">Learn from your PDF</h1>
            <Badge variant="outline" className="gap-1 border-primary/30 bg-primary/5 text-primary">
              <Brain className="h-3 w-3" />
              Topic-wise questions & answers
            </Badge>
          </div>
          <p className="mt-2 max-w-3xl text-muted-foreground">
            Pick an uploaded PDF and the AI will analyse it, pull out the topics inside, and then
            prepare exam questions with model answers for every marks band — 2 marks short answers,
            4 marks point-wise answers, and 8 marks full answers with a flowchart and diagram.
          </p>
        </div>

        <Card className="mb-6">
          <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label htmlFor="learn-doc" className="mb-1.5 block text-xs font-semibold">
                Study document
              </label>
              <select
                id="learn-doc"
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                value={docId}
                onChange={(e) => setDocId(e.target.value)}
                disabled={docsLoading}
              >
                {docsLoading ? (
                  <option>Loading your documents…</option>
                ) : docs.length === 0 ? (
                  <option value="">No completed PDF yet</option>
                ) : (
                  docs.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.filename} ({d.pageCount} pages)
                    </option>
                  ))
                )}
              </select>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void handleAnalyse()} disabled={!docId || analysing} className="gap-2">
                {analysing ? <Loader2 className="h-4 w-4 animate-spin" /> : <BookOpen className="h-4 w-4" />}
                {analysing ? 'Analysing PDF…' : topics.length > 0 ? 'Re-analyse PDF' : 'Analyse PDF'}
              </Button>
              <Button variant="outline" disabled={generatedEntries.length === 0} onClick={exportPdf} className="gap-2">
                <Printer className="h-4 w-4" /> PDF
              </Button>
              <Button variant="outline" disabled={generatedEntries.length === 0} onClick={exportAnki} className="gap-2">
                <Layers className="h-4 w-4" /> Anki
              </Button>
              <Button variant="outline" disabled={generatedEntries.length === 0} onClick={() => void copyShareLink()} className="gap-2">
                <Link2 className="h-4 w-4" /> Share set
              </Button>
            </div>
          </CardContent>
        </Card>

        {exportNotice && (
          <div className="mb-4 break-words rounded-lg border border-success/30 bg-success/10 px-4 py-3 text-sm text-success">
            {exportNotice}
          </div>
        )}

        {sharedSet && (
          <Card className="mb-6 border-primary/30 bg-primary/5">
            <CardContent className="space-y-4 p-5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold">Shared study set: {sharedSet.title}</h2>
                <Badge variant="outline" className="text-[10px]">Read-only</Badge>
                <Button variant="outline" size="sm" className="ml-auto" onClick={() => setSharedSet(null)}>
                  Close
                </Button>
              </div>
              {sharedSet.topics.map((topic) => (
                <div key={topic.title} className="rounded-lg border border-border bg-background p-4">
                  <p className="font-semibold">{topic.title}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{topic.summary}</p>
                  {([2, 4, 8] as Marks[]).map((marks) => {
                    const qa = topic.qa[marks];
                    if (!qa) return null;
                    return (
                      <div key={marks} className="mt-3">
                        <Badge variant="secondary" className="mb-1 text-[10px]">{marks} marks</Badge>
                        <p className="text-sm font-medium">Q. {qa.question}</p>
                        <div className="mt-1">
                          <MarkdownAnswer content={qa.answer} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {error && (
          <Card className="mb-6 border-destructive/30 bg-destructive/5">
            <CardContent className="flex items-start gap-3 p-4">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <p className="text-sm text-destructive">{error}</p>
            </CardContent>
          </Card>
        )}

        {docs.length === 0 && !docsLoading ? (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center py-16 text-center">
              <FileText className="mb-3 h-8 w-8 text-muted-foreground" />
              <p className="text-sm font-semibold">Upload a PDF first</p>
              <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                Go to Materials, upload your notes or textbook, and come back here to learn it
                topic by topic.
              </p>
              <Button variant="outline" size="sm" className="mt-4" onClick={() => router.push('/documents')}>
                Go to Materials
              </Button>
            </CardContent>
          </Card>
        ) : topics.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center py-16 text-center">
              <Sparkles className="mb-3 h-8 w-8 text-muted-foreground" />
              <p className="text-sm font-semibold">
                {analysing ? 'Reading your PDF and finding topics…' : 'Analyse a PDF to see its topics'}
              </p>
              <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                The AI reads the document and lists the topics in order, with the pages where each
                topic appears.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
            <aside className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Topics in {activeDoc?.filename ?? 'this document'}
              </p>
              {topics.map((topic, index) => {
                const generated = qaByTopic[topic.title];
                const doneCount = MARKS_OPTIONS.filter(({ marks }) => generated?.[marks]).length;
                return (
                  <button
                    key={topic.title}
                    type="button"
                    onClick={() => setSelectedTopic(topic.title)}
                    className={cn(
                      'w-full rounded-xl border p-4 text-left transition-colors',
                      selectedTopic === topic.title
                        ? 'border-primary bg-primary/5'
                        : 'border-border bg-card hover:border-primary/40'
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold">
                        {index + 1}. {topic.title}
                      </p>
                      <Badge variant={topic.importance === 'high' ? 'default' : 'secondary'} className="shrink-0 text-[10px]">
                        {topic.importance === 'high' ? 'Core topic' : 'Topic'}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{topic.summary}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {topic.pageNumbers.map((p) => (
                        <Badge key={p} variant="outline" className="text-[10px]">
                          p.{p}
                        </Badge>
                      ))}
                      {doneCount > 0 && (
                        <Badge variant="outline" className="text-[10px] text-success border-success/30">
                          {doneCount}/3 answers ready
                        </Badge>
                      )}
                    </div>
                  </button>
                );
              })}
            </aside>

            <section className="min-w-0">
              <Card>
                <CardContent className="p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-lg font-semibold">{selectedTopic ?? 'Select a topic'}</h2>
                    <div className="flex flex-wrap gap-1.5">
                      {MARKS_OPTIONS.map(({ marks, label }) => (
                        <Button
                          key={marks}
                          size="sm"
                          variant={marksTab === marks ? 'default' : 'outline'}
                          onClick={() => setMarksTab(marks)}
                        >
                          {label}
                        </Button>
                      ))}
                    </div>
                  </div>

                  {selectedTopic && (
                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      <Button
                        onClick={() => void handleGenerate(marksTab)}
                        disabled={generating !== null || generatingAll}
                        className="gap-2"
                      >
                        {generating === marksTab ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Sparkles className="h-4 w-4" />
                        )}
                        {selectedQa ? `Regenerate ${marksTab}-mark answer` : `Generate ${marksTab}-mark question & answer`}
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => void handleGenerateAll()}
                        disabled={generating !== null || generatingAll}
                        className="gap-2"
                      >
                        {generatingAll ? <Loader2 className="h-4 w-4 animate-spin" /> : <BookOpen className="h-4 w-4" />}
                        Generate all (2, 4 & 8 marks)
                      </Button>
                      {selectedQa && (
                        <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => speakAnswer(selectedQa)}>
                          <Volume2 className="h-4 w-4" />
                          Listen
                        </Button>
                      )}
                    </div>
                  )}

                  <div className="mt-5">
                    {generating !== null ? (
                      <p className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Preparing your {generating}-mark question and model answer
                        {generating >= 4 ? ' with flowchart…' : '…'}
                      </p>
                    ) : selectedQa ? (
                      <div>
                        <p className="rounded-lg bg-muted/60 px-4 py-3 text-sm font-semibold">
                          Q. {selectedQa.question}
                        </p>
                        <div className="mt-4">
                          <MarkdownAnswer content={selectedQa.answer} />
                        </div>
                        {selectedQa.citations.length > 0 && (
                          <div className="mt-4 flex flex-wrap gap-1.5">
                            {Array.from(
                              new Map(
                                selectedQa.citations.map((c) => [
                                  `${c.documentId}:${c.pageNumber}`,
                                  c,
                                ])
                              ).values()
                            ).map((c) => (
                              <Badge key={`${c.documentId}:${c.pageNumber}`} variant="outline" className="text-[10px]">
                                {c.documentName} p.{c.pageNumber}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        Choose 2, 4 or 8 marks above and generate the question with its model
                        answer for this topic. 4-mark answers include a small flowchart and 8-mark
                        answers include a full flowchart diagram.
                      </p>
                    )}
                  </div>
                </CardContent>
              </Card>
            </section>
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
