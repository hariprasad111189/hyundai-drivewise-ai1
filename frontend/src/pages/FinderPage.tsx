import { useEffect, useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { PageHeader } from '@/components/ui/PageHeader';
import { RecommendationResultsView } from '@/features/recommendations/RecommendationResultsView';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { ApiError } from '@/services/api';
import {
  createRecommendation,
  deleteRecommendation,
  fetchCustomerPreferences,
  fetchRecommendation,
  listRecommendations,
  type CustomerPreferences,
  type PriorityKey,
  type RecommendationPayload,
} from '@/services/recommendations-api';
import { fetchVehicles, type VehicleSlug } from '@/services/vehicles-api';

const PRIORITY_OPTIONS: { key: PriorityKey; label: string; description: string }[] = [
  { key: 'safety', label: 'Safety', description: 'Airbags, ESC, ADAS, ISOFIX & camera aids' },
  { key: 'comfort', label: 'Comfort', description: 'Ventilated seats, climate control & sunroof' },
  { key: 'technology', label: 'Technology', description: 'Touchscreen, Bluelink & wireless features' },
  { key: 'performance', label: 'Performance', description: 'Higher documented engine power & torque' },
  { key: 'mileage', label: 'Fuel Economy', description: 'Verified brochure efficiency figures' },
];

const finderFormSchema = z.object({
  familySize: z
    .number({ invalid_type_error: 'Enter how many people usually travel (1–9)' })
    .int('Use a whole number')
    .min(1, 'At least 1 person')
    .max(9, 'At most 9 people'),
  usage: z.enum(['city', 'highway', 'mixed']),
  dailyKm: z
    .number({ invalid_type_error: 'Enter a valid daily distance in km' })
    .positive('Daily distance must be greater than 0')
    .max(1000, 'Daily distance cannot exceed 1000 km')
    .optional(),
  budgetMaxLakh: z
    .number({ invalid_type_error: 'Enter a valid budget in ₹ Lakhs' })
    .positive('Budget must be greater than 0')
    .max(200, 'Budget cannot exceed 200 Lakhs')
    .optional(),
  bodyStyle: z.enum(['any', 'hatchback', 'sedan', 'suv']),
  fuelPreference: z.enum(['any', 'petrol', 'diesel', 'cng']),
  transmissionPreference: z.enum(['any', 'manual', 'automatic']),
  priorities: z
    .array(z.enum(['safety', 'comfort', 'technology', 'performance', 'mileage']))
    .max(3, 'Pick up to 3 priorities'),
  candidateMode: z.enum(['all', 'custom']),
  candidates: z
    .array(z.enum(['alcazar', 'creta', 'i20', 'aura']))
    .min(2, 'Select at least 2 Hyundai models to evaluate')
    .max(4, 'Select at most 4 Hyundai models'),
});

type FinderFormValues = z.infer<typeof finderFormSchema>;

const STEP_TITLES = [
  '1. Who & how you drive',
  '2. Budget & vehicle preferences',
  '3. Priorities & models',
];

const LOADING_STAGES = [
  'Loading cached brochure evidence...',
  'Scoring preferences deterministically...',
  'Writing grounded suitability explanation...',
];

function optionalPositiveNumber(value: unknown): number | undefined {
  if (value === '' || value === null || value === undefined) return undefined;
  const num = Number(value);
  return Number.isNaN(num) ? (Number.NaN as number) : num;
}

export function FinderPage() {
  useDocumentTitle('Smart Car Finder');
  const queryClient = useQueryClient();
  const [step, setStep] = useState(0);
  const [quickStartLabel, setQuickStartLabel] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [stageIdx, setStageIdx] = useState(0);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [activeResult, setActiveResult] = useState<{
    id: string | null;
    payload: RecommendationPayload;
  } | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  const vehiclesQuery = useQuery({
    queryKey: ['vehicles'],
    queryFn: fetchVehicles,
  });

  const savedPrefsQuery = useQuery({
    queryKey: ['customer-preferences'],
    queryFn: fetchCustomerPreferences,
  });

  const historyQuery = useQuery({
    queryKey: ['recommendations-history'],
    queryFn: () => listRecommendations(1, 20),
  });

  const indexedSlugs = useMemo<VehicleSlug[]>(
    () =>
      (vehiclesQuery.data?.items ?? [])
        .filter((v) => v.status === 'available')
        .map((v) => v.slug),
    [vehiclesQuery.data],
  );

  const allCatalogSlugs = useMemo<VehicleSlug[]>(
    () => (vehiclesQuery.data?.items ?? []).map((v) => v.slug),
    [vehiclesQuery.data],
  );

  const form = useForm<FinderFormValues>({
    resolver: zodResolver(finderFormSchema),
    defaultValues: {
      familySize: 4,
      usage: 'mixed',
      dailyKm: undefined,
      budgetMaxLakh: undefined,
      bodyStyle: 'any',
      fuelPreference: 'any',
      transmissionPreference: 'any',
      priorities: ['safety', 'comfort'],
      candidateMode: 'all',
      candidates: ['alcazar', 'creta', 'i20', 'aura'],
    },
    mode: 'onChange',
  });

  const {
    register,
    watch,
    setValue,
    reset,
    trigger,
    handleSubmit,
    formState: { errors },
  } = form;

  // Pre-fill from latest saved preferences once loaded.
  useEffect(() => {
    const prefs = savedPrefsQuery.data?.preferences;
    if (!prefs) return;
    reset((prev) => ({
      ...prev,
      familySize: prefs.familySize ?? prev.familySize,
      usage: prefs.usage ?? prev.usage,
      dailyKm: prefs.dailyKm,
      budgetMaxLakh: prefs.budgetMaxLakh,
      bodyStyle: prefs.bodyStyle ?? prev.bodyStyle,
      fuelPreference: prefs.fuelPreference ?? prev.fuelPreference,
      transmissionPreference: prefs.transmissionPreference ?? prev.transmissionPreference,
      priorities: prefs.priorities ?? prev.priorities,
    }));
  }, [savedPrefsQuery.data, reset]);

  // Keep "All indexed Hyundai models" synced unless user chose custom or quick start.
  const candidateMode = watch('candidateMode');
  const selectedPriorities = watch('priorities');
  const selectedCandidates = watch('candidates');

  useEffect(() => {
    if (candidateMode === 'all' && !quickStartLabel) {
      const target = indexedSlugs.length >= 2 ? indexedSlugs : allCatalogSlugs;
      if (target.length >= 2) {
        setValue('candidates', target, { shouldValidate: true });
      }
    }
  }, [candidateMode, indexedSlugs, allCatalogSlugs, quickStartLabel, setValue]);

  useEffect(() => {
    if (!submitting) {
      setStageIdx(0);
      return;
    }
    const timer = window.setInterval(() => {
      setStageIdx((prev) => Math.min(LOADING_STAGES.length - 1, prev + 1));
    }, 1800);
    return () => window.clearInterval(timer);
  }, [submitting]);

  const handleQuickStartI20VsAura = () => {
    setQuickStartLabel('Quick comparison: Hyundai i20 vs Aura');
    setValue('candidateMode', 'custom');
    setValue('candidates', ['i20', 'aura'], { shouldValidate: true });
    setActiveResult(null);
    setStep(0);
    toast.info('Preselected Hyundai i20 and Aura — answer your preferences to find the better fit.');
  };

  const togglePriority = (key: PriorityKey) => {
    const current = [...selectedPriorities];
    const idx = current.indexOf(key);
    if (idx >= 0) {
      current.splice(idx, 1);
    } else if (current.length < 3) {
      current.push(key);
    }
    setValue('priorities', current, { shouldValidate: true });
  };

  const movePriority = (idx: number, delta: -1 | 1) => {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= selectedPriorities.length) return;
    const copy = [...selectedPriorities];
    const [moved] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, moved);
    setValue('priorities', copy, { shouldValidate: true });
  };

  const toggleCandidate = (slug: VehicleSlug) => {
    setQuickStartLabel(null);
    setValue('candidateMode', 'custom');
    const exists = selectedCandidates.includes(slug);
    const next = exists
      ? selectedCandidates.filter((s) => s !== slug)
      : selectedCandidates.length < 4
        ? [...selectedCandidates, slug]
        : selectedCandidates;
    setValue('candidates', next, { shouldValidate: true });
  };

  const handleNextStep = async () => {
    const fieldsByStep: (keyof FinderFormValues)[][] = [
      ['familySize', 'usage', 'dailyKm'],
      ['budgetMaxLakh', 'bodyStyle', 'fuelPreference', 'transmissionPreference'],
      ['priorities', 'candidates'],
    ];
    const valid = await trigger(fieldsByStep[step]);
    if (valid) {
      setStep((s) => Math.min(2, s + 1));
    }
  };

  const onSubmit = async (values: FinderFormValues) => {
    setSubmitting(true);
    setSubmitError(null);
    const preferences: CustomerPreferences = {
      familySize: values.familySize,
      usage: values.usage,
      dailyKm: values.dailyKm,
      budgetMaxLakh: values.budgetMaxLakh,
      bodyStyle: values.bodyStyle,
      fuelPreference: values.fuelPreference,
      transmissionPreference: values.transmissionPreference,
      priorities: values.priorities,
    };

    try {
      const res = await createRecommendation({
        candidates: values.candidates,
        preferences,
      });
      setActiveResult({ id: res.id, payload: res.payload });
      await queryClient.invalidateQueries({ queryKey: ['recommendations-history'] });
      await queryClient.invalidateQueries({ queryKey: ['customer-preferences'] });
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : 'Unable to calculate recommendations right now.';
      setSubmitError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenSaved = async (id: string) => {
    try {
      const res = await fetchRecommendation(id);
      setActiveResult({ id: res.item.id, payload: res.item.payload });
      setShowHistory(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load recommendation');
    }
  };

  const handleDeleteSaved = async (id: string) => {
    try {
      await deleteRecommendation(id);
      if (activeResult?.id === id) {
        setActiveResult(null);
      }
      await queryClient.invalidateQueries({ queryKey: ['recommendations-history'] });
      toast.success('Recommendation deleted');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete recommendation');
    }
  };

  const historyItems = historyQuery.data?.items ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageHeader
          title="Smart Car Finder"
          description="Answer a few plain-language questions to score Hyundai models strictly against your uploaded brochures."
        />
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleQuickStartI20VsAura}
            className="rounded-lg border border-sky-300 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-900 hover:bg-sky-100"
          >
            Quick start: i20 vs Aura
          </button>
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Saved recommendations ({historyItems.length})
          </button>
        </div>
      </div>

      {showHistory ? (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Saved Recommendations</h2>
            <button
              type="button"
              onClick={() => setShowHistory(false)}
              className="text-xs text-slate-500 hover:text-slate-700"
            >
              Close
            </button>
          </div>
          {historyItems.length === 0 ? (
            <p className="text-xs text-slate-500">No saved recommendations yet.</p>
          ) : (
            <div className="space-y-2">
              {historyItems.map((item) => {
                const top = item.payload?.ranking?.[0];
                return (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">
                        {top ? `#1 ${top.brand} ${top.model} (${top.matchPercent}%)` : 'No indexed winner'}
                        {' · '}
                        <span className="font-normal text-slate-600">
                          {item.payload?.candidates?.join(' vs ')}
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Family of {item.payload?.preferences?.familySize} ·{' '}
                        {new Date(item.created_at).toLocaleString()}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void handleOpenSaved(item.id)}
                        className="rounded border border-sky-300 bg-sky-50 px-2.5 py-1 font-medium text-sky-800 hover:bg-sky-100"
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteSaved(item.id)}
                        className="rounded border border-rose-200 bg-white px-2.5 py-1 font-medium text-rose-700 hover:bg-rose-50"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {activeResult ? (
        <RecommendationResultsView
          payload={activeResult.payload}
          recommendationId={activeResult.id}
          onStartOver={() => {
            setActiveResult(null);
            setStep(0);
          }}
        />
      ) : (
        <form
          onSubmit={handleSubmit(onSubmit)}
          className="space-y-6 rounded-xl border border-slate-200 bg-white p-6 shadow-xs"
          noValidate
        >
          {quickStartLabel ? (
            <div className="flex items-center justify-between rounded-lg border border-sky-200 bg-sky-50 px-4 py-2 text-xs text-sky-900">
              <span className="font-medium">{quickStartLabel}</span>
              <button
                type="button"
                onClick={() => {
                  setQuickStartLabel(null);
                  setValue('candidateMode', 'all');
                }}
                className="text-sky-700 underline"
              >
                Use all models instead
              </button>
            </div>
          ) : null}

          {/* Progress indicator */}
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              {STEP_TITLES.map((title, idx) => (
                <button
                  key={title}
                  type="button"
                  onClick={() => setStep(idx)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    step === idx
                      ? 'bg-sky-600 text-white'
                      : idx < step
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {title}
                </button>
              ))}
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full bg-sky-600 transition-all"
                style={{ width: `${((step + 1) / STEP_TITLES.length) * 100}%` }}
              />
            </div>
          </div>

          {step === 0 ? (
            <div className="grid gap-5 md:grid-cols-2">
              <label className="space-y-1.5 text-sm">
                <span className="font-medium text-slate-800">
                  How many people usually travel together?
                </span>
                <input
                  type="number"
                  min={1}
                  max={9}
                  {...register('familySize', { valueAsNumber: true })}
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <span className="block text-xs text-slate-500">
                  Used to check documented seating capacity (1 to 9 people).
                </span>
                {errors.familySize ? (
                  <p role="alert" className="text-xs text-rose-600">
                    {errors.familySize.message}
                  </p>
                ) : null}
              </label>

              <label className="space-y-1.5 text-sm">
                <span className="font-medium text-slate-800">Where will you drive most often?</span>
                <select
                  {...register('usage')}
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="city">Mostly city traffic</option>
                  <option value="highway">Mostly highway trips</option>
                  <option value="mixed">Mix of city &amp; highway</option>
                </select>
              </label>

              <label className="space-y-1.5 text-sm">
                <span className="font-medium text-slate-800">
                  Approximate daily distance in km (optional)
                </span>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  placeholder="e.g. 35"
                  {...register('dailyKm', { setValueAs: optionalPositiveNumber })}
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                {errors.dailyKm ? (
                  <p role="alert" className="text-xs text-rose-600">
                    {errors.dailyKm.message}
                  </p>
                ) : null}
              </label>
            </div>
          ) : null}

          {step === 1 ? (
            <div className="grid gap-5 md:grid-cols-2">
              <label className="space-y-1.5 text-sm">
                <span className="font-medium text-slate-800">
                  Maximum budget in ₹ Lakhs (optional)
                </span>
                <input
                  type="number"
                  step="0.5"
                  placeholder="e.g. 12"
                  {...register('budgetMaxLakh', { setValueAs: optionalPositiveNumber })}
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <span className="block text-xs text-slate-500">
                  Checked only if your uploaded brochures or price lists document pricing.
                </span>
                {errors.budgetMaxLakh ? (
                  <p role="alert" className="text-xs text-rose-600">
                    {errors.budgetMaxLakh.message}
                  </p>
                ) : null}
              </label>

              <label className="space-y-1.5 text-sm">
                <span className="font-medium text-slate-800">Preferred body style</span>
                <select
                  {...register('bodyStyle')}
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="any">No preference (any body style)</option>
                  <option value="hatchback">Hatchback</option>
                  <option value="sedan">Sedan</option>
                  <option value="suv">SUV</option>
                </select>
              </label>

              <label className="space-y-1.5 text-sm">
                <span className="font-medium text-slate-800">Preferred fuel type</span>
                <select
                  {...register('fuelPreference')}
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="any">No preference (any fuel)</option>
                  <option value="petrol">Petrol</option>
                  <option value="diesel">Diesel</option>
                  <option value="cng">CNG</option>
                </select>
              </label>

              <label className="space-y-1.5 text-sm">
                <span className="font-medium text-slate-800">Preferred transmission</span>
                <select
                  {...register('transmissionPreference')}
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="any">No preference (any gearbox)</option>
                  <option value="manual">Manual</option>
                  <option value="automatic">Automatic (AT / IVT / CVT / DCT / iMT)</option>
                </select>
              </label>
            </div>
          ) : null}

          {step === 2 ? (
            <div className="space-y-6">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Pick &amp; rank up to 3 top priorities
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Your #1 pick receives the highest score weight, followed by #2 and #3.
                </p>
                <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {PRIORITY_OPTIONS.map((opt) => {
                    const rank = selectedPriorities.indexOf(opt.key);
                    const active = rank >= 0;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => togglePriority(opt.key)}
                        className={`rounded-lg border p-3 text-left text-xs transition ${
                          active
                            ? 'border-sky-600 bg-sky-50 text-sky-950'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">{opt.label}</span>
                          {active ? (
                            <span className="rounded-full bg-sky-600 px-2 py-0.5 text-[10px] font-bold text-white">
                              #{rank + 1}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500">{opt.description}</p>
                      </button>
                    );
                  })}
                </div>

                {selectedPriorities.length > 0 ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {selectedPriorities.map((key, idx) => (
                      <div
                        key={key}
                        className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-medium text-sky-900"
                      >
                        <span>
                          #{idx + 1} {PRIORITY_OPTIONS.find((o) => o.key === key)?.label ?? key}
                        </span>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => movePriority(idx, -1)}
                          aria-label={`Move ${key} up`}
                          className="rounded px-1 hover:bg-sky-200 disabled:opacity-30"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          disabled={idx === selectedPriorities.length - 1}
                          onClick={() => movePriority(idx, 1)}
                          aria-label={`Move ${key} down`}
                          className="rounded px-1 hover:bg-sky-200 disabled:opacity-30"
                        >
                          ↓
                        </button>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>

              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Which Hyundai models should we compare?
                </h2>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setQuickStartLabel(null);
                      setValue('candidateMode', 'all');
                    }}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                      candidateMode === 'all'
                        ? 'border-sky-600 bg-sky-50 text-sky-900'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    All indexed Hyundai models ({indexedSlugs.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setValue('candidateMode', 'custom')}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                      candidateMode === 'custom'
                        ? 'border-sky-600 bg-sky-50 text-sky-900'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    Custom subset (2–4 models)
                  </button>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  {(vehiclesQuery.data?.items ?? [
                    { slug: 'alcazar' as const, brand: 'Hyundai', model: 'Alcazar', status: 'available' as const, indexedDocumentCount: 0 },
                    { slug: 'creta' as const, brand: 'Hyundai', model: 'Creta', status: 'available' as const, indexedDocumentCount: 0 },
                    { slug: 'i20' as const, brand: 'Hyundai', model: 'i20', status: 'available' as const, indexedDocumentCount: 0 },
                    { slug: 'aura' as const, brand: 'Hyundai', model: 'Aura', status: 'available' as const, indexedDocumentCount: 0 },
                  ]).map((v) => {
                    const checked = selectedCandidates.includes(v.slug);
                    return (
                      <button
                        key={v.slug}
                        type="button"
                        onClick={() => toggleCandidate(v.slug)}
                        className={`rounded-lg border px-3 py-2 text-xs font-medium transition ${
                          checked
                            ? 'border-sky-600 bg-sky-50 text-sky-900'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {v.brand} {v.model} ({v.status === 'available' ? `${v.indexedDocumentCount} docs` : 'not indexed'})
                      </button>
                    );
                  })}
                </div>
                {errors.candidates ? (
                  <p role="alert" className="mt-1 text-xs text-rose-600">
                    {errors.candidates.message}
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}

          {submitting ? (
            <div
              role="status"
              data-testid="finder-loading-stages"
              className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-xs font-medium text-sky-900"
            >
              {LOADING_STAGES[stageIdx]}
            </div>
          ) : null}

          {submitError ? (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800"
            >
              {submitError}
            </div>
          ) : null}

          <div className="flex items-center justify-between border-t border-slate-100 pt-4">
            <button
              type="button"
              disabled={step === 0 || submitting}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              Back
            </button>

            {step < 2 ? (
              <button
                type="button"
                onClick={() => void handleNextStep()}
                className="rounded-lg bg-sky-600 px-5 py-2 text-xs font-semibold text-white hover:bg-sky-500"
              >
                Next
              </button>
            ) : (
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-sky-600 px-5 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
              >
                {submitting ? 'Finding best match…' : 'Find my Hyundai'}
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
