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
  matched: 'bg-emerald-100 text-emerald-800',
  partial: 'bg-sky-100 text-sky-800',
  mismatch: 'bg-rose-100 text-rose-800',
  unknown: 'bg-slate-200 text-slate-700',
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
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900"
        >
          <p className="font-semibold">Low confidence match</p>
          <p className="mt-0.5">{payload.lowConfidenceReason}</p>
        </div>
      ) : null}

      {payload.closeCall && payload.closeCallReason ? (
        <div
          role="status"
          className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900"
        >
          <span className="font-semibold">Close call:</span> {payload.closeCallReason}
        </div>
      ) : null}

      {payload.budgetNotice ? (
        <div
          role="note"
          className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900"
        >
          <span className="font-semibold">Budget unverified:</span> {payload.budgetNotice}
        </div>
      ) : null}

      {payload.excludedCandidates.length > 0 ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700">
          <span className="font-semibold">Excluded (not indexed):</span>{' '}
          {payload.excludedCandidates.map((c) => `${c.slug} (${c.reason})`).join(' · ')}
        </div>
      ) : null}

      {/* Top recommended + alternative summary */}
      {topCandidate ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="rounded-xl border-2 border-sky-500 bg-white p-5 shadow-xs lg:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-sky-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                    #1 Best Match
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                    {topCandidate.bodyStyle}
                  </span>
                  {payload.closeCall ? (
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                      Close call
                    </span>
                  ) : null}
                </div>
                <h2 className="mt-2 text-2xl font-semibold text-slate-900">
                  {topCandidate.brand} {topCandidate.model}
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Calculated preference match (not a verified specification) ·{' '}
                  {payload.explanation.disclaimer}
                </p>
              </div>

              <div className="flex gap-4 text-right">
                <div>
                  <p className="text-2xl font-bold text-sky-700">{topCandidate.matchPercent}%</p>
                  <p className="text-[11px] text-slate-500">Match score</p>
                </div>
                <div>
                  <p className="text-2xl font-bold text-slate-800">
                    {topCandidate.evidenceCoveragePercent}%
                  </p>
                  <p className="text-[11px] text-slate-500">Evidence coverage</p>
                </div>
              </div>
            </div>

            {topCandidate.mismatchFlags.length > 0 ? (
              <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                <p className="font-semibold">Preference mismatches flagged:</p>
                <ul className="mt-1 list-disc pl-4">
                  {topCandidate.mismatchFlags.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">
                  {payload.explanation.analysisLabel}
                </span>
                <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-900">
                  {payload.explanation.disclaimer}
                </span>
              </div>
              <p className="leading-relaxed text-slate-800">{payload.explanation.summary}</p>
            </div>
          </div>

          <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Ranking &amp; Alternative</h3>
              <div className="mt-3 space-y-2">
                {payload.ranking.map((item) => (
                  <button
                    key={item.slug}
                    type="button"
                    onClick={() => setSelectedSlug(item.slug)}
                    className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition ${
                      selectedSlug === item.slug
                        ? 'border-sky-500 bg-sky-50 text-sky-950'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div>
                      <span className="font-semibold">
                        #{item.rank} {item.brand} {item.model}
                      </span>
                      <p className="text-[11px] text-slate-500">
                        {item.evidenceCoveragePercent}% evidence
                        {item.hasSeatingMismatch ? ' · seating mismatch' : ''}
                      </p>
                    </div>
                    <span className="font-semibold text-sky-700">{item.matchPercent}%</span>
                  </button>
                ))}
              </div>

              {alternativeCandidate ? (
                <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <p className="font-semibold text-slate-800">
                    Alternative: {alternativeCandidate.brand} {alternativeCandidate.model}
                  </p>
                  <p className="mt-0.5 text-slate-600">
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
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                {savedConfirmed ? 'Saved recommendation ✓' : 'Save recommendation'}
              </button>
              {compareModelsParam ? (
                <Link
                  to={`/compare?models=${encodeURIComponent(compareModelsParam)}`}
                  className="rounded-lg bg-sky-600 px-3 py-2 text-center text-xs font-medium text-white hover:bg-sky-500"
                >
                  Compare these vehicles
                </Link>
              ) : null}
              <Link
                to={`/chat?q=${encodeURIComponent(askAiQuery)}`}
                className="rounded-lg border border-sky-300 bg-sky-50 px-3 py-2 text-center text-xs font-medium text-sky-800 hover:bg-sky-100"
              >
                Ask AI about this result
              </Link>
              <button
                type="button"
                onClick={onStartOver}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                Start over
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-600">
          <p>{payload.explanation.summary}</p>
          <div className="mt-3 flex justify-center gap-2">
            <Link
              to="/documents"
              className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white"
            >
              Go to Brochure Library
            </Link>
            <button
              type="button"
              onClick={onStartOver}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700"
            >
              Start over
            </button>
          </div>
        </div>
      )}

      {/* Per-criterion breakdown table */}
      {activeBreakdown ? (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Per-criterion breakdown — {activeBreakdown.brand} {activeBreakdown.model}
              </h3>
              <p className="text-[11px] text-slate-500">
                Evidence values show <strong className="text-slate-700">Documented fact</strong>{' '}
                from uploaded brochures; scores represent{' '}
                <strong className="text-slate-700">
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
                      ? 'bg-slate-900 text-white'
                      : 'border border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  {cand.model} ({cand.matchPercent}%)
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-left font-semibold text-slate-600 uppercase">
                <tr>
                  <th className="px-3 py-2.5">Criterion</th>
                  <th className="px-3 py-2.5">Weight</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Documented fact / Evidence</th>
                  <th className="px-3 py-2.5">Citations</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeBreakdown.criteria.map((c) => (
                  <tr key={c.criterion}>
                    <td className="px-3 py-2.5 align-top font-medium text-slate-900">
                      {c.label}
                    </td>
                    <td className="px-3 py-2.5 align-top text-slate-600">{c.weight}</td>
                    <td className="px-3 py-2.5 align-top">
                      <span
                        data-testid={`status-badge-${c.criterion}`}
                        className={`inline-block rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${STATUS_BADGE_STYLES[c.status]}`}
                      >
                        {c.status}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 align-top text-slate-700">
                      <p className="font-medium text-slate-900">{c.evidenceValue}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">{c.explanation}</p>
                    </td>
                    <td className="px-3 py-2.5 align-top">
                      {c.citations.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {c.citations.map((cit) => (
                            <button
                              key={cit.sourceId}
                              type="button"
                              onClick={() => setPreviewCitation(cit)}
                              className="rounded bg-sky-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-800 hover:bg-sky-200"
                            >
                              [{cit.sourceId}] p.{cit.pageStart ?? '?'}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">—</span>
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
        <div className="rounded-xl border border-slate-200 bg-white p-5 text-xs">
          <h3 className="text-sm font-semibold text-slate-900">Why it matches</h3>
          {payload.explanation.whyItMatches.length > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-4 text-slate-700">
              {payload.explanation.whyItMatches.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-slate-500">No high-confidence match points available.</p>
          )}

          {payload.explanation.alternativeConsiderations.length > 0 ? (
            <div className="mt-4 border-t border-slate-100 pt-3">
              <h4 className="font-semibold text-slate-800">Alternative considerations</h4>
              <ul className="mt-1 list-disc space-y-1 pl-4 text-slate-600">
                {payload.explanation.alternativeConsiderations.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 text-xs">
          <h3 className="text-sm font-semibold text-slate-900">Advantages &amp; Trade-offs</h3>
          <div className="mt-2 space-y-3">
            {payload.ranking.map((cand) => {
              const advs = payload.explanation.advantages[cand.slug] ?? [];
              const trds = payload.explanation.tradeoffs[cand.slug] ?? [];
              return (
                <div key={cand.slug} className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                  <p className="font-semibold text-slate-900">
                    {cand.brand} {cand.model}
                  </p>
                  {advs.length > 0 ? (
                    <ul className="mt-1 list-disc pl-4 text-emerald-800">
                      {advs.map((a) => (
                        <li key={a}>{a}</li>
                      ))}
                    </ul>
                  ) : null}
                  {trds.length > 0 ? (
                    <ul className="mt-1 list-disc pl-4 text-rose-800">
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
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
          <h3 className="font-semibold text-slate-900">Missing information</h3>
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
