import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { SearchTestPage } from './SearchTestPage';

const runSearchTestMock = vi.fn();

vi.mock('@/services/documents-api', async () => {
  const actual = await vi.importActual<typeof import('@/services/documents-api')>(
    '@/services/documents-api',
  );
  return {
    ...actual,
    runSearchTest: (...args: unknown[]) => runSearchTestMock(...args),
  };
});

describe('SearchTestPage', () => {
  it('submits search test query and renders results', async () => {
    const user = userEvent.setup();
    runSearchTestMock.mockResolvedValue({
      results: [
        {
          documentId: 'doc-1',
          documentName: 'Creta 2024 Brochure',
          vehicleModel: 'creta',
          modelYear: 2024,
          pageStart: 4,
          pageEnd: 4,
          similarity: 0.885,
          contentPreview: 'Panoramic sunroof and Level 2 ADAS available on SX(O).',
        },
      ],
      embeddingModel: 'gemini-embedding-001',
      latencyMs: 42,
      totalMatches: 1,
      mode: 'vector',
    });

    render(
      <MemoryRouter>
        <SearchTestPage />
      </MemoryRouter>,
    );

    expect(screen.getByText(/Developer \/ Verification Tool/i)).toBeInTheDocument();

    const input = screen.getByPlaceholderText(/panoramic sunroof/i);
    await user.type(input, 'panoramic sunroof');
    await user.click(screen.getByRole('button', { name: /run search test/i }));

    await waitFor(() => {
      expect(screen.getByText('Creta 2024 Brochure')).toBeInTheDocument();
    });
    expect(screen.getByText('88.5%')).toBeInTheDocument();
    expect(screen.getByText(/gemini-embedding-001/i)).toBeInTheDocument();
  });
});
