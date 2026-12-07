import { getSupabaseAdmin } from '../config/supabase.js';
import type { CitationItem } from '../services/rag/types.js';

export class ChatPersistenceError extends Error {
  readonly operation: string;
  readonly cause?: unknown;

  constructor(operation: string, message: string, cause?: unknown) {
    super(message);
    this.name = 'ChatPersistenceError';
    this.operation = operation;
    this.cause = cause;
  }
}

export type ConversationRow = {
  id: string;
  user_id: string;
  title: string;
  created_at: string;
  updated_at: string;
};

export type MessageRow = {
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  metadata: Record<string, unknown>;
  created_at: string;
};

export type MessageSourceRow = {
  id: string;
  message_id: string;
  document_id: string | null;
  chunk_id: string | null;
  page_number: number | null;
  similarity: number | null;
  excerpt: string | null;
  created_at: string;
};

export async function createConversation(userId: string, title: string): Promise<ConversationRow> {
  const { data, error } = await getSupabaseAdmin()
    .from('conversations')
    .insert({ user_id: userId, title })
    .select('*')
    .single();

  if (error || !data) {
    throw new ChatPersistenceError(
      'create_conversation',
      `Failed to create conversation: ${error?.message ?? 'unknown'}`,
      error,
    );
  }
  return data as ConversationRow;
}

export async function findConversationForOwner(
  conversationId: string,
  userId: string,
): Promise<ConversationRow | null> {
  const { data, error } = await getSupabaseAdmin()
    .from('conversations')
    .select('*')
    .eq('id', conversationId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw new ChatPersistenceError(
      'find_conversation',
      `Failed to load conversation: ${error.message}`,
      error,
    );
  }
  return (data as ConversationRow | null) ?? null;
}

export async function listConversationsForOwner(
  userId: string,
  page: number,
  pageSize: number,
  searchQuery?: string,
): Promise<{ items: (ConversationRow & { message_count?: number })[]; total: number }> {
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = getSupabaseAdmin()
    .from('conversations')
    .select('*', { count: 'exact' })
    .eq('user_id', userId);

  if (searchQuery && searchQuery.trim()) {
    query = query.ilike('title', `%${searchQuery.trim()}%`);
  }

  const { data, error, count } = await query
    .order('updated_at', { ascending: false })
    .range(from, to);

  if (error) {
    throw new ChatPersistenceError(
      'list_conversations',
      `Failed to list conversations: ${error.message}`,
      error,
    );
  }

  const rows = (data as ConversationRow[] | null) ?? [];
  const convIds = rows.map((r) => r.id);
  const msgCountByConv = new Map<string, number>();

  if (convIds.length > 0) {
    const { data: msgRows, error: msgErr } = await getSupabaseAdmin()
      .from('messages')
      .select('conversation_id')
      .in('conversation_id', convIds);
    if (!msgErr && msgRows) {
      for (const m of msgRows as { conversation_id: string }[]) {
        msgCountByConv.set(m.conversation_id, (msgCountByConv.get(m.conversation_id) ?? 0) + 1);
      }
    }
  }

  return {
    items: rows.map((r) => ({ ...r, message_count: msgCountByConv.get(r.id) ?? 0 })),
    total: count ?? 0,
  };
}

export async function renameConversationForOwner(
  conversationId: string,
  userId: string,
  title: string,
): Promise<ConversationRow | null> {
  const { data, error } = await getSupabaseAdmin()
    .from('conversations')
    .update({ title })
    .eq('id', conversationId)
    .eq('user_id', userId)
    .select('*')
    .maybeSingle();

  if (error) {
    throw new ChatPersistenceError(
      'rename_conversation',
      `Failed to rename conversation: ${error.message}`,
      error,
    );
  }
  return (data as ConversationRow | null) ?? null;
}

export async function touchConversation(conversationId: string): Promise<void> {
  const { error } = await getSupabaseAdmin()
    .from('conversations')
    .update({ updated_at: new Date().toISOString() })
    .eq('id', conversationId);

  if (error) {
    throw new ChatPersistenceError(
      'touch_conversation',
      `Failed to update conversation timestamp: ${error.message}`,
      error,
    );
  }
}

export async function deleteConversationForOwner(
  conversationId: string,
  userId: string,
): Promise<boolean> {
  const { data, error } = await getSupabaseAdmin()
    .from('conversations')
    .delete()
    .eq('id', conversationId)
    .eq('user_id', userId)
    .select('id')
    .maybeSingle();

  if (error) {
    throw new ChatPersistenceError(
      'delete_conversation',
      `Failed to delete conversation: ${error.message}`,
      error,
    );
  }
  return Boolean(data);
}

export async function listMessagesForConversation(
  conversationId: string,
  limit?: number,
): Promise<MessageRow[]> {
  let query = getSupabaseAdmin()
    .from('messages')
    .select('*')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: limit ? false : true });

  if (limit) {
    query = query.limit(limit);
  }

  const { data, error } = await query;
  if (error) {
    throw new ChatPersistenceError(
      'list_messages',
      `Failed to load conversation messages: ${error.message}`,
      error,
    );
  }

  const rows = (data as MessageRow[] | null) ?? [];
  return limit ? rows.reverse() : rows;
}

export async function insertMessage(input: {
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  metadata?: Record<string, unknown>;
}): Promise<MessageRow> {
  const { data, error } = await getSupabaseAdmin()
    .from('messages')
    .insert({
      conversation_id: input.conversationId,
      role: input.role,
      content: input.content,
      metadata: input.metadata ?? {},
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new ChatPersistenceError(
      'insert_message',
      `Failed to save message: ${error?.message ?? 'unknown'}`,
      error,
    );
  }
  return data as MessageRow;
}

export async function insertMessageSources(
  messageId: string,
  citations: CitationItem[],
): Promise<MessageSourceRow[]> {
  if (citations.length === 0) return [];

  const rows = citations.map((citation) => ({
    message_id: messageId,
    document_id: citation.documentId,
    chunk_id: citation.chunkId ?? null,
    page_number: citation.pageStart,
    similarity: citation.similarity,
    excerpt: citation.excerpt,
  }));

  const { data, error } = await getSupabaseAdmin()
    .from('message_sources')
    .insert(rows)
    .select('*');

  if (error) {
    throw new ChatPersistenceError(
      'insert_message_sources',
      `Failed to save message sources: ${error.message}`,
      error,
    );
  }
  return (data as MessageSourceRow[] | null) ?? [];
}

export async function listSourcesForMessages(
  messageIds: string[],
): Promise<MessageSourceRow[]> {
  if (messageIds.length === 0) return [];

  const { data, error } = await getSupabaseAdmin()
    .from('message_sources')
    .select('*')
    .in('message_id', messageIds)
    .order('created_at', { ascending: true });

  if (error) {
    throw new ChatPersistenceError(
      'list_message_sources',
      `Failed to load message sources: ${error.message}`,
      error,
    );
  }
  return (data as MessageSourceRow[] | null) ?? [];
}

/**
 * Count today's user messages across all conversations owned by userId (UTC day).
 */
export async function countDailyUserMessages(userId: string): Promise<number> {
  const admin = getSupabaseAdmin();
  const { data: convRows, error: convErr } = await admin
    .from('conversations')
    .select('id')
    .eq('user_id', userId);

  if (convErr) {
    throw new ChatPersistenceError(
      'count_daily_conversations',
      `Failed to load conversations for quota check: ${convErr.message}`,
      convErr,
    );
  }

  const convIds = ((convRows as { id: string }[] | null) ?? []).map((c) => c.id);
  if (convIds.length === 0) return 0;

  const now = new Date();
  const utcMidnight = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0),
  ).toISOString();

  const { count, error } = await admin
    .from('messages')
    .select('id', { count: 'exact', head: true })
    .in('conversation_id', convIds)
    .eq('role', 'user')
    .gte('created_at', utcMidnight);

  if (error) {
    throw new ChatPersistenceError(
      'count_daily_messages',
      `Failed to count daily messages: ${error.message}`,
      error,
    );
  }

  return count ?? 0;
}
