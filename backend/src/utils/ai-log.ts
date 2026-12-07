import { getSupabaseAdmin } from '../config/supabase.js';
import { logger } from './logger.js';

export type AiLogKind =
  | 'chat'
  | 'extraction'
  | 'recommendation'
  | 'test_lab'
  | 'query_rewrite';

export type AiLogInput = {
  userId: string | null;
  kind: AiLogKind;
  model: string;
  success: boolean;
  errorCode?: string | null;
  latencyMs: number;
  retrievedCount?: number | null;
  topSimilarity?: number | null;
  evidenceStatus?: string | null;
};

/**
 * Persists metadata-only AI request telemetry into ai_request_logs.
 * Never stores prompts, answers, or chunk content.
 * Logging failures are caught and warned so they never break user requests.
 */
export async function logAiRequest(input: AiLogInput): Promise<void> {
  try {
    const safeLatency = Math.max(0, Math.round(input.latencyMs));
    const { error } = await getSupabaseAdmin().from('ai_request_logs').insert({
      user_id: input.userId,
      kind: input.kind,
      model: input.model,
      success: input.success,
      error_code: input.errorCode ?? null,
      latency_ms: safeLatency,
      retrieved_count: input.retrievedCount ?? null,
      top_similarity: input.topSimilarity ?? null,
      evidence_status: input.evidenceStatus ?? null,
    });

    if (error) {
      logger.warn({ err: error.message, kind: input.kind }, 'Failed to insert ai_request_logs');
    }
  } catch (err) {
    logger.warn(
      { err: err instanceof Error ? err.message : String(err), kind: input.kind },
      'Unexpected error writing ai_request_logs',
    );
  }
}
