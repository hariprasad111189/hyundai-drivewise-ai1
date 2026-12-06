export const DOCUMENT_STATUSES = [
  'uploaded',
  'pending',
  'processing',
  'extracting',
  'chunked',
  'generating_embeddings',
  'indexing',
  'completed',
  'failed',
] as const;

export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

export const PROCESSING_STATUSES: DocumentStatus[] = [
  'processing',
  'extracting',
  'generating_embeddings',
  'indexing',
];

export const DOCUMENT_CATEGORIES = [
  'brochure',
  'variant_features',
  'technical_specs',
  'price_list',
  'warranty',
  'accessories',
  'owner_manual',
  'other',
] as const;

export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

export const VEHICLE_MODELS = ['alcazar', 'creta', 'i20', 'aura', 'other'] as const;

export type VehicleModelSlug = (typeof VEHICLE_MODELS)[number];

export const JOB_STATUSES = ['queued', 'running', 'completed', 'failed'] as const;

export type JobStatus = (typeof JOB_STATUSES)[number];

export interface DocumentRow {
  id: string;
  owner_id: string;
  vehicle_id: string | null;
  original_filename: string;
  display_name: string;
  vehicle_model: string | null;
  model_year: number | null;
  variant_coverage: string | null;
  category: string;
  storage_path: string;
  file_size_bytes: number | null;
  mime_type: string | null;
  file_hash: string;
  status: DocumentStatus;
  progress: number;
  page_count: number | null;
  chunk_count: number | null;
  error_message: string | null;
  published_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProcessingJobRow {
  id: string;
  document_id: string;
  status: JobStatus;
  attempt: number;
  started_at: string | null;
  finished_at: string | null;
  error_message: string | null;
  metrics: Record<string, unknown>;
  created_at: string;
}

export interface DocumentDto {
  id: string;
  owner_id: string;
  vehicle_id: string | null;
  original_filename: string;
  display_name: string;
  vehicle_model: string | null;
  model_year: number | null;
  variant_coverage: string | null;
  category: string;
  storage_path: string;
  file_size_bytes: number | null;
  mime_type: string | null;
  file_hash: string;
  status: DocumentStatus;
  progress: number;
  page_count: number | null;
  chunk_count: number | null;
  error_message: string | null;
  published_date: string | null;
  created_at: string;
  updated_at: string;
  latest_job?: ProcessingJobRow | null;
  embedded_chunks?: number;
  embedding_model?: string | null;
}

export interface DocumentListResult {
  items: DocumentDto[];
  page: number;
  pageSize: number;
  total: number;
}

export interface DocumentStats {
  total: number;
  by_status: Record<string, number>;
  total_storage_bytes: number;
}

export interface DocumentStatusDto {
  status: DocumentStatus;
  progress: number;
  page_count: number | null;
  chunk_count: number | null;
  embedded_chunks: number;
  embedding_model: string | null;
  error_message: string | null;
}
