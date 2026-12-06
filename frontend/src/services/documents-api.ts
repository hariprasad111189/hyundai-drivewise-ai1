import { ApiError, apiFetch } from './api';
import { supabase } from './supabase';

export type DocumentStatus =
  | 'uploaded'
  | 'pending'
  | 'processing'
  | 'extracting'
  | 'generating_embeddings'
  | 'indexing'
  | 'completed'
  | 'failed';

export type DocumentCategory =
  | 'brochure'
  | 'variant_features'
  | 'technical_specs'
  | 'price_list'
  | 'warranty'
  | 'accessories'
  | 'owner_manual'
  | 'other';

export type VehicleModel = 'alcazar' | 'creta' | 'i20' | 'aura' | 'other';

export interface DocumentItem {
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
  latest_job?: ProcessingJob | null;
}

export interface ProcessingJob {
  id: string;
  document_id: string;
  status: string;
  attempt: number;
  started_at: string | null;
  finished_at: string | null;
  error_message: string | null;
  metrics: Record<string, unknown>;
  created_at: string;
}

export interface DocumentListResponse {
  items: DocumentItem[];
  page: number;
  pageSize: number;
  total: number;
}

export interface DocumentStats {
  total: number;
  by_status: Record<string, number>;
  total_storage_bytes: number;
}

export interface ListDocumentsParams {
  page?: number;
  pageSize?: number;
  status?: DocumentStatus;
  model?: string;
  category?: DocumentCategory;
  q?: string;
}

function getBaseUrl(): string {
  return import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') || 'http://localhost:4000';
}

export async function listDocuments(
  params: ListDocumentsParams = {},
): Promise<DocumentListResponse> {
  const search = new URLSearchParams();
  if (params.page) search.set('page', String(params.page));
  if (params.pageSize) search.set('pageSize', String(params.pageSize));
  if (params.status) search.set('status', params.status);
  if (params.model) search.set('model', params.model);
  if (params.category) search.set('category', params.category);
  if (params.q) search.set('q', params.q);
  const qs = search.toString();
  return apiFetch<DocumentListResponse>(`/api/documents${qs ? `?${qs}` : ''}`);
}

export async function fetchDocumentStats(): Promise<DocumentStats> {
  return apiFetch<DocumentStats>('/api/documents/stats');
}

export async function fetchDocument(id: string): Promise<DocumentItem> {
  return apiFetch<DocumentItem>(`/api/documents/${id}`);
}

export async function updateDocument(
  id: string,
  body: {
    display_name?: string;
    vehicle_model?: VehicleModel;
    model_year?: number | null;
    variant_coverage?: string | null;
    category?: DocumentCategory;
    published_date?: string | null;
  },
): Promise<DocumentItem> {
  return apiFetch<DocumentItem>(`/api/documents/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}

export async function deleteDocument(id: string): Promise<{
  deleted: true;
  storage_deleted: boolean;
  storage_error: string | null;
}> {
  return apiFetch(`/api/documents/${id}`, { method: 'DELETE' });
}

export async function reprocessDocument(id: string): Promise<DocumentItem> {
  return apiFetch<DocumentItem>(`/api/documents/${id}/reprocess`, { method: 'POST' });
}

export async function fetchPreviewUrl(id: string): Promise<{ url: string; expires_in: number }> {
  return apiFetch(`/api/documents/${id}/preview`);
}

export async function fetchDownloadUrl(id: string): Promise<{ url: string; expires_in: number }> {
  return apiFetch(`/api/documents/${id}/download`);
}

export async function downloadDocumentFile(document: DocumentItem): Promise<void> {
  const result = await fetchDownloadUrl(document.id);
  window.open(result.url, '_blank', 'noopener,noreferrer');
}

export async function fetchDocumentHistory(
  id: string,
): Promise<{ items: ProcessingJob[] }> {
  return apiFetch(`/api/documents/${id}/history`);
}

export function uploadDocument(
  form: FormData,
  onProgress?: (percent: number) => void,
): Promise<DocumentItem> {
  return new Promise((resolve, reject) => {
    void (async () => {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        reject(new ApiError(401, 'UNAUTHORIZED', 'Authentication required'));
        return;
      }

      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${getBaseUrl()}/api/documents/upload`);
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.setRequestHeader('Accept', 'application/json');

      xhr.upload.onprogress = (event) => {
        if (!onProgress || !event.lengthComputable) return;
        onProgress(Math.round((event.loaded / event.total) * 100));
      };

      xhr.onload = () => {
        try {
          const body = JSON.parse(xhr.responseText) as {
            success: boolean;
            data?: DocumentItem;
            error?: { code: string; message: string };
          };

          if (xhr.status === 401) {
            void supabase.auth.signOut().then(() => {
              window.location.assign('/login');
            });
            reject(new ApiError(401, 'UNAUTHORIZED', body.error?.message ?? 'Unauthorized'));
            return;
          }

          if (!body.success || !body.data) {
            reject(
              new ApiError(
                xhr.status,
                body.error?.code ?? 'HTTP_ERROR',
                body.error?.message ?? 'Upload failed',
              ),
            );
            return;
          }

          resolve(body.data);
        } catch {
          reject(new ApiError(xhr.status, 'INVALID_JSON', 'Invalid upload response'));
        }
      };

      xhr.onerror = () => {
        reject(new ApiError(0, 'NETWORK_ERROR', 'Unable to reach the API'));
      };

      xhr.send(form);
    })();
  });
}
