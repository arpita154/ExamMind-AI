/**
 * Runs JavaScript inside a dedicated Web Worker.
 *
 * This is intentionally JavaScript-only and browser-only. It is not a server
 * runner and cannot execute Python/C++. The user's code runs in a module
 * worker (no DOM, no window/parent access), with console output captured
 * over postMessage and network APIs stubbed to throw. The parent terminates
 * the worker on timeout, which stops synchronous infinite loops.
 *
 * A Worker is used instead of a sandboxed iframe because Chromium does not
 * execute scripts in an `allow-scripts`-only (opaque-origin) iframe here,
 * which made every run time out.
 *
 * Never treat this as a general-purpose secure execution environment for
 * untrusted third-party code; it exists for a student's own practice snippets.
 */

export interface SandboxLog {
  level: 'log' | 'warn' | 'error';
  text: string;
}

export interface SandboxResult {
  logs: SandboxLog[];
  error: string | null;
  timedOut: boolean;
  durationMs: number;
}

const MAX_SOURCE_LENGTH = 30_000;
const MAX_STDIN_LENGTH = 8_000;
const MAX_LOGS = 100;
const MAX_OUTPUT_CHARS = 20_000;
const MAX_LOG_CHARS = 4_000;

function buildWorkerSource(source: string, stdin: string): string {
  return `
'use strict';
const __stdin = ${JSON.stringify(stdin)};
globalThis.stdin = __stdin;

let __sent = 0;
function __format(value) {
  if (typeof value === 'string') return value;
  if (typeof value === 'undefined') return 'undefined';
  if (typeof value === 'function') return '[Function]';
  if (typeof value === 'bigint') return value.toString() + 'n';
  if (typeof value === 'symbol') return value.toString();
  try {
    const seen = new WeakSet();
    return JSON.stringify(value, function (key, item) {
      if (typeof item === 'object' && item !== null) {
        if (seen.has(item)) return '[Circular]';
        seen.add(item);
      }
      if (typeof item === 'bigint') return item.toString() + 'n';
      if (typeof item === 'function') return '[Function]';
      if (typeof item === 'undefined') return '[undefined]';
      return item;
    });
  } catch (error) {
    return String(value);
  }
}
function __send(kind, text) {
  try {
    postMessage({ kind: kind, text: String(text == null ? '' : text) });
  } catch (error) {}
}
function __emit(level, args) {
  if (__sent >= ${MAX_LOGS}) return;
  __sent += 1;
  __send('log', JSON.stringify({ level: level, text: args.map(__format).join(' ') }));
}
const __console = {
  log: function () { __emit('log', Array.prototype.slice.call(arguments)); },
  info: function () { __emit('log', Array.prototype.slice.call(arguments)); },
  debug: function () { __emit('log', Array.prototype.slice.call(arguments)); },
  warn: function () { __emit('warn', Array.prototype.slice.call(arguments)); },
  error: function () { __emit('error', Array.prototype.slice.call(arguments)); },
  assert: function (condition) {
    if (!condition) __emit('error', ['Assertion failed'].concat(Array.prototype.slice.call(arguments, 1)));
  },
  table: function (value) { __emit('log', [value]); }
};
globalThis.console = __console;

// Network access is disabled inside the sandbox.
const __blocked = function () {
  throw new Error('Network access is disabled in the sandbox.');
};
globalThis.fetch = function () {
  return Promise.reject(new Error('Network access is disabled in the sandbox.'));
};
globalThis.XMLHttpRequest = class {
  open() { __blocked(); }
  send() { __blocked(); }
};
globalThis.WebSocket = class {
  constructor() { __blocked(); }
};

try {
${source}
} catch (error) {
  __send('fatal', error && error.stack ? String(error.stack) : String(error));
}
__send('done', '');
`;
}

export function runJavaScriptInSandbox(
  source: string,
  stdin = '',
  timeoutMs = 3_000
): Promise<SandboxResult> {
  const startedAt = Date.now();

  if (typeof window === 'undefined' || typeof Worker === 'undefined') {
    return Promise.resolve({
      logs: [],
      error: 'The JavaScript sandbox is only available in a browser.',
      timedOut: false,
      durationMs: 0,
    });
  }

  if (source.length > MAX_SOURCE_LENGTH) {
    return Promise.resolve({
      logs: [],
      error: `Code is too long (max ${MAX_SOURCE_LENGTH.toLocaleString()} characters).`,
      timedOut: false,
      durationMs: 0,
    });
  }

  if (stdin.length > MAX_STDIN_LENGTH) {
    return Promise.resolve({
      logs: [],
      error: `Input is too long (max ${MAX_STDIN_LENGTH.toLocaleString()} characters).`,
      timedOut: false,
      durationMs: 0,
    });
  }

  const workerSource = buildWorkerSource(source, stdin);
  const workerUrl = URL.createObjectURL(
    new Blob([workerSource], { type: 'text/javascript' })
  );

  return new Promise<SandboxResult>((resolve) => {
    const logs: SandboxLog[] = [];
    let totalChars = 0;
    let settled = false;
    let timer: number | null = null;
    let worker: Worker | null = null;

    const finish = (result: Omit<SandboxResult, 'durationMs'>) => {
      if (settled) return;
      settled = true;
      if (timer !== null) window.clearTimeout(timer);
      try {
        worker?.terminate();
      } catch {
        // Worker already stopped.
      }
      URL.revokeObjectURL(workerUrl);
      resolve({ ...result, logs: [...logs], durationMs: Date.now() - startedAt });
    };

    const appendLog = (level: SandboxLog['level'], text: string) => {
      if (logs.length >= MAX_LOGS) return;
      const clipped = text.slice(0, MAX_LOG_CHARS);
      if (totalChars + clipped.length > MAX_OUTPUT_CHARS) return;
      totalChars += clipped.length;
      logs.push({ level, text: clipped });
    };

    try {
      worker = new Worker(workerUrl, { type: 'module' });
    } catch (err) {
      finish({
        logs,
        error: err instanceof Error ? err.message : 'Could not start the code sandbox.',
        timedOut: false,
      });
      return;
    }

    worker.onmessage = (event: MessageEvent) => {
      const data = event.data as { kind?: string; text?: string } | null;
      if (!data || typeof data.kind !== 'string') return;

      if (data.kind === 'log') {
        try {
          const parsed = JSON.parse(data.text ?? '') as {
            level?: string;
            text?: string;
          };
          const level =
            parsed.level === 'warn' || parsed.level === 'error' ? parsed.level : 'log';
          appendLog(level, String(parsed.text ?? ''));
        } catch {
          appendLog('log', String(data.text ?? ''));
        }
        return;
      }

      if (data.kind === 'fatal') {
        finish({
          logs,
          error: String(data.text ?? 'The code threw an error.').slice(0, 8_000),
          timedOut: false,
        });
        return;
      }

      if (data.kind === 'done') {
        finish({ logs, error: null, timedOut: false });
      }
    };

    worker.onerror = (event) => {
      finish({
        logs,
        error: event.message || 'The code threw an error.',
        timedOut: false,
      });
    };

    timer = window.setTimeout(() => {
      finish({ logs, error: null, timedOut: true });
    }, Math.max(1_000, Math.min(timeoutMs, 10_000)));
  });
}
