import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DocumentsPage } from './DocumentsPage';

vi.mock('@/services/documents-api', async () => {
  const actual = await vi.importActual<typeof import('@/services/documents-api')>(
    '@/services/documents-api',
  );
  return {
    ...actual,
    listDocuments: vi.fn().mockResolvedValue({
      items: [],
      page: 1,
      pageSize: 20,
      total: 0,
    }),
  };
});

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <DocumentsPage />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe('DocumentsPage', () => {
  it('shows empty state when there are no documents', async () => {
    renderPage();

    await waitFor(() => {
      expect(screen.getByTestId('documents-empty')).toBeInTheDocument();
    });
    expect(screen.getByText(/No brochures yet/i)).toBeInTheDocument();
  });
});
