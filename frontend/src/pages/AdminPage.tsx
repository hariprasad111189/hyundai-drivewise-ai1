import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/features/authentication/AuthProvider';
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
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Admin Console</h1>
        <p className="text-sm text-slate-600">
          Operational overview, role management, job retries, and audit logs.
        </p>
      </div>

      <div
        role="note"
        className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-950"
      >
        Privacy boundary: Admins see metadata only, not user content (no document text, chunks,
        or private chat messages).
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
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
            onClick={() => setTab(key)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
              tab === key
                ? 'bg-sky-600 text-white'
                : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'overview' && overviewQuery.data ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500 uppercase">Total Users</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{overviewQuery.data.users}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500 uppercase">Total Documents</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">
              {overviewQuery.data.totalDocuments}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500 uppercase">Indexed Chunks</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{overviewQuery.data.chunks}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500 uppercase">AI Requests (7d) / Failed Jobs</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">
              {overviewQuery.data.aiRequests7Days} / {overviewQuery.data.failedJobs}
            </p>
          </div>
        </div>
      ) : null}

      {tab === 'users' ? (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-4">
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50 text-left font-semibold text-slate-600 uppercase">
              <tr>
                <th className="px-3 py-2">Email</th>
                <th className="px-3 py-2">Name</th>
                <th className="px-3 py-2">Role</th>
                <th className="px-3 py-2">Docs</th>
                <th className="px-3 py-2">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(usersQuery.data?.items ?? []).map((u) => {
                const isSelf = profile?.id === u.id;
                const nextRole = u.role === 'admin' ? 'user' : 'admin';
                return (
                  <tr key={u.id}>
                    <td className="px-3 py-2 font-medium text-slate-900">{u.email}</td>
                    <td className="px-3 py-2 text-slate-600">{u.fullName ?? '—'}</td>
                    <td className="px-3 py-2 uppercase">{u.role}</td>
                    <td className="px-3 py-2">{u.documentCount}</td>
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        disabled={isSelf}
                        onClick={() => setConfirmRoleUser({ user: u, nextRole })}
                        className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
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
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-4">
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50 text-left font-semibold text-slate-600 uppercase">
              <tr>
                <th className="px-3 py-2">Display Name</th>
                <th className="px-3 py-2">Owner</th>
                <th className="px-3 py-2">Model</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Pages / Chunks</th>
                <th className="px-3 py-2">Error</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(docsQuery.data?.items ?? []).map((d) => (
                <tr key={d.id}>
                  <td className="px-3 py-2 font-medium text-slate-900">{d.display_name}</td>
                  <td className="px-3 py-2 text-slate-600">{d.owner_email ?? d.owner_id}</td>
                  <td className="px-3 py-2 capitalize">{d.vehicle_model ?? '—'}</td>
                  <td className="px-3 py-2">{d.status}</td>
                  <td className="px-3 py-2">
                    {d.page_count ?? 0} / {d.chunk_count ?? 0}
                  </td>
                  <td className="px-3 py-2 text-rose-700">{d.error_message ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {tab === 'jobs' ? (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs">
            <span>Status filter:</span>
            <select
              value={jobStatusFilter}
              onChange={(e) => setJobStatusFilter(e.target.value)}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs"
            >
              <option value="">All</option>
              <option value="queued">queued</option>
              <option value="running">running</option>
              <option value="completed">completed</option>
              <option value="failed">failed</option>
            </select>
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-4">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-left font-semibold text-slate-600 uppercase">
                <tr>
                  <th className="px-3 py-2">Job ID</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Attempt</th>
                  <th className="px-3 py-2">Error</th>
                  <th className="px-3 py-2">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(jobsQuery.data?.items ?? []).map((j) => (
                  <tr key={j.id}>
                    <td className="px-3 py-2 font-mono text-[11px]">{j.id.slice(0, 8)}…</td>
                    <td className="px-3 py-2">{j.status}</td>
                    <td className="px-3 py-2">{j.attempt}</td>
                    <td className="px-3 py-2 text-rose-700">{j.error_message ?? '—'}</td>
                    <td className="px-3 py-2">
                      {j.status === 'failed' ? (
                        <button
                          type="button"
                          onClick={() => void handleRetryJob(j.id)}
                          className="rounded border border-sky-300 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-800 hover:bg-sky-100"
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
            value={auditActionFilter}
            onChange={(e) => setAuditActionFilter(e.target.value)}
            placeholder="Filter by action (e.g. admin., recommendation.)"
            className="w-full max-w-sm rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
          />
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-4">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-left font-semibold text-slate-600 uppercase">
                <tr>
                  <th className="px-3 py-2">Time</th>
                  <th className="px-3 py-2">Action</th>
                  <th className="px-3 py-2">Entity</th>
                  <th className="px-3 py-2">Metadata</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(auditQuery.data?.items ?? []).map((a) => (
                  <tr key={a.id}>
                    <td className="px-3 py-2 text-slate-500">
                      {new Date(a.created_at).toLocaleString()}
                    </td>
                    <td className="px-3 py-2 font-medium text-slate-900">{a.action}</td>
                    <td className="px-3 py-2">{a.entity_type}</td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-600">
                      {JSON.stringify(a.metadata)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {confirmRoleUser ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl">
            <h2 className="text-sm font-semibold text-slate-900">Change user role?</h2>
            <p className="mt-1 text-xs text-slate-600">
              Change <strong>{confirmRoleUser.user.email}</strong> role to{' '}
              <strong>{confirmRoleUser.nextRole}</strong>?
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmRoleUser(null)}
                className="rounded border border-slate-300 px-3 py-1.5 text-xs text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmRoleChange()}
                className="rounded bg-sky-600 px-3 py-1.5 text-xs font-medium text-white"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
