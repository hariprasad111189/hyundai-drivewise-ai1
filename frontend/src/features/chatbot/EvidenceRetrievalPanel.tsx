import type { EvidenceStatus, RetrievalTrace } from '@/services/chat-api';
import { EvidenceBadge } from './EvidenceBadge';

type Props = {
  trace: RetrievalTrace | null;
  evidenceStatus: EvidenceStatus | null;
  onCloseMobile?: () => void;
};

function similarityBarClass(score: number): string {
  if (score >= 0.8) return 'bg-emerald-500';
  if (score >= 0.65) return 'bg-sky-500';
  return 'bg-amber-500';
}

export function EvidenceRetrievalPanel({ trace, evidenceStatus, onCloseMobile }: Props) {
  return (
    <div className="flex h-full flex-col bg-card text-card-foreground">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Evidence &amp; Retrieval</h2>
          <p className="text-[11px] text-muted-foreground">Real retrieval trace for selected reply</p>
        </div>
        {onCloseMobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            className="min-h-9 rounded-md border border-border px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted lg:hidden"
          >
            Close
          </button>
        ) : null}
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
        {!trace ? (
          <p className="text-muted-foreground">
            Select or send a message to inspect the retrieved brochure chunks, models, and latency.
          </p>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <span className="font-medium text-foreground">Evidence status</span>
              {evidenceStatus ? <EvidenceBadge status={evidenceStatus} /> : null}
            </div>

            <div className="space-y-1 rounded-lg border border-border bg-muted/40 p-3">
              <p className="font-medium text-muted-foreground">Rewritten query</p>
              <p className="text-foreground">{trace.rewrittenQuery}</p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <StatBox label="Intent" value={trace.intent} />
              <StatBox
                label="Models"
                value={
                  trace.detectedModels.length > 0 ? trace.detectedModels.join(', ') : 'none'
                }
              />
              <StatBox label="Retrieved" value={`${trace.retrievedCount} chunks`} />
              <StatBox
                label="Confidence"
                value={
                  trace.confidence.bestScore > 0
                    ? `${(trace.confidence.bestScore * 100).toFixed(1)}% best`
                    : '0%'
                }
              />
              <StatBox label="Chat model" value={trace.chatModel} />
              <StatBox label="Embed model" value={trace.embeddingModel} />
              <StatBox label="Retrieval" value={`${trace.retrievalMs} ms`} />
              <StatBox label="Total latency" value={`${trace.totalMs} ms`} />
            </div>

            <div>
              <h3 className="mb-2 font-semibold text-foreground">
                Retrieved chunks ({trace.chunks.length})
              </h3>
              {trace.chunks.length === 0 ? (
                <p className="text-muted-foreground">No chunks met the similarity threshold.</p>
              ) : (
                <ul className="space-y-2">
                  {trace.chunks.map((chunk) => {
                    const pct = Math.min(100, Math.max(0, Math.round(chunk.similarity * 100)));
                    return (
                      <li
                        key={chunk.sourceId}
                        className="rounded-lg border border-border bg-background/60 p-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-mono font-semibold text-primary">
                            [{chunk.sourceId}] {chunk.document}
                          </span>
                          <span className="shrink-0 text-muted-foreground">p. {chunk.pages}</span>
                        </div>
                        <div className="mt-1.5 flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                            <div
                              className={`h-full rounded-full ${similarityBarClass(chunk.similarity)}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="font-mono text-[11px] font-medium text-foreground">
                            {pct}%
                          </span>
                        </div>
                        <p className="mt-1.5 line-clamp-3 text-[11px] text-muted-foreground">
                          {chunk.excerpt}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function StatBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-background/60 p-2.5">
      <p className="text-[10px] tracking-wide text-muted-foreground uppercase">{label}</p>
      <p className="mt-0.5 truncate font-medium text-foreground" title={value}>
        {value}
      </p>
    </div>
  );
}
