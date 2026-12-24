'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { AlertCircle } from 'lucide-react';

/**
 * Quote bracket labels that contain parentheses, which Mermaid otherwise
 * parses as node-shape syntax (e.g. `B[Compiler (javac)]` -> `B["Compiler (javac)"]`).
 * This is a small, safe repair for the most common model formatting slip.
 */
function sanitizeMermaid(raw: string): string {
  // Models sometimes emit literal "\n" escapes instead of real newlines.
  let chart = raw.replace(/\\n/g, '\n').trim();

  // Mermaid needs the diagram declaration on its own line, e.g.
  // "flowchart TD A[Start] --> B[End]" must become two lines.
  chart = chart.replace(
    /^(\s*(?:flowchart|graph)\s+(?:TD|TB|LR|RL|BT)\b)[ \t]+(\S)/i,
    '$1\n$2'
  );
  chart = chart.replace(
    /^(\s*(?:sequenceDiagram|classDiagram|stateDiagram(?:-v2)?|erDiagram|journey|gantt|mindmap))\s+(\S)/i,
    '$1\n$2'
  );

  // Semicolon-separated statements are valid but easier to debug per line.
  chart = chart.replace(/;[ \t]*/g, '\n');

  // Quote bracket labels that contain parentheses, which Mermaid otherwise
  // parses as node-shape syntax (e.g. `B[Compiler (javac)]` -> `B["Compiler (javac)"]`).
  chart = chart.replace(
    /([A-Za-z0-9_]+)\[([^\]"\n]*[()][^\]"\n]*)\]/g,
    (_match, id: string, label: string) => `${id}["${label.replace(/"/g, "'")}"]`
  );

  return chart;
}

/**
 * Renders a Mermaid diagram produced by the AI.
 *
 * Mermaid is loaded lazily so it only costs bundle size when an answer actually
 * contains a diagram. `securityLevel: 'strict'` sanitises labels and blocks
 * click handlers/scripts inside the diagram source.
 */
export function MermaidDiagram({ chart }: { chart: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState(false);
  const reactId = useId();
  const renderId = `examind-mermaid-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const mermaid = (await import('mermaid')).default;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: 'neutral',
          fontFamily: 'inherit',
        });
        const source = sanitizeMermaid(chart);
        // Validate first: a failed render() injects an error SVG into <body>.
        await mermaid.parse(source);
        const { svg } = await mermaid.render(renderId, source);
        if (cancelled || !containerRef.current) return;
        containerRef.current.innerHTML = svg;
        setError(false);
      } catch {
        // Remove any error node Mermaid may have appended to the document.
        document.getElementById(`d${renderId}`)?.remove();
        document.getElementById(renderId)?.remove();
        if (!cancelled) setError(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [chart, renderId]);

  if (error) {
    return (
      <div className="my-3 flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/5 px-3 py-2 text-xs text-warning">
        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        The diagram could not be drawn, but the written explanation above still applies.
      </div>
    );
  }

  return (
    <div className="my-3 overflow-x-auto rounded-xl border border-border bg-white p-3">
      <div ref={containerRef} aria-label="Answer diagram" />
    </div>
  );
}
