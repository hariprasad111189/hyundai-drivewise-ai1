import { useEffect, useState } from 'react';
import { ApiError } from '@/services/api';
import type { CitationItem } from '@/services/chat-api';
import { fetchPreviewUrl } from '@/services/documents-api';

type Props = {
  citation: CitationItem | null;
  onClose: () => void;
};

export function CitationPreviewModal({ citation, onClose }: Props) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!citation) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [citation, onClose]);

  useEffect(() => {
    if (!citation) {
      setUrl(null);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    void fetchPreviewUrl(citation.documentId)
      .then((res) => {
        if (cancelled) return;
        const pageFragment = citation.pageStart ? `#page=${citation.pageStart}` : '';
        setUrl(`${res.url}${pageFragment}`);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof ApiError ? err.message : 'Unable to load cited PDF');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [citation]);

  if (!citation) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Cited brochure preview: ${citation.documentName}`}
        className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-xl"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold text-foreground">
              [{citation.sourceId}] {citation.documentName}
            </h2>
            <p className="text-xs text-muted-foreground capitalize">
              {citation.vehicleModel ?? 'Hyundai brochure'}
              {citation.modelYear ? ` · ${citation.modelYear}` : ''}
              {citation.pageStart != null ? ` · Page ${citation.pageStart}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {url ? (
              <a
                href={url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-9 items-center rounded-md border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
              >
                Open PDF at page {citation.pageStart ?? 1}
              </a>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="min-h-9 rounded-md border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
            >
              Close
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 bg-muted/40 p-3">
          {loading ? (
            <p className="p-6 text-sm text-muted-foreground">Loading PDF preview…</p>
          ) : null}
          {error ? (
            <p
              className="rounded-md bg-rose-50 p-4 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-200"
              role="alert"
            >
              {error}
            </p>
          ) : null}
          {url ? (
            <iframe
              title={`Preview ${citation.documentName}`}
              src={url}
              className="h-full w-full rounded-md bg-white"
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
