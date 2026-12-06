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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
      <div
        role="dialog"
        aria-modal
        className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              [{citation.sourceId}] {citation.documentName}
            </h2>
            <p className="text-xs text-slate-500 capitalize">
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
                className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Open PDF at page {citation.pageStart ?? 1}
              </a>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-100"
            >
              Close
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 bg-slate-100 p-3">
          {loading ? <p className="p-6 text-sm text-slate-500">Loading PDF preview…</p> : null}
          {error ? (
            <p className="rounded-md bg-rose-50 p-4 text-sm text-rose-700" role="alert">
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
