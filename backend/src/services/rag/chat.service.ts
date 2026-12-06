import { env } from '../../config/env.js';
import { AppError } from '../../middleware/error-handler.js';
import {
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
import { writeAuditLog } from '../audit.js';
import { AiGenerationError } from '../ai/generator.js';
import { runRagPipeline } from './rag.service.js';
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

export async function sendChatMessage(
  userId: string,
  input: { conversationId?: string; message: string },
): Promise<ChatReplyDto> {
  const dailyCount = await countDailyUserMessages(userId);
  if (dailyCount >= env.AI_DAILY_LIMIT) {
    throw new AppError(
      429,
      'DAILY_LIMIT_EXCEEDED',
      `Daily AI message limit (${env.AI_DAILY_LIMIT}) reached. Please try again tomorrow.`,
    );
  }

  let conversation: ConversationRow;
  let history: HistoryTurn[] = [];

  if (input.conversationId) {
    const existing = await findConversationForOwner(input.conversationId, userId);
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', 'Conversation not found');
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

  await insertMessage({
    conversationId: conversation.id,
    role: 'user',
    content: input.message,
  });

  try {
    const ragResult = await runRagPipeline({
      ownerId: userId,
      message: input.message,
      history,
    });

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
    logger.error(
      { err: error, userId, conversationId: conversation.id },
      'RAG chat pipeline failed',
    );
    if (error instanceof AppError) {
      throw error;
    }
    if (error instanceof AiGenerationError && error.code === 'AI_RATE_LIMITED') {
      throw new AppError(
        429,
        'AI_RATE_LIMITED',
        'The AI service is busy right now. Please wait a moment and try again.',
      );
    }
    throw new AppError(
      500,
      'CHAT_GENERATION_FAILED',
      'Unable to process your question right now. Please try again.',
    );
  }
}

export async function listConversations(
  userId: string,
  page = 1,
  pageSize = 20,
): Promise<{ items: ConversationRow[]; page: number; pageSize: number; total: number }> {
  const result = await listConversationsForOwner(userId, page, pageSize);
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
