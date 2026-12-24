'use client';

import { FileText, Quote, ShieldCheck, X, ExternalLink } from 'lucide-react';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import type { Citation as CitationType } from '@/lib/types';

interface SourcePanelProps {
  citations: CitationType[];
  onClose: () => void;
  onCitationClick: (citation: CitationType) => void;
}

export function SourcePanel({ citations, onClose, onCitationClick }: SourcePanelProps) {
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-2xl border-2 border-foreground/10 bg-card shadow-[3px_3px_0_0_hsl(var(--foreground)/0.08)]">
      <div className="flex items-center justify-between border-b-2 border-foreground/10 bg-muted/30 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-2 border-primary/20 bg-primary/10">
            <Quote className="h-4 w-4 text-primary" />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold leading-tight">Cited pages</h3>
            <p className="text-[10px] text-muted-foreground">Tap a source to open the PDF</p>
          </div>
          <Badge variant="secondary" className="ml-1 text-xs">
            {citations.length}
          </Badge>
        </div>
        <Button
          size="icon"
          variant="ghost"
          className="h-8 w-8 shrink-0"
          onClick={onClose}
          aria-label="Close cited pages"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      <ScrollArea className="flex-1">
        <div className="space-y-3 p-3">
          {citations.map((citation, i) => (
            <button
              type="button"
              key={citation.id}
              onClick={() => onCitationClick(citation)}
              className="group w-full rounded-xl border-2 border-foreground/10 bg-background p-3 text-left transition-all hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-[2px_2px_0_0_hsl(var(--foreground)/0.08)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
            >
              <div className="mb-2 flex items-center gap-2">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary/10 font-mono text-[11px] font-bold text-primary">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold" title={citation.documentName}>
                    {citation.documentName}
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    Page {citation.pageNumber} · {Math.round(citation.relevanceScore * 100)}% match
                  </p>
                </div>
                <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-60 transition-opacity group-hover:opacity-100" />
              </div>
              <p className="line-clamp-4 rounded-lg border border-foreground/10 bg-muted/40 p-2 text-xs leading-relaxed text-muted-foreground">
                &ldquo;{citation.snippet}&rdquo;
              </p>
              <div className="mt-2 flex items-center gap-1.5">
                <ShieldCheck className="h-3 w-3 text-success" />
                <span className="text-[10px] font-medium text-success">Verified evidence from your file</span>
              </div>
            </button>
          ))}
        </div>
      </ScrollArea>
    </div>
  );
}
