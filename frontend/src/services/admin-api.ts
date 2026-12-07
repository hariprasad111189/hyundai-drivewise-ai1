import { apiFetch } from './api';

export type AdminOverviewResponse = {
  users: number;
  totalDocuments: number;
  documentsByStatus: Record<string, number>;
  chunks: number;
  jobsByStatus: Record<string, number>;
  failedJobs: number;
  aiRequests7Days: number;
  testLabRunsCount: number;
};

export type AdminUserItem = {
  id: string;
  email: string;
  fullName: string | null;
  role: 'user' | 'admin';
  createdAt: string;
  documentCount: number;
};

export type AdminDocumentItem = {
  id: string;
  owner_id: string;
  owner_email: string | null;
  display_name: string;
  original_filename: string;
  vehicle_model: string | null;
  category: string;
  status: string;
  progress: number;
  page_count: number | null;
  chunk_count: number | null;
  error_message: string | null;
  file_size_bytes: number | null;
  created_at: string;
  updated_at: string;
};

export type AdminJobItem = {
  id: string;
  document_id: string;
  status: string;
  attempt: number;
  started_at: string | null;
  finished_at: string | null;
  error_message: string | null;
  metrics: Record<string, unknown>;
  created_at: string;
};

export type AdminAuditLogItem = {
  id: string;
  user_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
};

export function fetchAdminOverview(): Promise<AdminOverviewResponse> {
  return apiFetch('/api/admin/overview');
}

export function fetchAdminUsers(
  page = 1,
  pageSize = 20,
): Promise<{ items: AdminUserItem[]; page: number; pageSize: number; total: number }> {
  return apiFetch(`/api/admin/users?page=${page}&pageSize=${pageSize}`);
}

export function updateAdminUserRole(
  userId: string,
  role: 'user' | 'admin',
): Promise<{ item: AdminUserItem }> {
  return apiFetch(`/api/admin/users/${userId}/role`, {
    method: 'PATCH',
    body: JSON.stringify({ role }),
  });
}

export function fetchAdminDocuments(
  page = 1,
  pageSize = 20,
): Promise<{ items: AdminDocumentItem[]; page: number; pageSize: number; total: number }> {
  return apiFetch(`/api/admin/documents?page=${page}&pageSize=${pageSize}`);
}

export function fetchAdminJobs(
  page = 1,
  pageSize = 20,
  status?: string,
): Promise<{ items: AdminJobItem[]; page: number; pageSize: number; total: number }> {
  const qs = status ? `&status=${encodeURIComponent(status)}` : '';
  return apiFetch(`/api/admin/jobs?page=${page}&pageSize=${pageSize}${qs}`);
}

export function retryAdminJob(jobId: string): Promise<{ item: AdminJobItem }> {
  return apiFetch(`/api/admin/jobs/${jobId}/retry`, {
    method: 'POST',
  });
}

export function fetchAdminAuditLogs(params: {
  page?: number;
  pageSize?: number;
  action?: string;
  userId?: string;
}): Promise<{ items: AdminAuditLogItem[]; page: number; pageSize: number; total: number }> {
  const query = new URLSearchParams();
  query.set('page', String(params.page ?? 1));
  query.set('pageSize', String(params.pageSize ?? 20));
  if (params.action) query.set('action', params.action);
  if (params.userId) query.set('userId', params.userId);
  return apiFetch(`/api/admin/audit-logs?${query.toString()}`);
}
