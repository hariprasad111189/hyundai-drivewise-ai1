import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { CitationPreviewModal } from '@/features/chatbot/CitationPreviewModal';
import { SaveToGarageButton } from '@/features/garage/SaveToGarageButton';
import type { CitationItem } from '@/services/chat-api';
import type {
  CriterionStatus,
  RecommendationPayload,
} from '@/services/recommendations-api';

const STATUS_BADGE_STYLES: Record<CriterionStatus, string> = {
  matched: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  partial: 'bg-primary/15 text-primary',
  mismatch: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  unknown: 'bg-muted text-muted-foreground',
};

export function RecommendationResultsView({
  payload,
  recommendationId,
  onStartOver,
}: {
  payload: RecommendationPayload;
  recommendationId?: string | null;
  onStartOver: () => void;
}) {
  const [previewCitation, setPreviewCitation] = useState<CitationItem | null>(null);
  const [selectedSlug, setSelectedSlug] = useState<string>(
    payload.recommendedSlug ?? payload.ranking[0]?.slug ?? '',
  );
  const [savedConfirmed, setSavedConfirmed] = useState(Boolean(recommendationId));

  const topCandidate = payload.ranking[0] ?? null;
  const alternativeCandidate = payload.ranking[1] ?? null;
  const activeBreakdown =
    payload.breakdown.find((b) => b.slug === selectedSlug) ?? payload.breakdown[0] ?? null;

  const compareModelsParam = payload.ranking.slice(0, 3).map((r) => r.slug).join(',');
  const askAiQuery = topCandidate
    ? `Explain why ${topCandidate.brand} ${topCandidate.model} matched ${topCandidate.matchPercent}% for a family of ${payload.preferences.familySize} (${payload.preferences.usage} driving) and summarize any missing brochure evidence.`
    : 'Which Hyundai models have indexed brochures right now?';

  const handleConfirmSave = () => {
    setSavedConfirmed(true);
    toast.success('Recommendation saved to your Smart Car Finder history');
  };

  return (
    <div className="space-y-5">
      {/* Low confidence / close call / budget / not-indexed notices */}
      {payload.lowConfidence && payload.lowConfidenceReason ? (
        <div
          role="status"
          className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-300"
        >
          <p className="font-semibold">Low confidence match</p>
          <p className="mt-0.5">{payload.lowConfidenceReason}</p>
        </div>
      ) : null}

      {payload.closeCall && payload.closeCallReason ? (
        <div
          role="status"
          className="rounded-xl border border-primary/30 bg-primary/10 px-4 py-3 text-xs text-foreground"
        >
          <span className="font-semibold">Close call:</span> {payload.closeCallReason}
        </div>
      ) : null}

      {payload.budgetNotice ? (
        <div
          role="note"
          className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-300"
        >
          <span className="font-semibold">Budget unverified:</span> {payload.budgetNotice}
        </div>
      ) : null}

      {payload.excludedCandidates.length > 0 ? (
        <div className="rounded-xl border border-border bg-muted/50 px-4 py-3 text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">Excluded (not indexed):</span>{' '}
          {payload.excludedCandidates.map((c) => `${c.slug} (${c.reason})`).join(' · ')}
        </div>
      ) : null}

      {/* Top recommended + alternative summary */}
      {topCandidate ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="rounded-xl border-2 border-primary bg-card p-5 shadow-xs lg:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-semibold text-primary-foreground">
                    #1 Best Match
                  </span>
                  <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                    {topCandidate.bodyStyle}
                  </span>
                  {payload.closeCall ? (
                    <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                      Close call
                    </span>
                  ) : null}
                </div>
                <h2 className="mt-2 text-2xl font-semibold text-foreground">
                  {topCandidate.brand} {topCandidate.model}
                </h2>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Calculated preference match (not a verified specification) ·{' '}
                  {payload.explanation.disclaimer}
                </p>
              </div>

              <div className="flex gap-4 text-right">
                <div>
                  <p className="text-2xl font-bold text-primary">{topCandidate.matchPercent}%</p>
                  <p className="text-[11px] text-muted-foreground">Match score</p>
                </div>
                <div>
                  <p className="text-2xl font-bold text-foreground">
                    {topCandidate.evidenceCoveragePercent}%
                  </p>
                  <p className="text-[11px] text-muted-foreground">Evidence coverage</p>
                </div>
              </div>
            </div>

            {topCandidate.mismatchFlags.length > 0 ? (
              <div className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
                <p className="font-semibold">Preference mismatches flagged:</p>
                <ul className="mt-1 list-disc pl-4">
                  {topCandidate.mismatchFlags.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="mt-4 rounded-lg border border-border bg-muted/50 p-3.5 text-xs text-muted-foreground">
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-foreground">
                  {payload.explanation.analysisLabel}
                </span>
                <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-800 dark:text-amber-300">
                  {payload.explanation.disclaimer}
                </span>
              </div>
              <p className="leading-relaxed text-foreground">{payload.explanation.summary}</p>
            </div>
          </div>

          <div className="flex flex-col justify-between gap-4 rounded-xl border border-border bg-card p-5">
            <div>
              <h3 className="text-sm font-semibold text-foreground">Ranking &amp; Alternative</h3>
              <div className="mt-3 space-y-2">
                {payload.ranking.map((item) => (
                  <button
                    key={item.slug}
                    type="button"
                    onClick={() => setSelectedSlug(item.slug)}
                    className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition ${
                      selectedSlug === item.slug
                        ? 'border-primary bg-primary/10 text-foreground'
                        : 'border-border bg-card text-foreground hover:bg-muted'
                    }`}
                  >
                    <div>
                      <span className="font-semibold">
                        #{item.rank} {item.brand} {item.model}
                      </span>
                      <p className="text-[11px] text-muted-foreground">
                        {item.evidenceCoveragePercent}% evidence
                        {item.hasSeatingMismatch ? ' · seating mismatch' : ''}
                      </p>
                    </div>
                    <span className="font-semibold text-primary">{item.matchPercent}%</span>
                  </button>
                ))}
              </div>

              {alternativeCandidate ? (
                <div className="mt-3 rounded-lg border border-border bg-muted/50 p-3 text-xs">
                  <p className="font-semibold text-foreground">
                    Alternative: {alternativeCandidate.brand} {alternativeCandidate.model}
                  </p>
                  <p className="mt-0.5 text-muted-foreground">
                    {alternativeCandidate.matchPercent}% match ·{' '}
                    {alternativeCandidate.evidenceCoveragePercent}% evidence coverage
                  </p>
                </div>
              ) : null}
            </div>

            <div className="flex flex-col gap-2 pt-2">
              <SaveToGarageButton slug={topCandidate.slug} />
              <button
                type="button"
                onClick={handleConfirmSave}
                className="rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground hover:bg-muted"
              >
                {savedConfirmed ? 'Saved recommendation ✓' : 'Save recommendation'}
              </button>
              {compareModelsParam ? (
                <Link
                  to={`/compare?models=${encodeURIComponent(compareModelsParam)}`}
                  className="rounded-lg bg-primary px-3 py-2 text-center text-xs font-medium text-primary-foreground hover:bg-primary/90"
                >
                  Compare these vehicles
                </Link>
              ) : null}
              <Link
                to={`/chat?q=${encodeURIComponent(askAiQuery)}`}
                className="rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-center text-xs font-medium text-primary hover:bg-primary/20"
              >
                Ask AI about this result
              </Link>
              <button
                type="button"
                onClick={onStartOver}
                className="rounded-lg border border-border px-3 py-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                Start over
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
          <p>{payload.explanation.summary}</p>
          <div className="mt-3 flex justify-center gap-2">
            <Link
              to="/documents"
              className="rounded-lg bg-primary px-4 py-2 text-xs font-medium text-primary-foreground"
            >
              Go to Brochure Library
            </Link>
            <button
              type="button"
              onClick={onStartOver}
              className="rounded-lg border border-border px-4 py-2 text-xs font-medium text-foreground hover:bg-muted"
            >
              Start over
            </button>
          </div>
        </div>
      )}

      {/* Per-criterion breakdown table */}
      {activeBreakdown ? (
        <div className="rounded-xl border border-border bg-card p-5 shadow-xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-foreground">
                Per-criterion breakdown — {activeBreakdown.brand} {activeBreakdown.model}
              </h3>
              <p className="text-[11px] text-muted-foreground">
                Evidence values show <strong className="text-foreground">Documented fact</strong>{' '}
                from uploaded brochures; scores represent{' '}
                <strong className="text-foreground">
                  Calculated preference match (not a verified specification)
                </strong>
                .
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {payload.breakdown.map((cand) => (
                <button
                  key={cand.slug}
                  type="button"
                  onClick={() => setSelectedSlug(cand.slug)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize ${
                    activeBreakdown.slug === cand.slug
                      ? 'bg-primary text-primary-foreground'
                      : 'border border-border bg-card text-foreground hover:bg-muted'
                  }`}
                >
                  {cand.model} ({cand.matchPercent}%)
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-border text-xs">
              <thead className="bg-muted text-left font-semibold text-muted-foreground uppercase">
                <tr>
                  <th className="px-3 py-2.5">Criterion</th>
                  <th className="px-3 py-2.5">Weight</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Documented fact / Evidence</th>
                  <th className="px-3 py-2.5">Citations</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {activeBreakdown.criteria.map((c) => (
                  <tr key={c.criterion}>
                    <td className="px-3 py-2.5 align-top font-medium text-foreground">
                      {c.label}
                    </td>
                    <td className="px-3 py-2.5 align-top text-muted-foreground">{c.weight}</td>
                    <td className="px-3 py-2.5 align-top">
                      <span
                        data-testid={`status-badge-${c.criterion}`}
                        className={`inline-block rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${STATUS_BADGE_STYLES[c.status]}`}
                      >
                        {c.status}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 align-top text-muted-foreground">
                      <p className="font-medium text-foreground">{c.evidenceValue}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">{c.explanation}</p>
                    </td>
                    <td className="px-3 py-2.5 align-top">
                      {c.citations.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {c.citations.map((cit) => (
                            <button
                              key={cit.sourceId}
                              type="button"
                              onClick={() => setPreviewCitation(cit)}
                              className="rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary hover:bg-primary/25"
                            >
                              [{cit.sourceId}] p.{cit.pageStart ?? '?'}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[11px] text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* Why it matches, advantages, trade-offs, missing info */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-5 text-xs">
          <h3 className="text-sm font-semibold text-foreground">Why it matches</h3>
          {payload.explanation.whyItMatches.length > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-4 text-muted-foreground">
              {payload.explanation.whyItMatches.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-muted-foreground">No high-confidence match points available.</p>
          )}

          {payload.explanation.alternativeConsiderations.length > 0 ? (
            <div className="mt-4 border-t border-border pt-3">
              <h4 className="font-semibold text-foreground">Alternative considerations</h4>
              <ul className="mt-1 list-disc space-y-1 pl-4 text-muted-foreground">
                {payload.explanation.alternativeConsiderations.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <div className="rounded-xl border border-border bg-card p-5 text-xs">
          <h3 className="text-sm font-semibold text-foreground">Advantages &amp; Trade-offs</h3>
          <div className="mt-2 space-y-3">
            {payload.ranking.map((cand) => {
              const advs = payload.explanation.advantages[cand.slug] ?? [];
              const trds = payload.explanation.tradeoffs[cand.slug] ?? [];
              return (
                <div key={cand.slug} className="rounded-lg border border-border bg-muted/50 p-3">
                  <p className="font-semibold text-foreground">
                    {cand.brand} {cand.model}
                  </p>
                  {advs.length > 0 ? (
                    <ul className="mt-1 list-disc pl-4 text-emerald-700 dark:text-emerald-300">
                      {advs.map((a) => (
                        <li key={a}>{a}</li>
                      ))}
                    </ul>
                  ) : null}
                  {trds.length > 0 ? (
                    <ul className="mt-1 list-disc pl-4 text-rose-700 dark:text-rose-300">
                      {trds.map((t) => (
                        <li key={t}>{t}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {payload.explanation.missingInformation.length > 0 ? (
        <div className="rounded-xl border border-border bg-muted/50 p-4 text-xs text-muted-foreground">
          <h3 className="font-semibold text-foreground">Missing information</h3>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {payload.explanation.missingInformation.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <CitationPreviewModal
        citation={previewCitation}
        onClose={() => setPreviewCitation(null)}
      />
    </div>
  );
}
