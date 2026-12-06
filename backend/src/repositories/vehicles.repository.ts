import { getSupabaseAdmin } from '../config/supabase.js';

export type VehicleCatalogRow = {
  id: string;
  brand: string;
  model: string;
  slug: string;
  body_style: string;
  created_at: string;
};

export type OwnerVehicleDocumentRow = {
  id: string;
  display_name: string;
  original_filename: string;
  vehicle_model: string | null;
  model_year: number | null;
  category: string;
  status: string;
  page_count: number | null;
  chunk_count: number | null;
  created_at: string;
};

export type VehicleVariantInsert = {
  vehicle_id: string;
  name: string;
  fuel_type: string | null;
  transmission: string | null;
  seating: number | null;
  source_document_id: string | null;
};

export async function listSeededVehicles(): Promise<VehicleCatalogRow[]> {
  const { data, error } = await getSupabaseAdmin()
    .from('vehicles')
    .select('*')
    .order('model', { ascending: true });

  if (error) {
    throw new Error(`Failed to load vehicles catalog: ${error.message}`);
  }
  return (data as VehicleCatalogRow[] | null) ?? [];
}

export async function findSeededVehicleBySlug(slug: string): Promise<VehicleCatalogRow | null> {
  const { data, error } = await getSupabaseAdmin()
    .from('vehicles')
    .select('*')
    .eq('slug', slug)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to look up vehicle: ${error.message}`);
  }
  return (data as VehicleCatalogRow | null) ?? null;
}

export async function listOwnerDocumentsForModels(
  ownerId: string,
  slugs: string[],
  options?: { completedOnly?: boolean },
): Promise<OwnerVehicleDocumentRow[]> {
  if (slugs.length === 0) return [];

  let query = getSupabaseAdmin()
    .from('documents')
    .select(
      'id, display_name, original_filename, vehicle_model, model_year, category, status, page_count, chunk_count, created_at',
    )
    .eq('owner_id', ownerId)
    .in('vehicle_model', slugs)
    .order('created_at', { ascending: false });

  if (options?.completedOnly) {
    query = query.eq('status', 'completed');
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Failed to load owner vehicle documents: ${error.message}`);
  }
  return (data as OwnerVehicleDocumentRow[] | null) ?? [];
}

export async function upsertVehicleVariants(
  vehicleId: string,
  variants: Omit<VehicleVariantInsert, 'vehicle_id'>[],
): Promise<void> {
  if (variants.length === 0) return;
  const admin = getSupabaseAdmin();

  const { data: existingRows, error: fetchErr } = await admin
    .from('vehicle_variants')
    .select('id, name')
    .eq('vehicle_id', vehicleId);

  if (fetchErr) {
    throw new Error(`Failed to read vehicle variants: ${fetchErr.message}`);
  }

  const byLowerName = new Map<string, string>();
  for (const row of (existingRows as { id: string; name: string }[] | null) ?? []) {
    byLowerName.set(row.name.trim().toLowerCase(), row.id);
  }

  for (const variant of variants) {
    const key = variant.name.trim().toLowerCase();
    const existingId = byLowerName.get(key);
    if (existingId) {
      const { error: updErr } = await admin
        .from('vehicle_variants')
        .update({
          fuel_type: variant.fuel_type,
          transmission: variant.transmission,
          seating: variant.seating,
          source_document_id: variant.source_document_id,
        })
        .eq('id', existingId);
      if (updErr) {
        throw new Error(`Failed to update vehicle variant: ${updErr.message}`);
      }
    } else {
      const { error: insErr } = await admin.from('vehicle_variants').insert({
        vehicle_id: vehicleId,
        name: variant.name.trim(),
        fuel_type: variant.fuel_type,
        transmission: variant.transmission,
        seating: variant.seating,
        source_document_id: variant.source_document_id,
      });
      if (insErr) {
        throw new Error(`Failed to insert vehicle variant: ${insErr.message}`);
      }
    }
  }
}
