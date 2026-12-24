import { honeytokenFor } from '@/lib/security/honeytoken';

const TRAP_LINKS = [
  { kind: 'backup', label: 'Backup export' },
  { kind: 'keys', label: 'API keys' },
] as const;

/**
 * Hidden honeytoken links rendered into every page (server component).
 *
 * They look like tempting internal URLs to scrapers and form-filling bots that
 * follow every anchor in the HTML, but are off-screen, zero-sized, removed from
 * tab order, and hidden from assistive technology. Clicking one is impossible
 * for a real learner; following one lands on the decoy `/api/internal/*` routes
 * which log the hit and answer 404.
 */
export function HoneytokenLinks() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed -left-[9999px] top-auto h-px w-px overflow-hidden opacity-0"
    >
      {TRAP_LINKS.map((link) => (
        <a
          key={link.kind}
          href={`/api/internal/${link.kind}?token=${honeytokenFor(link.kind)}`}
          rel="nofollow noindex"
          tabIndex={-1}
        >
          {link.label}
        </a>
      ))}
    </div>
  );
}
