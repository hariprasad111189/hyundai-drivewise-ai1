import { getSupabaseAdmin } from '../config/supabase.js';
import type { CustomerPreferences } from '../services/recommendations/preferences.js';

export type RecommendationRow<TPayload = unknown> = {
  id: string;
  user_id: string;
  payload: TPayload;
  created_at: string;
  updated_at: string;
};

export type CustomerPreferenceRow = {
  id: string;
  user_id: string;
  payload: CustomerPreferences;
  created_at: string;
  updated_at: string;
};

export type SavedComparisonRow<TPayload = unknown> = {
  id: string;
  user_id: string;
  title: string | null;
  payload: TPayload;
  created_at: string;
  updated_at: string;
};

export async function upsertCustomerPreferences(
  userId: string,
  preferences: CustomerPreferences,
): Promise<CustomerPreferenceRow> {
  const { data, error } = await getSupabaseAdmin()
    .from('customer_preferences')
    .upsert(
      { user_id: userId, payload: preferences },
      { onConflict: 'user_id' },
    )
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Failed to save customer preferences: ${error?.message ?? 'unknown'}`);
  }
  return data as CustomerPreferenceRow;
}

export async function getLatestCustomerPreferences(
  userId: string,
): Promise<CustomerPreferenceRow | null> {
  const { data, error } = await getSupabaseAdmin()
    .from('customer_preferences')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load customer preferences: ${error.message}`);
  }
  return (data as CustomerPreferenceRow | null) ?? null;
}

export async function insertRecommendation<TPayload>(
  userId: string,
  payload: TPayload,
): Promise<RecommendationRow<TPayload>> {
  const { data, error } = await getSupabaseAdmin()
    .from('recommendations')
    .insert({ user_id: userId, payload })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Failed to save recommendation: ${error?.message ?? 'unknown'}`);
  }
  return data as RecommendationRow<TPayload>;
}

export async function listRecommendationsForOwner<TPayload = unknown>(
  userId: string,
  page: number,
  pageSize: number,
): Promise<{ items: RecommendationRow<TPayload>[]; total: number }> {
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const { data, error, count } = await getSupabaseAdmin()
    .from('recommendations')
    .select('*', { count: 'exact' })
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .range(from, to);

  if (error) {
    throw new Error(`Failed to list recommendations: ${error.message}`);
  }
  return {
    items: (data as RecommendationRow<TPayload>[] | null) ?? [],
    total: count ?? 0,
  };
}

export async function findRecommendationForOwner<TPayload = unknown>(
  id: string,
  userId: string,
): Promise<RecommendationRow<TPayload> | null> {
  const { data, error } = await getSupabaseAdmin()
    .from('recommendations')
    .select('*')
    .eq('id', id)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load recommendation: ${error.message}`);
  }
  return (data as RecommendationRow<TPayload> | null) ?? null;
}

export async function deleteRecommendationForOwner(
  id: string,
  userId: string,
): Promise<boolean> {
  const { data, error } = await getSupabaseAdmin()
    .from('recommendations')
    .delete()
    .eq('id', id)
    .eq('user_id', userId)
    .select('id')
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to delete recommendation: ${error.message}`);
  }
  return Boolean(data);
}

export async function insertSavedComparison<TPayload>(
  userId: string,
  title: string,
  payload: TPayload,
): Promise<SavedComparisonRow<TPayload>> {
  const { data, error } = await getSupabaseAdmin()
    .from('saved_comparisons')
    .insert({ user_id: userId, title, payload })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Failed to save comparison: ${error?.message ?? 'unknown'}`);
  }
  return data as SavedComparisonRow<TPayload>;
}

export async function listSavedComparisonsForOwner<TPayload = unknown>(
  userId: string,
  page: number,
  pageSize: number,
): Promise<{ items: SavedComparisonRow<TPayload>[]; total: number }> {
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const { data, error, count } = await getSupabaseAdmin()
    .from('saved_comparisons')
    .select('*', { count: 'exact' })
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
    .range(from, to);

  if (error) {
    throw new Error(`Failed to list saved comparisons: ${error.message}`);
  }
  return {
    items: (data as SavedComparisonRow<TPayload>[] | null) ?? [],
    total: count ?? 0,
  };
}

export async function findSavedComparisonForOwner<TPayload = unknown>(
  id: string,
  userId: string,
): Promise<SavedComparisonRow<TPayload> | null> {
  const { data, error } = await getSupabaseAdmin()
    .from('saved_comparisons')
    .select('*')
    .eq('id', id)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load saved comparison: ${error.message}`);
  }
  return (data as SavedComparisonRow<TPayload> | null) ?? null;
}

export async function deleteSavedComparisonForOwner(
  id: string,
  userId: string,
): Promise<boolean> {
  const { data, error } = await getSupabaseAdmin()
    .from('saved_comparisons')
    .delete()
    .eq('id', id)
    .eq('user_id', userId)
    .select('id')
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to delete saved comparison: ${error.message}`);
  }
  return Boolean(data);
}
