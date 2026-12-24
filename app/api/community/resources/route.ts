import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/supabase-server';

export const runtime = 'nodejs';

const HTTP_URL = /^https?:\/\//i;

const ListQuerySchema = z.object({
  status: z.enum(['all', 'pending', 'approved', 'rejected']).default('all'),
  subject: z.string().trim().max(80).optional(),
  q: z.string().trim().max(100).optional(),
});

const ResourceSchema = z.object({
  title: z.string().trim().min(1).max(200),
  url: z
    .string()
    .trim()
    .max(2000)
    .refine((value) => {
      if (!HTTP_URL.test(value)) return false;
      try {
        const parsed = new URL(value);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
      } catch {
        return false;
      }
    }, 'Enter a valid http(s) link.'),
  description: z.string().trim().max(2000).default(''),
  subject: z.string().trim().max(80).default('General'),
});

const UpdateSchema = ResourceSchema.extend({
  id: z.string().uuid(),
});

const DeleteQuerySchema = z.object({
  id: z.string().uuid(),
});

interface ResourceRow {
  id: string;
  owner_id: string;
  title: string;
  url: string;
  description: string | null;
  subject: string | null;
  status: string;
  current_version: number;
  review_note: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
  community_profiles:
    | { handle: string }
    | { handle: string }[]
    | null;
}

function handleOf(embed: ResourceRow['community_profiles']): string | null {
  if (!embed) return null;
  if (Array.isArray(embed)) return embed[0]?.handle ?? null;
  return embed.handle ?? null;
}

function mapResource(row: ResourceRow) {
  return {
    id: row.id,
    ownerId: row.owner_id,
    ownerHandle: handleOf(row.community_profiles),
    title: row.title,
    url: row.url,
    description: row.description ?? '',
    subject: row.subject || 'General',
    status: row.status,
    currentVersion: Number(row.current_version) || 1,
    reviewNote: row.review_note ?? '',
    reviewedAt: row.reviewed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function isMigrationMissing(error: {
  code?: string;
  message?: string;
} | null): boolean {
  return Boolean(
    error &&
      (error.code === '42P01' ||
        error.code === 'PGRST205' ||
        /community_resources|schema cache|does not exist/i.test(error.message ?? ''))
  );
}

export async function GET(req: NextRequest) {
  const { client, user, error } = await requireUser(req);
  if (!user) return NextResponse.json({ error }, { status: 401 });

  const parsed = ListQuerySchema.safeParse({
    status: req.nextUrl.searchParams.get('status') ?? undefined,
    subject: req.nextUrl.searchParams.get('subject') ?? undefined,
    q: req.nextUrl.searchParams.get('q') ?? undefined,
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json(
      { error: `${issue.path.join('.') || 'query'}: ${issue.message}` },
      { status: 400 }
    );
  }

  const { status, subject, q } = parsed.data;

  let query = client
    .from('community_resources')
    .select(
      'id, owner_id, title, url, description, subject, status, current_version, review_note, reviewed_at, created_at, updated_at, community_profiles(handle)'
    );

  if (status !== 'all') query = query.eq('status', status);
  if (subject) query = query.eq('subject', subject);
  if (q) query = query.ilike('title', `%${q.replace(/[%_]/g, '')}%`);

  const { data, error: listError } = await query
    .order('created_at', { ascending: false })
    .limit(150);

  if (listError) {
    if (isMigrationMissing(listError)) {
      return NextResponse.json(
        { error: `Community is not available right now. Please try again later.` },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: 'Could not load community resources.' }, { status: 500 });
  }

  return NextResponse.json({
    resources: ((data ?? []) as unknown as ResourceRow[]).map(mapResource),
  });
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

  const parsed = ResourceSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json(
      { error: `${issue.path.join('.') || 'body'}: ${issue.message}` },
      { status: 400 }
    );
  }

  const { title, url, description, subject } = parsed.data;

  const { data, error: insertError } = await client
    .from('community_resources')
    .insert({
      owner_id: user.id,
      title,
      url,
      description,
      subject: subject || 'General',
      status: 'pending',
    })
    .select('id')
    .single();

  if (insertError) {
    if (isMigrationMissing(insertError)) {
      return NextResponse.json(
        { error: `Community is not available right now. Please try again later.` },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: 'Could not submit this resource. Check the link and try again.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ id: data.id as string }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const { client, user, error } = await requireUser(req);
  if (!user) return NextResponse.json({ error }, { status: 401 });

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsed = UpdateSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json(
      { error: `${issue.path.join('.') || 'body'}: ${issue.message}` },
      { status: 400 }
    );
  }

  const { id, title, url, description, subject } = parsed.data;

  // The database trigger bumps the version and resets the resource to pending
  // whenever content changes, so this route never grants approval.
  const { data, error: updateError } = await client
    .from('community_resources')
    .update({ title, url, description, subject: subject || 'General' })
    .eq('id', id)
    .select('id');

  if (updateError) {
    if (isMigrationMissing(updateError)) {
      return NextResponse.json(
        { error: `Community is not available right now. Please try again later.` },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: 'Could not update this resource.' }, { status: 500 });
  }
  if (!data || data.length === 0) {
    return NextResponse.json(
      { error: 'Resource not found or you cannot edit it.' },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const { client, user, error } = await requireUser(req);
  if (!user) return NextResponse.json({ error }, { status: 401 });

  const parsed = DeleteQuerySchema.safeParse({
    id: req.nextUrl.searchParams.get('id') ?? '',
  });
  if (!parsed.success) {
    return NextResponse.json({ error: 'A valid resource id is required.' }, { status: 400 });
  }

  const { data, error: deleteError } = await client
    .from('community_resources')
    .delete()
    .eq('id', parsed.data.id)
    .select('id');

  if (deleteError) {
    if (isMigrationMissing(deleteError)) {
      return NextResponse.json(
        { error: `Community is not available right now. Please try again later.` },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: 'Could not delete this resource.' }, { status: 500 });
  }
  if (!data || data.length === 0) {
    return NextResponse.json(
      { error: 'Resource not found, or it is approved and cannot be deleted.' },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true });
}
