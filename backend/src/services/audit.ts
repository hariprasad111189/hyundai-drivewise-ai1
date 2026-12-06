import { getSupabaseAdmin } from '../config/supabase.js';

type AuditInput = {
  userId: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
};

/** Inserts an audit_logs row via the service-role client (RLS bypass). */
export async function writeAuditLog(input: AuditInput): Promise<void> {
  const { error } = await getSupabaseAdmin().from('audit_logs').insert({
    user_id: input.userId,
    action: input.action,
    entity_type: input.entityType,
    entity_id: input.entityId ?? null,
    metadata: input.metadata ?? {},
  });

  if (error) {
    throw new Error(`Failed to write audit log: ${error.message}`);
  }
}
