import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/services/api';
import { ChatPage } from './ChatPage';

const listConversationsMock = vi.fn();
const fetchConversationMock = vi.fn();
const sendChatMessageMock = vi.fn();

vi.mock('@/services/chat-api', async () => {
  const actual = await vi.importActual<typeof import('@/services/chat-api')>('@/services/chat-api');
  return {
    ...actual,
    listConversations: (...args: unknown[]) => listConversationsMock(...args),
    fetchConversation: (...args: unknown[]) => fetchConversationMock(...args),
    sendChatMessage: (...args: unknown[]) => sendChatMessageMock(...args),
  };
});

function renderChat(initialPath = '/chat') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <QueryClientProvider client={client}>
        <Routes>
          <Route path="/chat" element={<ChatPage />} />
          <Route path="/chat/:conversationId" element={<ChatPage />} />
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe('ChatPage', () => {
  it('renders starter questions, footer notice, and displays grounded reply with citations and trace', async () => {
    const user = userEvent.setup();
    listConversationsMock.mockResolvedValue({ items: [], page: 1, pageSize: 50, total: 0 });
    fetchConversationMock.mockResolvedValue({
      conversation: {
        id: 'conv-1',
        user_id: 'user-1',
        title: 'What are the features of Hyundai Alcazar?',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      messages: [
        {
          id: 'm1',
          conversation_id: 'conv-1',
          role: 'user',
          content: 'What are the features of Hyundai Alcazar?',
          metadata: {},
          created_at: new Date().toISOString(),
        },
        {
          id: 'm2',
          conversation_id: 'conv-1',
          role: 'assistant',
          content: 'Hyundai Alcazar includes panoramic sunroof and boss mode [S1].',
          metadata: {
            evidenceStatus: 'documented',
            citations: [
              {
                sourceId: 'S1',
                documentId: 'doc-1',
                documentName: 'Alcazar Brochure',
                vehicleModel: 'alcazar',
                modelYear: 2024,
                pageStart: 4,
                pageEnd: 4,
                similarity: 0.89,
                excerpt: 'Panoramic sunroof and boss mode',
              },
            ],
            followUps: ['Which Alcazar variant has the best features?'],
            trace: {
              rewrittenQuery: 'What are the features of Hyundai Alcazar?',
              detectedModels: ['alcazar'],
              intent: 'feature_list',
              retrievedCount: 1,
              chunks: [
                {
                  sourceId: 'S1',
                  document: 'Alcazar Brochure',
                  pages: '4',
                  similarity: 0.89,
                  excerpt: 'Panoramic sunroof and boss mode',
                },
              ],
              confidence: {
                bestScore: 0.89,
                top3MeanScore: 0.89,
                modelCoverage: { alcazar: 1 },
                missingModels: [],
              },
              chatModel: 'gemini-3.8-flash',
              embeddingModel: 'gemini-embedding-001',
              retrievalMs: 25,
              generationMs: 120,
              totalMs: 150,
            },
          },
          created_at: new Date().toISOString(),
        },
      ],
    });
    sendChatMessageMock.mockResolvedValue({
      conversationId: 'conv-1',
      message: {
        id: 'm2',
        conversation_id: 'conv-1',
        role: 'assistant',
        content: 'Hyundai Alcazar includes panoramic sunroof and boss mode [S1].',
        metadata: {},
        created_at: new Date().toISOString(),
      },
      citations: [],
      evidenceStatus: 'documented',
      followUps: [],
      trace: {},
    });

    renderChat();

    expect(
      screen.getByText(/AI answers are generated from your uploaded brochures and are not official Hyundai advice/i),
    ).toBeInTheDocument();

    const starter = screen.getByRole('button', { name: 'What are the features of Hyundai Alcazar?' });
    await user.click(starter);

    await waitFor(() => {
      expect(screen.getAllByTestId('evidence-badge-documented').length).toBeGreaterThanOrEqual(1);
    });
    expect(screen.getAllByText('Alcazar Brochure').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('gemini-3.8-flash')).toBeInTheDocument();
  });

  it('hides Retry button for non-retryable config errors and shows Retry for retryable errors', async () => {
    const user = userEvent.setup();
    listConversationsMock.mockResolvedValue({ items: [], page: 1, pageSize: 50, total: 0 });
    sendChatMessageMock.mockRejectedValueOnce(
      new ApiError(
        503,
        'AI_CONFIG_ERROR',
        'AI embedding service authentication failed. Verify the server Gemini API key configuration.',
        false,
      ),
    );

    renderChat();

    const starter = screen.getByRole('button', { name: 'What are the features of Hyundai Alcazar?' });
    await user.click(starter);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/authentication failed/i);
    });
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();

    sendChatMessageMock.mockRejectedValueOnce(
      new ApiError(503, 'RETRIEVAL_FAILED', 'Unable to search your brochure library right now. Please try again.', true),
    );

    const input = screen.getByPlaceholderText(/Ask about Hyundai models/i);
    await user.type(input, 'Compare Creta and Alcazar');
    await user.click(screen.getByRole('button', { name: 'Send' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Unable to search your brochure library/i);
    });
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });
});
