import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/supabase-server';
import { consumeAiCredit } from '@/lib/ai-credit';
import { generateJson } from '@/lib/ai-provider';
import { getContextLimits, trimToBudget } from '@/lib/ai-context';

export const runtime = 'nodejs';

const VivaBody = z.object({
  question: z.string().trim().min(1).max(4000),
  keyPoints: z.array(z.string().max(1000)).max(50).optional(),
  transcript: z.string().trim().min(1).max(20000),
});

export async function POST(req: NextRequest) {
  const { client, user, error } = await requireUser(req);
  if (!user) return NextResponse.json({ error }, { status: 401 });

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsed = VivaBody.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json(
      { error: `${issue.path.join('.') || 'body'}: ${issue.message}` },
      { status: 400 }
    );
  }

  const { question, transcript } = parsed.data;
  const keyPoints = parsed.data.keyPoints ?? [];

  const credit = await consumeAiCredit(client, 30);
  if (credit.limited) {
    return NextResponse.json({ error: 'Daily AI limit reached (30).' }, { status: 429 });
  }
  if (credit.error) {
    return NextResponse.json({ error: credit.error }, { status: 400 });
  }

  try {
    const limits = getContextLimits();
    const transcriptText = trimToBudget(transcript, Math.floor(limits.maxChars * 0.55));
    const pointsText = trimToBudget(keyPoints.join('; '), Math.floor(limits.maxChars * 0.3));

    const result = await generateJson<{
      score: number;
      feedback: string;
      smile: boolean;
    }>(
      `You are an oral examiner. Score 0-10. JSON: {"score": number, "feedback": string, "smile": boolean if the student covered the idea}
Question: ${question}
Expected points: ${pointsText}
Student said: ${transcriptText}`
    );
    return NextResponse.json(result);
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Viva scoring failed';
    return NextResponse.json({ error: detail }, { status: 500 });
  }
}
