import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/PageHeader';
import { VehicleIllustration } from '@/components/ui/VehicleIllustration';
import { isVehiclePhotoModel } from '@/constants/images';
import { CitationPreviewModal } from '@/features/chatbot/CitationPreviewModal';
import { SaveToGarageButton } from '@/features/garage/SaveToGarageButton';
import { VehicleGallery } from '@/features/vehicles/VehicleGallery';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import type { CitationItem } from '@/services/chat-api';
import { recordVehicleView } from '@/services/garage-api';
import {
  CATEGORY_TABS,
  fetchVehicleDetail,
  fetchVehicleFeatures,
  fetchVehicleVariants,
  type ExtractedCategoryResponse,
  type VehicleCategoryKey,
  type VehicleSlug,
} from '@/services/vehicles-api';

type TabKey = 'overview' | VehicleCategoryKey | 'variants';

const OVERVIEW_KEYS: VehicleCategoryKey[] = ['engine', 'seating', 'safety'];

export function VehicleDetailPage() {
  const { slug = 'alcazar' } = useParams<{ slug: string }>();
  useDocumentTitle(`Hyundai ${slug.charAt(0).toUpperCase() + slug.slice(1)}`);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [featureSearch, setFeatureSearch] = useState('');
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [previewCitation, setPreviewCitation] = useState<CitationItem | null>(null);

  const detailQuery = useQuery({
    queryKey: ['vehicle-detail', slug],
    queryFn: () => fetchVehicleDetail(slug),
  });

  const isAvailable = detailQuery.data?.vehicle.status === 'available';

  const categoryQuery = useQuery({
    queryKey: ['vehicle-features', slug, activeTab, refreshNonce],
    queryFn: () => fetchVehicleFeatures(slug, activeTab as VehicleCategoryKey, refreshNonce > 0),
    enabled: Boolean(isAvailable) && activeTab !== 'overview' && activeTab !== 'variants',
  });

  const overviewQuery = useQuery({
    queryKey: ['vehicle-overview', slug, refreshNonce],
    queryFn: async () => {
      const results: ExtractedCategoryResponse[] = [];
      for (const cat of OVERVIEW_KEYS) {
        results.push(await fetchVehicleFeatures(slug, cat, refreshNonce > 0));
      }
      return results;
    },
    enabled: Boolean(isAvailable) && activeTab === 'overview',
  });

  const variantsQuery = useQuery({
    queryKey: ['vehicle-variants', slug, refreshNonce],
    queryFn: () => fetchVehicleVariants(slug, refreshNonce > 0),
    enabled: Boolean(isAvailable),
  });

  useEffect(() => {
    if (['alcazar', 'creta', 'i20', 'aura'].includes(slug)) {
      void recordVehicleView(slug as VehicleSlug).catch(() => {});
    }
  }, [slug]);

  const askAi = (question: string) => {
    navigate(`/chat?q=${encodeURIComponent(question)}`);
  };

  const handleRefresh = () => {
    setRefreshNonce((n) => n + 1);
    void queryClient.invalidateQueries({ queryKey: ['vehicle-detail', slug] });
  };

  const filterTerm = featureSearch.trim().toLowerCase();

  const overviewCategories = useMemo(() => overviewQuery.data ?? [], [overviewQuery.data]);

  const vehicle = detailQuery.data?.vehicle;
  const documents = detailQuery.data?.documents ?? [];

  const renderCategorySection = (data: ExtractedCategoryResponse) => {
    const citationMap = new Map(data.citations.map((c) => [c.sourceId, c]));
    const filteredAttrs = data.attributes.filter(
      (a) =>
        !filterTerm ||
        a.name.toLowerCase().includes(filterTerm) ||
        (a.value ?? '').toLowerCase().includes(filterTerm),
    );
    const filteredFeatures = data.features.filter(
      (f) =>
        !filterTerm ||
        f.name.toLowerCase().includes(filterTerm) ||
        (f.variantScope ?? '').toLowerCase().includes(filterTerm),
    );

    return (
      <div
        key={data.category}
        className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-(--shadow-card)"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-foreground">{data.categoryLabel}</h2>
            <p className="text-xs text-muted-foreground">
              {data.cached ? 'Loaded from verified cache' : `Extracted via ${data.modelUsed}`}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              askAi(
                `Tell me about the ${data.categoryLabel.toLowerCase()} details of Hyundai ${vehicle?.model ?? slug}.`,
              )
            }
            className="rounded-lg border border-primary/30 bg-accent px-2.5 py-1 text-xs font-medium text-accent-foreground hover:opacity-90"
          >
            Ask AI about {data.categoryLabel}
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-border text-sm">
            <thead className="bg-muted/60 text-left text-xs font-semibold text-muted-foreground uppercase">
              <tr>
                <th className="px-3 py-2">Attribute</th>
                <th className="px-3 py-2">Documented value</th>
                <th className="px-3 py-2">Variant scope</th>
                <th className="px-3 py-2">Sources</th>
                <th className="px-3 py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {filteredAttrs.map((attr, idx) => (
                <tr key={`${attr.name}-${idx}`} className="even:bg-muted/20">
                  <td className="px-3 py-2.5 font-medium text-foreground">{attr.name}</td>
                  <td className="px-3 py-2.5 text-foreground">
                    {attr.value ? (
                      <span>
                        {attr.value}
                        {attr.unit && !attr.value.includes(attr.unit) ? ` ${attr.unit}` : ''}
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground italic">
                        Not available in uploaded documentation
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-xs text-muted-foreground">
                    {attr.variantScope ?? '—'}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex flex-wrap gap-1">
                      {attr.sourceIds.map((sid) => {
                        const cit = citationMap.get(sid);
                        if (!cit) return null;
                        return (
                          <button
                            key={sid}
                            type="button"
                            onClick={() => setPreviewCitation(cit)}
                            className="rounded bg-accent px-1.5 py-0.5 font-mono text-[11px] font-semibold text-accent-foreground hover:opacity-80"
                          >
                            [{sid}] p.{cit.pageStart ?? '?'}
                          </button>
                        );
                      })}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        askAi(`What is the ${attr.name} of Hyundai ${vehicle?.model ?? slug}?`)
                      }
                      className="rounded border border-border bg-background px-2 py-0.5 text-xs text-foreground hover:bg-muted"
                    >
                      Ask AI
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {filteredFeatures.length > 0 ? (
          <div>
            <h3 className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              Documented features ({filteredFeatures.length})
            </h3>
            <div className="flex flex-wrap gap-2">
              {filteredFeatures.map((feat, idx) => (
                <div
                  key={`${feat.normalizedKey}-${idx}`}
                  className="flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-xs"
                >
                  <span className="font-medium text-foreground">{feat.name}</span>
                  {feat.variantScope ? (
                    <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                      {feat.variantScope}
                    </span>
                  ) : null}
                  {feat.sourceIds.slice(0, 2).map((sid) => {
                    const cit = citationMap.get(sid);
                    if (!cit) return null;
                    return (
                      <button
                        key={sid}
                        type="button"
                        onClick={() => setPreviewCitation(cit)}
                        className="font-mono text-[10px] font-semibold text-primary hover:underline"
                      >
                        [{sid}]
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() =>
                      askAi(
                        `Which variants of Hyundai ${vehicle?.model ?? slug} have ${feat.name}?`,
                      )
                    }
                    className="text-[10px] text-muted-foreground hover:text-primary"
                    title="Ask AI"
                  >
                    Ask AI
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="rounded-2xl border border-border bg-card p-5 text-card-foreground shadow-(--shadow-card)">
        <PageHeader
          breadcrumbs={[
            { label: 'Vehicle Explorer', to: '/vehicles' },
            { label: vehicle ? `${vehicle.brand} ${vehicle.model}` : `Hyundai ${slug}` },
          ]}
          title={vehicle ? `${vehicle.brand} ${vehicle.model} Feature Explorer` : `Hyundai ${slug}`}
          description={`${vehicle?.indexedDocumentCount ?? 0} completed brochure(s) · Model year(s): ${vehicle?.modelYears.length ? vehicle.modelYears.join(', ') : '—'}`}
          actions={
            <>
              {['alcazar', 'creta', 'i20', 'aura'].includes(slug) ? (
                <SaveToGarageButton
                  slug={slug as VehicleSlug}
                  variants={(variantsQuery.data?.variants ?? []).map((v) => v.name)}
                  compact
                />
              ) : null}
              <button
                type="button"
                onClick={handleRefresh}
                disabled={!isAvailable}
                className="min-h-10 rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
              >
                Refresh from documents
              </button>
              <Link
                to={`/compare?models=${slug},creta`}
                className="inline-flex min-h-10 items-center rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
              >
                Compare this vehicle
              </Link>
            </>
          }
        />
        {isVehiclePhotoModel(slug) ? (
          <div className="mt-4">
            <VehicleGallery model={slug} />
          </div>
        ) : (
          <div className="mt-4 rounded-xl border border-slate-800/80 bg-[#050b18] p-3">
            <VehicleIllustration
              slug={slug}
              alt={`${vehicle ? `${vehicle.brand} ${vehicle.model}` : `Hyundai ${slug}`} illustration`}
              className="h-24 text-sky-200"
            />
          </div>
        )}
      </div>

      {detailQuery.isLoading ? <div className="h-40 animate-pulse rounded-xl bg-muted" /> : null}

      {!detailQuery.isLoading && !isAvailable ? (
        <div
          data-testid="vehicle-not-indexed"
          className="rounded-2xl border border-dashed border-border bg-card p-8 text-center"
        >
          <h2 className="text-base font-semibold text-foreground">
            Not indexed yet - upload a brochure
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Upload a completed Hyundai {vehicle?.model ?? slug} PDF brochure in the Brochure Library
            to explore specs, features, and variants.
          </p>
          <Link
            to="/documents"
            className="mt-4 inline-flex min-h-10 items-center rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
          >
            Go to Brochure Library
          </Link>
        </div>
      ) : null}

      {isAvailable ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('overview')}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  activeTab === 'overview'
                    ? 'bg-primary text-primary-foreground'
                    : 'border border-border bg-card text-foreground hover:bg-muted'
                }`}
              >
                Overview
              </button>
              {CATEGORY_TABS.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    activeTab === tab.key
                      ? 'bg-primary text-primary-foreground'
                      : 'border border-border bg-card text-foreground hover:bg-muted'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setActiveTab('variants')}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  activeTab === 'variants'
                    ? 'bg-primary text-primary-foreground'
                    : 'border border-border bg-card text-foreground hover:bg-muted'
                }`}
              >
                Variants
              </button>
            </div>

            <Input
              size="sm"
              value={featureSearch}
              onChange={(e) => setFeatureSearch(e.target.value)}
              placeholder="Filter features or attributes..."
              className="sm:w-64"
            />
          </div>

          {activeTab === 'overview' ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-border bg-card p-4 shadow-(--shadow-card)">
                <h2 className="text-sm font-semibold text-foreground">
                  Uploaded documents ({documents.length})
                </h2>
                <ul className="mt-2 grid gap-2 text-xs text-muted-foreground sm:grid-cols-2">
                  {documents.map((doc) => (
                    <li
                      key={doc.id}
                      className="rounded-lg border border-border bg-background/60 p-2.5"
                    >
                      <p className="font-medium text-foreground">{doc.display_name}</p>
                      <p>
                        {doc.model_year ?? 'Year N/A'} · {doc.category} · {doc.status} (
                        {doc.chunk_count ?? 0} chunks)
                      </p>
                    </li>
                  ))}
                </ul>
              </div>

              {overviewQuery.isLoading ? (
                <div className="h-48 animate-pulse rounded-xl bg-muted" />
              ) : (
                overviewCategories.map((cat) => renderCategorySection(cat))
              )}
            </div>
          ) : null}

          {activeTab !== 'overview' && activeTab !== 'variants' ? (
            categoryQuery.isLoading ? (
              <div className="h-56 animate-pulse rounded-xl bg-muted" />
            ) : categoryQuery.data ? (
              renderCategorySection(categoryQuery.data)
            ) : null
          ) : null}

          {activeTab === 'variants' ? (
            variantsQuery.isLoading ? (
              <div className="h-56 animate-pulse rounded-xl bg-muted" />
            ) : (
              <div className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-(--shadow-card)">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-foreground">
                    Extracted Variants ({variantsQuery.data?.variants.length ?? 0})
                  </h2>
                  <Link
                    to={`/compare?tab=variants&slug=${slug}`}
                    className="rounded-lg border border-primary/40 bg-accent/40 px-3 py-1.5 text-xs font-medium text-accent-foreground hover:bg-accent"
                  >
                    Compare {vehicle?.model ?? slug} variants
                  </Link>
                </div>

                {(variantsQuery.data?.variants ?? []).length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No variants could be extracted yet. Upload a variant-wise feature list PDF in
                    the Brochure Library.
                  </p>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2">
                    {variantsQuery.data?.variants.map((variant) => {
                      const citMap = new Map(
                        (variantsQuery.data?.citations ?? []).map((c) => [c.sourceId, c]),
                      );
                      return (
                        <div
                          key={variant.name}
                          className="rounded-xl border border-border bg-background/60 p-4"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h3 className="font-semibold text-foreground">{variant.name}</h3>
                              <p className="text-xs text-muted-foreground">
                                {[
                                  variant.fuelType,
                                  variant.transmission,
                                  variant.seating ? `${variant.seating}-seater` : null,
                                ]
                                  .filter(Boolean)
                                  .join(' · ') || 'Details in brochure'}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                askAi(
                                  `What features are included in Hyundai ${vehicle?.model ?? slug} ${variant.name}?`,
                                )
                              }
                              className="rounded border border-border bg-card px-2 py-0.5 text-[11px] text-foreground hover:bg-muted"
                            >
                              Ask AI
                            </button>
                          </div>

                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {variant.features.length === 0 ? (
                              <span className="text-xs text-muted-foreground italic">
                                No variant-specific features documented
                              </span>
                            ) : (
                              variant.features.map((feat) => (
                                <span
                                  key={feat.normalizedKey}
                                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] ${
                                    feat.status === 'documented'
                                      ? 'border border-border bg-card text-foreground'
                                      : 'border border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200'
                                  }`}
                                >
                                  <span>{feat.name}</span>
                                  {feat.status === 'unverified' ? (
                                    <span className="text-[10px] uppercase">(unverified)</span>
                                  ) : null}
                                  {feat.sourceIds.slice(0, 1).map((sid) => {
                                    const cit = citMap.get(sid);
                                    if (!cit) return null;
                                    return (
                                      <button
                                        key={sid}
                                        type="button"
                                        onClick={() => setPreviewCitation(cit)}
                                        className="font-mono text-[10px] font-semibold text-primary"
                                      >
                                        [{sid}]
                                      </button>
                                    );
                                  })}
                                </span>
                              ))
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )
          ) : null}
        </>
      ) : null}

      <CitationPreviewModal citation={previewCitation} onClose={() => setPreviewCitation(null)} />
    </div>
  );
}
