import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  DeleteConfirmDialog,
  EditDocumentDialog,
  HistoryDrawer,
  PreviewDialog,
} from '@/features/documents/DocumentDialogs';
import { StatusBadge } from '@/features/documents/StatusBadge';
import { UploadDialog } from '@/features/documents/UploadDialog';
import {
  formatBytes,
  isNonTerminalStatus,
} from '@/features/documents/statusStyles';
import { ApiError } from '@/services/api';
import {
  downloadDocumentFile,
  listDocuments,
  reprocessDocument,
  type DocumentCategory,
  type DocumentItem,
  type DocumentStatus,
  type VehicleModel,
} from '@/services/documents-api';

const STATUS_FILTERS: { value: '' | DocumentStatus; label: string }[] = [
  { value: '', label: 'All statuses' },
  { value: 'pending', label: 'Pending' },
  { value: 'processing', label: 'Processing' },
  { value: 'completed', label: 'Completed' },
  { value: 'failed', label: 'Failed' },
  { value: 'uploaded', label: 'Uploaded' },
];

const MODEL_FILTERS: { value: '' | VehicleModel; label: string }[] = [
  { value: '', label: 'All models' },
  { value: 'alcazar', label: 'Alcazar' },
  { value: 'creta', label: 'Creta' },
  { value: 'i20', label: 'i20' },
  { value: 'aura', label: 'Aura' },
  { value: 'other', label: 'Other' },
];

const CATEGORY_FILTERS: { value: '' | DocumentCategory; label: string }[] = [
  { value: '', label: 'All categories' },
  { value: 'brochure', label: 'Brochure' },
  { value: 'variant_features', label: 'Variant features' },
  { value: 'technical_specs', label: 'Technical specs' },
  { value: 'price_list', label: 'Price list' },
  { value: 'warranty', label: 'Warranty' },
  { value: 'accessories', label: 'Accessories' },
  { value: 'owner_manual', label: 'Owner manual' },
  { value: 'other', label: 'Other' },
];

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

function canReprocess(status: DocumentStatus): boolean {
  return status === 'completed' || status === 'failed';
}

function DocumentActions({
  doc,
  onPreview,
  onEdit,
  onHistory,
  onDelete,
  onReprocess,
}: {
  doc: DocumentItem;
  onPreview: () => void;
  onEdit: () => void;
  onHistory: () => void;
  onDelete: () => void;
  onReprocess: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      <button type="button" onClick={onPreview} className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50">
        Preview
      </button>
      <button
        type="button"
        onClick={() => {
          void downloadDocumentFile(doc).catch((err: unknown) => {
            toast.error(err instanceof ApiError ? err.message : 'Download failed');
          });
        }}
        className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50"
      >
        Download
      </button>
      <button type="button" onClick={onEdit} className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50">
        Edit
      </button>
      <button
        type="button"
        disabled={!canReprocess(doc.status)}
        onClick={onReprocess}
        className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
      >
        Reprocess
      </button>
      <button type="button" onClick={onHistory} className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50">
        History
      </button>
      <button type="button" onClick={onDelete} className="rounded-md border border-rose-200 px-2 py-1 text-xs text-rose-700 hover:bg-rose-50">
        Delete
      </button>
    </div>
  );
}

function DocumentsSkeleton() {
  return (
    <div data-testid="documents-loading" className="space-y-3">
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="h-20 animate-pulse rounded-xl bg-slate-200/70" />
      ))}
    </div>
  );
}

export function DocumentsPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [status, setStatus] = useState<'' | DocumentStatus>('');
  const [model, setModel] = useState<'' | VehicleModel>('');
  const [category, setCategory] = useState<'' | DocumentCategory>('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<DocumentItem | null>(null);
  const [editDoc, setEditDoc] = useState<DocumentItem | null>(null);
  const [historyDoc, setHistoryDoc] = useState<DocumentItem | null>(null);
  const [deleteDoc, setDeleteDoc] = useState<DocumentItem | null>(null);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, status, model, category]);

  const queryKey = useMemo(
    () => ['documents', { page, debouncedSearch, status, model, category }] as const,
    [page, debouncedSearch, status, model, category],
  );

  const documentsQuery = useQuery({
    queryKey,
    queryFn: () =>
      listDocuments({
        page,
        pageSize: 20,
        q: debouncedSearch || undefined,
        status: status || undefined,
        model: model || undefined,
        category: category || undefined,
      }),
    refetchInterval: (query) => {
      const items = query.state.data?.items ?? [];
      return items.some((item) => isNonTerminalStatus(item.status)) ? 4000 : false;
    },
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['documents'] });
    void queryClient.invalidateQueries({ queryKey: ['document-stats'] });
  };

  const totalPages = Math.max(1, Math.ceil((documentsQuery.data?.total ?? 0) / 20));
  const items = documentsQuery.data?.items ?? [];

  const handleReprocess = async (doc: DocumentItem) => {
    try {
      await reprocessDocument(doc.id);
      toast.success('Reprocess queued');
      invalidate();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Reprocess failed');
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Brochure Library</h1>
          <p className="text-sm text-slate-600">
            Upload Hyundai PDFs. Processing (extract / embed) arrives in later modules — uploads stay
            pending for now.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setUploadOpen(true)}
          className="rounded-md bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500"
        >
          Upload PDF
        </button>
      </div>

      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="space-y-1 text-sm sm:col-span-2">
          <span className="font-medium text-slate-700">Search</span>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Display name or filename"
            className="w-full rounded-md border border-slate-300 px-3 py-2"
          />
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-medium text-slate-700">Status</span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as '' | DocumentStatus)}
            className="w-full rounded-md border border-slate-300 px-3 py-2"
          >
            {STATUS_FILTERS.map((item) => (
              <option key={item.label} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-medium text-slate-700">Model</span>
          <select
            value={model}
            onChange={(e) => setModel(e.target.value as '' | VehicleModel)}
            className="w-full rounded-md border border-slate-300 px-3 py-2"
          >
            {MODEL_FILTERS.map((item) => (
              <option key={item.label} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-sm lg:col-start-1">
          <span className="font-medium text-slate-700">Category</span>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as '' | DocumentCategory)}
            className="w-full rounded-md border border-slate-300 px-3 py-2"
          >
            {CATEGORY_FILTERS.map((item) => (
              <option key={item.label} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {documentsQuery.isLoading ? <DocumentsSkeleton /> : null}

      {documentsQuery.isError ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700" role="alert">
          <p>{documentsQuery.error instanceof Error ? documentsQuery.error.message : 'Failed to load documents'}</p>
          <button
            type="button"
            className="mt-3 rounded-md border border-rose-300 px-3 py-1.5 text-sm"
            onClick={() => void documentsQuery.refetch()}
          >
            Retry
          </button>
        </div>
      ) : null}

      {!documentsQuery.isLoading && !documentsQuery.isError && items.length === 0 ? (
        <div
          data-testid="documents-empty"
          className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center"
        >
          <h2 className="text-lg font-medium text-slate-900">No brochures yet</h2>
          <p className="mt-2 text-sm text-slate-600">
            Upload a Hyundai PDF to start building your private brochure library.
          </p>
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="mt-5 rounded-md bg-sky-600 px-4 py-2 text-sm font-medium text-white"
          >
            Upload your first PDF
          </button>
        </div>
      ) : null}

      {!documentsQuery.isLoading && items.length > 0 ? (
        <>
          <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white md:block">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Document</th>
                  <th className="px-4 py-3">Model</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Size</th>
                  <th className="px-4 py-3">Uploaded</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((doc) => (
                  <tr key={doc.id} className="align-top">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{doc.display_name}</p>
                      <p className="text-xs text-slate-500">
                        {doc.category}
                        {doc.model_year ? ` · ${doc.model_year}` : ''}
                        {doc.page_count != null ? ` · ${doc.page_count} pages` : ''}
                        {doc.chunk_count != null ? ` · ${doc.chunk_count} chunks` : ''}
                      </p>
                      {doc.error_message ? (
                        <p className="mt-1 text-xs text-rose-600">{doc.error_message}</p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 capitalize text-slate-700">{doc.vehicle_model ?? '—'}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={doc.status} />
                      {isNonTerminalStatus(doc.status) ? (
                        <p className="mt-1 text-xs text-slate-500">{doc.progress}%</p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{formatBytes(doc.file_size_bytes)}</td>
                    <td className="px-4 py-3 text-slate-700">
                      {new Date(doc.created_at).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3">
                      <DocumentActions
                        doc={doc}
                        onPreview={() => setPreviewDoc(doc)}
                        onEdit={() => setEditDoc(doc)}
                        onHistory={() => setHistoryDoc(doc)}
                        onDelete={() => setDeleteDoc(doc)}
                        onReprocess={() => void handleReprocess(doc)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid gap-3 md:hidden">
            {items.map((doc) => (
              <article key={doc.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-medium text-slate-900">{doc.display_name}</h2>
                    <p className="mt-1 text-xs text-slate-500 capitalize">
                      {doc.vehicle_model ?? '—'}
                      {doc.model_year ? ` · ${doc.model_year}` : ''} · {doc.category}
                    </p>
                  </div>
                  <StatusBadge status={doc.status} />
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-xs text-slate-600">
                  <div>
                    <dt className="text-slate-400">Size</dt>
                    <dd>{formatBytes(doc.file_size_bytes)}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Uploaded</dt>
                    <dd>{new Date(doc.created_at).toLocaleDateString()}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Progress</dt>
                    <dd>{doc.progress}%</dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Pages / chunks</dt>
                    <dd>
                      {doc.page_count ?? '—'} / {doc.chunk_count ?? '—'}
                    </dd>
                  </div>
                </dl>
                {doc.error_message ? (
                  <p className="mt-2 text-xs text-rose-600">{doc.error_message}</p>
                ) : null}
                <div className="mt-3">
                  <DocumentActions
                    doc={doc}
                    onPreview={() => setPreviewDoc(doc)}
                    onEdit={() => setEditDoc(doc)}
                    onHistory={() => setHistoryDoc(doc)}
                    onDelete={() => setDeleteDoc(doc)}
                    onReprocess={() => void handleReprocess(doc)}
                  />
                </div>
              </article>
            ))}
          </div>

          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-slate-500">
              Page {page} of {totalPages} · {documentsQuery.data?.total ?? 0} total
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </>
      ) : null}

      <UploadDialog
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={invalidate}
      />
      <PreviewDialog document={previewDoc} onClose={() => setPreviewDoc(null)} />
      <EditDocumentDialog
        document={editDoc}
        onClose={() => setEditDoc(null)}
        onSaved={invalidate}
      />
      <HistoryDrawer document={historyDoc} onClose={() => setHistoryDoc(null)} />
      <DeleteConfirmDialog
        document={deleteDoc}
        onClose={() => setDeleteDoc(null)}
        onDeleted={invalidate}
      />
    </div>
  );
}
