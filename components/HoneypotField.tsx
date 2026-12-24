'use client';

import { cn } from '@/lib/utils';

/**
 * Off-screen honeypot input for public forms.
 *
 * Deliberately NOT `type="hidden"` (many bots skip those) and not `display:none`
 * alone: it is positioned far off-screen, has zero opacity/size, is removed
 * from the tab order, and is hidden from assistive technology. Real learners
 * never see or focus it; form-filling bots do.
 */
export function HoneypotField({
  value,
  onChange,
  name = 'website',
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  name?: string;
  className?: string;
}) {
  const id = `hp-${name}`;
  return (
    <div
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute -left-[10000px] top-auto h-px w-px overflow-hidden opacity-0',
        className
      )}
    >
      <label htmlFor={id}>Website (leave this field empty)</label>
      <input
        id={id}
        name={name}
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        tabIndex={-1}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        data-exammind="hp"
      />
    </div>
  );
}
