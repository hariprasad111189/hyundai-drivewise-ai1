import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ApiError } from '@/services/api';
import {
  fetchDocument,
  fetchDocumentChunks,
  fetchDocumentHistory,
  fetchDocumentPages,
  fetchPreviewUrl,
  updateDocument,
  type DocumentChunkItem,
  type DocumentItem,
  type DocumentPageItem,
  type ProcessingJob,
  type VehicleModel,
} from '@/services/documents-api';
import { STATUS_STAGE_TEXT } from './statusStyles';

type Props = {
  document: DocumentItem | null;
  onClose: () => void;
  onUpdated: () => void;
};

type DetectedMetadata = {
  model_name?: { value: string } | null;
  model_year?: { value: number } | null;
  fuel_types?: { value: string; count: number }[];
  transmissions?: { value: string; count: number }[];
  variants?: { value: string; count: number }[];
};

function asMetrics(job: ProcessingJob | null | undefined): {
  pages?: number;
  empty_pages?: number;
  chunk_count?: number;
  avg_chunk_chars?: number;
  warnings?: string[];
  detected_metadata?: DetectedMetadata;
} {
  return (job?.metrics ?? {}) as {
    pages?: number;
    empty_pages?: number;
    chunk_count?: number;
    avg_chunk_chars?: number;
    warnings?: string[];
    detected_metadata?: DetectedMetadata;
  };
}

export function ExtractedContentDrawer({ document, onClose, onUpdated }: Props) {
  const [tab, setTab] = useState<'summary' | 'pages' | 'chunks'>('summary');
  const [detail, setDetail] = useState<DocumentItem | null>(null);
  const [latestJob, setLatestJob] = useState<ProcessingJob | null>(null);
  const [pages, setPages] = useState<DocumentPageItem[]>([]);
  const [chunks, setChunks] = useState<DocumentChunkItem[]>([]);
  const [selectedPage, setSelectedPage] = useState<number | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const metrics = useMemo(() => asMetrics(latestJob), [latestJob]);
  const warnings = metrics.warnings ?? [];
  const ocrWarning = warnings.includes('ocr_recommended');
  const activeDocument = detail ?? document;

  useEffect(() => {
    if (!document) {
      setDetail(null);
      setLatestJob(null);
      setPages([]);
      setChunks([]);
      setSelectedPage(null);
      setPreviewUrl(null);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    void (async () => {
      try {
        const [docDetail, history, pageResult, chunkResult, preview] = await Promise.all([
          fetchDocument(document.id),
          fetchDocumentHistory(document.id),
          fetchDocumentPages(document.id, 1, 100),
          fetchDocumentChunks(document.id, 1, 100),
          fetchPreviewUrl(document.id).catch(() => null),
        ]);
        if (cancelled) return;
        setDetail(docDetail);
        setLatestJob(history.items[0] ?? docDetail.latest_job ?? null);
        setPages(pageResult.items);
        setChunks(chunkResult.items);
        setSelectedPage(pageResult.items[0]?.page_number ?? null);
        setPreviewUrl(preview?.url ?? null);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof ApiError ? err.message : 'Unable to load extracted content');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [document]);

  if (!document || !activeDocument) return null;

  const activePage = pages.find((page) => page.page_number === selectedPage) ?? null;

  const applySuggestion = async (patch: {
    vehicle_model?: VehicleModel;
    model_year?: number | null;
  }) => {
    try {
      await updateDocument(activeDocument.id, patch);
      toast.success('Suggestion applied');
      onUpdated();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to apply suggestion');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[1px]">
      <button type="button" className="flex-1" aria-label="Close drawer" onClick={onClose} />
      <aside className="flex h-full w-full max-w-4xl flex-col border-l border-border bg-card text-card-foreground shadow-xl">
        <header className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold text-foreground">Extracted content</h2>
            <p className="text-sm text-muted-foreground">{activeDocument.display_name}</p>
            <p className="mt-1 text-xs text-muted-foreground">{STATUS_STAGE_TEXT[activeDocument.status]}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground hover:bg-muted"
          >
            Close
          </button>
        </header>

        {ocrWarning ? (
          <div
            className="border-b border-amber-300 bg-amber-50 px-5 py-3 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200"
            role="alert"
          >
            <strong>OCR recommended:</strong> more than 40% of pages had little extractable text.
            Scanned/image-only pages may need OCR before embeddings.
          </div>
        ) : null}

        <div className="flex gap-2 border-b border-border px-5 py-2">
          {(['summary', 'pages', 'chunks'] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setTab(item)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium capitalize transition-colors ${
                tab === item
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              {item}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {loading ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
          {error ? <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p> : null}

          {!loading && !error && tab === 'summary' ? (
            <div className="space-y-4 text-sm">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Metric label="Pages" value={metrics.pages ?? activeDocument.page_count ?? '—'} />
                <Metric label="Empty pages" value={metrics.empty_pages ?? '—'} />
                <Metric label="Chunks" value={metrics.chunk_count ?? activeDocument.chunk_count ?? '—'} />
                <Metric label="Avg chunk size" value={metrics.avg_chunk_chars ?? '—'} />
              </div>

              {warnings.length > 0 ? (
                <div>
                  <h3 className="font-medium text-foreground">Warnings</h3>
                  <ul className="mt-1 list-disc pl-5 text-muted-foreground">
                    {warnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <div>
                <h3 className="font-medium text-foreground">Detected metadata (suggestions)</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  Suggestions only — applying updates your document metadata, never silent overwrite.
                </p>
                <div className="mt-3 space-y-2">
                  {metrics.detected_metadata?.model_name ? (
                    <SuggestionRow
                      label="Model"
                      value={metrics.detected_metadata.model_name.value}
                      onApply={() => {
                        const slug = metrics.detected_metadata?.model_name?.value
                          .toLowerCase()
                          .replace(/\s+/g, '') as VehicleModel;
                        if (['alcazar', 'creta', 'i20', 'aura'].includes(slug)) {
                          void applySuggestion({ vehicle_model: slug });
                        }
                      }}
                    />
                  ) : null}
                  {metrics.detected_metadata?.model_year ? (
                    <SuggestionRow
                      label="Year"
                      value={String(metrics.detected_metadata.model_year.value)}
                      onApply={() =>
                        void applySuggestion({
                          model_year: metrics.detected_metadata?.model_year?.value ?? null,
                        })
                      }
                    />
                  ) : null}
                  {(metrics.detected_metadata?.fuel_types ?? []).length > 0 ? (
                    <p className="text-muted-foreground">
                      Fuel: {metrics.detected_metadata?.fuel_types?.map((f) => f.value).join(', ')}
                    </p>
                  ) : null}
                  {(metrics.detected_metadata?.transmissions ?? []).length > 0 ? (
                    <p className="text-muted-foreground">
                      Transmissions:{' '}
                      {metrics.detected_metadata?.transmissions?.map((t) => t.value).join(', ')}
                    </p>
                  ) : null}
                  {(metrics.detected_metadata?.variants ?? []).length > 0 ? (
                    <p className="text-muted-foreground">
                      Variants:{' '}
                      {metrics.detected_metadata?.variants
                        ?.slice(0, 8)
                        .map((v) => v.value)
                        .join(', ')}
                    </p>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}

          {!loading && !error && tab === 'pages' ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                <h3 className="text-sm font-medium text-foreground">Pages</h3>
                <ul className="max-h-[60vh] space-y-1 overflow-y-auto rounded-lg border border-border bg-background/60 p-2">
                  {pages.map((page) => (
                    <li key={page.page_number}>
                      <button
                        type="button"
                        onClick={() => setSelectedPage(page.page_number)}
                        className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-sm ${
                          selectedPage === page.page_number
                            ? 'bg-accent text-accent-foreground font-medium'
                            : 'text-foreground hover:bg-muted'
                        }`}
                      >
                        <span>Page {page.page_number}</span>
                        {page.is_empty ? (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 uppercase dark:bg-amber-500/20 dark:text-amber-200">
                            Empty
                          </span>
                        ) : null}
                      </button>
                    </li>
                  ))}
                </ul>
                {previewUrl ? (
                  <a
                    href={previewUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex text-sm text-primary hover:underline"
                  >
                    Open PDF preview
                  </a>
                ) : null}
              </div>
              <div>
                <h3 className="text-sm font-medium text-foreground">
                  Page text {activePage ? `(#${activePage.page_number})` : ''}
                </h3>
                <pre className="mt-2 max-h-[60vh] overflow-auto rounded-lg border border-border bg-background p-3 font-mono text-xs whitespace-pre-wrap text-foreground">
                  {activePage?.text || 'No text on this page.'}
                </pre>
              </div>
            </div>
          ) : null}

          {!loading && !error && tab === 'chunks' ? (
            <ul className="space-y-3">
              {chunks.map((chunk) => (
                <li
                  key={chunk.chunk_index}
                  className="rounded-xl border border-border bg-background/60 p-3 text-sm"
                >
                  <div className="mb-2 flex flex-wrap gap-2 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">#{chunk.chunk_index}</span>
                    <span>
                      pages {chunk.page_start}
                      {chunk.page_end && chunk.page_end !== chunk.page_start
                        ? `–${chunk.page_end}`
                        : ''}
                    </span>
                    <span>variant: {chunk.variant ?? '—'}</span>
                    <span>embedded: {chunk.embedded ? 'yes' : 'no'}</span>
                  </div>
                  <pre className="max-h-40 overflow-auto font-mono text-xs whitespace-pre-wrap text-foreground">
                    {chunk.content.slice(0, 800)}
                    {chunk.content.length > 800 ? '…' : ''}
                  </pre>
                </li>
              ))}
              {chunks.length === 0 ? (
                <p className="text-sm text-muted-foreground">No chunks yet for this document.</p>
              ) : null}
            </ul>
          ) : null}
        </div>
      </aside>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl border border-border bg-background/60 p-3">
      <p className="text-xs tracking-wide text-muted-foreground uppercase">{label}</p>
      <p className="mt-1 text-lg font-semibold text-foreground">{value}</p>
    </div>
  );
}

function SuggestionRow({
  label,
  value,
  onApply,
}: {
  label: string;
  value: string;
  onApply: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background/60 px-3 py-2">
      <p className="text-foreground">
        <span className="font-medium">{label}:</span> {value}
      </p>
      <button
        type="button"
        onClick={onApply}
        className="rounded-md border border-primary/40 bg-accent/50 px-2.5 py-1 text-xs font-medium text-accent-foreground hover:bg-accent"
      >
        Apply suggestion
      </button>
    </div>
  );
}
