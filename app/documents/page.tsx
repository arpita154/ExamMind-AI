'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import {
  FileText,
  Trash2,
  MessageSquare,
  Search,
  Loader2,
  Inbox,
  FileQuestion,
  Layers,
  ClipboardCheck,
  BookOpen,
  AlertTriangle,
  CheckCircle2,
  Layers3,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { PdfUploader } from '@/components/PdfUploader';
import { StatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { formatFileSize, formatRelativeTime } from '@/lib/format';
import { getDocuments, deleteDocument } from '@/lib/api';
import type { PdfDocument, DocumentCategory } from '@/lib/types';

const categoryConfig: Record<DocumentCategory, { label: string; color: string }> = {
  TEXTBOOK: { label: 'Textbook', color: 'bg-primary/10 text-primary border-primary/20' },
  NOTES: { label: 'Notes', color: 'bg-chart-2/10 text-chart-2 border-chart-2/20' },
  PYQ: { label: 'PYQ', color: 'bg-warning/10 text-warning border-warning/20' },
  REFERENCE: { label: 'Reference', color: 'bg-chart-4/10 text-chart-4 border-chart-4/20' },
  OTHER: { label: 'Other', color: 'bg-muted text-muted-foreground border-border' },
};

export default function DocumentsPage() {
  const [documents, setDocuments] = useState<PdfDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<PdfDocument | null>(null);

  const loadDocuments = useCallback(async () => {
    const docs = await getDocuments();
    setDocuments(docs);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  const handleUploadComplete = () => {
    // Extraction already finished by the time uploadDocument resolves; refresh the real list.
    loadDocuments();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    await deleteDocument(deleteTarget.id);
    setDocuments((prev) => prev.filter((d) => d.id !== deleteTarget.id));
    setDeleteTarget(null);
  };

  const filtered = documents.filter((d) =>
    d.filename.toLowerCase().includes(search.toLowerCase())
  );

  const completedCount = documents.filter((d) => d.status === 'COMPLETED').length;
  const totalPages = documents.reduce((sum, d) => sum + (d.pageCount || 0), 0);

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-8">
          <h1 className="text-3xl font-bold tracking-tight">Study Material</h1>
          <p className="mt-2 text-muted-foreground">
            Upload textbooks, notes, and previous year questions. The PDF is read in your browser, then searchable by page.
          </p>
          <p className="mt-3 rounded-lg border border-warning/30 bg-warning/5 px-3 py-2 text-xs text-muted-foreground">
            Do not upload personal documents (IDs, bank statements, private letters). On the free Gemini tier, Google may use prompts and responses to improve its products. Max 2 GB per file (the first 500 pages are indexed).
          </p>
        </div>

        {!loading && documents.length > 0 && (
          <div className="mb-8 grid grid-cols-3 gap-3">
            <Card className="border-border/60">
              <CardContent className="flex items-center gap-3 p-4">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10">
                  <FileText className="h-4 w-4 text-primary" />
                </div>
                <div>
                  <p className="text-lg font-semibold leading-none">{documents.length}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {documents.length === 1 ? 'file' : 'files'}
                  </p>
                </div>
              </CardContent>
            </Card>
            <Card className="border-border/60">
              <CardContent className="flex items-center gap-3 p-4">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-success/10">
                  <CheckCircle2 className="h-4 w-4 text-success" />
                </div>
                <div>
                  <p className="text-lg font-semibold leading-none">{completedCount}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">ready</p>
                </div>
              </CardContent>
            </Card>
            <Card className="border-border/60">
              <CardContent className="flex items-center gap-3 p-4">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-chart-2/10">
                  <Layers3 className="h-4 w-4 text-chart-2" />
                </div>
                <div>
                  <p className="text-lg font-semibold leading-none">{totalPages}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">pages</p>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        <div className="grid gap-8 lg:grid-cols-3">
          {/* Left: Upload + Processing */}
          <div className="lg:col-span-1">
            <div className="space-y-4">
              <PdfUploader onUploadComplete={handleUploadComplete} />

              {/* Quick actions */}
              {completedCount > 0 && (
                <div className="space-y-2 pt-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Quick Actions
                  </p>
                  <div className="grid gap-2">
                    <Link href="/chat">
                      <Button variant="outline" className="w-full justify-start gap-2">
                        <MessageSquare className="h-4 w-4 text-primary" />
                        Ask AI
                      </Button>
                    </Link>
                    <Link href="/mcq">
                      <Button variant="outline" className="w-full justify-start gap-2">
                        <FileQuestion className="h-4 w-4 text-primary" />
                        Generate MCQs
                      </Button>
                    </Link>
                    <Link href="/learn">
                      <Button variant="outline" className="w-full justify-start gap-2">
                        <BookOpen className="h-4 w-4 text-primary" />
                        Learn topic-wise (2 / 4 / 8 marks)
                      </Button>
                    </Link>
                    <Link href="/flashcards">
                      <Button variant="outline" className="w-full justify-start gap-2">
                        <Layers className="h-4 w-4 text-primary" />
                        Create Flashcards
                      </Button>
                    </Link>
                    <Link href="/mock-test">
                      <Button variant="outline" className="w-full justify-start gap-2">
                        <ClipboardCheck className="h-4 w-4 text-primary" />
                        Take Mock Test
                      </Button>
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right: Document List */}
          <div className="lg:col-span-2">
            <div className="mb-4 flex items-center gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Search study material..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-10"
                />
              </div>
              <span className="whitespace-nowrap text-sm text-muted-foreground">
                {filtered.length} {filtered.length === 1 ? 'file' : 'files'}
              </span>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-20">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
              </div>
            ) : filtered.length === 0 ? (
              <Card className="border-dashed">
                <CardContent className="flex flex-col items-center justify-center py-16 text-center">
                  <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-xl bg-muted">
                    <Inbox className="h-7 w-7 text-muted-foreground" />
                  </div>
                  <p className="text-sm font-semibold">No study material yet</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Upload a PDF to get started
                  </p>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-3">
                {filtered.map((doc, i) => {
                  const cat = categoryConfig[doc.category] ?? categoryConfig.OTHER;
                  return (
                    <Card
                      key={doc.id}
                      className="group animate-slide-up border-border/60 transition-all duration-300 hover:shadow-md hover:border-primary/30"
                      style={{ animationDelay: `${i * 50}ms` }}
                    >
                      <CardContent className="flex items-center gap-4 p-4">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary/15 to-primary/5">
                          <FileText className="h-6 w-6 text-primary" strokeWidth={2} />
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">{doc.filename}</p>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                            <span>{doc.pageCount > 0 ? `${doc.pageCount} pages` : '—'}</span>
                            <span className="text-border">•</span>
                            <span>{formatFileSize(doc.fileSize)}</span>
                            <span className="text-border">•</span>
                            <span>{formatRelativeTime(doc.createdAt)}</span>
                            {doc.subject && doc.subject !== 'General' && (
                              <>
                                <span className="text-border">•</span>
                                <span className="font-medium">{doc.subject}</span>
                              </>
                            )}
                          </div>

                          {doc.status === 'FAILED' && doc.errorMessage && (
                            <p className="mt-1.5 flex items-start gap-1.5 text-[11px] text-warning">
                              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                              <span className="truncate">{doc.errorMessage}</span>
                            </p>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <Badge variant="outline" className={`hidden text-xs sm:inline-flex ${cat.color}`}>
                            {cat.label}
                          </Badge>
                          <StatusBadge status={doc.status} />

                          {doc.status === 'COMPLETED' && (
                            <>
                              <Link href={`/learn?doc=${doc.id}`}>
                                <Button size="sm" variant="outline" className="gap-1.5">
                                  <BookOpen className="h-3.5 w-3.5" />
                                  <span className="hidden sm:inline">Learn</span>
                                </Button>
                              </Link>
                              <Link href={`/chat?doc=${doc.id}`}>
                                <Button size="sm" variant="default" className="gap-1.5">
                                  <MessageSquare className="h-3.5 w-3.5" />
                                  <span className="hidden sm:inline">Ask</span>
                                </Button>
                              </Link>
                            </>
                          )}

                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`Delete ${doc.filename}`}
                            className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                            onClick={() => setDeleteTarget(doc)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete study material?</DialogTitle>
            <DialogDescription>
              This will permanently remove{' '}
              <span className="font-semibold text-foreground">{deleteTarget?.filename}</span>{' '}
              and all its indexed data. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDelete} className="gap-2">
              <Trash2 className="h-4 w-4" />
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="mt-16">
        <Footer />
      </div>
    </div>
  );
}
