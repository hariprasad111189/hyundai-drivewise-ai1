import { getSupabaseAdmin } from '../../config/supabase.js';
import { kickDocumentWorker } from '../../jobs/document-worker.js';
import { AppError } from '../../middleware/error-handler.js';
import {
  insertProcessingJob,
  resetDocumentForReprocess,
} from '../../repositories/document.repository.js';
import { writeAuditLog } from '../audit.js';

export async function getAdminOverview() {
  const admin = getSupabaseAdmin();
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const [usersRes, docsRes, chunksRes, jobsRes, ai7Res, testLabRes] = await Promise.all([
    admin.from('profiles').select('id', { count: 'exact', head: true }),
    admin.from('documents').select('status'),
    admin.from('document_chunks').select('id', { count: 'exact', head: true }),
    admin.from('document_processing_jobs').select('status'),
    admin
      .from('ai_request_logs')
      .select('id', { count: 'exact', head: true })
      .gte('created_at', sevenDaysAgo),
    admin.from('test_lab_runs').select('id', { count: 'exact', head: true }),
  ]);

  if (usersRes.error) throw new Error(`Failed to count users: ${usersRes.error.message}`);
  if (docsRes.error) throw new Error(`Failed to load document statuses: ${docsRes.error.message}`);
  if (chunksRes.error) throw new Error(`Failed to count chunks: ${chunksRes.error.message}`);
  if (jobsRes.error) throw new Error(`Failed to load job statuses: ${jobsRes.error.message}`);

  const documentsByStatus: Record<string, number> = {};
  const docRows = (docsRes.data as { status: string }[] | null) ?? [];
  for (const row of docRows) {
    documentsByStatus[row.status] = (documentsByStatus[row.status] ?? 0) + 1;
  }

  const jobsByStatus: Record<string, number> = {};
  const jobRows = (jobsRes.data as { status: string }[] | null) ?? [];
  for (const row of jobRows) {
    jobsByStatus[row.status] = (jobsByStatus[row.status] ?? 0) + 1;
  }

  return {
    users: usersRes.count ?? 0,
    totalDocuments: docRows.length,
    documentsByStatus,
    chunks: chunksRes.count ?? 0,
    jobsByStatus,
    failedJobs: jobsByStatus.failed ?? 0,
    aiRequests7Days: ai7Res.error ? 0 : (ai7Res.count ?? 0),
    testLabRunsCount: testLabRes.error ? 0 : (testLabRes.count ?? 0),
  };
}

export async function listAdminUsers(page = 1, pageSize = 20) {
  const admin = getSupabaseAdmin();
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const { data: profiles, error, count } = await admin
    .from('profiles')
    .select('id, email, full_name, role, created_at', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to);

  if (error) throw new Error(`Failed to list users: ${error.message}`);
  const profileRows =
    (profiles as {
      id: string;
      email: string;
      full_name: string | null;
      role: 'user' | 'admin';
      created_at: string;
    }[] | null) ?? [];

  const userIds = profileRows.map((p) => p.id);
  const docCountByOwner = new Map<string, number>();
  if (userIds.length > 0) {
    const { data: docs, error: dErr } = await admin
      .from('documents')
      .select('owner_id')
      .in('owner_id', userIds);
    if (!dErr && docs) {
      for (const d of docs as { owner_id: string }[]) {
        docCountByOwner.set(d.owner_id, (docCountByOwner.get(d.owner_id) ?? 0) + 1);
      }
    }
  }

  return {
    items: profileRows.map((p) => ({
      id: p.id,
      email: p.email,
      fullName: p.full_name,
      role: p.role,
      createdAt: p.created_at,
      documentCount: docCountByOwner.get(p.id) ?? 0,
    })),
    page,
    pageSize,
    total: count ?? 0,
  };
}

export async function updateUserRoleByAdmin(
  actingAdminId: string,
  targetUserId: string,
  role: 'user' | 'admin',
) {
  if (actingAdminId === targetUserId) {
    throw new AppError(400, 'CANNOT_CHANGE_OWN_ROLE', 'Admins cannot change their own role');
  }

  const { data, error } = await getSupabaseAdmin()
    .from('profiles')
    .update({ role })
    .eq('id', targetUserId)
    .select('id, email, full_name, role, created_at')
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to update user role: ${error.message}`);
  }
  if (!data) {
    throw new AppError(404, 'NOT_FOUND', 'User not found');
  }

  await writeAuditLog({
    userId: actingAdminId,
    action: 'admin.user_role_updated',
    entityType: 'profile',
    entityId: targetUserId,
    metadata: { role },
  });

  return data;
}

export async function listAdminDocuments(page = 1, pageSize = 20) {
  const admin = getSupabaseAdmin();
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  // Metadata columns ONLY — never fetch pages/chunks/contents.
  const { data, error, count } = await admin
    .from('documents')
    .select(
      'id, owner_id, display_name, original_filename, vehicle_model, category, status, progress, page_count, chunk_count, error_message, file_size_bytes, created_at, updated_at',
      { count: 'exact' },
    )
    .order('created_at', { ascending: false })
    .range(from, to);

  if (error) throw new Error(`Failed to list admin documents: ${error.message}`);

  const rows =
    (data as {
      id: string;
      owner_id: string;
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
    }[] | null) ?? [];

  const ownerIds = Array.from(new Set(rows.map((r) => r.owner_id)));
  const emailByOwner = new Map<string, string>();
  if (ownerIds.length > 0) {
    const { data: profiles } = await admin
      .from('profiles')
      .select('id, email')
      .in('id', ownerIds);
    for (const p of (profiles as { id: string; email: string }[] | null) ?? []) {
      emailByOwner.set(p.id, p.email);
    }
  }

  return {
    items: rows.map((r) => ({
      ...r,
      owner_email: emailByOwner.get(r.owner_id) ?? null,
    })),
    page,
    pageSize,
    total: count ?? 0,
  };
}

export async function listAdminJobs(page = 1, pageSize = 20, status?: string) {
  const admin = getSupabaseAdmin();
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = admin
    .from('document_processing_jobs')
    .select('id, document_id, status, attempt, started_at, finished_at, error_message, metrics, created_at', {
      count: 'exact',
    })
    .order('created_at', { ascending: false });

  if (status) {
    query = query.eq('status', status);
  }

  const { data, error, count } = await query.range(from, to);
  if (error) throw new Error(`Failed to list processing jobs: ${error.message}`);

  return {
    items: data ?? [],
    page,
    pageSize,
    total: count ?? 0,
  };
}

export async function retryFailedJobByAdmin(actingAdminId: string, jobId: string) {
  const admin = getSupabaseAdmin();
  const { data: jobData, error: jobErr } = await admin
    .from('document_processing_jobs')
    .select('id, document_id, status, attempt')
    .eq('id', jobId)
    .maybeSingle();

  if (jobErr) throw new Error(`Failed to load job: ${jobErr.message}`);
  if (!jobData) throw new AppError(404, 'NOT_FOUND', 'Processing job not found');

  const job = jobData as { id: string; document_id: string; status: string; attempt: number };
  if (job.status !== 'failed') {
    throw new AppError(409, 'CONFLICT', 'Only failed jobs can be retried');
  }

  const { data: docData, error: docErr } = await admin
    .from('documents')
    .select('id, owner_id')
    .eq('id', job.document_id)
    .maybeSingle();

  if (docErr || !docData) {
    throw new AppError(404, 'NOT_FOUND', 'Associated document not found');
  }

  const doc = docData as { id: string; owner_id: string };
  await resetDocumentForReprocess(doc.id, doc.owner_id);
  const newJob = await insertProcessingJob({
    documentId: doc.id,
    status: 'queued',
    attempt: (job.attempt ?? 0) + 1,
  });

  await writeAuditLog({
    userId: actingAdminId,
    action: 'admin.job_retried',
    entityType: 'document_processing_job',
    entityId: jobId,
    metadata: { documentId: doc.id, newJobId: newJob.id, attempt: newJob.attempt },
  });

  kickDocumentWorker();
  return newJob;
}

export async function listAdminAuditLogs(input: {
  page: number;
  pageSize: number;
  action?: string;
  userId?: string;
}) {
  const admin = getSupabaseAdmin();
  const from = (input.page - 1) * input.pageSize;
  const to = from + input.pageSize - 1;

  let query = admin
    .from('audit_logs')
    .select('id, user_id, action, entity_type, entity_id, metadata, created_at', {
      count: 'exact',
    })
    .order('created_at', { ascending: false });

  if (input.action) {
    query = query.ilike('action', `%${input.action}%`);
  }
  if (input.userId) {
    query = query.eq('user_id', input.userId);
  }

  const { data, error, count } = await query.range(from, to);
  if (error) throw new Error(`Failed to load audit logs: ${error.message}`);

  return {
    items: data ?? [],
    page: input.page,
    pageSize: input.pageSize,
    total: count ?? 0,
  };
}
