import { NextRequest, NextResponse } from 'next/server';
import { handleDecoyRequest } from '@/lib/security/decoy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface RouteContext {
  params: { slug: string[] };
}

function handle(req: NextRequest, context: RouteContext): Promise<NextResponse> {
  return handleDecoyRequest(req, context.params.slug ?? []);
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
