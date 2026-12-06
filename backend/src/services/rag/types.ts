export const KNOWN_VEHICLE_MODELS = ['alcazar', 'creta', 'i20', 'aura'] as const;
export type KnownVehicleModel = (typeof KNOWN_VEHICLE_MODELS)[number];

export const QUERY_INTENTS = [
  'feature_list',
  'spec_lookup',
  'comparison',
  'variant_comparison',
  'recommendation',
  'general_education',
  'out_of_scope',
] as const;
export type QueryIntent = (typeof QUERY_INTENTS)[number];

export type EvidenceStatus = 'documented' | 'partial' | 'not_found';

export type HistoryTurn = {
  role: 'user' | 'assistant';
  content: string;
  metadata?: Record<string, unknown>;
};

export type QueryUnderstandingResult = {
  rewrittenQuery: string;
  detectedModels: string[];
  unknownModels: string[];
  intent: QueryIntent;
  asksPriceOrWarranty: boolean;
  needsBrochureEvidence: boolean;
};

export type RetrievedChunk = {
  sourceId: string;
  chunkId: string;
  documentId: string;
  documentName: string;
  vehicleModel: string | null;
  modelYear: number | null;
  pageStart: number | null;
  pageEnd: number | null;
  similarity: number;
  ftsRank: number;
  rrfScore: number;
  content: string;
  variant: string | null;
};

export type RetrievalConfidence = {
  bestScore: number;
  top3MeanScore: number;
  modelCoverage: Record<string, number>;
  missingModels: string[];
};

export type BuiltContext = {
  text: string;
  includedChunks: RetrievedChunk[];
  truncated: boolean;
};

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

export type GeneratedClaim = {
  text: string;
  source_ids: string[];
};

export type GeneratedAnswerPayload = {
  answer_markdown: string;
  claims: GeneratedClaim[];
  evidence_status: EvidenceStatus;
  missing_information: string[];
  follow_up_suggestions: string[];
  question_type: string;
};

export type RetrievalTrace = {
  rewrittenQuery: string;
  detectedModels: string[];
  intent: QueryIntent;
  retrievedCount: number;
  chunks: {
    sourceId: string;
    document: string;
    pages: string;
    similarity: number;
    excerpt: string;
  }[];
  confidence: RetrievalConfidence;
  chatModel: string;
  embeddingModel: string;
  retrievalMs: number;
  generationMs: number;
  totalMs: number;
};

export type RagChatResult = {
  answerMarkdown: string;
  evidenceStatus: EvidenceStatus;
  citations: CitationItem[];
  followUps: string[];
  missingInformation: string[];
  trace: RetrievalTrace;
  detectedModels: string[];
};
