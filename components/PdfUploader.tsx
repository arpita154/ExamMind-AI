'use client';

import { useCallback, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  FileText,
  FileUp,
  Loader2,
  RotateCcw,
  ScanLine,
  Search,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import type { IngestPhase, IngestProgress, IngestResult } from '@/lib/document-store';
import {
  LARGE_PDF_BYTES,
  PDF_PAGE_LABEL,
  PDF_SIZE_LABEL,
  checkPdfSize,
  formatBytes,
} from '@/lib/upload-limits';

interface PdfUploaderProps {
  onUploadComplete: (documentId: string, filename: string) => void;
  compact?: boolean;
}

type UploadState = 'idle' | 'dragging' | 'uploading' | 'success' | 'error';

const STEPS: { key: IngestPhase; label: string; icon: typeof FileUp }[] = [
  { key: 'creating', label: 'Create record', icon: FileUp },
  { key: 'extracting', label: 'Read pages', icon: ScanLine },
  { key: 'saving', label: 'Save text', icon: Database },
  { key: 'indexing', label: 'Build index', icon: Search },
];

function overallPercent(phase: IngestPhase, progress: IngestProgress | null): number {
  if (phase === 'creating') return 6;
  if (phase === 'extracting') {
    if (!progress || progress.total === 0) return 12;
    return 12 + Math.round((progress.current / progress.total) * 63);
  }
  if (phase === 'saving') return 80;
  return 92;
}

export function PdfUploader({ onUploadComplete, compact = false }: PdfUploaderProps) {
  const [state, setState] = useState<UploadState>('idle');
  const [phase, setPhase] = useState<IngestPhase>('creating');
  const [progress, setProgress] = useState<IngestProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [showDetail, setShowDetail] = useState(false);
  const [filename, setFilename] = useState<string | null>(null);
  const [fileSize, setFileSize] = useState<number | null>(null);
  const [result, setResult] = useState<IngestResult | null>(null);
  const [caution, setCaution] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const reset = useCallback(() => {
    setState('idle');
    setError(null);
    setErrorDetail(null);
    setShowDetail(false);
    setFilename(null);
    setFileSize(null);
    setResult(null);
    setProgress(null);
    setCaution(null);
    setPhase('creating');
  }, []);

  const handleFile = useCallback(
    async (file: File) => {
      setError(null);
      setErrorDetail(null);
      setShowDetail(false);
      setResult(null);
      setCaution(null);
      setFilename(file.name);
      setFileSize(file.size);

      if (!file.name.toLowerCase().endsWith('.pdf')) {
        setState('error');
        setError('That file is not a PDF.');
        setErrorDetail('Only .pdf files can be read. Convert the document to PDF and try again.');
        return;
      }

      const sizeCheck = checkPdfSize(file.size);
      if (!sizeCheck.ok) {
        setState('error');
        setError(sizeCheck.error ?? 'That file is too large to upload.');
        return;
      }

      setState('uploading');
      setPhase('creating');
      setProgress(null);

      if (file.size > LARGE_PDF_BYTES) {
        setCaution(
          `${formatBytes(file.size)} is a very large file. Text is extracted in this browser, so it can take a while and needs free memory on this device.`
        );
      }

      try {
        const { uploadDocument } = await import('@/lib/api');
        const uploaded = await uploadDocument(file, 'NOTES', 'General', (next, nextProgress) => {
          setPhase(next);
          if (nextProgress) setProgress(nextProgress);
        });

        setResult(uploaded);
        setState('success');
        onUploadComplete(uploaded.documentId, file.name);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Upload failed. Please try again.';
        setState('error');
        setError(
          /scanned|no extractable text|OCR/i.test(message)
            ? 'No readable text found in this PDF.'
            : 'The document could not be saved.'
        );
        setErrorDetail(message);
      }
    },
    [onUploadComplete]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setState('idle');
      const file = e.dataTransfer.files?.[0];
      if (file) handleFile(file);
    },
    [handleFile]
  );

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) handleFile(file);
      e.target.value = '';
    },
    [handleFile]
  );

  /* ----------------------------------------------------------- uploading -- */
  if (state === 'uploading') {
    const percent = overallPercent(phase, progress);
    const currentIndex = STEPS.findIndex((step) => step.key === phase);

    return (
      <div
        className={cn(
          'rounded-xl border border-primary/25 bg-gradient-to-b from-primary/5 to-background p-6',
          compact ? 'py-5' : 'py-7'
        )}
      >
        <div className="mb-5 flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10">
            <FileText className="h-5 w-5 text-primary" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{filename}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {fileSize ? formatBytes(fileSize) : 'PDF'}
              {progress && phase === 'extracting'
                ? ` · page ${progress.current} of ${progress.total}`
                : ''}
            </p>
          </div>
          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
            {percent}%
          </span>
        </div>

        <div className="mb-5 h-2 overflow-hidden rounded-full bg-secondary">
          <div
            className="h-full rounded-full bg-primary transition-all duration-300 ease-out"
            style={{ width: `${percent}%` }}
          />
        </div>

        <ol className="space-y-2">
          {STEPS.map((step, index) => {
            const done = index < currentIndex;
            const active = index === currentIndex;
            const Icon = step.icon;
            return (
              <li key={step.key} className="flex items-center gap-2 text-xs">
                <span
                  className={cn(
                    'flex h-6 w-6 items-center justify-center rounded-full border',
                    done
                      ? 'border-success/40 bg-success/15 text-success'
                      : active
                        ? 'border-primary/40 bg-primary/10 text-primary'
                        : 'border-border bg-muted text-muted-foreground'
                  )}
                >
                  {done ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : active ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Icon className="h-3.5 w-3.5" />
                  )}
                </span>
                <span
                  className={cn(
                    done || active ? 'font-medium text-foreground' : 'text-muted-foreground'
                  )}
                >
                  {step.label}
                </span>
              </li>
            );
          })}
        </ol>

        {caution && (
          <p className="mt-4 flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/5 px-3 py-2 text-xs text-warning">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {caution}
          </p>
        )}
      </div>
    );
  }

  /* ------------------------------------------------------------- success -- */
  if (state === 'success' && result) {
    const indexed = result.vector.status === 'indexed';
    const textChunks = result.vector.status === 'text' ? result.vector.chunkCount : 0;
    return (
      <div
        className={cn(
          'rounded-xl border border-success/30 bg-success/5 p-6',
          compact ? 'py-5' : 'py-6'
        )}
      >
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-success/15">
            <CheckCircle2 className="h-5 w-5 text-success" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Uploaded</p>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">{filename}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {result.pageCount} {result.pageCount === 1 ? 'page' : 'pages'} extracted
              {indexed ? ` · ${result.vector.chunkCount} search chunks` : ''}
              {textChunks > 0 ? ` · ${textChunks} text chunks saved` : ''}
            </p>
          </div>
        </div>

        {result.status === 'FAILED' && (
          <p className="mt-3 flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/5 px-3 py-2 text-xs text-warning">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            No readable text was found — OCR was attempted on scanned pages but found no text. Try a clearer scan.
          </p>
        )}

        <div className="mt-4 flex gap-2">
          <Button size="sm" variant="outline" onClick={reset} className="gap-1.5">
            <UploadCloud className="h-3.5 w-3.5" />
            Upload another
          </Button>
        </div>
      </div>
    );
  }

  /* --------------------------------------------------------------- error -- */
  if (state === 'error') {
    return (
      <div
        className={cn(
          'rounded-xl border border-destructive/30 bg-destructive/5 p-6',
          compact ? 'py-5' : 'py-6'
        )}
      >
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-destructive/10">
            <AlertCircle className="h-5 w-5 text-destructive" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-destructive">{error}</p>
            {filename && <p className="mt-0.5 truncate text-xs text-muted-foreground">{filename}</p>}
          </div>
        </div>

        {errorDetail && (
          <div className="mt-3">
            <button
              type="button"
              onClick={() => setShowDetail((v) => !v)}
              className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              {showDetail ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              Technical details
            </button>
            {showDetail && (
              <pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-muted/60 p-2.5 text-[11px] leading-relaxed text-muted-foreground">
                {errorDetail}
              </pre>
            )}
          </div>
        )}

        <div className="mt-4">
          <Button size="sm" variant="outline" onClick={reset} className="gap-1.5">
            <RotateCcw className="h-3.5 w-3.5" />
            Try again
          </Button>
        </div>
      </div>
    );
  }

  /* --------------------------------------------------------------- idle --- */
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setState('dragging');
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        setState('idle');
      }}
      onDrop={handleDrop}
      onClick={() => inputRef.current?.click()}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      className={cn(
        'group relative cursor-pointer rounded-xl border-2 border-dashed text-center transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
        compact ? 'p-6' : 'p-8',
        state === 'dragging'
          ? 'scale-[1.01] border-primary bg-primary/5'
          : 'border-border hover:border-primary/40 hover:bg-muted/50'
      )}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={handleChange}
      />

      <div
        className={cn(
          'mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-xl transition-all duration-300',
          state === 'dragging' ? 'scale-110 bg-primary/15' : 'bg-muted group-hover:bg-primary/10'
        )}
      >
        <UploadCloud
          className={cn(
            'h-7 w-7 transition-colors',
            state === 'dragging' ? 'text-primary' : 'text-muted-foreground group-hover:text-primary'
          )}
        />
      </div>

      <p className="text-sm font-semibold">
        {state === 'dragging' ? 'Drop your PDF here' : 'Drag & drop your PDF here'}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        or click to browse — up to {PDF_SIZE_LABEL}, first {PDF_PAGE_LABEL}
      </p>

      <div className="mt-4 flex items-center justify-center gap-3 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <ShieldCheck className="h-3 w-3" />
          Processed in your browser
        </span>
        <span className="text-border">|</span>
        <span>Text-based PDFs</span>
      </div>
    </div>
  );
}
