import { createHash } from 'node:crypto';
import { getSupabaseAdmin } from '../config/supabase.js';

export type InsightCacheKind =
  | 'vehicle_features'
  | 'vehicle_variants'
  | 'comparison'
  | 'variant_comparison';

export type InsightCacheRow<TPayload = unknown> = {
  id: string;
  owner_id: string;
  cache_key: string;
  kind: InsightCacheKind;
  payload: TPayload;
  source_hash: string;
  model: string;
  created_at: string;
  updated_at: string;
};

export function computeSourceHash(
  docs: { id: string; chunk_count: number | null }[],
  scopeTokens: string[] = [],
): string {
  const docPart = [...docs]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((d) => `${d.id}:${d.chunk_count ?? 0}`)
    .join('|');
  const scopePart = [...scopeTokens].sort().join(',');
  return createHash('sha256')
    .update(`${scopePart}::${docPart}`, 'utf8')
    .digest('hex');
}

export async function getValidCachedInsight<TPayload>(
  ownerId: string,
  cacheKey: string,
  expectedSourceHash: string,
): Promise<InsightCacheRow<TPayload> | null> {
  const { data, error } = await getSupabaseAdmin()
    .from('insight_cache')
    .select('*')
    .eq('owner_id', ownerId)
    .eq('cache_key', cacheKey)
    .eq('source_hash', expectedSourceHash)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to read insight cache: ${error.message}`);
  }
  return (data as InsightCacheRow<TPayload> | null) ?? null;
}

export async function upsertCachedInsight<TPayload>(input: {
  ownerId: string;
  cacheKey: string;
  kind: InsightCacheKind;
  payload: TPayload;
  sourceHash: string;
  model: string;
}): Promise<void> {
  const { error } = await getSupabaseAdmin()
    .from('insight_cache')
    .upsert(
      {
        owner_id: input.ownerId,
        cache_key: input.cacheKey,
        kind: input.kind,
        payload: input.payload,
        source_hash: input.sourceHash,
        model: input.model,
      },
      { onConflict: 'owner_id,cache_key' },
    );

  if (error) {
    throw new Error(`Failed to write insight cache: ${error.message}`);
  }
}
