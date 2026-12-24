/**
 * Client-safe helpers for the form honeypot and canary account detection.
 * Contains no secrets and no server-only imports.
 */

export type TrapForm = 'signin' | 'signup' | 'forgot-password';
export type TrapKind = 'honeypot' | 'canary';

/**
 * Decoy credential namespace. Sign-in attempts using local parts under this
 * prefix belong to the honeytoken account set, never to real learners.
 */
export const CANARY_EMAIL_PREFIX = 'canary.emht1.';

export function isCanaryEmail(email: string): boolean {
  return email.trim().toLowerCase().startsWith(CANARY_EMAIL_PREFIX);
}

export interface TrapReport {
  form: TrapForm;
  kind: TrapKind;
  field?: string;
  elapsedMs?: number;
}

/**
 * Reports a tripped honeypot/canary to the server-side trap sink.
 * Fire-and-forget: a failed report must never block or alter the UI, and the
 * caller must NOT perform the real auth action after a trip.
 */
export function reportTrap(report: TrapReport): void {
  if (typeof window === 'undefined') return;
  const payload = JSON.stringify({
    form: report.form,
    kind: report.kind,
    field: report.field,
    elapsedMs:
      typeof report.elapsedMs === 'number' && Number.isFinite(report.elapsedMs)
        ? Math.max(0, Math.round(report.elapsedMs))
        : undefined,
  });
  try {
    void fetch('/api/security/trap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
      credentials: 'omit',
    }).catch(() => {
      // Detection is best effort; never surface an error to the visitor.
    });
  } catch {
    // Ignore network-layer failures.
  }
}
