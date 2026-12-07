import { env } from '../../config/env.js';
import { AppError } from '../../middleware/error-handler.js';
import {
  ChatPersistenceError,
  countDailyUserMessages,
  createConversation,
  deleteConversationForOwner,
  findConversationForOwner,
  insertMessage,
  insertMessageSources,
  listConversationsForOwner,
  listMessagesForConversation,
  listSourcesForMessages,
  renameConversationForOwner,
  touchConversation,
  type ConversationRow,
  type MessageRow,
  type MessageSourceRow,
} from '../../repositories/chat.repository.js';
import { logger } from '../../utils/logger.js';
import { redactSensitiveText } from '../../utils/redact.js';
import { writeAuditLog } from '../audit.js';
import { AiGenerationError } from '../ai/generator.js';
import { EmbeddingApiError, EmbeddingValidationError } from '../embeddings/errors.js';
import { runRagPipeline } from './rag.service.js';
import { RetrievalError } from './retriever.js';
import type { CitationItem, EvidenceStatus, HistoryTurn, RetrievalTrace } from './types.js';

export type ChatReplyDto = {
  conversationId: string;
  message: MessageRow;
  citations: CitationItem[];
  evidenceStatus: EvidenceStatus;
  followUps: string[];
  trace: RetrievalTrace;
};

export type ConversationDetailDto = {
  conversation: ConversationRow;
  messages: (MessageRow & { sources: MessageSourceRow[] })[];
};

export function buildConversationTitle(firstMessage: string): string {
  const collapsed = firstMessage.replace(/\s+/g, ' ').trim();
  if (collapsed.length <= 60) {
    return collapsed || 'New conversation';
  }
  return `${collapsed.slice(0, 57).trimEnd()}...`;
}

type ChatPhase =
  | 'quota_check'
  | 'conversation_lookup'
  | 'save_user_message'
  | 'rag_pipeline'
  | 'save_assistant_message'
  | 'save_message_sources';

function mapChatFailure(error: unknown, phase: ChatPhase): AppError {
  if (error instanceof AppError) {
    return error;
  }

  if (error instanceof EmbeddingApiError) {
    if (error.code === 'EMBEDDING_CONFIG_ERROR') {
      return new AppError(
        503,
        'AI_CONFIG_ERROR',
        'AI embedding service authentication failed. Verify the server Gemini API key configuration.',
        true,
        false,
      );
    }
    if (error.code === 'EMBEDDING_RATE_LIMITED') {
      return new AppError(
        429,
        'AI_RATE_LIMITED',
        'The AI service is busy right now. Please wait a moment and try again.',
        true,
        true,
      );
    }
    return new AppError(
      error.permanent ? 502 : 503,
      'EMBEDDING_SERVICE_ERROR',
      error.permanent
        ? 'The embedding model rejected the query configuration. Contact your administrator.'
        : 'Unable to embed your question right now. Please try again.',
      true,
      !error.permanent,
    );
  }

  if (error instanceof EmbeddingValidationError) {
    return new AppError(
      502,
      'EMBEDDING_SERVICE_ERROR',
      'Received an invalid query embedding vector. Please try again.',
      true,
      true,
    );
  }

  if (error instanceof RetrievalError) {
    return new AppError(
      503,
      'RETRIEVAL_FAILED',
      'Unable to search your brochure library right now. Please try again.',
      true,
      true,
    );
  }

  if (error instanceof AiGenerationError) {
    if (error.code === 'AI_CONFIG_ERROR') {
      return new AppError(
        503,
        'AI_CONFIG_ERROR',
        'AI chat service authentication failed. Verify the server Gemini API key configuration.',
        true,
        false,
      );
    }
    if (error.code === 'AI_RATE_LIMITED') {
      return new AppError(
        429,
        'AI_RATE_LIMITED',
        'The AI service is busy right now. Please wait a moment and try again.',
        true,
        true,
      );
    }
    if (error.code === 'AI_TIMEOUT') {
      return new AppError(
        504,
        'AI_TIMEOUT',
        'The AI response took too long and timed out. Please try again.',
        true,
        true,
      );
    }
    if (error.code === 'AI_INVALID_RESPONSE') {
      return new AppError(
        502,
        'AI_INVALID_RESPONSE',
        'The AI returned an invalid structured response. Please try again.',
        true,
        true,
      );
    }
    return new AppError(
      error.permanent ? 502 : 503,
      'AI_GENERATION_FAILED',
      error.permanent
        ? 'The AI model rejected this request configuration. Contact your administrator.'
        : 'The AI service could not generate a response right now. Please try again.',
      true,
      !error.permanent,
    );
  }

  if (
    error instanceof ChatPersistenceError ||
    phase === 'quota_check' ||
    phase === 'conversation_lookup' ||
    phase === 'save_user_message' ||
    phase === 'save_assistant_message' ||
    phase === 'save_message_sources'
  ) {
    return new AppError(
      503,
      'CHAT_PERSISTENCE_FAILED',
      'Unable to save or load your conversation right now. Please try again.',
      true,
      true,
    );
  }

  return new AppError(
    500,
    'CHAT_GENERATION_FAILED',
    'Unable to process your question right now. Please try again.',
    true,
    true,
  );
}

export async function sendChatMessage(
  userId: string,
  input: { conversationId?: string; message: string },
): Promise<ChatReplyDto> {
  let phase: ChatPhase = 'quota_check';
  let activeConversationId: string | undefined = input.conversationId;

  try {
    const dailyCount = await countDailyUserMessages(userId);
    if (dailyCount >= env.AI_DAILY_LIMIT) {
      throw new AppError(
        429,
        'DAILY_LIMIT_EXCEEDED',
        `Daily AI message limit (${env.AI_DAILY_LIMIT}) reached. Please try again tomorrow.`,
        true,
        false,
      );
    }

    phase = 'conversation_lookup';
    let conversation: ConversationRow;
    let history: HistoryTurn[] = [];

    if (input.conversationId) {
      const existing = await findConversationForOwner(input.conversationId, userId);
      if (!existing) {
        throw new AppError(404, 'NOT_FOUND', 'Conversation not found', true, false);
      }
      conversation = existing;

      const recentMessages = await listMessagesForConversation(
        conversation.id,
        Math.max(2, env.CHAT_HISTORY_TURNS * 2),
      );
      history = recentMessages
        .filter((m): m is MessageRow & { role: 'user' | 'assistant' } =>
          m.role === 'user' || m.role === 'assistant',
        )
        .map((m) => ({
          role: m.role,
          content: m.content,
          metadata: m.metadata,
        }));
    } else {
      conversation = await createConversation(userId, buildConversationTitle(input.message));
    }
    activeConversationId = conversation.id;

    phase = 'save_user_message';
    await insertMessage({
      conversationId: conversation.id,
      role: 'user',
      content: input.message,
    });

    phase = 'rag_pipeline';
    const ragResult = await runRagPipeline({
      ownerId: userId,
      message: input.message,
      history,
    });

    phase = 'save_assistant_message';
    const assistantMessage = await insertMessage({
      conversationId: conversation.id,
      role: 'assistant',
      content: ragResult.answerMarkdown,
      metadata: {
        evidenceStatus: ragResult.evidenceStatus,
        citations: ragResult.citations,
        followUps: ragResult.followUps,
        missingInformation: ragResult.missingInformation,
        detectedModels: ragResult.detectedModels,
        trace: ragResult.trace,
      },
    });

    phase = 'save_message_sources';
    await insertMessageSources(assistantMessage.id, ragResult.citations);
    await touchConversation(conversation.id);

    return {
      conversationId: conversation.id,
      message: assistantMessage,
      citations: ragResult.citations,
      evidenceStatus: ragResult.evidenceStatus,
      followUps: ragResult.followUps,
      trace: ragResult.trace,
    };
  } catch (error) {
    const mapped = mapChatFailure(error, phase);
    const errorDetail =
      error instanceof Error ? redactSensitiveText(error.message) : redactSensitiveText(String(error));

    logger.error(
      {
        err: error,
        cause: error instanceof Error ? (error as { cause?: unknown }).cause : undefined,
        phase,
        userId,
        conversationId: activeConversationId,
        mappedCode: mapped.code,
        mappedStatus: mapped.statusCode,
        retryable: mapped.retryable,
        detail: errorDetail,
      },
      'Chat request failed',
    );

    throw mapped;
  }
}

export async function listConversations(
  userId: string,
  page = 1,
  pageSize = 20,
  searchQuery?: string,
): Promise<{ items: (ConversationRow & { message_count?: number })[]; page: number; pageSize: number; total: number }> {
  const result = await listConversationsForOwner(userId, page, pageSize, searchQuery);
  return {
    items: result.items,
    page,
    pageSize,
    total: result.total,
  };
}

export async function getConversationDetail(
  userId: string,
  conversationId: string,
): Promise<ConversationDetailDto> {
  const conversation = await findConversationForOwner(conversationId, userId);
  if (!conversation) {
    throw new AppError(404, 'NOT_FOUND', 'Conversation not found');
  }

  const messages = await listMessagesForConversation(conversationId);
  const sources = await listSourcesForMessages(messages.map((m) => m.id));
  const sourcesByMessage = new Map<string, MessageSourceRow[]>();
  for (const source of sources) {
    const arr = sourcesByMessage.get(source.message_id) ?? [];
    arr.push(source);
    sourcesByMessage.set(source.message_id, arr);
  }

  return {
    conversation,
    messages: messages.map((msg) => ({
      ...msg,
      sources: sourcesByMessage.get(msg.id) ?? [],
    })),
  };
}

export async function renameConversation(
  userId: string,
  conversationId: string,
  title: string,
): Promise<ConversationRow> {
  const updated = await renameConversationForOwner(conversationId, userId, title);
  if (!updated) {
    throw new AppError(404, 'NOT_FOUND', 'Conversation not found');
  }
  return updated;
}

export async function deleteConversation(
  userId: string,
  conversationId: string,
): Promise<{ deleted: true }> {
  const deleted = await deleteConversationForOwner(conversationId, userId);
  if (!deleted) {
    throw new AppError(404, 'NOT_FOUND', 'Conversation not found');
  }

  await writeAuditLog({
    userId,
    action: 'conversation.delete',
    entityType: 'conversation',
    entityId: conversationId,
  });

  return { deleted: true };
}
