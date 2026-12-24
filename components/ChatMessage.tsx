'use client';

import { useState } from 'react';
import {
  User,
  Sparkles,
  ShieldCheck,
  Info,
  FileText,
  Lightbulb,
  Copy,
  Check,
  RotateCcw,
  AlertCircle,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Citation } from '@/components/Citation';
import { MarkdownAnswer } from '@/components/MarkdownAnswer';
import { stickyNoteClass } from '@/components/StickyNote';
import type { ChatMessage as ChatMessageType, Citation as CitationType } from '@/lib/types';

interface ChatMessageProps {
  message: ChatMessageType;
  onCitationClick: (citation: CitationType) => void;
  /** Re-asks the question for an errored answer. */
  onRetry?: () => void;
}

const lengthLabels: Record<string, string> = {
  short: '2-Mark Answer',
  medium: '4-Mark Answer',
  long: '8-Mark Answer',
};

export function ChatMessage({ message, onCitationClick, onRetry }: ChatMessageProps) {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === 'user';
  const isNotFound = message.status === 'not_found';
  const isError = message.status === 'error';
  const canAct = !isUser && !message.isTyping && !isNotFound && !isError && message.content.trim().length > 0;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be blocked; leave the button ready to try again.
    }
  };

  return (
    <div className={cn('flex gap-3 animate-slide-up', isUser && 'flex-row-reverse')}>
      <div
        aria-hidden="true"
        className={cn(
          'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border-2',
          isUser
            ? 'border-foreground/10 bg-secondary text-secondary-foreground'
            : 'moon-tile border-foreground/20 text-[#f6d77a] shadow-[2px_2px_0_0_hsl(var(--foreground)/0.2)]'
        )}
      >
        {isUser ? <User className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
      </div>

      <div className={cn('max-w-[86%] space-y-2 sm:max-w-[80%]', isUser && 'flex flex-col items-end')}>
        {/* Answer format badge */}
        {!isUser && !message.isTyping && !isNotFound && !isError && message.answerLength && (
          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-medium text-muted-foreground">
            <span className="inline-flex items-center gap-1 rounded-md border border-foreground/10 bg-muted/60 px-1.5 py-0.5">
              <FileText className="h-3 w-3" />
              {lengthLabels[message.answerLength]}
            </span>
            {message.knowledgeMode === 'study' && message.isExternalKnowledge && (
              <span className="rounded-md bg-primary/10 px-1.5 py-0.5 text-primary">Study Mode</span>
            )}
            {message.knowledgeMode === 'strict' && (
              <span className="rounded-md bg-success/10 px-1.5 py-0.5 text-success">Strict PDF</span>
            )}
          </div>
        )}

        <div
          className={cn(
            'rounded-2xl px-4 py-3 text-sm leading-relaxed',
            isUser
              ? cn(
                  stickyNoteClass({ tone: 'yellow', tilt: 'none', lift: false }),
                  'rounded-tr-sm px-4 py-3 pr-7'
                )
              : isNotFound
              ? 'rounded-tl-sm border-2 border-warning/25 bg-warning/10 text-foreground'
              : isError
              ? 'rounded-tl-sm border-2 border-destructive/25 bg-destructive/5 text-foreground'
              : 'page-curl rounded-tl-sm border-2 border-foreground/10 bg-card shadow-[3px_3px_0_0_hsl(var(--foreground)/0.08)]'
          )}
        >
          {message.isTyping ? (
            <div className="flex items-center gap-2 py-0.5" role="status" aria-label="Writing your answer">
              <span className="flex items-center gap-1" aria-hidden="true">
                <span className="typing-dot h-2 w-2 rounded-full bg-primary/70" style={{ animationDelay: '0ms' }} />
                <span className="typing-dot h-2 w-2 rounded-full bg-primary/70" style={{ animationDelay: '200ms' }} />
                <span className="typing-dot h-2 w-2 rounded-full bg-primary/70" style={{ animationDelay: '400ms' }} />
              </span>
              <span className="font-hand text-base leading-none text-muted-foreground">
                reading your notes…
              </span>
            </div>
          ) : isError ? (
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <div>
                <p>{message.content || 'Something went wrong. Please try again.'}</p>
                {onRetry && (
                  <button
                    type="button"
                    onClick={onRetry}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg border-2 border-foreground/15 bg-card px-2.5 py-1.5 text-xs font-semibold transition-colors hover:border-foreground/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Try again
                  </button>
                )}
              </div>
            </div>
          ) : (
            <MarkdownAnswer content={message.content} />
          )}
        </div>

        {/* Answer actions */}
        {(canAct || isError) && (
          <div className={cn('flex flex-wrap items-center gap-1.5', isUser && 'justify-end')}>
            {canAct && (
              <button
                type="button"
                onClick={() => void handleCopy()}
                aria-label={copied ? 'Answer copied' : 'Copy answer'}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {copied ? (
                  <>
                    <Check className="h-3 w-3 text-success" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" /> Copy
                  </>
                )}
              </button>
            )}
          </div>
        )}

        {/* External knowledge marker */}
        {!isUser && !message.isTyping && !isNotFound && !isError && message.isExternalKnowledge && (
          <div className="flex items-center gap-1.5 rounded-lg border border-primary/15 bg-primary/5 px-2.5 py-1.5 text-xs">
            <Lightbulb className="h-3.5 w-3.5 shrink-0 text-primary" />
            <span className="font-medium text-primary">Includes supplementary knowledge (outside your PDF)</span>
          </div>
        )}

        {/* Citations */}
        {!isUser && !message.isTyping && message.citations.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Cited pages
            </span>
            {message.citations.map((citation, i) => (
              <Citation
                key={citation.id}
                citation={citation}
                index={i}
                onClick={onCitationClick}
              />
            ))}
          </div>
        )}

        {/* Verification badge */}
        {!isUser && !message.isTyping && !isNotFound && !isError && (
          <div className="flex items-center gap-1.5 text-xs text-success">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span className="font-medium">Checked against your study material</span>
          </div>
        )}

        {/* Not found badge */}
        {!isUser && !message.isTyping && isNotFound && (
          <div className="flex items-start gap-1.5 text-xs text-warning">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span className="font-medium">
              Not found in your material — answer abstained so it never guesses
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
