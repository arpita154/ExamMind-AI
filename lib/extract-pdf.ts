import { MAX_PDF_PAGES } from './upload-limits';

export interface ExtractedPage {
  pageNumber: number;
  content: string;
}

export interface ExtractProgress {
  current: number;
  total: number;
}

/** Pages with less extracted text than this are treated as scanned images. */
const OCR_TEXT_THRESHOLD = 24;
/** OCR is slow (seconds per page), so cap how many scanned pages we OCR. */
const MAX_OCR_PAGES = 150;

let ocrWorkerPromise: Promise<{ recognize: (image: Blob) => Promise<{ data: { text: string } }> }> | null =
  null;

function getOcrWorker() {
  if (!ocrWorkerPromise) {
    ocrWorkerPromise = (async () => {
      const mod: any = await import('tesseract.js');
      const createWorker = mod.createWorker ?? mod.default?.createWorker;
      if (typeof createWorker !== 'function') {
        throw new Error('OCR engine unavailable');
      }
      const worker = await createWorker('eng');
      return worker;
    })().catch((err) => {
      ocrWorkerPromise = null;
      throw err;
    });
  }
  return ocrWorkerPromise;
}

async function ocrPage(page: any): Promise<string> {
  const viewport = page.getViewport({ scale: 2 });
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  await page.render({ canvasContext: ctx, viewport }).promise;
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return '';
  const worker = await getOcrWorker();
  const { data } = await worker.recognize(blob);
  return (data.text || '').replace(/\s+/g, ' ').trim();
}

export async function extractPdfPages(
  file: File,
  onProgress?: (progress: ExtractProgress) => void
): Promise<ExtractedPage[]> {
  // pdf.js legacy build works in the browser without a Node canvas.
  const pdfjs: any = await import('pdfjs-dist/legacy/build/pdf');

  if (pdfjs.GlobalWorkerOptions) {
    // Served from /public so extraction never depends on a third-party CDN.
    pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.js';
  }

  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data }).promise;
  const pages: ExtractedPage[] = [];
  const maxPages = Math.min(doc.numPages, MAX_PDF_PAGES);
  let ocrDone = 0;

  onProgress?.({ current: 0, total: maxPages });

  for (let i = 1; i <= maxPages; i += 1) {
    const page = await doc.getPage(i);
    const textContent = await page.getTextContent();
    let content = textContent.items
      .map((item: { str?: unknown }) => (typeof item.str === 'string' ? item.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

    // Scanned-image page (no embedded text): fall back to OCR so the page
    // still becomes searchable. English model; progress keeps moving.
    if (content.length < OCR_TEXT_THRESHOLD && ocrDone < MAX_OCR_PAGES) {
      try {
        const ocrText = await ocrPage(page);
        if (ocrText.length > content.length) content = ocrText;
        ocrDone += 1;
      } catch {
        // OCR unavailable/failed for this page — keep whatever text we have.
      }
    }

    pages.push({ pageNumber: i, content });
    // Release each page's resources as we go so a very large PDF does not hold
    // every parsed page in memory at once.
    try {
      await page.cleanup();
    } catch {
      // cleanup() is best-effort across pdf.js builds.
    }
    onProgress?.({ current: i, total: maxPages });
  }

  return pages;
}
