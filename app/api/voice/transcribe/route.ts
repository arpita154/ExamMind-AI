import { NextRequest, NextResponse } from 'next/server';
import os from 'node:os';
import path from 'node:path';
import { requireUser } from '@/lib/supabase-server';
import { consumeAiCredit, creditHeader } from '@/lib/ai-credit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Local speech-to-text for voice input.
 *
 * The browser sends raw mono 16 kHz Float32 PCM (decoded from the recorded
 * microphone audio) and the server transcribes it with a local Whisper ONNX
 * model through Transformers.js. This avoids reliance on the browser's
 * Web Speech service, which fails with "network" errors in many environments.
 * Audio is processed on this machine and is not sent to any third party.
 * The model is downloaded once on first use and cached under the user's home
 * directory (`~/.cache/exammind-whisper`).
 */

const TARGET_RATE = 16000;
const MAX_SECONDS = 60;
const MAX_BYTES = TARGET_RATE * MAX_SECONDS * 4;
const MIN_BYTES = Math.floor(TARGET_RATE * 0.2) * 4;

type Transcriber = (
  audio: Float32Array,
  options: { language?: string; task?: 'transcribe' | 'translate' }
) => Promise<unknown>;

let transcriberPromise: Promise<Transcriber> | null = null;

async function getTranscriber(): Promise<Transcriber> {
  if (!transcriberPromise) {
    transcriberPromise = (async () => {
      const { pipeline, env } = await import('@huggingface/transformers');
      try {
        env.cacheDir =
          process.env.WHISPER_CACHE_DIR || path.join(os.homedir(), '.cache', 'exammind-whisper');
      } catch {
        // Keep the package default cache directory if it cannot be reassigned.
      }
      const model = process.env.WHISPER_MODEL || 'onnx-community/whisper-tiny';
      const pipe = await pipeline('automatic-speech-recognition', model, { dtype: 'q8' });
      return pipe as unknown as Transcriber;
    })().catch((err) => {
      transcriberPromise = null;
      throw err;
    });
  }
  return transcriberPromise;
}

function extractText(result: unknown): string {
  if (typeof result === 'string') return result;
  if (Array.isArray(result)) {
    return result
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object' && 'text' in item) {
          const text = (item as { text?: unknown }).text;
          return typeof text === 'string' ? text : '';
        }
        return '';
      })
      .join(' ');
  }
  if (result && typeof result === 'object' && 'text' in result) {
    const text = (result as { text?: unknown }).text;
    return typeof text === 'string' ? text : '';
  }
  return '';
}

export async function POST(req: NextRequest) {
  const { client, user, error } = await requireUser(req);
  if (!user) {
    return NextResponse.json({ error }, { status: 401 });
  }

  const declaredLength = Number(req.headers.get('content-length') || '0');
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BYTES) {
    return NextResponse.json(
      { error: 'Recording is too long. Keep voice messages under 60 seconds.' },
      { status: 413 }
    );
  }

  let buffer: Buffer;
  try {
    buffer = Buffer.from(await req.arrayBuffer());
  } catch {
    return NextResponse.json({ error: 'Could not read the audio recording.' }, { status: 400 });
  }

  if (
    buffer.byteLength < MIN_BYTES ||
    buffer.byteLength > MAX_BYTES ||
    buffer.byteLength % 4 !== 0
  ) {
    return NextResponse.json(
      { error: 'Audio recording is missing or too short. Please try again.' },
      { status: 400 }
    );
  }

  const copy = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
  const pcm = new Float32Array(copy);
  for (let i = 0; i < pcm.length; i += 1) {
    const sample = pcm[i];
    pcm[i] = Number.isFinite(sample) ? Math.max(-1, Math.min(1, sample)) : 0;
  }

  const langParam = req.nextUrl.searchParams.get('lang');
  const language: string = ['hi', 'bn', 'ta', 'te', 'es', 'fr', 'mr', 'ml', 'gu', 'pa'].includes(langParam ?? '') ? (langParam as string) : 'en';

  const credit = await consumeAiCredit(client, 30);
  if (credit.limited) {
    return NextResponse.json(
      { error: 'Daily AI limit reached (30). Try again tomorrow.' },
      { status: 429 }
    );
  }
  if (credit.error) {
    return NextResponse.json({ error: credit.error }, { status: 400 });
  }

  try {
    const transcriber = await getTranscriber();
    const raw = await transcriber(pcm, { language, task: 'transcribe' });
    const text = extractText(raw).replace(/\s+/g, ' ').trim();
    const response = NextResponse.json({ text, language });
    response.headers.set('X-ExamMind-Credit', creditHeader(credit));
    return response;
  } catch (err) {
    console.error(
      '[voice] transcription failed:',
      err instanceof Error ? err.message : 'unknown error'
    );
    return NextResponse.json(
      { error: 'Voice transcription failed. Please try again.' },
      { status: 500 }
    );
  }
}
