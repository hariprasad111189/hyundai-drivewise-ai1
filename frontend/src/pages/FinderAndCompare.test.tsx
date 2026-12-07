import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ComparePage } from './ComparePage';
import { FinderPage } from './FinderPage';

const fetchVehiclesMock = vi.fn();
const fetchCustomerPrefsMock = vi.fn();
const listRecsMock = vi.fn();
const createRecMock = vi.fn();
const listSavedCompMock = vi.fn();
const fetchSavedCompMock = vi.fn();
const fetchVehicleVariantsMock = vi.fn();

vi.mock('@/services/vehicles-api', async () => {
  const actual = await vi.importActual<typeof import('@/services/vehicles-api')>(
    '@/services/vehicles-api',
  );
  return {
    ...actual,
    fetchVehicles: (...args: unknown[]) => fetchVehiclesMock(...args),
    listSavedComparisons: (...args: unknown[]) => listSavedCompMock(...args),
    fetchSavedComparison: (...args: unknown[]) => fetchSavedCompMock(...args),
    fetchVehicleVariants: (...args: unknown[]) => fetchVehicleVariantsMock(...args),
  };
});

vi.mock('@/services/recommendations-api', async () => {
  const actual = await vi.importActual<typeof import('@/services/recommendations-api')>(
    '@/services/recommendations-api',
  );
  return {
    ...actual,
    fetchCustomerPreferences: (...args: unknown[]) => fetchCustomerPrefsMock(...args),
    listRecommendations: (...args: unknown[]) => listRecsMock(...args),
    createRecommendation: (...args: unknown[]) => createRecMock(...args),
  };
});

function renderWithProviders(ui: React.ReactNode, route = '/') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <MemoryRouter initialEntries={[route]}>
      <QueryClientProvider client={client}>{ui}</QueryClientProvider>
    </MemoryRouter>,
  );
}

describe('FinderPage & Comparison Studio', () => {
  it('validates wizard inputs, supports i20 vs Aura quick start, and renders unknown/missing badges & disclaimers', async () => {
    const user = userEvent.setup();
    fetchVehiclesMock.mockResolvedValue({
      items: [
        { id: 'v1', brand: 'Hyundai', model: 'i20', slug: 'i20', bodyStyle: 'Hatchback', indexedDocumentCount: 1, modelYears: [2025], status: 'available' },
        { id: 'v2', brand: 'Hyundai', model: 'Aura', slug: 'aura', bodyStyle: 'Sedan', indexedDocumentCount: 1, modelYears: [2025], status: 'available' },
      ],
    });
    fetchCustomerPrefsMock.mockResolvedValue({ preferences: null, updatedAt: null });
    listRecsMock.mockResolvedValue({ items: [], page: 1, pageSize: 20, total: 0 });
    createRecMock.mockResolvedValue({
      id: 'rec-1',
      createdAt: '2026-12-07T00:00:00Z',
      payload: {
        preferences: {
          familySize: 4,
          usage: 'city',
          budgetMaxLakh: 9,
          bodyStyle: 'any',
          fuelPreference: 'petrol',
          transmissionPreference: 'any',
          priorities: ['safety'],
        },
        candidates: ['i20', 'aura'],
        excludedCandidates: [],
        weights: { safety: 3, budget: 2.5 },
        ranking: [
          {
            rank: 1,
            slug: 'i20',
            brand: 'Hyundai',
            model: 'i20',
            bodyStyle: 'Hatchback',
            matchPercent: 100,
            evidenceCoveragePercent: 68.5,
            hasSeatingMismatch: false,
            mismatchFlags: [],
          },
          {
            rank: 2,
            slug: 'aura',
            brand: 'Hyundai',
            model: 'Aura',
            bodyStyle: 'Sedan',
            matchPercent: 92,
            evidenceCoveragePercent: 68.5,
            hasSeatingMismatch: false,
            mismatchFlags: [],
          },
        ],
        breakdown: [
          {
            slug: 'i20',
            brand: 'Hyundai',
            model: 'i20',
            bodyStyle: 'Hatchback',
            rank: 1,
            matchPercent: 100,
            evidenceCoveragePercent: 68.5,
            knownWeight: 7.5,
            totalWeight: 11,
            hasSeatingMismatch: false,
            mismatchFlags: [],
            criteria: [
              {
                criterion: 'seating_fit',
                label: 'Seating Capacity Fit',
                weight: 3,
                status: 'matched',
                score: 1,
                weightedContribution: 3,
                evidenceValue: '5 seater',
                explanation: 'Fits family size of 4.',
                sourceIds: ['S1'],
                citations: [
                  {
                    sourceId: 'S1',
                    documentId: 'doc-i20',
                    documentName: 'i20 Brochure',
                    vehicleModel: 'i20',
                    modelYear: 2025,
                    pageStart: 2,
                    pageEnd: 2,
                    similarity: 0.9,
                    excerpt: '5 seater',
                  },
                ],
              },
              {
                criterion: 'budget',
                label: 'Budget Fit',
                weight: 2.5,
                status: 'unknown',
                score: null,
                weightedContribution: 0,
                evidenceValue: 'Price not verified in uploaded documents',
                explanation:
                  'Pricing could not be verified from uploaded documents; upload the official price list to include budget in the match.',
                sourceIds: [],
                citations: [],
              },
            ],
          },
        ],
        recommendedSlug: 'i20',
        alternativeSlug: 'aura',
        closeCall: false,
        closeCallReason: null,
        lowConfidence: false,
        lowConfidenceReason: null,
        budgetNotice:
          'Pricing could not be verified from uploaded documents; upload the official price list to include budget in the match.',
        allCitations: [],
        explanation: {
          disclaimer: 'Not an official Hyundai recommendation',
          factsLabel: 'Documented fact',
          analysisLabel: 'AI suitability analysis (calculated from documented evidence only)',
          generatedBy: 'gemini',
          summary: 'Hyundai i20 ranks #1 [S1].',
          whyItMatches: ['Matches petrol & 5-seater needs [S1]'],
          advantages: { i20: ['Hatchback footprint [S1]'], aura: ['Sedan boot'] },
          tradeoffs: { i20: ['Pricing unverified'], aura: [] },
          missingInformation: ['i20 Budget Fit unverified'],
          alternativeConsiderations: ['Consider Aura if sedan boot is preferred.'],
        },
        sourceHash: 'hash',
        createdAt: '2026-12-07T00:00:00Z',
      },
    });

    renderWithProviders(<FinderPage />, '/finder');

    // Quick start i20 vs Aura
    await user.click(screen.getByRole('button', { name: /Quick start: i20 vs Aura/i }));
    expect(screen.getByText(/Quick comparison: Hyundai i20 vs Aura/i)).toBeInTheDocument();

    // Validation check: invalid family size 12 blocks advancing to Step 2
    const familyInput = screen.getByLabelText(/How many people usually travel together/i);
    await user.clear(familyInput);
    await user.type(familyInput, '12');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/At most 9 people/i);
    });

    await user.clear(familyInput);
    await user.type(familyInput, '4');
    await user.click(screen.getByRole('button', { name: 'Next' }));

    // Step 2: enter budget 9L
    const budgetInput = await screen.findByLabelText(/Maximum budget in ₹ Lakhs/i);
    await user.type(budgetInput, '9');
    await user.click(screen.getByRole('button', { name: 'Next' }));

    // Step 3: submit
    const submitBtn = await screen.findByRole('button', { name: /Find my Hyundai/i });
    await user.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText('#1 Best Match')).toBeInTheDocument();
    });

    expect(
      screen.getAllByText(/Calculated preference match \(not a verified specification\)/i).length,
    ).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Documented fact/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Not an official Hyundai recommendation/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByTestId('status-badge-budget')).toHaveTextContent('unknown');
    expect(screen.getAllByText(/upload the official price list/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('link', { name: /Compare these vehicles/i })).toHaveAttribute(
      'href',
      '/compare?models=i20%2Caura',
    );
  });

  it('renders print-friendly header, sources, and documents-changed notice on ComparePage', async () => {
    const user = userEvent.setup();
    fetchVehiclesMock.mockResolvedValue({
      items: [
        { id: 'v1', brand: 'Hyundai', model: 'Alcazar', slug: 'alcazar', bodyStyle: 'SUV', indexedDocumentCount: 1, modelYears: [2026], status: 'available' },
        { id: 'v2', brand: 'Hyundai', model: 'Creta', slug: 'creta', bodyStyle: 'SUV', indexedDocumentCount: 1, modelYears: [2025], status: 'available' },
      ],
    });
    fetchVehicleVariantsMock.mockResolvedValue({ slug: 'alcazar', status: 'documented', variants: [], citations: [], cached: true, sourceHash: 'h' });
    listSavedCompMock.mockResolvedValue({
      items: [
        {
          id: 'saved-1',
          user_id: 'u1',
          title: 'Saved SUVs',
          payload: { slugs: ['alcazar', 'creta'] },
          created_at: '2026-12-07T00:00:00Z',
          updated_at: '2026-12-07T00:00:00Z',
        },
      ],
      page: 1,
      pageSize: 20,
      total: 1,
    });
    fetchSavedCompMock.mockResolvedValue({
      item: {
        id: 'saved-1',
        user_id: 'u1',
        title: 'Saved SUVs',
        created_at: '2026-12-07T00:00:00Z',
        updated_at: '2026-12-07T00:00:00Z',
        payload: {
          slugs: ['alcazar', 'creta'],
          categories: ['safety'],
          notIndexedSlugs: [],
          rows: [],
          commonFeatures: [],
          differences: [],
          missingInformation: [],
          perCellCitations: {},
          allCitations: [
            {
              sourceId: 'S1',
              documentId: 'd1',
              documentName: 'Alcazar Brochure',
              vehicleModel: 'alcazar',
              modelYear: 2026,
              pageStart: 4,
              pageEnd: 4,
              similarity: 0.9,
              excerpt: '6 airbags',
            },
          ],
          aiAnalysis: null,
          partialErrors: [],
          cached: true,
          sourceHash: 'old-hash',
        },
      },
      documentsChanged: true,
      savedSourceHash: 'old-hash',
      currentSourceHash: 'new-hash',
    });

    renderWithProviders(<ComparePage />, '/compare');

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Saved comparisons \(1\)/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Saved comparisons \(1\)/i }));
    await user.click(screen.getByRole('button', { name: 'Open' }));

    await waitFor(() => {
      expect(screen.getByText(/Documents changed since this was saved/i)).toBeInTheDocument();
    });

    // Print-only header & document sources list render cleanly
    expect(screen.getByText('Saved SUVs')).toBeInTheDocument();
    expect(screen.getByText(/Not an official Hyundai specification sheet/i)).toBeInTheDocument();
    expect(screen.getByText(/\[S1\] Alcazar Brochure/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Export as PDF/i })).toBeInTheDocument();
  });
});
