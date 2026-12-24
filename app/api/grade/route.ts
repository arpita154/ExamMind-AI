import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/supabase-server';
import { consumeAiCredit } from '@/lib/ai-credit';
import { generateJson } from '@/lib/ai-provider';
import { getContextLimits, trimToBudget } from '@/lib/ai-context';

export const runtime = 'nodejs';

const GradeBody = z.object({
  question: z.string().max(5000).default(''),
  modelAnswer: z.string().max(20000).default(''),
  studentAnswer: z.string().trim().min(1).max(20000),
  marks: z.number().int().min(1).max(20).optional(),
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

  const parsed = GradeBody.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json(
      { error: `${issue.path.join('.') || 'body'}: ${issue.message}` },
      { status: 400 }
    );
  }

  const { question, modelAnswer, studentAnswer } = parsed.data;
  const marks = parsed.data.marks ?? 4;

  const credit = await consumeAiCredit(client, 30);
  if (credit.limited) {
    return NextResponse.json({ error: 'Daily AI limit reached (30).' }, { status: 429 });
  }
  if (credit.error) {
    return NextResponse.json({ error: credit.error }, { status: 400 });
  }

  try {
    // Keep the two answers inside the model's window instead of letting the
    // provider silently cut the end of the prompt (the student's answer).
    const limits = getContextLimits();
    const shared = Math.floor(limits.maxChars * 0.4);
    const questionText = trimToBudget(question, 1_500);
    const modelAnswerText = trimToBudget(modelAnswer, shared);
    const studentAnswerText = trimToBudget(studentAnswer, shared);

    const result = await generateJson<{ score: number; feedback: string }>(
      `Mark this student answer out of ${marks}. Be fair and specific.
JSON: {"score": number, "feedback": markdown string}

Question: ${questionText}
Marking notes / model answer: ${modelAnswerText}
Student answer: ${studentAnswerText}`
    );
    return NextResponse.json({
      score: Math.max(0, Math.min(marks, result.score)),
      feedback: result.feedback,
      maxMarks: marks,
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Grading failed';
    return NextResponse.json({ error: detail }, { status: 500 });
  }
}
