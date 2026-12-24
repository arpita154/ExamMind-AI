import { NextRequest, NextResponse } from 'next/server';
import { execFile } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { requireUser } from '@/lib/supabase-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Server-side runner for Python and C++ DSA practice.
 *
 * Student code only ever executes inside a one-shot Docker container:
 * no network, read-only root filesystem (tmpfs /tmp for compiles),
 * CPU/memory/PID caps, hard timeout, and the host temp directory is
 * removed afterwards. If Docker is unavailable on the server, the route
 * returns a clear 503 instead of running anything unsandboxed.
 * JavaScript practice keeps using the in-browser worker sandbox.
 */

const BodySchema = z.object({
  language: z.enum(['python', 'cpp']),
  code: z.string().min(1).max(20_000),
  stdin: z.string().max(8_000).optional().default(''),
});

const PYTHON_IMAGE = process.env.DSA_PYTHON_IMAGE || 'python:3.12-alpine';
const CPP_IMAGE = process.env.DSA_CPP_IMAGE || 'gcc:13-bookworm';
const RUN_TIMEOUT_MS = 8_000;

// Simple per-user rate limit for server compute (15 runs/minute).
const hits = new Map<string, number[]>();
function rateLimited(userId: string): boolean {
  const now = Date.now();
  const recent = (hits.get(userId) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(userId, recent);
  return recent.length > 15;
}

interface RunOutput {
  stdout: string;
  stderr: string;
  timedOut: boolean;
  durationMs: number;
}

function runInDocker(
  image: string,
  args: string[],
  hostDir: string,
  stdin: string,
  timeoutMs: number = RUN_TIMEOUT_MS
): Promise<RunOutput> {
  return new Promise((resolve) => {
    const started = Date.now();
    const volume = `${hostDir.replace(/\\/g, '/')}:/work:ro`;
    execFile(
      'docker',
      [
        'run',
        '--rm',
        '-i',
        '--network',
        'none',
        '--memory',
        '256m',
        '--cpus',
        '1',
        '--pids-limit',
        '64',
        '--read-only',
        '--tmpfs',
        '/tmp:size=64m,exec',
        '-v',
        volume,
        image,
        ...args,
      ],
      {
        timeout: timeoutMs,
        killSignal: 'SIGKILL',
        maxBuffer: 256 * 1024,
        windowsHide: true,
      },
      (error, stdout, stderr) => {
        const errCode = (error as NodeJS.ErrnoException | null)?.code;
        const timedOut =
          Boolean(error) &&
          ((error as { killed?: boolean })?.killed === true ||
            /timeout/i.test(error?.message ?? ''));
        resolve({
          stdout: String(stdout ?? '').slice(0, 20_000),
          stderr: String(stderr ?? '').slice(0, 20_000),
          timedOut,
          durationMs: Date.now() - started,
        });
        void errCode;
      }
    ).stdin?.end(stdin);
  });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser(req);
  if (!user) {
    return NextResponse.json({ error }, { status: 401 });
  }

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid run request.' }, { status: 400 });
  }

  if (rateLimited(user.id)) {
    return NextResponse.json(
      { error: 'Too many runs. Wait a minute and try again (15 runs/minute).' },
      { status: 429 }
    );
  }

  const { language, code, stdin } = parsed.data;
  const dir = await mkdtemp(path.join(os.tmpdir(), 'exammind-dsa-'));
  try {
    let output: RunOutput;
    if (language === 'python') {
      await writeFile(path.join(dir, 'sol.py'), code, 'utf8');
      output = await runInDocker(PYTHON_IMAGE, ['python3', '-I', '/work/sol.py'], dir, stdin);
    } else {
      await writeFile(path.join(dir, 'sol.cpp'), code, 'utf8');
      output = await runInDocker(
        CPP_IMAGE,
        [
          'sh',
          '-c',
          'g++ -O2 -std=c++17 -o /tmp/sol /work/sol.cpp && exec /tmp/sol',
        ],
        dir,
        stdin,
        20_000
      );
    }
    return NextResponse.json({ language, ...output });
  } catch {
    return NextResponse.json(
      { error: 'The server code runner is unavailable right now (Docker sandbox not reachable).' },
      { status: 503 }
    );
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}
