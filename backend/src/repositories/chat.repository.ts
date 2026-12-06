import { getSupabaseAdmin } from '../config/supabase.js';
import type { CitationItem } from '../services/rag/types.js';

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
    throw new Error(`Failed to create conversation: ${error?.message ?? 'unknown'}`);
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
    throw new Error(`Failed to load conversation: ${error.message}`);
  }
  return (data as ConversationRow | null) ?? null;
}

export async function listConversationsForOwner(
  userId: string,
  page: number,
  pageSize: number,
): Promise<{ items: ConversationRow[]; total: number }> {
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const { data, error, count } = await getSupabaseAdmin()
    .from('conversations')
    .select('*', { count: 'exact' })
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
    .range(from, to);

  if (error) {
    throw new Error(`Failed to list conversations: ${error.message}`);
  }
  return {
    items: (data as ConversationRow[] | null) ?? [],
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
    throw new Error(`Failed to rename conversation: ${error.message}`);
  }
  return (data as ConversationRow | null) ?? null;
}

export async function touchConversation(conversationId: string): Promise<void> {
  const { error } = await getSupabaseAdmin()
    .from('conversations')
    .update({ updated_at: new Date().toISOString() })
    .eq('id', conversationId);

  if (error) {
    throw new Error(`Failed to update conversation timestamp: ${error.message}`);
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
    throw new Error(`Failed to delete conversation: ${error.message}`);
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
    throw new Error(`Failed to load conversation messages: ${error.message}`);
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
    throw new Error(`Failed to save message: ${error?.message ?? 'unknown'}`);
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
    throw new Error(`Failed to save message sources: ${error.message}`);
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
    throw new Error(`Failed to load message sources: ${error.message}`);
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
    throw new Error(`Failed to load conversations for quota check: ${convErr.message}`);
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
    throw new Error(`Failed to count daily messages: ${error.message}`);
  }

  return count ?? 0;
}
