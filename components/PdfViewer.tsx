'use client';

import { useState } from 'react';
import { ChevronLeft, ChevronRight, FileText, ZoomIn, ZoomOut } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import type { Citation as CitationType } from '@/lib/types';

interface PdfViewerProps {
  citation: CitationType | null;
  onClose: () => void;
}

export function PdfViewer({ citation, onClose }: PdfViewerProps) {
  const [zoom, setZoom] = useState(100);

  if (!citation) return null;

  const pageNum = citation.pageNumber;

  return (
    <Dialog open={!!citation} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-hidden p-0">
        <DialogTitle className="sr-only">{citation.documentName}</DialogTitle>
        <DialogDescription className="sr-only">
          Viewing page {pageNum} of {citation.documentName}
        </DialogDescription>

        {/* Toolbar */}
        <div className="flex items-center justify-between border-b border-border bg-muted/30 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary/10">
              <FileText className="h-4 w-4 text-primary" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{citation.documentName}</p>
              <p className="text-xs text-muted-foreground">
                Page {pageNum} • Evidence snippet
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              size="icon"
              variant="outline"
              className="h-8 w-8"
              onClick={() => setZoom((z) => Math.max(50, z - 10))}
              disabled={zoom <= 50}
            >
              <ZoomOut className="h-4 w-4" />
            </Button>
            <span className="text-xs font-medium tabular-nums w-10 text-center">
              {zoom}%
            </span>
            <Button
              size="icon"
              variant="outline"
              className="h-8 w-8"
              onClick={() => setZoom((z) => Math.min(200, z + 10))}
              disabled={zoom >= 200}
            >
              <ZoomIn className="h-4 w-4" />
            </Button>
            <div className="mx-1 h-5 w-px bg-border" />
            <Button size="icon" variant="outline" className="h-8 w-8" disabled>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Badge variant="secondary" className="tabular-nums">
              {pageNum}
            </Badge>
            <Button size="icon" variant="outline" className="h-8 w-8" disabled>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* PDF mock viewer */}
        <div className="flex-1 overflow-auto bg-muted/20 p-8" style={{ maxHeight: 'calc(90vh - 120px)' }}>
          <div
            className="mx-auto rounded-lg border border-border bg-white p-8 shadow-lg transition-all"
            style={{
              maxWidth: `${zoom * 6}px`,
            }}
          >
            {/* Fake page content */}
            <div className="mb-4 border-b border-gray-200 pb-2">
              <p className="text-[10px] font-medium text-gray-400">
                {citation.documentName} — Page {pageNum}
              </p>
            </div>

            <div className="space-y-3">
              <div className="h-4 w-3/4 rounded bg-gray-200" />
              <div className="h-4 w-full rounded bg-gray-200" />
              <div className="h-4 w-5/6 rounded bg-gray-200" />

              {/* Highlighted evidence snippet */}
              <div className="my-4 rounded-md border-l-4 border-primary bg-primary/5 p-4">
                <p className="mb-2 text-xs font-semibold text-primary">
                  Retrieved Evidence (Chunk {citation.chunkId})
                </p>
                <p className="text-sm leading-relaxed text-gray-700">
                  {citation.snippet}
                </p>
              </div>

              <div className="h-4 w-2/3 rounded bg-gray-200" />
              <div className="h-4 w-full rounded bg-gray-200" />
              <div className="h-4 w-4/5 rounded bg-gray-200" />
              <div className="h-4 w-3/4 rounded bg-gray-200" />
              <div className="h-4 w-5/6 rounded bg-gray-200" />

              <div className="my-2 h-32 rounded border border-gray-200 bg-gray-50">
                <div className="p-3">
                  <div className="mb-2 h-3 w-1/4 rounded bg-gray-200" />
                  <div className="space-y-1.5">
                    <div className="flex gap-2">
                      <div className="h-3 w-12 rounded bg-gray-200" />
                      <div className="h-3 flex-1 rounded bg-gray-200" />
                    </div>
                    <div className="flex gap-2">
                      <div className="h-3 w-12 rounded bg-gray-200" />
                      <div className="h-3 flex-1 rounded bg-gray-200" />
                    </div>
                    <div className="flex gap-2">
                      <div className="h-3 w-12 rounded bg-gray-200" />
                      <div className="h-3 flex-1 rounded bg-gray-200" />
                    </div>
                  </div>
                </div>
              </div>

              <div className="h-4 w-full rounded bg-gray-200" />
              <div className="h-4 w-2/3 rounded bg-gray-200" />
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
