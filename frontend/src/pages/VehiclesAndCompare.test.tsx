import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ComparePage } from './ComparePage';
import { VehiclesPage } from './VehiclesPage';

const fetchVehiclesMock = vi.fn();
const runVehicleComparisonMock = vi.fn();
const fetchVehicleVariantsMock = vi.fn();

vi.mock('@/services/vehicles-api', async () => {
  const actual = await vi.importActual<typeof import('@/services/vehicles-api')>(
    '@/services/vehicles-api',
  );
  return {
    ...actual,
    fetchVehicles: (...args: unknown[]) => fetchVehiclesMock(...args),
    runVehicleComparison: (...args: unknown[]) => runVehicleComparisonMock(...args),
    fetchVehicleVariants: (...args: unknown[]) => fetchVehicleVariantsMock(...args),
  };
});

function withProviders(ui: React.ReactNode, route = '/') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <MemoryRouter initialEntries={[route]}>
      <QueryClientProvider client={client}>{ui}</QueryClientProvider>
    </MemoryRouter>,
  );
}

describe('VehiclesPage and ComparePage', () => {
  it('renders not-indexed state on VehiclesPage with Brochure Library link', async () => {
    fetchVehiclesMock.mockResolvedValue({
      items: [
        {
          id: 'v1',
          brand: 'Hyundai',
          model: 'Alcazar',
          slug: 'alcazar',
          bodyStyle: 'SUV',
          indexedDocumentCount: 0,
          modelYears: [],
          status: 'not_indexed',
        },
      ],
    });

    withProviders(<VehiclesPage />, '/vehicles');

    await waitFor(() => {
      expect(screen.getByText(/Not indexed yet - upload a brochure/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: /Go to Brochure Library/i })).toHaveAttribute(
      'href',
      '/documents',
    );
  });

  it('highlights differences and shows AI analysis label on ComparePage', async () => {
    const user = userEvent.setup();
    fetchVehicleVariantsMock.mockResolvedValue({ vehicleSlug: 'alcazar', variants: [] });
    fetchVehiclesMock.mockResolvedValue({
      items: [
        {
          id: 'v1',
          brand: 'Hyundai',
          model: 'Alcazar',
          slug: 'alcazar',
          bodyStyle: 'SUV',
          indexedDocumentCount: 1,
          modelYears: [2024],
          status: 'available',
        },
        {
          id: 'v2',
          brand: 'Hyundai',
          model: 'Creta',
          slug: 'creta',
          bodyStyle: 'SUV',
          indexedDocumentCount: 1,
          modelYears: [2024],
          status: 'available',
        },
      ],
    });

    runVehicleComparisonMock.mockResolvedValue({
      slugs: ['alcazar', 'creta'],
      categories: ['seating'],
      notIndexedSlugs: [],
      rows: [
        {
          id: 'attr:seating:seating capacity',
          category: 'seating',
          categoryLabel: 'Seating',
          name: 'Seating capacity',
          kind: 'attribute',
          status: 'different',
          cells: {
            alcazar: {
              value: '6/7 seater',
              isAvailable: true,
              variantScope: null,
              citations: [],
            },
            creta: {
              value: '5 seater',
              isAvailable: true,
              variantScope: null,
              citations: [],
            },
          },
        },
      ],
      commonFeatures: [],
      differences: [],
      missingInformation: [],
      perCellCitations: {},
      allCitations: [],
      aiAnalysis: {
        label: 'AI analysis, not official Hyundai advice',
        explanationMarkdown: 'Alcazar offers 6/7 seats whereas Creta offers 5 seats.',
        suitability: [],
      },
      partialErrors: [],
      cached: false,
      sourceHash: 'hash',
    });

    withProviders(<ComparePage />, '/compare?models=alcazar,creta');

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Compare' })).toBeEnabled();
    });

    await user.click(screen.getByRole('button', { name: 'Compare' }));

    await waitFor(() => {
      expect(screen.getByTestId('compare-row-attr:seating:seating capacity')).toHaveClass(
        'bg-amber-50/50',
      );
    });
    expect(screen.getByText('AI analysis, not official Hyundai advice')).toBeInTheDocument();
  });
});
