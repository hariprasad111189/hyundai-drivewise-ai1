import { useEffect, useMemo, useState } from 'react';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { PageHeader } from '@/components/ui/PageHeader';
import { CitationPreviewModal } from '@/features/chatbot/CitationPreviewModal';
import { MarkdownMessage } from '@/features/chatbot/MarkdownMessage';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import type { CitationItem } from '@/services/chat-api';
import {
  CATEGORY_TABS,
  deleteSavedComparison,
  fetchSavedComparison,
  fetchVehicleVariants,
  fetchVehicles,
  listSavedComparisons,
  runVariantComparison,
  runVehicleComparison,
  saveVehicleComparison,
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
  useDocumentTitle('Comparison Studio');
  const queryClient = useQueryClient();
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
  const [variantFilters, setVariantFilters] = useState<Record<string, string>>({});
  const [selectedCategories, setSelectedCategories] = useState<VehicleCategoryKey[]>(
    DEFAULT_COMPARE_CATEGORIES,
  );
  const [categoryFilter, setCategoryFilter] = useState<VehicleCategoryKey | 'all'>('all');
  const [rowFilter, setRowFilter] = useState<RowFilter>('all');
  const [comparingVehicles, setComparingVehicles] = useState(false);
  const [vehicleCompareProgress, setVehicleCompareProgress] = useState('');
  const [vehicleCompareError, setVehicleCompareError] = useState<string | null>(null);
  const [vehicleResult, setVehicleResult] = useState<VehicleComparisonResponse | null>(null);
  const [openedSavedTitle, setOpenedSavedTitle] = useState<string | null>(null);
  const [documentsChangedNotice, setDocumentsChangedNotice] = useState(false);
  const [showSaveDialog, setShowSaveDialog] = useState(false);
  const [saveTitle, setSaveTitle] = useState('');
  const [savingComparison, setSavingComparison] = useState(false);
  const [showSavedList, setShowSavedList] = useState(false);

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

  const savedComparisonsQuery = useQuery({
    queryKey: ['saved-comparisons'],
    queryFn: () => listSavedComparisons(1, 20),
  });

  const perVehicleVariantQueries = useQueries({
    queries: selectedSlugs.map((slug) => ({
      queryKey: ['vehicle-variants', slug],
      queryFn: () => fetchVehicleVariants(slug, false),
      enabled: subTab === 'vehicles',
    })),
  });

  const variantsBySlug = useMemo(() => {
    const map: Record<string, string[]> = {};
    selectedSlugs.forEach((slug, idx) => {
      const vars = perVehicleVariantQueries[idx]?.data?.variants ?? [];
      map[slug] = vars.map((v) => v.name);
    });
    return map;
  }, [selectedSlugs, perVehicleVariantQueries]);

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
    setDocumentsChangedNotice(false);
    setOpenedSavedTitle(null);
    setCategoryFilter('all');
    setVehicleCompareProgress(
      `Extracting & comparing ${selectedCategories.map((c) => c.replace('_', ' ')).join(', ')}...`,
    );
    const activeFilters: Record<string, string> = {};
    for (const s of targetSlugs) {
      const val = variantFilters[s]?.trim();
      if (val) activeFilters[s] = val;
    }
    try {
      const res = await runVehicleComparison({
        slugs: targetSlugs,
        categories: selectedCategories,
        ...(Object.keys(activeFilters).length > 0 ? { variantFilters: activeFilters } : {}),
      });
      setVehicleResult(res);
    } catch (err) {
      setVehicleCompareError(err instanceof Error ? err.message : 'Comparison failed');
    } finally {
      setComparingVehicles(false);
      setVehicleCompareProgress('');
    }
  };

  const handleSaveComparison = async () => {
    if (!vehicleResult) return;
    const title = saveTitle.trim() || `Comparison: ${vehicleResult.slugs.map((s) => s.toUpperCase()).join(' vs ')}`;
    setSavingComparison(true);
    try {
      await saveVehicleComparison({ title, payload: vehicleResult });
      setShowSaveDialog(false);
      setSaveTitle('');
      await queryClient.invalidateQueries({ queryKey: ['saved-comparisons'] });
      toast.success('Comparison saved');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save comparison');
    } finally {
      setSavingComparison(false);
    }
  };

  const handleOpenSavedComparison = async (id: string) => {
    try {
      const res = await fetchSavedComparison(id);
      setVehicleResult(res.item.payload);
      setOpenedSavedTitle(res.item.title ?? null);
      setDocumentsChangedNotice(res.documentsChanged);
      setSubTab('vehicles');
      setShowSavedList(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load saved comparison');
    }
  };

  const handleDeleteSavedComparison = async (id: string) => {
    try {
      await deleteSavedComparison(id);
      await queryClient.invalidateQueries({ queryKey: ['saved-comparisons'] });
      toast.success('Saved comparison deleted');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete saved comparison');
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
    let rows = vehicleResult?.rows ?? [];
    if (categoryFilter !== 'all') {
      rows = rows.filter((r) => r.category === categoryFilter);
    }
    if (rowFilter === 'differences') return rows.filter((r) => r.status === 'different' || r.status.startsWith('only_in_'));
    if (rowFilter === 'common') return rows.filter((r) => r.status === 'same');
    if (rowFilter === 'missing') return rows.filter((r) => r.status.startsWith('missing_in_'));
    return rows;
  }, [vehicleResult, rowFilter, categoryFilter]);

  const savedComparisons = savedComparisonsQuery.data?.items ?? [];
  const variantItems = variantsQuery.data?.variants ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Print-only header for Export as PDF */}
      {vehicleResult ? (
        <div className="print-only mb-4 border-b border-slate-300 pb-3">
          <h1 className="text-xl font-bold text-slate-900">
            {openedSavedTitle ||
              `Hyundai DriveWise Comparison: ${vehicleResult.slugs.map((s) => s.toUpperCase()).join(' vs ')}`}
          </h1>
          <p className="text-xs text-slate-600">
            Exported on {new Date().toLocaleDateString()} · Not an official Hyundai specification sheet — compiled from user-uploaded brochures.
          </p>
        </div>
      ) : null}

      <PageHeader
        className="no-print"
        title="Comparison Studio"
        description="Side-by-side brochure comparisons with variant scoping, saved snapshots, PDF export, and source citations."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSavedList((v) => !v)}
              className="min-h-10 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
            >
              Saved comparisons ({savedComparisons.length})
            </button>

            <div className="inline-flex rounded-lg border border-border bg-card p-1">
              <button
                type="button"
                onClick={() => setSubTab('vehicles')}
                className={`min-h-8 rounded-md px-3 py-1 text-xs font-semibold ${
                  subTab === 'vehicles'
                    ? 'bg-primary text-primary-foreground'
                    : 'text-foreground hover:bg-muted'
                }`}
              >
                Compare vehicles
              </button>
              <button
                type="button"
                onClick={() => setSubTab('variants')}
                className={`min-h-8 rounded-md px-3 py-1 text-xs font-semibold ${
                  subTab === 'variants'
                    ? 'bg-primary text-primary-foreground'
                    : 'text-foreground hover:bg-muted'
                }`}
              >
                Compare variants
              </button>
            </div>
          </div>
        }
      />

      {showSavedList ? (
        <div className="no-print rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Saved comparisons</h2>
            <button
              type="button"
              onClick={() => setShowSavedList(false)}
              className="text-xs text-slate-500 hover:text-slate-700"
            >
              Close
            </button>
          </div>
          {savedComparisons.length === 0 ? (
            <p className="text-xs text-slate-500">No saved comparisons yet.</p>
          ) : (
            <div className="space-y-2">
              {savedComparisons.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-slate-900">
                      {item.title || item.payload?.slugs?.join(' vs ')}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {item.payload?.slugs?.map((s) => s.toUpperCase()).join(' vs ')} ·{' '}
                      {new Date(item.created_at).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void handleOpenSavedComparison(item.id)}
                      className="rounded border border-sky-300 bg-sky-50 px-2.5 py-1 font-medium text-sky-800 hover:bg-sky-100"
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteSavedComparison(item.id)}
                      className="rounded border border-rose-200 bg-white px-2.5 py-1 font-medium text-rose-700 hover:bg-rose-50"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {subTab === 'vehicles' ? (
        <div className="space-y-5">
          <div className="no-print space-y-4 rounded-xl border border-slate-200 bg-white p-5">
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
              <h2 className="mb-2 text-sm font-semibold text-slate-900">
                Optional: filter by extracted variant per model
              </h2>
              <div className="grid gap-2 sm:grid-cols-3">
                {selectedSlugs.map((slug) => {
                  const variants = variantsBySlug[slug] ?? [];
                  return (
                    <label key={slug} className="block space-y-1 text-xs">
                      <span className="font-medium text-slate-700 capitalize">
                        Hyundai {slug} variant
                      </span>
                      <select
                        aria-label={`Variant filter for ${slug}`}
                        value={variantFilters[slug] ?? ''}
                        onChange={(e) =>
                          setVariantFilters((prev) => ({ ...prev, [slug]: e.target.value }))
                        }
                        className="block w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      >
                        <option value="">All variants</option>
                        {variants.map((vName) => (
                          <option key={vName} value={vName}>
                            {vName}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                })}
              </div>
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
              {documentsChangedNotice ? (
                <div
                  role="alert"
                  className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900"
                >
                  <span>
                    <strong>Documents changed since this was saved:</strong> Uploaded brochures or
                    indexes have changed. Re-run comparison to refresh with the latest documents.
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleRunVehicleCompare(vehicleResult.slugs)}
                    className="rounded border border-amber-400 bg-white px-2.5 py-1 font-medium text-amber-900 hover:bg-amber-100"
                  >
                    Re-run comparison
                  </button>
                </div>
              ) : null}

              <div className="no-print flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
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
                  <select
                    aria-label="Filter by category"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value as VehicleCategoryKey | 'all')}
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-700"
                  >
                    <option value="all">All categories</option>
                    {vehicleResult.categories.map((c) => (
                      <option key={c} value={c}>
                        {CATEGORY_TABS.find((t) => t.key === c)?.label ?? c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-500">
                    Showing {filteredRows.length} of {vehicleResult.rows.length} rows
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSaveTitle(
                        `${vehicleResult.slugs.map((s) => s.toUpperCase()).join(' vs ')} Comparison`,
                      );
                      setShowSaveDialog(true);
                    }}
                    className="rounded-md border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Save comparison
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="rounded-md bg-slate-900 px-3 py-1 text-xs font-medium text-white hover:bg-slate-800"
                  >
                    Export as PDF
                  </button>
                </div>
              </div>

              {showSaveDialog ? (
                <div className="no-print flex flex-wrap items-end gap-2 rounded-xl border border-sky-200 bg-sky-50 p-4">
                  <label className="flex-1 space-y-1 text-xs">
                    <span className="font-semibold text-slate-800">Comparison title</span>
                    <input
                      type="text"
                      value={saveTitle}
                      onChange={(e) => setSaveTitle(e.target.value)}
                      placeholder="e.g. Alcazar Signature vs Creta SX(O)"
                      className="block w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={savingComparison}
                    onClick={() => void handleSaveComparison()}
                    className="rounded-md bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-50"
                  >
                    {savingComparison ? 'Saving…' : 'Save'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSaveDialog(false)}
                    className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700"
                  >
                    Cancel
                  </button>
                </div>
              ) : null}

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

              {vehicleResult.allCitations.length > 0 ? (
                <div className="print-only mt-4 rounded-xl border border-slate-300 p-3 text-xs">
                  <h3 className="font-semibold text-slate-900">Document Sources</h3>
                  <ul className="mt-1 space-y-0.5 text-slate-700">
                    {vehicleResult.allCitations.map((c) => (
                      <li key={c.sourceId}>
                        [{c.sourceId}] {c.documentName} ({c.vehicleModel ?? 'Hyundai'}
                        {c.pageStart != null ? `, p.${c.pageStart}` : ''})
                      </li>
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
