import { cn } from '@/lib/utils';
import { PixelSticker, type PixelArtName } from '@/components/PixelSticker';

const DEFAULT_ARTS: PixelArtName[] = ['notebook', 'clock', 'student', 'pencil'];

/**
 * A small strip of exam-desk stationery sprites (notebook, clock, student,
 * pencil by default). Purely decorative — the surrounding heading carries the
 * meaning. Used on auth screens and exam pages to keep the study-desk theme.
 */
export function ExamStationeryRow({
  arts = DEFAULT_ARTS,
  size = 22,
  className,
}: {
  arts?: PixelArtName[];
  size?: number;
  className?: string;
}) {
  return (
    <div aria-hidden="true" className={cn('flex items-center justify-center gap-2', className)}>
      {arts.map((art, index) => (
        <span
          key={`${art}-${index}`}
          className="flex h-9 w-9 items-center justify-center rounded-lg border-2 border-foreground/10 bg-card shadow-[2px_2px_0_0_hsl(var(--foreground)/0.08)]"
          style={{ transform: `rotate(${index % 2 === 0 ? '-3deg' : '3deg'})` }}
        >
          <PixelSticker art={art} size={size} />
        </span>
      ))}
    </div>
  );
}
