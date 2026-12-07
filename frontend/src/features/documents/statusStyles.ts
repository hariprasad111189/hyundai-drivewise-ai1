import type { DocumentStatus } from '@/services/documents-api';

export const STATUS_LABELS: Record<DocumentStatus, string> = {
  uploaded: 'Uploaded',
  pending: 'Pending',
  processing: 'Processing',
  extracting: 'Extracting text',
  chunked: 'Extracted - awaiting embeddings',
  generating_embeddings: 'Embedding',
  indexing: 'Indexing',
  completed: 'Completed',
  failed: 'Failed',
};

export const STATUS_STAGE_TEXT: Record<DocumentStatus, string> = {
  uploaded: 'File stored',
  pending: 'Queued for processing',
  processing: 'Cleaning and chunking',
  extracting: 'Extracting page text',
  chunked: 'Text chunked — starting embeddings',
  generating_embeddings: 'Generating Gemini embeddings',
  indexing: 'Verifying and indexing vectors',
  completed: 'Ready for vector search',
  failed: 'Processing failed',
};

export const STATUS_BADGE_CLASS: Record<DocumentStatus, string> = {
  uploaded: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
  pending: 'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200',
  processing: 'bg-sky-100 text-sky-900 dark:bg-sky-500/20 dark:text-sky-200',
  extracting: 'bg-indigo-100 text-indigo-900 dark:bg-indigo-500/20 dark:text-indigo-200',
  chunked: 'bg-teal-100 text-teal-900 dark:bg-teal-500/20 dark:text-teal-200',
  generating_embeddings: 'bg-violet-100 text-violet-900 dark:bg-violet-500/20 dark:text-violet-200',
  indexing: 'bg-cyan-100 text-cyan-900 dark:bg-cyan-500/20 dark:text-cyan-200',
  completed: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-200',
  failed: 'bg-rose-100 text-rose-900 dark:bg-rose-500/20 dark:text-rose-200',
};

export function isNonTerminalStatus(status: DocumentStatus): boolean {
  return !['completed', 'failed'].includes(status);
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || Number.isNaN(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
