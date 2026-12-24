import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/supabase-server';

export const runtime = 'nodejs';

/**
 * Scholarly search proxy.
 *
 * Queries the OpenAlex and Semantic Scholar public APIs from the server
 * (reliable CORS, no API keys needed), merges and de-duplicates by title,
 * and ranks by citation count. Authenticated like every other route; no AI
 * credit is consumed because no model is called.
 */

const BodySchema = z.object({
  query: z.string().trim().min(2).max(300),
});

interface ScholarPaper {
  id: string;
  title: string;
  authors: string[];
  year: number | null;
  venue: string | null;
  citations: number | null;
  url: string | null;
  pdfUrl: string | null;
  source: 'OpenAlex' | 'Semantic Scholar';
}

interface OpenAlexWork {
  id: string;
  title: string | null;
  display_name?: string | null;
  publication_year: number | null;
  cited_by_count: number | null;
  doi?: string | null;
  primary_location?: { landing_page_url?: string | null; pdf_url?: string | null } | null;
  open_access?: { oa_url?: string | null } | null;
  authorships?: Array<{ author?: { display_name?: string | null } | null }>;
}

interface SemanticPaper {
  paperId: string;
  title: string | null;
  authors?: Array<{ name?: string | null }>;
  year: number | null;
  venue?: string | null;
  citationCount?: number | null;
  url?: string | null;
  openAccessPdf?: { url?: string | null } | null;
}

async function searchOpenAlex(query: string): Promise<ScholarPaper[]> {
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=15&select=id,title,publication_year,cited_by_count,doi,primary_location,open_access,authorships`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`OpenAlex returned ${res.status}`);
  const data = (await res.json()) as { results?: OpenAlexWork[] };
  return (data.results ?? []).map((w) => ({
    id: `oa:${w.id}`,
    title: w.title ?? w.display_name ?? 'Untitled',
    authors: (w.authorships ?? [])
      .map((a) => a.author?.display_name)
      .filter((n): n is string => Boolean(n))
      .slice(0, 5),
    year: w.publication_year,
    venue: null,
    citations: w.cited_by_count,
    url: w.primary_location?.landing_page_url ?? (w.doi ? `https://doi.org/${w.doi.replace('https://doi.org/', '')}` : null),
    pdfUrl: w.open_access?.oa_url ?? w.primary_location?.pdf_url ?? null,
    source: 'OpenAlex',
  }));
}

async function searchSemanticScholar(query: string): Promise<ScholarPaper[]> {
  const fields = 'title,authors,year,venue,citationCount,url,openAccessPdf';
  const url = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(query)}&limit=15&fields=${fields}`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Semantic Scholar returned ${res.status}`);
  const data = (await res.json()) as { data?: SemanticPaper[] };
  return (data.data ?? []).map((p) => ({
    id: `ss:${p.paperId}`,
    title: p.title ?? 'Untitled',
    authors: (p.authors ?? [])
      .map((a) => a.name)
      .filter((n): n is string => Boolean(n))
      .slice(0, 5),
    year: p.year,
    venue: p.venue || null,
    citations: p.citationCount ?? null,
    url: p.url ?? null,
    pdfUrl: p.openAccessPdf?.url ?? null,
    source: 'Semantic Scholar',
  }));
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
    return NextResponse.json({ error: 'Enter a search query (2–300 characters).' }, { status: 400 });
  }

  const query = parsed.data.query;
  const [oa, ss] = await Promise.allSettled([searchOpenAlex(query), searchSemanticScholar(query)]);

  const merged: ScholarPaper[] = [];
  const seen = new Set<string>();
  const pushAll = (list: ScholarPaper[]) => {
    for (const paper of list) {
      const key = paper.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      merged.push(paper);
    }
  };
  if (oa.status === 'fulfilled') pushAll(oa.value);
  if (ss.status === 'fulfilled') pushAll(ss.value);

  const failedSources: string[] = [];
  if (oa.status === 'rejected') failedSources.push('OpenAlex');
  if (ss.status === 'rejected') failedSources.push('Semantic Scholar');

  if (merged.length === 0) {
    return NextResponse.json(
      {
        error:
          failedSources.length === 2
            ? 'Both scholarly indexes could not be reached right now. Please try again in a moment.'
            : 'No papers matched that search. Try different keywords or a broader topic.',
        papers: [],
        failedSources,
      },
      { status: failedSources.length === 2 ? 502 : 200 }
    );
  }

  merged.sort((a, b) => (b.citations ?? 0) - (a.citations ?? 0));
  return NextResponse.json({ papers: merged.slice(0, 25), failedSources });
}
