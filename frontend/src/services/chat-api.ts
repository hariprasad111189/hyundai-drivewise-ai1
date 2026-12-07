import { apiFetch } from './api';

export type EvidenceStatus = 'documented' | 'partial' | 'not_found';

export type CitationItem = {
  sourceId: string;
  chunkId?: string;
  documentId: string;
  documentName: string;
  vehicleModel: string | null;
  modelYear: number | null;
  pageStart: number | null;
  pageEnd: number | null;
  similarity: number;
  excerpt: string;
};

export type RetrievalTrace = {
  rewrittenQuery: string;
  detectedModels: string[];
  intent: string;
  retrievedCount: number;
  chunks: {
    sourceId: string;
    document: string;
    pages: string;
    similarity: number;
    excerpt: string;
  }[];
  confidence: {
    bestScore: number;
    top3MeanScore: number;
    modelCoverage: Record<string, number>;
    missingModels: string[];
  };
  chatModel: string;
  embeddingModel: string;
  retrievalMs: number;
  generationMs: number;
  totalMs: number;
};

export type ConversationItem = {
  id: string;
  user_id: string;
  title: string;
  message_count?: number;
  created_at: string;
  updated_at: string;
};

export type MessageSourceRow = {
  id: string;
  message_id: string;
  document_id: string | null;
  chunk_id: string | null;
  page_number: number | null;
  similarity: number | null;
  excerpt: string | null;
  created_at: string;
};

export type ChatMessageItem = {
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  metadata: {
    evidenceStatus?: EvidenceStatus;
    citations?: CitationItem[];
    followUps?: string[];
    missingInformation?: string[];
    detectedModels?: string[];
    trace?: RetrievalTrace;
  };
  created_at: string;
  sources?: MessageSourceRow[];
};

export type ChatReplyResponse = {
  conversationId: string;
  message: ChatMessageItem;
  citations: CitationItem[];
  evidenceStatus: EvidenceStatus;
  followUps: string[];
  trace: RetrievalTrace;
};

export type ConversationListResponse = {
  items: ConversationItem[];
  page: number;
  pageSize: number;
  total: number;
};

export type ConversationDetailResponse = {
  conversation: ConversationItem;
  messages: ChatMessageItem[];
};

const CHAT_TIMEOUT_MS = 60_000;

export async function sendChatMessage(body: {
  conversationId?: string;
  message: string;
}): Promise<ChatReplyResponse> {
  return apiFetch<ChatReplyResponse>(
    '/api/chat',
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
    CHAT_TIMEOUT_MS,
  );
}

export async function listConversations(
  page = 1,
  pageSize = 30,
  q?: string,
): Promise<ConversationListResponse> {
  const search = q && q.trim() ? `&q=${encodeURIComponent(q.trim())}` : '';
  return apiFetch<ConversationListResponse>(
    `/api/conversations?page=${page}&pageSize=${pageSize}${search}`,
  );
}

export async function fetchConversation(id: string): Promise<ConversationDetailResponse> {
  return apiFetch<ConversationDetailResponse>(`/api/conversations/${id}`);
}

export async function renameConversation(id: string, title: string): Promise<ConversationItem> {
  return apiFetch<ConversationItem>(`/api/conversations/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ title }),
  });
}

export async function deleteConversation(id: string): Promise<{ deleted: true }> {
  return apiFetch<{ deleted: true }>(`/api/conversations/${id}`, {
    method: 'DELETE',
  });
}
