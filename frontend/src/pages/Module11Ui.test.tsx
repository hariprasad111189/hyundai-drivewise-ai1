import axe from 'axe-core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { PageHeader } from '@/components/ui/PageHeader';
import { EvidenceBadge } from '@/features/chatbot/EvidenceBadge';
import { ThemeProvider, useTheme } from '@/features/theme/ThemeProvider';
import { DashboardPage } from '@/pages/DashboardPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { LoginPage } from '@/pages/auth/LoginPage';
import { fetchGarageSummary } from '@/services/garage-api';

vi.mock('@/features/authentication/AuthProvider', () => ({
  useAuth: () => ({
    profile: { id: 'u1', email: 'driver@example.com', full_name: 'Asha Rao', role: 'user' },
    signOut: vi.fn(),
  }),
}));

vi.mock('@/services/analytics-api', () => ({
  fetchAnalyticsDashboard: vi.fn().mockResolvedValue({
    totals: { documents: 1, completed: 1, failed: 0, processing: 0 },
    extractedPages: 12,
    indexedChunks: 20,
    embeddedChunks: 20,
    savedComparisonsCount: 0,
    aiRequestsLast7Days: 0,
    storageBytes: 1024,
    embeddingModels: ['gemini-embedding-001'],
    recentUploads: [],
    recentConversations: [],
  }),
}));

vi.mock('@/services/garage-api', () => ({
  fetchGarageSummary: vi.fn().mockResolvedValue({
    savedVehicles: [],
    savedComparisons: [],
    recommendations: [],
    recentViews: [],
  }),
}));

async function runAxeAudit(container: HTMLElement) {
  const results = await axe.run(container, {
    rules: {
      'color-contrast': { enabled: false },
    },
  });
  expect(results.violations).toEqual([]);
}

function ThemeTester() {
  const { theme, toggleTheme } = useTheme();
  return (
    <button type="button" onClick={toggleTheme}>
      theme:{theme}
    </button>
  );
}

describe('Module 11 UI Components & Pages', () => {
  it('renders shared UI primitives cleanly and passes axe audit', async () => {
    const onRetry = vi.fn();
    const { container } = render(
      <MemoryRouter>
        <div>
          <PageHeader
            breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Section' }]}
            title="Test Header"
            description="Header description"
          />
          <EmptyState
            title="Nothing uploaded"
            description="Upload a PDF to begin."
            actionLabel="Go"
            actionTo="/documents"
          />
          <ErrorState message="Network timeout" onRetry={onRetry} />
          <LoadingSkeleton variant="table" count={2} />
          <EvidenceBadge status="documented" />
          <EvidenceBadge status="partial" />
          <EvidenceBadge status="not_found" />
          <ConfirmDialog
            open={true}
            title="Delete item"
            description="Are you sure?"
            onConfirm={vi.fn()}
            onCancel={vi.fn()}
          />
        </div>
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Test Header' })).toBeInTheDocument();
    expect(screen.getByText('Nothing uploaded')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Network timeout');
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await runAxeAudit(container);
  });

  it('renders 404 NotFoundPage with home and dashboard links', async () => {
    const { container } = render(
      <MemoryRouter>
        <NotFoundPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Back to Home/i })).toHaveAttribute('href', '/');
    await runAxeAudit(container);
  });

  it('renders LoginPage and passes axe audit', async () => {
    const { container } = render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    await runAxeAudit(container);
  });

  it('renders real-state Getting started checklist on DashboardPage', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <DashboardPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Welcome back, Asha')).toBeInTheDocument();
    });
    expect(await screen.findByText('1 / 4 done')).toBeInTheDocument();
    expect(screen.getByText('PDF pages extracted')).toBeInTheDocument();
    expect(screen.getByText('Search chunks')).toBeInTheDocument();
    expect(screen.queryByText('gemini-embedding-001')).not.toBeInTheDocument();
  });

  it('does not show empty saved-item states when the garage request fails', async () => {
    vi.mocked(fetchGarageSummary).mockRejectedValueOnce(new Error('Temporary service issue'));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <DashboardPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Unable to load saved items')).toBeInTheDocument();
    expect(screen.queryByText('No saved comparisons yet.')).not.toBeInTheDocument();
    expect(screen.queryByText('No recently viewed models yet.')).not.toBeInTheDocument();
  });

  it('persists dark-default theme toggle in localStorage', async () => {
    window.localStorage.removeItem('drivewise-theme');
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <ThemeTester />
      </ThemeProvider>,
    );

    const btn = screen.getByRole('button', { name: /theme:/ });
    expect(btn).toHaveTextContent('theme:dark');
    await user.click(btn);
    expect(btn).toHaveTextContent('theme:light');
    expect(window.localStorage.getItem('drivewise-theme')).toBe('light');
  });

  it('passes axe audit on LoginPage in both light and dark themes', async () => {
    for (const mode of ['light', 'dark'] as const) {
      window.localStorage.setItem('drivewise-theme', mode);
      const { container, unmount } = render(
        <ThemeProvider>
          <MemoryRouter>
            <LoginPage />
          </MemoryRouter>
        </ThemeProvider>,
      );
      await runAxeAudit(container);
      unmount();
    }
  });
});
