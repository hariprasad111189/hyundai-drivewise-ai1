import { useEffect, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { ApiError } from '@/services/api';
import {
  deleteDocument,
  fetchDocumentHistory,
  fetchPreviewUrl,
  updateDocument,
  type DocumentCategory,
  type DocumentItem,
  type ProcessingJob,
  type VehicleModel,
} from '@/services/documents-api';

const MODELS: { value: VehicleModel; label: string }[] = [
  { value: 'alcazar', label: 'Alcazar' },
  { value: 'creta', label: 'Creta' },
  { value: 'i20', label: 'i20' },
  { value: 'aura', label: 'Aura' },
  { value: 'other', label: 'Other' },
];

const CATEGORIES: { value: DocumentCategory; label: string }[] = [
  { value: 'brochure', label: 'Brochure' },
  { value: 'variant_features', label: 'Variant features' },
  { value: 'technical_specs', label: 'Technical specs' },
  { value: 'price_list', label: 'Price list' },
  { value: 'warranty', label: 'Warranty' },
  { value: 'accessories', label: 'Accessories' },
  { value: 'owner_manual', label: 'Owner manual' },
  { value: 'other', label: 'Other' },
];

type PreviewProps = {
  document: DocumentItem | null;
  onClose: () => void;
};

export function PreviewDialog({ document, onClose }: PreviewProps) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!document) {
      setUrl(null);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    void fetchPreviewUrl(document.id)
      .then((result) => {
        if (!cancelled) setUrl(result.url);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof ApiError ? err.message : 'Unable to load preview');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [document]);

  if (!document) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[1px]">
      <div
        role="dialog"
        aria-modal="true"
        className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <div>
            <h2 className="text-lg font-semibold text-foreground">{document.display_name}</h2>
            <p className="text-xs text-muted-foreground">{document.original_filename}</p>
          </div>
          <div className="flex items-center gap-2">
            {url ? (
              <a
                href={url}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground hover:bg-muted"
              >
                Open in new tab
              </a>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              Close
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 bg-muted/40 p-3">
          {loading ? <p className="p-6 text-sm text-muted-foreground">Loading preview…</p> : null}
          {error ? (
            <p
              className="rounded-lg bg-rose-50 p-4 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-200"
              role="alert"
            >
              {error}
            </p>
          ) : null}
          {url ? (
            <iframe
              title={`Preview ${document.display_name}`}
              src={url}
              className="h-full w-full rounded-md bg-card"
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}

type EditProps = {
  document: DocumentItem | null;
  onClose: () => void;
  onSaved: () => void;
};

export function EditDocumentDialog({ document, onClose, onSaved }: EditProps) {
  const [displayName, setDisplayName] = useState('');
  const [model, setModel] = useState<VehicleModel>('other');
  const [modelYear, setModelYear] = useState('');
  const [category, setCategory] = useState<DocumentCategory>('brochure');
  const [variantCoverage, setVariantCoverage] = useState('');
  const [publishedDate, setPublishedDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!document) return;
    setDisplayName(document.display_name);
    setModel((document.vehicle_model as VehicleModel) || 'other');
    setModelYear(document.model_year != null ? String(document.model_year) : '');
    setCategory((document.category as DocumentCategory) || 'brochure');
    setVariantCoverage(document.variant_coverage ?? '');
    setPublishedDate(document.published_date ?? '');
    setError(null);
  }, [document]);

  if (!document) return null;

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await updateDocument(document.id, {
        display_name: displayName.trim(),
        vehicle_model: model,
        model_year: modelYear ? Number(modelYear) : null,
        category,
        variant_coverage: variantCoverage.trim() || null,
        published_date: publishedDate || null,
      });
      toast.success('Document updated');
      onSaved();
      onClose();
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Update failed';
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[1px]">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-lg rounded-2xl border border-border bg-card text-card-foreground shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <h2 className="text-lg font-semibold text-foreground">Edit metadata</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            Close
          </button>
        </div>
        <form onSubmit={(e) => void onSubmit(e)} className="space-y-3 px-5 py-4">
          <label className="block space-y-1 text-sm">
            <span className="block font-medium text-foreground">Display name</span>
            <Input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              required
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-sm">
              <span className="block font-medium text-foreground">Model</span>
              <Select
                value={model}
                onChange={(e) => setModel(e.target.value as VehicleModel)}
              >
                {MODELS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
            </label>
            <label className="block space-y-1 text-sm">
              <span className="block font-medium text-foreground">Model year</span>
              <Input
                type="number"
                min={2015}
                max={2035}
                value={modelYear}
                onChange={(e) => setModelYear(e.target.value)}
              />
            </label>
            <label className="block space-y-1 text-sm">
              <span className="block font-medium text-foreground">Category</span>
              <Select
                value={category}
                onChange={(e) => setCategory(e.target.value as DocumentCategory)}
              >
                {CATEGORIES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
            </label>
            <label className="block space-y-1 text-sm">
              <span className="block font-medium text-foreground">Published date</span>
              <Input
                type="date"
                value={publishedDate}
                onChange={(e) => setPublishedDate(e.target.value)}
              />
            </label>
          </div>
          <label className="block space-y-1 text-sm">
            <span className="block font-medium text-foreground">Variant coverage</span>
            <Input
              value={variantCoverage}
              onChange={(e) => setVariantCoverage(e.target.value)}
            />
          </label>
          {error ? (
            <p
              className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-200"
              role="alert"
            >
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-10 rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium text-foreground hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-10 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

type DeleteProps = {
  document: DocumentItem | null;
  onClose: () => void;
  onDeleted: () => void;
};

export function DeleteConfirmDialog({ document, onClose, onDeleted }: DeleteProps) {
  const [deleting, setDeleting] = useState(false);

  if (!document) return null;

  const onConfirm = async () => {
    setDeleting(true);
    try {
      const result = await deleteDocument(document.id);
      if (!result.storage_deleted) {
        toast.warning(
          `Document deleted from library, but storage cleanup failed${
            result.storage_error ? `: ${result.storage_error}` : ''
          }`,
        );
      } else {
        toast.success('Document deleted');
      }
      onDeleted();
      onClose();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Delete failed');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[1px]">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md rounded-2xl border border-border bg-card p-5 text-card-foreground shadow-xl"
      >
        <h2 className="text-lg font-semibold text-foreground">Delete document?</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          This permanently removes <strong className="text-foreground">{document.display_name}</strong> and its stored PDF. This
          cannot be undone.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-10 rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium text-foreground hover:bg-muted"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={() => void onConfirm()}
            className="min-h-10 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-60"
          >
            {deleting ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      </div>
    </div>
  );
}

type HistoryProps = {
  document: DocumentItem | null;
  onClose: () => void;
};

export function HistoryDrawer({ document, onClose }: HistoryProps) {
  const [jobs, setJobs] = useState<ProcessingJob[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!document) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    void fetchDocumentHistory(document.id)
      .then((result) => {
        if (!cancelled) setJobs(result.items);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof ApiError ? err.message : 'Failed to load history');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [document]);

  if (!document) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[1px]">
      <button type="button" className="flex-1" aria-label="Close history" onClick={onClose} />
      <aside className="flex h-full w-full max-w-md flex-col border-l border-border bg-card text-card-foreground shadow-xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold text-foreground">Processing history</h2>
            <p className="text-xs text-muted-foreground">{document.display_name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            Close
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">
          {loading ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
          {error ? (
            <p
              className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-200"
              role="alert"
            >
              {error}
            </p>
          ) : null}
          {!loading && !error && jobs.length === 0 ? (
            <p className="text-sm text-muted-foreground">No processing jobs yet.</p>
          ) : null}
          <ul className="space-y-3">
            {jobs.map((job) => (
              <li key={job.id} className="rounded-xl border border-border bg-background/60 p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-foreground">{job.status}</span>
                  <span className="text-xs text-muted-foreground">attempt {job.attempt}</span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {new Date(job.created_at).toLocaleString()}
                </p>
                {job.error_message ? (
                  <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{job.error_message}</p>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
