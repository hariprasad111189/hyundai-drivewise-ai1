import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { PageHeader } from '@/components/ui/PageHeader';
import { StatCard } from '@/components/ui/StatCard';
import { useAuth } from '@/features/authentication/AuthProvider';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import {
  fetchAdminAuditLogs,
  fetchAdminDocuments,
  fetchAdminJobs,
  fetchAdminOverview,
  fetchAdminUsers,
  retryAdminJob,
  updateAdminUserRole,
  type AdminUserItem,
} from '@/services/admin-api';

type AdminTab = 'overview' | 'users' | 'documents' | 'jobs' | 'audit';

export function AdminPage() {
  useDocumentTitle('Admin Console');
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [jobStatusFilter, setJobStatusFilter] = useState<string>('');
  const [auditActionFilter, setAuditActionFilter] = useState<string>('');
  const [confirmRoleUser, setConfirmRoleUser] = useState<{
    user: AdminUserItem;
    nextRole: 'user' | 'admin';
  } | null>(null);

  const overviewQuery = useQuery({
    queryKey: ['admin-overview'],
    queryFn: fetchAdminOverview,
    enabled: tab === 'overview',
  });

  const usersQuery = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => fetchAdminUsers(1, 50),
    enabled: tab === 'users',
  });

  const docsQuery = useQuery({
    queryKey: ['admin-documents'],
    queryFn: () => fetchAdminDocuments(1, 50),
    enabled: tab === 'documents',
  });

  const jobsQuery = useQuery({
    queryKey: ['admin-jobs', jobStatusFilter],
    queryFn: () => fetchAdminJobs(1, 50, jobStatusFilter || undefined),
    enabled: tab === 'jobs',
  });

  const auditQuery = useQuery({
    queryKey: ['admin-audit', auditActionFilter],
    queryFn: () => fetchAdminAuditLogs({ page: 1, pageSize: 50, action: auditActionFilter || undefined }),
    enabled: tab === 'audit',
  });

  const handleConfirmRoleChange = async () => {
    if (!confirmRoleUser) return;
    try {
      await updateAdminUserRole(confirmRoleUser.user.id, confirmRoleUser.nextRole);
      setConfirmRoleUser(null);
      await queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      toast.success('User role updated');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Role update failed');
    }
  };

  const handleRetryJob = async (jobId: string) => {
    try {
      await retryAdminJob(jobId);
      await queryClient.invalidateQueries({ queryKey: ['admin-jobs'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      toast.success('Failed job queued for retry');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Job retry failed');
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Admin Console"
        description="Operational overview, role management, job retries, and audit logs."
      />

      <div
        role="note"
        className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/35 dark:text-amber-200"
      >
        Privacy boundary: Admins see metadata only, not user content (no document text, chunks,
        or private chat messages).
      </div>

      <div role="tablist" aria-label="Admin sections" className="flex flex-wrap gap-2 border-b border-border pb-3">
        {(
          [
            ['overview', 'Overview'],
            ['users', 'Users'],
            ['documents', 'Documents'],
            ['jobs', 'Jobs'],
            ['audit', 'Audit log'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`min-h-10 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              tab === key
                ? 'bg-primary text-primary-foreground'
                : 'border border-border bg-card text-foreground hover:bg-muted'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'overview' && overviewQuery.data ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Total Users" value={String(overviewQuery.data.users)} />
          <StatCard label="Total Documents" value={String(overviewQuery.data.totalDocuments)} />
          <StatCard label="Indexed Chunks" value={String(overviewQuery.data.chunks)} />
          <StatCard
            label="AI Requests (7d) / Failed Jobs"
            value={`${overviewQuery.data.aiRequests7Days} / ${overviewQuery.data.failedJobs}`}
          />
        </div>
      ) : null}

      {tab === 'users' ? (
        <div className="overflow-x-auto rounded-xl border border-border bg-card p-4 shadow-xs">
          <table className="min-w-full divide-y divide-border text-xs">
            <thead className="bg-muted/60 text-left font-semibold text-muted-foreground uppercase">
              <tr>
                <th className="px-3 py-2">Email</th>
                <th className="px-3 py-2">Name</th>
                <th className="px-3 py-2">Role</th>
                <th className="px-3 py-2">Docs</th>
                <th className="px-3 py-2">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {(usersQuery.data?.items ?? []).map((u) => {
                const isSelf = profile?.id === u.id;
                const nextRole = u.role === 'admin' ? 'user' : 'admin';
                return (
                  <tr key={u.id} className="even:bg-muted/20">
                    <td className="px-3 py-2 font-medium text-foreground">{u.email}</td>
                    <td className="px-3 py-2 text-muted-foreground">{u.fullName ?? '—'}</td>
                    <td className="px-3 py-2 uppercase">{u.role}</td>
                    <td className="px-3 py-2">{u.documentCount}</td>
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        disabled={isSelf}
                        onClick={() => setConfirmRoleUser({ user: u, nextRole })}
                        className="min-h-8 rounded border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-40"
                      >
                        {isSelf ? 'Self' : `Make ${nextRole}`}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      {tab === 'documents' ? (
        <div className="overflow-x-auto rounded-xl border border-border bg-card p-4 shadow-xs">
          <table className="min-w-full divide-y divide-border text-xs">
            <thead className="bg-muted/60 text-left font-semibold text-muted-foreground uppercase">
              <tr>
                <th className="px-3 py-2">Display Name</th>
                <th className="px-3 py-2">Owner</th>
                <th className="px-3 py-2">Model</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Pages / Chunks</th>
                <th className="px-3 py-2">Error</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {(docsQuery.data?.items ?? []).map((d) => (
                <tr key={d.id} className="even:bg-muted/20">
                  <td className="px-3 py-2 font-medium text-foreground">{d.display_name}</td>
                  <td className="px-3 py-2 text-muted-foreground">{d.owner_email ?? d.owner_id}</td>
                  <td className="px-3 py-2 capitalize">{d.vehicle_model ?? '—'}</td>
                  <td className="px-3 py-2">{d.status}</td>
                  <td className="px-3 py-2">
                    {d.page_count ?? 0} / {d.chunk_count ?? 0}
                  </td>
                  <td className="px-3 py-2 text-rose-700 dark:text-rose-300">{d.error_message ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {tab === 'jobs' ? (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs">
            <label htmlFor="admin-job-status">Status filter:</label>
            <select
              id="admin-job-status"
              value={jobStatusFilter}
              onChange={(e) => setJobStatusFilter(e.target.value)}
              className="min-h-9 rounded border border-input bg-card px-2.5 py-1 text-xs text-foreground"
            >
              <option value="">All</option>
              <option value="queued">queued</option>
              <option value="running">running</option>
              <option value="completed">completed</option>
              <option value="failed">failed</option>
            </select>
          </div>
          <div className="overflow-x-auto rounded-xl border border-border bg-card p-4 shadow-xs">
            <table className="min-w-full divide-y divide-border text-xs">
              <thead className="bg-muted/60 text-left font-semibold text-muted-foreground uppercase">
                <tr>
                  <th className="px-3 py-2">Job ID</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Attempt</th>
                  <th className="px-3 py-2">Error</th>
                  <th className="px-3 py-2">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {(jobsQuery.data?.items ?? []).map((j) => (
                  <tr key={j.id} className="even:bg-muted/20">
                    <td className="px-3 py-2 font-mono text-[11px]">{j.id.slice(0, 8)}…</td>
                    <td className="px-3 py-2">{j.status}</td>
                    <td className="px-3 py-2">{j.attempt}</td>
                    <td className="px-3 py-2 text-rose-700 dark:text-rose-300">{j.error_message ?? '—'}</td>
                    <td className="px-3 py-2">
                      {j.status === 'failed' ? (
                        <button
                          type="button"
                          onClick={() => void handleRetryJob(j.id)}
                          className="min-h-8 rounded border border-sky-300 bg-accent px-2.5 py-1 text-xs font-semibold text-accent-foreground hover:opacity-90"
                        >
                          Retry
                        </button>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {tab === 'audit' ? (
        <div className="space-y-3">
          <input
            type="text"
            aria-label="Filter audit logs by action"
            value={auditActionFilter}
            onChange={(e) => setAuditActionFilter(e.target.value)}
            placeholder="Filter by action (e.g. admin., recommendation.)"
            className="min-h-9 w-full max-w-sm rounded-lg border border-input bg-card px-3 py-1.5 text-xs text-foreground"
          />
          <div className="overflow-x-auto rounded-xl border border-border bg-card p-4 shadow-xs">
            <table className="min-w-full divide-y divide-border text-xs">
              <thead className="bg-muted/60 text-left font-semibold text-muted-foreground uppercase">
                <tr>
                  <th className="px-3 py-2">Time</th>
                  <th className="px-3 py-2">Action</th>
                  <th className="px-3 py-2">Entity</th>
                  <th className="px-3 py-2">Metadata</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {(auditQuery.data?.items ?? []).map((a) => (
                  <tr key={a.id} className="even:bg-muted/20">
                    <td className="px-3 py-2 text-muted-foreground">
                      {new Date(a.created_at).toLocaleString()}
                    </td>
                    <td className="px-3 py-2 font-medium text-foreground">{a.action}</td>
                    <td className="px-3 py-2">{a.entity_type}</td>
                    <td className="px-3 py-2 font-mono text-[11px] text-muted-foreground">
                      {JSON.stringify(a.metadata)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(confirmRoleUser)}
        title="Change user role?"
        description={
          confirmRoleUser
            ? `Change ${confirmRoleUser.user.email} role to ${confirmRoleUser.nextRole}?`
            : ''
        }
        confirmLabel="Confirm"
        variant="primary"
        onConfirm={() => void handleConfirmRoleChange()}
        onCancel={() => setConfirmRoleUser(null)}
      />
    </div>
  );
}
