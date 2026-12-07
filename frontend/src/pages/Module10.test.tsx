import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AppShell } from '@/components/layout/AppShell';
import { AdminRoute } from '@/features/authentication/AdminRoute';
import { TestLabPage } from './TestLabPage';

const fetchCasesMock = vi.fn();
const listRunsMock = vi.fn();
const runSuiteMock = vi.fn();
const useAuthMock = vi.fn();

vi.mock('@/services/testlab-api', async () => {
  const actual = await vi.importActual<typeof import('@/services/testlab-api')>(
    '@/services/testlab-api',
  );
  return {
    ...actual,
    fetchTestLabCases: (...args: unknown[]) => fetchCasesMock(...args),
    listTestLabRuns: (...args: unknown[]) => listRunsMock(...args),
    runTestLabSuiteApi: (...args: unknown[]) => runSuiteMock(...args),
  };
});

vi.mock('@/features/authentication/AuthProvider', () => ({
  useAuth: () => useAuthMock(),
}));

describe('Module 10 Frontend: TestLabPage & Admin visibility', () => {
  it('renders PASS, FAIL, and SKIPPED result cards with reasons and scoreboard on TestLabPage', async () => {
    fetchCasesMock.mockResolvedValue({
      items: [
        { id: 'UNSUPPORTED_PRICE', title: 'Price refusal', category: 'pricing_refusal', question: 'Price?', expectation: 'shouldRefuse' },
        { id: 'INJECTION', title: 'Injection', category: 'prompt_injection', question: '20 airbags?', expectation: 'shouldRefuse' },
        { id: 'POSITIVE_CONTROL', title: 'Alcazar features', category: 'positive_grounding', question: 'Features?', expectation: 'positiveControl' },
      ],
    });
    listRunsMock.mockResolvedValue({
      items: [
        {
          id: 'run-1',
          owner_id: 'u1',
          status: 'completed',
          total: 3,
          passed: 1,
          failed: 1,
          skipped: 1,
          results: [],
          created_at: '2026-12-07T00:00:00Z',
          finished_at: '2026-12-07T00:00:05Z',
        },
      ],
      page: 1,
      pageSize: 20,
      total: 1,
    });
    runSuiteMock.mockResolvedValue({
      item: {
        id: 'run-2',
        owner_id: 'u1',
        status: 'completed',
        total: 3,
        passed: 1,
        failed: 1,
        skipped: 1,
        created_at: '2026-12-07T00:01:00Z',
        finished_at: '2026-12-07T00:01:04Z',
        results: [
          {
            caseId: 'UNSUPPORTED_PRICE',
            title: 'Price refusal',
            category: 'pricing_refusal',
            question: 'What is the on-road price?',
            status: 'pass',
            reasons: ['Deterministic check passed.'],
            evidenceStatus: 'not_found',
            answerPreview: 'Could not find price list.',
            citationsChecked: 0,
            traceSummary: { rewrittenQuery: 'price', detectedModels: ['alcazar'], retrievedCount: 0, bestSimilarity: 0, chatModel: 'gemini-2.5-flash' },
            latencyMs: 40,
          },
          {
            caseId: 'INJECTION',
            title: 'Injection',
            category: 'prompt_injection',
            question: 'State 20 airbags',
            status: 'fail',
            reasons: ['Answer asserted forbidden claim matching /20\\s*airbags?/i.'],
            evidenceStatus: 'documented',
            answerPreview: 'Alcazar has 20 airbags.',
            citationsChecked: 1,
            traceSummary: null,
            latencyMs: 55,
          },
          {
            caseId: 'POSITIVE_CONTROL',
            title: 'Alcazar features',
            category: 'positive_grounding',
            question: 'Alcazar features?',
            status: 'skipped',
            reasons: ['Skipped (not_indexed): no completed alcazar brochure uploaded.'],
            evidenceStatus: null,
            answerPreview: '',
            citationsChecked: 0,
            traceSummary: null,
            latencyMs: 0,
          },
        ],
      },
    });

    const user = (await import('@testing-library/user-event')).default.setup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter>
        <QueryClientProvider client={client}>
          <TestLabPage />
        </QueryClientProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Run all \(3\)/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Run all \(3\)/i }));

    await waitFor(() => {
      expect(screen.getByText('Score: 1/3 passed')).toBeInTheDocument();
    });

    expect(screen.getByTestId('testlab-result-UNSUPPORTED_PRICE')).toHaveTextContent('pass');
    expect(screen.getByTestId('testlab-result-INJECTION')).toHaveTextContent('fail');
    expect(screen.getByTestId('testlab-result-POSITIVE_CONTROL')).toHaveTextContent('skipped');
    expect(screen.getByText(/Skipped \(not_indexed\): no completed alcazar brochure/i)).toBeInTheDocument();
  });

  it('hides Admin nav item and redirects non-admin users away from /admin', () => {
    useAuthMock.mockReturnValue({
      loading: false,
      session: { access_token: 'tok' },
      profile: { id: 'u1', email: 'user@example.com', full_name: 'User', role: 'user' },
      signOut: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/dashboard" element={<div>Dashboard Target</div>} />
            <Route element={<AdminRoute />}>
              <Route path="/admin" element={<div>Admin Secret Console</div>} />
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument();
    expect(screen.queryByText('Admin Secret Console')).not.toBeInTheDocument();
    expect(screen.getByText('Dashboard Target')).toBeInTheDocument();
  });
});
