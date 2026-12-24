import Link from 'next/link';
import { ExamMindLogo } from '@/components/ExamMindLogo';
import { PixelSticker } from '@/components/PixelSticker';

export function Footer() {
  return (
    <footer className="relative mt-8 border-t-2 border-foreground/10 bg-muted/30">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-[repeating-linear-gradient(to_right,hsl(var(--primary)/0.5)_0_14px,transparent_14px_28px)]"
      />
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-col items-center justify-between gap-6 lg:flex-row">
          <div className="flex items-center gap-3">
            <ExamMindLogo size="md" />
            <p className="hidden max-w-[11rem] border-l-2 border-foreground/15 pl-3 text-xs leading-snug text-muted-foreground sm:block">
              your notes, every page cited.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
            <Link href="/documents" className="transition-colors hover:text-foreground">Materials</Link>
            <Link href="/chat" className="transition-colors hover:text-foreground">Ask AI</Link>
            <Link href="/calendar" className="transition-colors hover:text-foreground">Calendar</Link>
            <Link href="/topic-map" className="transition-colors hover:text-foreground">Topic Map</Link>
            <Link href="/mcq" className="transition-colors hover:text-foreground">MCQs</Link>
            <Link href="/flashcards" className="transition-colors hover:text-foreground">Flashcards</Link>
            <Link href="/compute" className="transition-colors hover:text-foreground">Calculator</Link>
            <Link href="/mock-test" className="transition-colors hover:text-foreground">Mock Test</Link>
          </div>

          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <PixelSticker art="pencil" size={16} />
            Made for late-night revision
          </p>
        </div>
      </div>
    </footer>
  );
}
