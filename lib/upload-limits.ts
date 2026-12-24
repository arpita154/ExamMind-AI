/**
 * Upload limits — single source of truth.
 *
 * The PDF is read and parsed inside the browser, so the accepted size is
 * bounded by what the client can hold in memory rather than by a server body
 * limit. The ceiling is set to 2 GiB; the UI warns above the "comfortable"
 * threshold so a student knows a very large textbook may be slow or run out of
 * memory on a low-end device.
 */

/** 2 GiB — the accepted maximum PDF size. */
export const MAX_PDF_BYTES = 2 * 1024 * 1024 * 1024;

/** Above this the UI adds a caution about browser memory and parse time. */
export const LARGE_PDF_BYTES = 300 * 1024 * 1024;

/** Only the first N pages are extracted and indexed. */
export const MAX_PDF_PAGES = 500;

/** Maximum characters kept per extracted page. */
export const MAX_PDF_CHARS_PER_PAGE = 20_000;

export const PDF_SIZE_LABEL = '2 GB';
export const PDF_PAGE_LABEL = '500 pages';

export interface PdfSizeCheck {
  ok: boolean;
  error?: string;
  /** True when the file is large enough to warrant a caution. */
  large: boolean;
  /** True when the file will be truncated to MAX_PDF_PAGES. */
  truncated: boolean;
}

export function checkPdfSize(bytes: number): PdfSizeCheck {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return { ok: false, error: 'That file could not be read. Try selecting it again.', large: false, truncated: false };
  }
  if (bytes > MAX_PDF_BYTES) {
    return {
      ok: false,
      error: `File exceeds the ${PDF_SIZE_LABEL} maximum size.`,
      large: true,
      truncated: false,
    };
  }
  return {
    ok: true,
    large: bytes > LARGE_PDF_BYTES,
    truncated: false,
  };
}

/** Throws a friendly error when a PDF is over the limit (used by the ingest path). */
export function assertPdfSize(bytes: number): void {
  const check = checkPdfSize(bytes);
  if (!check.ok) throw new Error(check.error ?? 'That file is too large to upload.');
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exponent = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** exponent;
  const digits = value >= 100 || exponent === 0 ? 0 : 1;
  return `${value.toFixed(digits)} ${units[exponent]}`;
}