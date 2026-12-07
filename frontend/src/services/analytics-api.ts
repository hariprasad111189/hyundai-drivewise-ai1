import { apiFetch } from './api';

export type AnalyticsDashboardResponse = {
  totals: {
    documents: number;
    completed: number;
    failed: number;
    processing: number;
  };
  extractedPages: number;
  indexedChunks: number;
  embeddedChunks: number;
  embeddingModels: string[];
  storageBytes: number;
  recentUploads: {
    id: string;
    displayName: string;
    vehicleModel: string | null;
    status: string;
    pageCount: number;
    chunkCount: number;
    createdAt: string;
  }[];
  recentConversations: {
    id: string;
    title: string;
    created_at: string;
    updated_at: string;
  }[];
  savedComparisonsCount: number;
  aiRequestsLast7Days: number;
};

export type AnalyticsDocumentsResponse = {
  documents: {
    id: string;
    displayName: string;
    vehicleModel: string | null;
    status: string;
    pageCount: number;
    emptyPagesCount: number;
    emptyPageRatio: number;
    chunkCount: number;
    embeddedChunks: number;
    embeddedPercent: number;
    processingTimeMs: number | null;
    createdAt: string;
  }[];
  chunksPerModel: {
    vehicleModel: string;
    chunkCount: number;
    embeddedCount: number;
  }[];
  documentsByStatus: {
    status: string;
    count: number;
  }[];
};

export type AnalyticsRetrievalResponse = {
  windowDays: number;
  totalRequests: number;
  requestsPerDay: {
    date: string;
    total: number;
    success: number;
    failed: number;
  }[];
  successRate: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
  avgRetrievedCount: number;
  avgTopSimilarity: number;
  evidenceStatusDistribution: {
    documented: number;
    partial: number;
    not_found: number;
  };
  requestsByKind: {
    kind: string;
    count: number;
  }[];
  failedErrorCodes: {
    code: string;
    count: number;
  }[];
  lowConfidenceCount: number;
};

export function fetchAnalyticsDashboard(): Promise<AnalyticsDashboardResponse> {
  return apiFetch('/api/analytics/dashboard');
}

export function fetchAnalyticsDocuments(): Promise<AnalyticsDocumentsResponse> {
  return apiFetch('/api/analytics/documents');
}

export function fetchAnalyticsRetrieval(days: 7 | 30 = 7): Promise<AnalyticsRetrievalResponse> {
  return apiFetch(`/api/analytics/retrieval?days=${days}`);
}
