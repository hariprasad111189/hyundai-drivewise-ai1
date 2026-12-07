import { getSupabaseAdmin } from '../config/supabase.js';

export type SavedVehicleRow = {
  id: string;
  user_id: string;
  vehicle_id: string | null;
  vehicle_slug: string;
  variant_name: string | null;
  note: string | null;
  created_at: string;
};

export type RecentViewRow = {
  id: string;
  user_id: string;
  vehicle_slug: string;
  viewed_at: string;
};

export class DuplicateSavedVehicleError extends Error {
  constructor(message = 'This vehicle and variant is already saved in your garage.') {
    super(message);
    this.name = 'DuplicateSavedVehicleError';
  }
}

export async function insertSavedVehicle(input: {
  userId: string;
  vehicleId: string | null;
  vehicleSlug: string;
  variantName: string | null;
  note: string | null;
}): Promise<SavedVehicleRow> {
  const { data, error } = await getSupabaseAdmin()
    .from('saved_vehicles')
    .insert({
      user_id: input.userId,
      vehicle_id: input.vehicleId,
      vehicle_slug: input.vehicleSlug,
      variant_name: input.variantName,
      note: input.note,
    })
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505' || /duplicate key/i.test(error.message)) {
      throw new DuplicateSavedVehicleError();
    }
    throw new Error(`Failed to save vehicle to garage: ${error.message}`);
  }
  if (!data) {
    throw new Error('Failed to save vehicle to garage: unknown error');
  }
  return data as SavedVehicleRow;
}

export async function listSavedVehiclesForOwner(userId: string): Promise<SavedVehicleRow[]> {
  const { data, error } = await getSupabaseAdmin()
    .from('saved_vehicles')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`Failed to list saved vehicles: ${error.message}`);
  }
  return (data as SavedVehicleRow[] | null) ?? [];
}

export async function deleteSavedVehicleForOwner(id: string, userId: string): Promise<boolean> {
  const { data, error } = await getSupabaseAdmin()
    .from('saved_vehicles')
    .delete()
    .eq('id', id)
    .eq('user_id', userId)
    .select('id')
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to delete saved vehicle: ${error.message}`);
  }
  return Boolean(data);
}

export async function upsertRecentView(
  userId: string,
  vehicleSlug: string,
  maxKeep = 20,
): Promise<RecentViewRow> {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('recent_views')
    .upsert(
      {
        user_id: userId,
        vehicle_slug: vehicleSlug,
        viewed_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,vehicle_slug' },
    )
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Failed to record recent vehicle view: ${error?.message ?? 'unknown'}`);
  }

  // Keep only latest 20 recent views per user.
  const { data: overflow, error: listErr } = await admin
    .from('recent_views')
    .select('id')
    .eq('user_id', userId)
    .order('viewed_at', { ascending: false })
    .range(maxKeep, maxKeep + 100);

  if (!listErr && overflow && overflow.length > 0) {
    const idsToDelete = (overflow as { id: string }[]).map((r) => r.id);
    await admin.from('recent_views').delete().in('id', idsToDelete).eq('user_id', userId);
  }

  return data as RecentViewRow;
}

export async function listRecentViewsForOwner(
  userId: string,
  limit = 20,
): Promise<RecentViewRow[]> {
  const { data, error } = await getSupabaseAdmin()
    .from('recent_views')
    .select('*')
    .eq('user_id', userId)
    .order('viewed_at', { ascending: false })
    .limit(limit);

  if (error) {
    throw new Error(`Failed to list recent views: ${error.message}`);
  }
  return (data as RecentViewRow[] | null) ?? [];
}
