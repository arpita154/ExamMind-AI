import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/supabase-server';

export const runtime = 'nodejs';

const QuerySchema = z.object({
  channelId: z.string().uuid(),
  limit: z.coerce.number().int().min(1).max(100).default(80),
});

const PostSchema = z.object({
  channelId: z.string().uuid(),
  body: z.string().trim().min(1).max(2000),
});

interface ProfileEmbed {
  handle: string;
}

interface MessageRow {
  id: string;
  channel_id: string;
  user_id: string;
  body: string;
  created_at: string;
  community_profiles: ProfileEmbed | ProfileEmbed[] | null;
}

function handleOf(embed: MessageRow['community_profiles']): string {
  if (!embed) return 'learner';
  if (Array.isArray(embed)) return embed[0]?.handle ?? 'learner';
  return embed.handle ?? 'learner';
}

function isMigrationMissing(error: {
  code?: string;
  message?: string;
} | null): boolean {
  return Boolean(
    error &&
      (error.code === '42P01' ||
        error.code === 'PGRST205' ||
        /community_messages|community_channels|schema cache|does not exist/i.test(
          error.message ?? ''
        ))
  );
}

// Best-effort per-instance limiter. The database trigger is the authoritative
// limit (5 messages per 60 seconds) and still applies across instances.
const WINDOW_MS = 60_000;
const MAX_MESSAGES = 5;
const buckets = new Map<string, number[]>();

function allowPost(userId: string): boolean {
  const now = Date.now();
  const recent = (buckets.get(userId) ?? []).filter((time) => now - time < WINDOW_MS);
  if (recent.length >= MAX_MESSAGES) {
    buckets.set(userId, recent);
    return false;
  }
  recent.push(now);
  buckets.set(userId, recent);
  if (buckets.size > 5_000) {
    buckets.forEach((times, key) => {
      if (times.every((time) => now - time >= WINDOW_MS)) buckets.delete(key);
    });
  }
  return true;
}

export async function GET(req: NextRequest) {
  const { client, user, error } = await requireUser(req);
  if (!user) return NextResponse.json({ error }, { status: 401 });

  const parsed = QuerySchema.safeParse({
    channelId: req.nextUrl.searchParams.get('channelId') ?? '',
    limit: req.nextUrl.searchParams.get('limit') ?? undefined,
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json(
      { error: `${issue.path.join('.') || 'query'}: ${issue.message}` },
      { status: 400 }
    );
  }

  const { channelId, limit } = parsed.data;

  const { data: channel, error: channelError } = await client
    .from('community_channels')
    .select('id, community_id')
    .eq('id', channelId)
    .maybeSingle();

  if (channelError) {
    if (isMigrationMissing(channelError)) {
      return NextResponse.json(
        { error: `Community is not available right now. Please try again later.` },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: 'Could not load this channel.' }, { status: 500 });
  }
  if (!channel) {
    return NextResponse.json({ error: 'Channel not found.' }, { status: 404 });
  }

  const communityId = (channel as { community_id?: string | null }).community_id ?? null;
  if (communityId) {
    const { data: membership } = await client
      .from('community_members')
      .select('community_id')
      .eq('community_id', communityId)
      .eq('user_id', user.id)
      .maybeSingle();
    if (!membership) {
      return NextResponse.json({ error: 'Join this community to read its chat.' }, { status: 403 });
    }
  }

  const { data, error: messageError } = await client
    .from('community_messages')
    .select(
      'id, channel_id, user_id, body, created_at, community_profiles(handle)'
    )
    .eq('channel_id', channelId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (messageError) {
    if (isMigrationMissing(messageError)) {
      return NextResponse.json(
        { error: `Community is not available right now. Please try again later.` },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: 'Could not load messages.' }, { status: 500 });
  }

  const messages = ((data ?? []) as unknown as MessageRow[])
    .reverse()
    .map((row) => ({
      id: row.id,
      channelId: row.channel_id,
      userId: row.user_id,
      handle: handleOf(row.community_profiles),
      body: row.body,
      createdAt: row.created_at,
    }));

  return NextResponse.json({ messages });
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

  const parsed = PostSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json(
      { error: `${issue.path.join('.') || 'body'}: ${issue.message}` },
      { status: 400 }
    );
  }

  if (!allowPost(user.id)) {
    return NextResponse.json(
      { error: 'You are posting too quickly. Wait about a minute before sending another message.' },
      { status: 429 }
    );
  }

  const { channelId, body } = parsed.data;

  const { data: channel } = await client
    .from('community_channels')
    .select('id, community_id')
    .eq('id', channelId)
    .maybeSingle();

  if (!channel) {
    return NextResponse.json({ error: 'Channel not found.' }, { status: 404 });
  }

  const communityId = (channel as { community_id?: string | null }).community_id ?? null;
  if (communityId) {
    const { data: membership } = await client
      .from('community_members')
      .select('community_id')
      .eq('community_id', communityId)
      .eq('user_id', user.id)
      .maybeSingle();
    if (!membership) {
      return NextResponse.json(
        { error: 'Join this community before posting in its chat.' },
        { status: 403 }
      );
    }
  }

  const { data, error: insertError } = await client
    .from('community_messages')
    .insert({ channel_id: channelId, user_id: user.id, body })
    .select('id, channel_id, user_id, body, created_at')
    .single();

  if (insertError) {
    const detail = `${insertError.message ?? ''} ${insertError.details ?? ''}`;
    if (/community_rate_limit/i.test(detail)) {
      return NextResponse.json(
        { error: 'You are posting too quickly. Wait about a minute before sending another message.' },
        { status: 429 }
      );
    }
    if (/community_account_inactive/i.test(detail)) {
      return NextResponse.json(
        { error: 'This account is not active, so it cannot post yet.' },
        { status: 403 }
      );
    }
    if (insertError.code === '23503') {
      return NextResponse.json(
        { error: 'Your Community profile is not ready yet. Reload the page and try again.' },
        { status: 409 }
      );
    }
    if (isMigrationMissing(insertError)) {
      return NextResponse.json(
        { error: `Community is not available right now. Please try again later.` },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: 'Could not send the message.' }, { status: 500 });
  }

  const { data: profile } = await client
    .from('community_profiles')
    .select('handle')
    .eq('user_id', user.id)
    .maybeSingle();

  const row = data as {
    id: string;
    channel_id: string;
    user_id: string;
    body: string;
    created_at: string;
  };

  return NextResponse.json(
    {
      message: {
        id: row.id,
        channelId: row.channel_id,
        userId: row.user_id,
        handle: (profile?.handle as string | undefined) ?? 'learner',
        body: row.body,
        createdAt: row.created_at,
      },
    },
    { status: 201 }
  );
}
