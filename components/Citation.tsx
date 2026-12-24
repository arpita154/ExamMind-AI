'use client';

import { FileText, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Citation as CitationType } from '@/lib/types';

interface CitationProps {
  citation: CitationType;
  index: number;
  onClick: (citation: CitationType) => void;
}

export function Citation({ citation, index, onClick }: CitationProps) {
  return (
    <button
      type="button"
      onClick={() => onClick(citation)}
      aria-label={`Open page ${citation.pageNumber} of ${citation.documentName}`}
      title={`${citation.documentName} · page ${citation.pageNumber}`}
      className="group inline-flex items-center gap-1.5 rounded-md border border-primary/20 bg-primary/5 px-2 py-0.5 text-xs font-semibold text-primary transition-all hover:border-primary/45 hover:bg-primary/10 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
    >
      <FileText className="h-3 w-3" />
      <span>Page {citation.pageNumber}</span>
      <span className="sr-only">, source {index + 1}</span>
      <ChevronRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
    </button>
  );
}

export function CitationInline({
  citation,
  onClick,
}: {
  citation: CitationType;
  onClick: (citation: CitationType) => void;
}) {
  return (
    <sup className="ml-0.5">
      <button
        type="button"
        onClick={() => onClick(citation)}
        aria-label={`Open page ${citation.pageNumber}`}
        className={cn(
          'inline-flex items-center justify-center rounded bg-primary/15 px-1 text-[10px] font-bold text-primary transition-colors hover:bg-primary hover:text-primary-foreground',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1'
        )}
      >
        {citation.pageNumber}
      </button>
    </sup>
  );
}
