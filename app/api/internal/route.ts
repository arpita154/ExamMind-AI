import { NextRequest, NextResponse } from 'next/server';
import { handleDecoyRequest } from '@/lib/security/decoy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function handle(req: NextRequest): Promise<NextResponse> {
  return handleDecoyRequest(req, []);
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
