import { supabase } from './supabase';
import { extractPdfPages } from './extract-pdf';
import { indexDocumentChunks, type VectorIndexResult } from './document-chunks';
import { MAX_PDF_BYTES, checkPdfSize } from './upload-limits';
import {
  PAGE_STORE_MIGRATION_NOTE,
  fetchDocumentPages,
  isMissingTable,
} from './page-store';
import type { PdfDocument } from './types';

interface DocumentRow {
  id: string;
  filename: string;
  file_size: number;
  page_count: number;
  document_type: string;
  status: PdfDocument['status'];
  category: PdfDocument['category'];
  subject: string;
  error_message: string | null;
  created_at: string;
  processed_at: string | null;
}

function mapDoc(row: DocumentRow): PdfDocument {
  return {
    id: row.id,
    filename: row.filename,
    fileSize: Number(row.file_size),
    pageCount: row.page_count,
    documentType: row.document_type,
    status: row.status,
    category: row.category,
    subject: row.subject,
    createdAt: row.created_at,
    processedAt: row.processed_at,
    errorMessage: row.error_message,
    thumbnailUrl: null,
  };
}

const DOCUMENT_COLUMNS =
  'id, filename, file_size, page_count, document_type, status, category, subject, error_message, created_at, processed_at';

export async function listDocuments(): Promise<PdfDocument[]> {
  const { data, error } = await supabase
    .from('documents')
    .select(DOCUMENT_COLUMNS)
    .order('created_at', { ascending: false });

  if (error || !data) return [];
  return (data as DocumentRow[]).map(mapDoc);
}

export async function getDocumentById(id: string): Promise<PdfDocument | null> {
  const { data, error } = await supabase
    .from('documents')
    .select(DOCUMENT_COLUMNS)
    .eq('id', id)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data ? mapDoc(data as DocumentRow) : null;
}

export async function removeDocument(id: string): Promise<void> {
  await supabase.from('documents').delete().eq('id', id);
}

export type IngestPhase = 'creating' | 'extracting' | 'saving' | 'indexing';

export interface IngestProgress {
  current: number;
  total: number;
}

export interface IngestResult {
  documentId: string;
  status: string;
  vector: VectorIndexResult;
  /** Pages parsed from the PDF. */
  pageCount: number;
  /** False when the page table is missing and text lives in the chunk index. */
  pagesSaved: boolean;
  /** Explanation shown to the user when `pagesSaved` is false. */
  pagesNote: string | null;
}

function skippedVector(reason: string): VectorIndexResult {
  return {
    status: 'skipped',
    chunkCount: 0,
    provider: 'Local lexical embeddings',
    model: 'hashed word/char n-grams',
    warning: reason,
  };
}

export async function ingestPdf(
  file: File,
  category: PdfDocument['category'] = 'NOTES',
  subject = 'General',
  onPhase?: (phase: IngestPhase, progress?: IngestProgress) => void
): Promise<IngestResult> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) {
    throw new Error('You must be signed in to upload documents.');
  }

  // Guard here too: the uploader validates first, but any other caller (or a
  // future API route) must not start an ingest for an oversized file.
  const sizeCheck = checkPdfSize(file.size);
  if (!sizeCheck.ok) {
    throw new Error(
      sizeCheck.error ?? `PDFs are limited to ${MAX_PDF_BYTES} bytes.`
    );
  }

  onPhase?.('creating');
  const { data: inserted, error: insertError } = await supabase
    .from('documents')
    .insert({
      filename: file.name,
      file_size: file.size,
      page_count: 0,
      document_type: 'TEXT',
      status: 'PROCESSING',
      category,
      subject,
    })
    .select('id')
    .single();

  if (insertError || !inserted) {
    throw new Error(insertError?.message ?? 'Could not create document');
  }

  try {
    onPhase?.('extracting');
    const pages = await extractPdfPages(file, (progress) =>
      onPhase?.('extracting', { current: progress.current, total: progress.total })
    );
    const withText = pages.filter((p) => p.content.length > 0);

    if (withText.length === 0) {
      await supabase
        .from('documents')
        .update({
          status: 'FAILED',
          error_message: 'No extractable text found, even after OCR. Try a clearer scan or a text-based PDF.',
        })
        .eq('id', inserted.id);
      return {
        documentId: inserted.id,
        status: 'FAILED',
        vector: skippedVector('The document has no extractable text, so nothing was indexed.'),
        pageCount: 0,
        pagesSaved: false,
        pagesNote: null,
      };
    }

    const rows = withText.map((p) => ({
      document_id: inserted.id,
      page_number: p.pageNumber,
      content: p.content.slice(0, 20000),
    }));

    onPhase?.('saving');
    let pagesSaved = true;
    let pageTableMissing = false;
    const chunkSize = 40;
    for (let i = 0; i < rows.length; i += chunkSize) {
      const { error: pageErr } = await supabase
        .from('document_pages')
        .insert(rows.slice(i, i + chunkSize));
      if (!pageErr) continue;

      if (isMissingTable(pageErr)) {
        // The page table has not been created in this database yet. The text is
        // still stored by the chunk indexer below, so the upload succeeds and
        // retrieval keeps working from document_chunks.
        pagesSaved = false;
        pageTableMissing = true;
        break;
      }
      throw pageErr;
    }

    await supabase
      .from('documents')
      .update({
        status: 'COMPLETED',
        page_count: pages.length,
        processed_at: new Date().toISOString(),
        error_message: null,
      })
      .eq('id', inserted.id);

    onPhase?.('indexing');
    let vector: VectorIndexResult;
    try {
      vector = await indexDocumentChunks(inserted.id, withText);
    } catch (indexError) {
      // The document and pages are already saved; indexing is an enhancement.
      vector = skippedVector(
        `Document saved, but semantic indexing failed: ${
          indexError instanceof Error ? indexError.message : 'unknown error'
        }. Answers will use keyword search.`
      );
    }

    if (!pagesSaved && vector.status !== 'indexed' && vector.status !== 'text') {
      // Neither store accepted the extracted text. Report a failure instead of
      // pretending the document is usable, and keep the real reason visible.
      const detail = vector.warning ? ` ${vector.warning}` : '';
      throw new Error(
        `The extracted text could not be stored. Please try uploading again.${detail}`
      );
    }

    const pagesNote = pageTableMissing
      ? vector.status === 'indexed' || vector.status === 'text'
        ? 'Page text is saved in the search index.'
        : PAGE_STORE_MIGRATION_NOTE
      : null;

    return {
      documentId: inserted.id,
      status: 'COMPLETED',
      vector,
      pageCount: pages.length,
      pagesSaved,
      pagesNote,
    };
  } catch (err) {
    await supabase
      .from('documents')
      .update({
        status: 'FAILED',
        error_message: err instanceof Error ? err.message : 'Failed to read PDF',
      })
      .eq('id', inserted.id);
    throw err;
  }
}

export async function loadPagesForDocuments(documentIds: string[]) {
  if (documentIds.length === 0) return [];

  const { data: docs } = await supabase
    .from('documents')
    .select('id, filename')
    .in('id', documentIds);

  const nameById: Record<string, string> = {};
  (docs ?? []).forEach((d) => {
    nameById[d.id as string] = d.filename as string;
  });

  // Reads document_pages, or document_chunks when the page table is missing.
  const { pages } = await fetchDocumentPages(supabase, documentIds);

  return pages.map((p) => ({
    documentId: p.documentId,
    documentName: nameById[p.documentId] ?? 'Document',
    pageNumber: p.pageNumber,
    content: p.content,
  }));
}
