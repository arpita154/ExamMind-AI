'use client';

import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { cn } from '@/lib/utils';
import { MermaidDiagram } from '@/components/MermaidDiagram';

type Segment = { kind: 'markdown' | 'mermaid'; value: string };

/**
 * Split fenced ```mermaid blocks out of the answer so they can be drawn as
 * SVG while the rest is rendered as normal markdown.
 */
function splitDiagrams(content: string): Segment[] {
  const segments: Segment[] = [];
  const pattern = /```mermaid[^\n]*\n([\s\S]*?)```/gi;
  let last = 0;
  let match: RegExpExecArray | null = pattern.exec(content);

  while (match) {
    if (match.index > last) {
      segments.push({ kind: 'markdown', value: content.slice(last, match.index) });
    }
    segments.push({ kind: 'mermaid', value: match[1].trim() });
    last = match.index + match[0].length;
    match = pattern.exec(content);
  }

  if (last < content.length) {
    segments.push({ kind: 'markdown', value: content.slice(last) });
  }

  return segments.length > 0 ? segments : [{ kind: 'markdown', value: content }];
}

export function MarkdownAnswer({ content }: { content: string }) {
  const segments = splitDiagrams(content);

  return (
    <div className="space-y-2">
      {segments.map((segment, index) =>
        segment.kind === 'mermaid' ? (
          <MermaidDiagram key={index} chart={segment.value} />
        ) : (
          <ReactMarkdown
            key={index}
            remarkPlugins={[remarkGfm]}
            components={{
              h1: ({ children }) => <h3 className="mt-2 text-sm font-bold">{children}</h3>,
              h2: ({ children }) => <h3 className="mt-2 text-sm font-bold">{children}</h3>,
              h3: ({ children }) => <h4 className="mt-2 text-sm font-semibold">{children}</h4>,
              p: ({ children }) => <p className="my-1.5 leading-relaxed">{children}</p>,
              ul: ({ children }) => (
                <ul className="my-1.5 list-disc space-y-1 pl-5">{children}</ul>
              ),
              ol: ({ children }) => (
                <ol className="my-1.5 list-decimal space-y-1 pl-5">{children}</ol>
              ),
              li: ({ children }) => <li className="leading-relaxed">{children}</li>,
              strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
              blockquote: ({ children }) => (
                <blockquote className="my-2 border-l-2 border-primary/40 pl-3 text-muted-foreground">
                  {children}
                </blockquote>
              ),
              table: ({ children }) => (
                <div className="my-2 overflow-x-auto">
                  <table className="w-full border-collapse text-xs">{children}</table>
                </div>
              ),
              th: ({ children }) => (
                <th className="border border-border bg-muted/60 px-2 py-1 text-left font-semibold">
                  {children}
                </th>
              ),
              td: ({ children }) => (
                <td className="border border-border px-2 py-1 align-top">{children}</td>
              ),
              a: ({ href, children }) => (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary underline"
                >
                  {children}
                </a>
              ),
              code: ({ className, children }) => (
                <code
                  className={cn(
                    'rounded bg-muted px-1 py-0.5 font-mono text-[11px]',
                    className
                  )}
                >
                  {children}
                </code>
              ),
              pre: ({ children }) => (
                <pre className="my-2 overflow-x-auto rounded-lg bg-muted p-3 text-xs">
                  {children}
                </pre>
              ),
            }}
          >
            {segment.value}
          </ReactMarkdown>
        )
      )}
    </div>
  );
}
