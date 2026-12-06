import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { CitationPreviewModal } from '@/features/chatbot/CitationPreviewModal';
import { MarkdownMessage } from '@/features/chatbot/MarkdownMessage';
import type { CitationItem } from '@/services/chat-api';
import {
  CATEGORY_TABS,
  fetchVehicleVariants,
  fetchVehicles,
  runVariantComparison,
  runVehicleComparison,
  type VariantComparisonResponse,
  type VehicleCategoryKey,
  type VehicleComparisonResponse,
  type VehicleSlug,
} from '@/services/vehicles-api';

const DEFAULT_COMPARE_CATEGORIES: VehicleCategoryKey[] = [
  'engine',
  'transmission',
  'seating',
  'safety',
  'infotainment',
];

type RowFilter = 'all' | 'differences' | 'common' | 'missing';

export function ComparePage() {
  const [searchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') === 'variants' ? 'variants' : 'vehicles';
  const initialSlug = (searchParams.get('slug') as VehicleSlug | null) ?? 'alcazar';

  const [subTab, setSubTab] = useState<'vehicles' | 'variants'>(initialTab);
  const [selectedSlugs, setSelectedSlugs] = useState<string[]>(() => {
    const raw = searchParams.get('models');
    if (raw) {
      const parsed = raw
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter((s) => ['alcazar', 'creta', 'i20', 'aura'].includes(s));
      if (parsed.length >= 2) return parsed.slice(0, 3);
    }
    return ['alcazar', 'creta'];
  });
  const [selectedCategories, setSelectedCategories] = useState<VehicleCategoryKey[]>(
    DEFAULT_COMPARE_CATEGORIES,
  );
  const [rowFilter, setRowFilter] = useState<RowFilter>('all');
  const [comparingVehicles, setComparingVehicles] = useState(false);
  const [vehicleCompareProgress, setVehicleCompareProgress] = useState('');
  const [vehicleCompareError, setVehicleCompareError] = useState<string | null>(null);
  const [vehicleResult, setVehicleResult] = useState<VehicleComparisonResponse | null>(null);

  const [variantSlug, setVariantSlug] = useState<VehicleSlug>(initialSlug);
  const [selectedVariants, setSelectedVariants] = useState<string[]>([]);
  const [comparingVariants, setComparingVariants] = useState(false);
  const [variantCompareError, setVariantCompareError] = useState<string | null>(null);
  const [variantResult, setVariantResult] = useState<VariantComparisonResponse | null>(null);

  const [previewCitation, setPreviewCitation] = useState<CitationItem | null>(null);

  const vehiclesQuery = useQuery({
    queryKey: ['vehicles'],
    queryFn: fetchVehicles,
  });

  const variantsQuery = useQuery({
    queryKey: ['vehicle-variants', variantSlug],
    queryFn: () => fetchVehicleVariants(variantSlug, false),
    enabled: subTab === 'variants',
  });

  const availableSlugs = useMemo(
    () =>
      new Set(
        (vehiclesQuery.data?.items ?? [])
          .filter((v) => v.status === 'available')
          .map((v) => v.slug),
      ),
    [vehiclesQuery.data],
  );

  // Sync query selection to available models when catalog finishes loading.
  useEffect(() => {
    if (!vehiclesQuery.data) return;
    const valid = selectedSlugs.filter((s) => availableSlugs.has(s as VehicleSlug));
    if (valid.length >= 2) return;
    const availList = Array.from(availableSlugs);
    if (availList.length >= 2 && valid.length < 2) {
      setSelectedSlugs(availList.slice(0, 2));
    }
  }, [vehiclesQuery.data, availableSlugs, selectedSlugs]);

  const toggleSlug = (slug: string) => {
    setSelectedSlugs((prev) => {
      if (prev.includes(slug)) {
        return prev.length <= 2 ? prev : prev.filter((s) => s !== slug);
      }
      if (prev.length >= 3) return prev;
      return [...prev, slug];
    });
  };

  const toggleCategory = (cat: VehicleCategoryKey) => {
    setSelectedCategories((prev) => {
      if (prev.includes(cat)) {
        return prev.length <= 1 ? prev : prev.filter((c) => c !== cat);
      }
      return [...prev, cat];
    });
  };

  const handleRunVehicleCompare = async (overrideSlugs?: string[]) => {
    const targetSlugs = overrideSlugs ?? selectedSlugs;
    if (targetSlugs.length < 2) {
      setVehicleCompareError('Select at least 2 indexed vehicles to compare.');
      return;
    }

    setComparingVehicles(true);
    setVehicleCompareError(null);
    setVehicleCompareProgress(
      `Extracting & comparing ${selectedCategories.map((c) => c.replace('_', ' ')).join(', ')}...`,
    );
    try {
      const res = await runVehicleComparison({
        slugs: targetSlugs,
        categories: selectedCategories,
      });
      setVehicleResult(res);
    } catch (err) {
      setVehicleCompareError(err instanceof Error ? err.message : 'Comparison failed');
    } finally {
      setComparingVehicles(false);
      setVehicleCompareProgress('');
    }
  };

  const toggleVariant = (name: string) => {
    setSelectedVariants((prev) => {
      if (prev.includes(name)) return prev.filter((v) => v !== name);
      if (prev.length >= 4) return prev;
      return [...prev, name];
    });
  };

  const handleRunVariantCompare = async () => {
    if (selectedVariants.length < 2) {
      setVariantCompareError('Select 2 to 4 variants to compare.');
      return;
    }
    setComparingVariants(true);
    setVariantCompareError(null);
    try {
      const res = await runVariantComparison({
        slug: variantSlug,
        variants: selectedVariants,
      });
      setVariantResult(res);
    } catch (err) {
      setVariantCompareError(err instanceof Error ? err.message : 'Variant comparison failed');
    } finally {
      setComparingVariants(false);
    }
  };

  const filteredRows = useMemo(() => {
    const rows = vehicleResult?.rows ?? [];
    if (rowFilter === 'differences') return rows.filter((r) => r.status === 'different' || r.status.startsWith('only_in_'));
    if (rowFilter === 'common') return rows.filter((r) => r.status === 'same');
    if (rowFilter === 'missing') return rows.filter((r) => r.status.startsWith('missing_in_'));
    return rows;
  }, [vehicleResult, rowFilter]);

  const variantItems = variantsQuery.data?.variants ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Compare</h1>
          <p className="text-sm text-slate-600">
            Side-by-side brochure comparisons with highlighted differences and source citations.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-300 bg-white p-1">
          <button
            type="button"
            onClick={() => setSubTab('vehicles')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium ${
              subTab === 'vehicles' ? 'bg-sky-600 text-white' : 'text-slate-700 hover:bg-slate-50'
            }`}
          >
            Compare vehicles
          </button>
          <button
            type="button"
            onClick={() => setSubTab('variants')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium ${
              subTab === 'variants' ? 'bg-sky-600 text-white' : 'text-slate-700 hover:bg-slate-50'
            }`}
          >
            Compare variants
          </button>
        </div>
      </div>

      {subTab === 'vehicles' ? (
        <div className="space-y-5">
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                1. Pick 2–3 indexed vehicles
              </h2>
              <button
                type="button"
                disabled={!availableSlugs.has('alcazar') || !availableSlugs.has('creta') || comparingVehicles}
                onClick={() => {
                  setSelectedSlugs(['alcazar', 'creta']);
                  void handleRunVehicleCompare(['alcazar', 'creta']);
                }}
                className="rounded-md border border-sky-300 bg-sky-50 px-3 py-1 text-xs font-medium text-sky-800 hover:bg-sky-100 disabled:opacity-40"
              >
                Creta vs Alcazar
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {(vehiclesQuery.data?.items ?? []).map((v) => {
                const avail = v.status === 'available';
                const checked = selectedSlugs.includes(v.slug);
                return (
                  <button
                    key={v.slug}
                    type="button"
                    disabled={!avail}
                    onClick={() => toggleSlug(v.slug)}
                    className={`rounded-lg border px-3 py-2 text-xs font-medium transition ${
                      checked
                        ? 'border-sky-600 bg-sky-50 text-sky-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    } disabled:cursor-not-allowed disabled:opacity-45`}
                  >
                    {v.brand} {v.model} ({avail ? `${v.indexedDocumentCount} docs` : 'not indexed'})
                  </button>
                );
              })}
            </div>

            <div>
              <h2 className="mb-2 text-sm font-semibold text-slate-900">2. Categories</h2>
              <div className="flex flex-wrap gap-2">
                {CATEGORY_TABS.map((cat) => {
                  const active = selectedCategories.includes(cat.key);
                  return (
                    <label
                      key={cat.key}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs ${
                        active
                          ? 'border-sky-500 bg-sky-50 text-sky-900'
                          : 'border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={() => toggleCategory(cat.key)}
                        className="accent-sky-600"
                      />
                      <span>{cat.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={comparingVehicles || selectedSlugs.length < 2}
                onClick={() => void handleRunVehicleCompare()}
                className="rounded-md bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-50"
              >
                {comparingVehicles ? 'Comparing…' : 'Compare'}
              </button>
              {vehicleCompareProgress ? (
                <span className="text-xs text-slate-600">{vehicleCompareProgress}</span>
              ) : null}
            </div>
          </div>

          {vehicleCompareError ? (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700"
            >
              {vehicleCompareError}
            </div>
          ) : null}

          {vehicleResult ? (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {(['all', 'differences', 'common', 'missing'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setRowFilter(f)}
                      className={`rounded-md px-3 py-1 text-xs font-medium capitalize ${
                        rowFilter === f
                          ? 'bg-slate-900 text-white'
                          : 'border border-slate-300 bg-white text-slate-700'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
                <span className="text-xs text-slate-500">
                  Showing {filteredRows.length} of {vehicleResult.rows.length} rows
                </span>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50 text-left font-semibold text-slate-600 uppercase">
                    <tr>
                      <th className="sticky left-0 z-10 bg-slate-50 px-4 py-3">
                        Attribute / Feature
                      </th>
                      <th className="px-3 py-3">Status</th>
                      {vehicleResult.slugs.map((slug) => (
                        <th key={slug} className="px-4 py-3 capitalize">
                          Hyundai {slug}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredRows.map((row) => {
                      const isDiff =
                        row.status === 'different' || row.status.startsWith('only_in_');
                      return (
                        <tr
                          key={row.id}
                          data-testid={`compare-row-${row.id}`}
                          className={isDiff ? 'bg-amber-50/50' : ''}
                        >
                          <td className="sticky left-0 z-10 bg-white px-4 py-3 font-medium text-slate-900">
                            <p>{row.name}</p>
                            <p className="text-[10px] font-normal text-slate-400">
                              {row.categoryLabel}
                            </p>
                          </td>
                          <td className="px-3 py-3">
                            <span
                              className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                row.status === 'same'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : isDiff
                                    ? 'bg-amber-100 text-amber-900'
                                    : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {row.status.replace(/_/g, ' ')}
                            </span>
                          </td>
                          {vehicleResult.slugs.map((slug) => {
                            const cell = row.cells[slug];
                            return (
                              <td key={slug} className="px-4 py-3 align-top text-slate-700">
                                <p className={cell?.isAvailable ? '' : 'text-slate-400 italic'}>
                                  {cell?.value ?? 'Not available in uploaded documentation'}
                                </p>
                                {cell && cell.citations.length > 0 ? (
                                  <div className="mt-1 flex flex-wrap gap-1">
                                    {cell.citations.map((cit) => (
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
                                ) : null}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {vehicleResult.aiAnalysis ? (
                <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-slate-900">
                      Comparison Explanation &amp; Suitability
                    </h2>
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-medium text-amber-900">
                      {vehicleResult.aiAnalysis.label}
                    </span>
                  </div>
                  <MarkdownMessage
                    content={vehicleResult.aiAnalysis.explanationMarkdown}
                    citations={vehicleResult.allCitations}
                    onSelectCitation={(c) => setPreviewCitation(c)}
                  />
                  {vehicleResult.aiAnalysis.suitability.length > 0 ? (
                    <div className="grid gap-3 pt-2 md:grid-cols-2">
                      {vehicleResult.aiAnalysis.suitability.map((s) => (
                        <div
                          key={s.dimension}
                          className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs"
                        >
                          <p className="font-semibold text-slate-900">{s.dimension}</p>
                          <p className="mt-1 text-slate-700">{s.summary}</p>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {vehicleResult.missingInformation.length > 0 ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
                  <h3 className="font-semibold text-slate-900">Missing information</h3>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5">
                    {vehicleResult.missingInformation.map((m) => (
                      <li key={m}>{m}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="space-y-5">
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center gap-4">
              <label className="space-y-1 text-sm">
                <span className="font-medium text-slate-700">Vehicle model</span>
                <select
                  value={variantSlug}
                  onChange={(e) => {
                    setVariantSlug(e.target.value as VehicleSlug);
                    setSelectedVariants([]);
                    setVariantResult(null);
                  }}
                  className="block rounded-md border border-slate-300 px-3 py-2 text-sm"
                >
                  {(vehiclesQuery.data?.items ?? []).map((v) => (
                    <option key={v.slug} value={v.slug}>
                      {v.brand} {v.model}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {variantsQuery.isLoading ? (
              <div className="h-24 animate-pulse rounded-lg bg-slate-200/70" />
            ) : variantItems.length < 2 ? (
              <div
                data-testid="variants-empty-state"
                className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-600"
              >
                <p>
                  Fewer than 2 variants were found in the uploaded brochures for{' '}
                  <strong className="capitalize">{variantSlug}</strong>.
                </p>
                <p className="mt-1 text-xs">
                  Upload a variant-wise feature list PDF in the Brochure Library to unlock variant
                  comparison.
                </p>
                <Link
                  to="/documents"
                  className="mt-3 inline-block rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
                >
                  Upload variant PDF
                </Link>
              </div>
            ) : (
              <>
                <div>
                  <p className="mb-2 text-xs font-medium text-slate-700">
                    Select 2–4 variants in upgrade order (lower → higher):
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {variantItems.map((v) => {
                      const active = selectedVariants.includes(v.name);
                      return (
                        <button
                          key={v.name}
                          type="button"
                          onClick={() => toggleVariant(v.name)}
                          className={`rounded-md border px-3 py-1.5 text-xs font-medium ${
                            active
                              ? 'border-sky-600 bg-sky-50 text-sky-900'
                              : 'border-slate-200 bg-white text-slate-700'
                          }`}
                        >
                          {v.name}
                          {active ? ` (#${selectedVariants.indexOf(v.name) + 1})` : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={comparingVariants || selectedVariants.length < 2}
                  onClick={() => void handleRunVariantCompare()}
                  className="rounded-md bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-50"
                >
                  {comparingVariants ? 'Comparing variants…' : 'Compare selected variants'}
                </button>
              </>
            )}
          </div>

          {variantCompareError ? (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700"
            >
              {variantCompareError}
            </div>
          ) : null}

          {variantResult ? (
            <div className="space-y-4">
              {variantResult.upgradeExplanation ? (
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-slate-900">
                      What you gain by upgrading
                    </h2>
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-medium text-amber-900">
                      {variantResult.upgradeExplanation.label}
                    </span>
                  </div>
                  <MarkdownMessage
                    content={variantResult.upgradeExplanation.explanationMarkdown}
                    citations={variantResult.citations}
                    onSelectCitation={(c) => setPreviewCitation(c)}
                  />
                </div>
              ) : null}

              <div className="grid gap-4 md:grid-cols-2">
                <VariantSetCard
                  title={`Common across all (${variantResult.common.length})`}
                  items={variantResult.common}
                  citations={variantResult.citations}
                  onCite={setPreviewCitation}
                />
                {variantResult.addedInHigher.map((step) => (
                  <VariantSetCard
                    key={`${step.fromVariant}->${step.toVariant}`}
                    title={`Added in ${step.toVariant} over ${step.fromVariant} (${step.addedFeatures.length})`}
                    items={step.addedFeatures}
                    citations={variantResult.citations}
                    onCite={setPreviewCitation}
                  />
                ))}
                {variantResult.variants.map((v) => (
                  <VariantSetCard
                    key={`unique-${v}`}
                    title={`Unique to ${v} (${(variantResult.uniqueByVariant[v] ?? []).length})`}
                    items={variantResult.uniqueByVariant[v] ?? []}
                    citations={variantResult.citations}
                    onCite={setPreviewCitation}
                  />
                ))}
                {variantResult.variants.map((v) => (
                  <VariantSetCard
                    key={`missing-${v}`}
                    title={`Missing / not documented in ${v} (${(variantResult.missingByVariant[v] ?? []).length})`}
                    items={variantResult.missingByVariant[v] ?? []}
                    citations={variantResult.citations}
                    onCite={setPreviewCitation}
                  />
                ))}
                {variantResult.variants.map((v) =>
                  (variantResult.unverifiedByVariant[v] ?? []).length > 0 ? (
                    <VariantSetCard
                      key={`unverified-${v}`}
                      title={`Unverified in ${v}`}
                      items={variantResult.unverifiedByVariant[v] ?? []}
                      citations={variantResult.citations}
                      onCite={setPreviewCitation}
                    />
                  ) : null,
                )}
              </div>
            </div>
          ) : null}
        </div>
      )}

      <CitationPreviewModal citation={previewCitation} onClose={() => setPreviewCitation(null)} />
    </div>
  );
}

function VariantSetCard({
  title,
  items,
  citations,
  onCite,
}: {
  title: string;
  items: { name: string; normalizedKey: string; sourceIds: string[] }[];
  citations: CitationItem[];
  onCite: (cit: CitationItem) => void;
}) {
  const citMap = new Map(citations.map((c) => [c.sourceId, c]));
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      {items.length === 0 ? (
        <p className="mt-2 text-xs text-slate-500">None documented.</p>
      ) : (
        <ul className="mt-2 space-y-1.5 text-xs text-slate-700">
          {items.map((item) => (
            <li key={item.normalizedKey} className="flex flex-wrap items-center gap-1.5">
              <span>• {item.name}</span>
              {item.sourceIds.slice(0, 2).map((sid) => {
                const cit = citMap.get(sid);
                if (!cit) return null;
                return (
                  <button
                    key={sid}
                    type="button"
                    onClick={() => onCite(cit)}
                    className="rounded bg-sky-100 px-1 py-0.5 font-mono text-[10px] font-semibold text-sky-800"
                  >
                    [{sid}]
                  </button>
                );
              })}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
