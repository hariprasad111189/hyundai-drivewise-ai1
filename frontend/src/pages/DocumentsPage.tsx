import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/select';
import {
  DeleteConfirmDialog,
  EditDocumentDialog,
  HistoryDrawer,
  PreviewDialog,
} from '@/features/documents/DocumentDialogs';
import { ExtractedContentDrawer } from '@/features/documents/ExtractedContentDrawer';
import { StatusBadge } from '@/features/documents/StatusBadge';
import { UploadDialog } from '@/features/documents/UploadDialog';
import {
  formatBytes,
  isNonTerminalStatus,
  STATUS_STAGE_TEXT,
} from '@/features/documents/statusStyles';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { ApiError } from '@/services/api';
import {
  downloadDocumentFile,
  listDocuments,
  reprocessDocument,
  retryDocumentEmbeddings,
  type DocumentCategory,
  type DocumentItem,
  type DocumentStatus,
  type VehicleModel,
} from '@/services/documents-api';

const STATUS_FILTERS: { value: '' | DocumentStatus; label: string }[] = [
  { value: '', label: 'All statuses' },
  { value: 'pending', label: 'Pending' },
  { value: 'processing', label: 'Processing' },
  { value: 'extracting', label: 'Extracting' },
  { value: 'chunked', label: 'Chunked' },
  { value: 'generating_embeddings', label: 'Embedding' },
  { value: 'indexing', label: 'Indexing' },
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
  return status === 'completed' || status === 'failed' || status === 'chunked';
}

function canRetryEmbeddings(doc: DocumentItem): boolean {
  return (
    (doc.status === 'failed' || doc.status === 'chunked') &&
    (doc.chunk_count ?? 0) > 0
  );
}

function canViewExtracted(status: DocumentStatus): boolean {
  return ['chunked', 'completed', 'generating_embeddings', 'indexing', 'failed'].includes(status);
}

function DocumentActions({
  doc,
  onPreview,
  onEdit,
  onHistory,
  onExtracted,
  onDelete,
  onReprocess,
  onRetryEmbeddings,
}: {
  doc: DocumentItem;
  onPreview: () => void;
  onEdit: () => void;
  onHistory: () => void;
  onExtracted: () => void;
  onDelete: () => void;
  onReprocess: () => void;
  onRetryEmbeddings: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      <button
        type="button"
        onClick={onPreview}
        className="rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground transition-colors hover:bg-muted"
      >
        Preview
      </button>
      <button
        type="button"
        disabled={!canViewExtracted(doc.status)}
        onClick={onExtracted}
        className="rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
      >
        Extracted
      </button>
      <button
        type="button"
        onClick={() => {
          void downloadDocumentFile(doc).catch((err: unknown) => {
            toast.error(err instanceof ApiError ? err.message : 'Download failed');
          });
        }}
        className="rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground transition-colors hover:bg-muted"
      >
        Download
      </button>
      <button
        type="button"
        onClick={onEdit}
        className="rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground transition-colors hover:bg-muted"
      >
        Edit
      </button>
      <button
        type="button"
        disabled={!canReprocess(doc.status)}
        onClick={onReprocess}
        className="rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
      >
        Reprocess
      </button>
      {canRetryEmbeddings(doc) ? (
        <button
          type="button"
          onClick={onRetryEmbeddings}
          className="rounded-md border border-violet-300 px-2 py-1 text-xs font-medium text-violet-700 hover:bg-violet-50 dark:border-violet-500/40 dark:text-violet-300 dark:hover:bg-violet-950/40"
        >
          Retry embeddings
        </button>
      ) : null}
      <button
        type="button"
        onClick={onHistory}
        className="rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground transition-colors hover:bg-muted"
      >
        History
      </button>
      <button
        type="button"
        onClick={onDelete}
        className="rounded-md border border-rose-300 px-2 py-1 text-xs text-rose-700 hover:bg-rose-50 dark:border-rose-500/40 dark:text-rose-300 dark:hover:bg-rose-950/40"
      >
        Delete
      </button>
    </div>
  );
}

function DocumentsSkeleton() {
  return (
    <div data-testid="documents-loading" className="space-y-3">
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="h-20 animate-pulse rounded-xl bg-muted" />
      ))}
    </div>
  );
}

export function DocumentsPage() {
  useDocumentTitle('Brochure Library');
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
  const [extractedDoc, setExtractedDoc] = useState<DocumentItem | null>(null);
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

  const handleRetryEmbeddings = async (doc: DocumentItem) => {
    try {
      await retryDocumentEmbeddings(doc.id);
      toast.success('Embedding retry queued');
      invalidate();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Retry embeddings failed');
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <PageHeader
        title="Brochure Library"
        description="Upload Hyundai PDFs. Text extraction, chunking, and vector embeddings run automatically."
        actions={
          <>
            <Link
              to="/documents/search-test"
              className="inline-flex min-h-10 items-center rounded-lg border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted sm:text-sm"
            >
              Search Test
            </Link>
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="min-h-10 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 sm:text-sm"
            >
              Upload PDF
            </button>
          </>
        }
      />

      <div className="grid gap-3 rounded-2xl border border-border bg-card p-4 shadow-(--shadow-card) sm:grid-cols-2 lg:grid-cols-4">
        <label className="space-y-1 text-sm sm:col-span-2">
          <span className="block font-medium text-foreground">Search</span>
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Display name or filename"
          />
        </label>
        <label className="space-y-1 text-sm">
          <span className="block font-medium text-foreground">Status</span>
          <Select
            value={status}
            onChange={(e) => setStatus(e.target.value as '' | DocumentStatus)}
          >
            {STATUS_FILTERS.map((item) => (
              <option key={item.label} value={item.value}>
                {item.label}
              </option>
            ))}
          </Select>
        </label>
        <label className="space-y-1 text-sm">
          <span className="block font-medium text-foreground">Model</span>
          <Select
            value={model}
            onChange={(e) => setModel(e.target.value as '' | VehicleModel)}
          >
            {MODEL_FILTERS.map((item) => (
              <option key={item.label} value={item.value}>
                {item.label}
              </option>
            ))}
          </Select>
        </label>
        <label className="space-y-1 text-sm lg:col-start-1">
          <span className="block font-medium text-foreground">Category</span>
          <Select
            value={category}
            onChange={(e) => setCategory(e.target.value as '' | DocumentCategory)}
          >
            {CATEGORY_FILTERS.map((item) => (
              <option key={item.label} value={item.value}>
                {item.label}
              </option>
            ))}
          </Select>
        </label>
      </div>

      {documentsQuery.isLoading ? <DocumentsSkeleton /> : null}

      {documentsQuery.isError ? (
        <div
          className="rounded-xl border border-rose-300 bg-rose-50 p-6 text-sm text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/35 dark:text-rose-200"
          role="alert"
        >
          <p>{documentsQuery.error instanceof Error ? documentsQuery.error.message : 'Failed to load documents'}</p>
          <button
            type="button"
            className="mt-3 rounded-lg border border-rose-300 bg-card px-3 py-1.5 text-sm text-rose-800 dark:border-rose-500/40 dark:text-rose-100"
            onClick={() => void documentsQuery.refetch()}
          >
            Retry
          </button>
        </div>
      ) : null}

      {!documentsQuery.isLoading && !documentsQuery.isError && items.length === 0 ? (
        <div
          data-testid="documents-empty"
          className="rounded-2xl border border-dashed border-border bg-card p-10 text-center"
        >
          <h2 className="text-lg font-medium text-foreground">No brochures yet</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Upload a Hyundai PDF to start building your private brochure library.
          </p>
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="mt-5 min-h-10 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
          >
            Upload your first PDF
          </button>
        </div>
      ) : null}

      {!documentsQuery.isLoading && items.length > 0 ? (
        <>
          <div className="hidden overflow-x-auto rounded-2xl border border-border bg-card shadow-(--shadow-card) md:block">
            <table className="min-w-full divide-y divide-border text-sm">
              <thead className="bg-muted/60 text-left text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                <tr>
                  <th className="px-4 py-3">Document</th>
                  <th className="px-4 py-3">Model</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Size</th>
                  <th className="px-4 py-3">Uploaded</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {items.map((doc) => (
                  <tr key={doc.id} className="align-top even:bg-muted/20">
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground">{doc.display_name}</p>
                      <p className="text-xs text-muted-foreground">
                        {doc.category}
                        {doc.model_year ? ` · ${doc.model_year}` : ''}
                        {doc.page_count != null ? ` · ${doc.page_count} pages` : ''}
                        {doc.chunk_count != null ? ` · ${doc.chunk_count} chunks` : ''}
                        {doc.chunk_count != null
                          ? ` · ${doc.embedded_chunks ?? 0} / ${doc.chunk_count} embedded`
                          : ''}
                        {doc.embedding_model ? ` (${doc.embedding_model})` : ''}
                      </p>
                      {doc.error_message ? (
                        <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{doc.error_message}</p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 capitalize text-foreground">{doc.vehicle_model ?? '—'}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={doc.status} />
                      <p className="mt-1 text-xs text-muted-foreground">{STATUS_STAGE_TEXT[doc.status]}</p>
                      {doc.status === 'generating_embeddings' && doc.chunk_count != null ? (
                        <p className="mt-0.5 text-xs font-medium text-violet-700 dark:text-violet-300">
                          {doc.embedded_chunks ?? 0} / {doc.chunk_count} chunks embedded
                        </p>
                      ) : null}
                      {isNonTerminalStatus(doc.status) ? (
                        <div className="mt-2 h-1.5 w-28 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-primary transition-all"
                            style={{ width: `${Math.min(100, Math.max(0, doc.progress))}%` }}
                          />
                        </div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{formatBytes(doc.file_size_bytes)}</td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {new Date(doc.created_at).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3">
                      <DocumentActions
                        doc={doc}
                        onPreview={() => setPreviewDoc(doc)}
                        onEdit={() => setEditDoc(doc)}
                        onHistory={() => setHistoryDoc(doc)}
                        onExtracted={() => setExtractedDoc(doc)}
                        onDelete={() => setDeleteDoc(doc)}
                        onReprocess={() => void handleReprocess(doc)}
                        onRetryEmbeddings={() => void handleRetryEmbeddings(doc)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid gap-3 md:hidden">
            {items.map((doc) => (
              <article key={doc.id} className="rounded-2xl border border-border bg-card p-4 shadow-(--shadow-card)">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-medium text-foreground">{doc.display_name}</h2>
                    <p className="mt-1 text-xs text-muted-foreground capitalize">
                      {doc.vehicle_model ?? '—'}
                      {doc.model_year ? ` · ${doc.model_year}` : ''} · {doc.category}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">{STATUS_STAGE_TEXT[doc.status]}</p>
                  </div>
                  <StatusBadge status={doc.status} />
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-xs text-foreground">
                  <div>
                    <dt className="text-muted-foreground">Size</dt>
                    <dd>{formatBytes(doc.file_size_bytes)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Uploaded</dt>
                    <dd>{new Date(doc.created_at).toLocaleDateString()}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Progress</dt>
                    <dd>
                      {doc.progress}%
                      {isNonTerminalStatus(doc.status) ? (
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{ width: `${Math.min(100, Math.max(0, doc.progress))}%` }}
                          />
                        </div>
                      ) : null}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Pages / chunks</dt>
                    <dd>
                      {doc.page_count ?? '—'} / {doc.chunk_count ?? '—'}
                      {doc.chunk_count != null
                        ? ` (${doc.embedded_chunks ?? 0} embedded${
                            doc.embedding_model ? ` · ${doc.embedding_model}` : ''
                          })`
                        : ''}
                    </dd>
                  </div>
                </dl>
                {doc.status === 'generating_embeddings' && doc.chunk_count != null ? (
                  <p className="mt-2 text-xs font-medium text-violet-700 dark:text-violet-300">
                    {doc.embedded_chunks ?? 0} / {doc.chunk_count} chunks embedded
                  </p>
                ) : null}
                {doc.error_message ? (
                  <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{doc.error_message}</p>
                ) : null}
                <div className="mt-3">
                  <DocumentActions
                    doc={doc}
                    onPreview={() => setPreviewDoc(doc)}
                    onEdit={() => setEditDoc(doc)}
                    onHistory={() => setHistoryDoc(doc)}
                    onExtracted={() => setExtractedDoc(doc)}
                    onDelete={() => setDeleteDoc(doc)}
                    onReprocess={() => void handleReprocess(doc)}
                    onRetryEmbeddings={() => void handleRetryEmbeddings(doc)}
                  />
                </div>
              </article>
            ))}
          </div>

          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              Page {page} of {totalPages} · {documentsQuery.data?.total ?? 0} total
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="min-h-9 rounded-lg border border-border bg-card px-3 py-1.5 text-sm text-foreground disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="min-h-9 rounded-lg border border-border bg-card px-3 py-1.5 text-sm text-foreground disabled:opacity-40"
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
      <ExtractedContentDrawer
        document={extractedDoc}
        onClose={() => setExtractedDoc(null)}
        onUpdated={invalidate}
      />
      <DeleteConfirmDialog
        document={deleteDoc}
        onClose={() => setDeleteDoc(null)}
        onDeleted={invalidate}
      />
    </div>
  );
}
