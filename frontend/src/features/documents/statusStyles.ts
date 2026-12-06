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
  uploaded: 'bg-slate-100 text-slate-700',
  pending: 'bg-amber-100 text-amber-800',
  processing: 'bg-sky-100 text-sky-800',
  extracting: 'bg-indigo-100 text-indigo-800',
  chunked: 'bg-teal-100 text-teal-800',
  generating_embeddings: 'bg-violet-100 text-violet-800',
  indexing: 'bg-cyan-100 text-cyan-800',
  completed: 'bg-emerald-100 text-emerald-800',
  failed: 'bg-rose-100 text-rose-800',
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
