import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/supabase-server';

export const runtime = 'nodejs';

const ReviewSchema = z.object({
  resourceId: z.string().uuid(),
  approve: z.boolean(),
  note: z.string().trim().max(1000).default(''),
});

function isMigrationMissing(error: {
  code?: string;
  message?: string;
} | null): boolean {
  return Boolean(
    error &&
      (error.code === '42P01' ||
        error.code === 'PGRST205' ||
        /community_resources|review_community_resource|schema cache|does not exist/i.test(
          error.message ?? ''
        ))
  );
}

export async function POST(req: NextRequest) {
  const { client, user, error } = await requireUser(req);
  if (!user) return NextResponse.json({ error }, { status: 401 });

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsed = ReviewSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json(
      { error: `${issue.path.join('.') || 'body'}: ${issue.message}` },
      { status: 400 }
    );
  }

  const { resourceId, approve, note } = parsed.data;

  const { error: reviewError } = await client.rpc('review_community_resource', {
    p_resource_id: resourceId,
    p_approve: approve,
    p_note: note,
  });

  if (reviewError) {
    if (isMigrationMissing(reviewError)) {
      return NextResponse.json(
        { error: `Community is not available right now. Please try again later.` },
        { status: 503 }
      );
    }
    if (/not authorized/i.test(reviewError.message ?? '')) {
      return NextResponse.json(
        { error: 'Only an admin can review community resources.' },
        { status: 403 }
      );
    }
    return NextResponse.json({ error: 'Could not review this resource.' }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
