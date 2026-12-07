import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ErrorState } from '@/components/ui/ErrorState';
import { CitationPreviewModal } from '@/features/chatbot/CitationPreviewModal';
import { EvidenceBadge } from '@/features/chatbot/EvidenceBadge';
import { EvidenceRetrievalPanel } from '@/features/chatbot/EvidenceRetrievalPanel';
import { MarkdownMessage } from '@/features/chatbot/MarkdownMessage';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { ApiError } from '@/services/api';
import {
  deleteConversation,
  fetchConversation,
  listConversations,
  renameConversation,
  sendChatMessage,
  type ChatMessageItem,
  type CitationItem,
  type ConversationItem,
} from '@/services/chat-api';

const STARTER_QUESTIONS = [
  'What are the features of Hyundai Alcazar?',
  'Compare Hyundai Creta and Alcazar.',
  'Which Alcazar variant has the best features?',
  'Explain the Creta engine options.',
  'Compare Hyundai i20 and Aura.',
  'What safety features are mentioned in the uploaded brochures?',
];

export function ChatPage() {
  useDocumentTitle('AI Consultant');
  const { conversationId } = useParams<{ conversationId?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [input, setInput] = useState(() => searchParams.get('q') ?? '');

  useEffect(() => {
    const prefill = searchParams.get('q');
    if (prefill) {
      setInput(prefill);
    }
  }, [searchParams]);

  const [sending, setSending] = useState(false);
  const [stageText, setStageText] = useState('Understanding question...');
  const [sendError, setSendError] = useState<{
    message: string;
    prompt: string;
    retryable: boolean;
  } | null>(null);
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [previewCitation, setPreviewCitation] = useState<CitationItem | null>(null);
  const [showSidebarMobile, setShowSidebarMobile] = useState(false);
  const [showEvidenceDesktop, setShowEvidenceDesktop] = useState(true);
  const [showEvidenceMobile, setShowEvidenceMobile] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameTitle, setRenameTitle] = useState('');
  const [confirmDeleteConv, setConfirmDeleteConv] = useState<ConversationItem | null>(null);
  const [optimisticUserMsg, setOptimisticUserMsg] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const conversationsQuery = useQuery({
    queryKey: ['conversations'],
    queryFn: () => listConversations(1, 50),
  });

  const detailQuery = useQuery({
    queryKey: ['conversation', conversationId],
    queryFn: () => fetchConversation(conversationId!),
    enabled: Boolean(conversationId),
  });

  const messages = useMemo(
    () => detailQuery.data?.messages ?? [],
    [detailQuery.data?.messages],
  );

  // Default selected assistant message to the latest assistant reply.
  useEffect(() => {
    const assistants = messages.filter((m) => m.role === 'assistant');
    if (assistants.length > 0) {
      setSelectedMessageId((prev) =>
        prev && assistants.some((a) => a.id === prev) ? prev : assistants[assistants.length - 1].id,
      );
    } else {
      setSelectedMessageId(null);
    }
  }, [messages]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' });
  }, [messages.length, optimisticUserMsg, sendError]);

  useEffect(() => {
    if (!sending) return;
    const stages = [
      'Understanding follow-up and vehicle models...',
      'Retrieving matching brochure sections...',
      'Generating grounded response with citations...',
    ];
    let idx = 0;
    setStageText(stages[0]);
    const timer = window.setInterval(() => {
      idx = Math.min(stages.length - 1, idx + 1);
      setStageText(stages[idx]);
    }, 1400);
    return () => window.clearInterval(timer);
  }, [sending]);

  const selectedAssistant: ChatMessageItem | null =
    messages.find((m) => m.id === selectedMessageId && m.role === 'assistant') ?? null;

  const submitPrompt = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || sending) return;

    setSending(true);
    setSendError(null);
    setOptimisticUserMsg(trimmed);
    setInput('');

    try {
      const reply = await sendChatMessage({
        conversationId,
        message: trimmed,
      });

      await queryClient.invalidateQueries({ queryKey: ['conversations'] });
      if (conversationId) {
        await queryClient.invalidateQueries({ queryKey: ['conversation', conversationId] });
      } else {
        navigate(`/chat/${reply.conversationId}`, { replace: true });
      }
      setSelectedMessageId(reply.message.id);
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : 'Unable to send message. Please try again.';
      const retryable = err instanceof ApiError ? err.retryable : true;
      setSendError({ message, prompt: trimmed, retryable });
    } finally {
      setSending(false);
      setOptimisticUserMsg(null);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitPrompt(input);
  };

  const handleTextareaKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void submitPrompt(input);
    }
  };

  const handleRenameSubmit = async (id: string) => {
    const trimmed = renameTitle.trim();
    if (!trimmed) return;
    try {
      await renameConversation(id, trimmed);
      setRenamingId(null);
      await queryClient.invalidateQueries({ queryKey: ['conversations'] });
      if (conversationId === id) {
        await queryClient.invalidateQueries({ queryKey: ['conversation', id] });
      }
      toast.success('Conversation renamed');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Rename failed');
    }
  };

  const handleDelete = async (conv: ConversationItem) => {
    try {
      await deleteConversation(conv.id);
      setConfirmDeleteConv(null);
      await queryClient.invalidateQueries({ queryKey: ['conversations'] });
      if (conversationId === conv.id) {
        navigate('/chat', { replace: true });
      }
      toast.success('Conversation deleted');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Delete failed');
    }
  };

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Response copied');
    } catch {
      toast.error('Clipboard unavailable');
    }
  };

  const conversations = conversationsQuery.data?.items ?? [];

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-card text-card-foreground">
      <div className="flex items-center justify-between border-b border-border px-3 py-3">
        <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Conversations
        </span>
        <button
          type="button"
          onClick={() => {
            setShowSidebarMobile(false);
            navigate('/chat');
          }}
          className="min-h-8 rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground hover:opacity-90"
        >
          + New chat
        </button>
      </div>
      <div className="flex-1 space-y-1 overflow-y-auto p-2">
        {conversations.length === 0 ? (
          <p className="p-3 text-xs text-muted-foreground">
            No conversations yet. Ask a question to start.
          </p>
        ) : (
          conversations.map((conv) => (
            <div
              key={conv.id}
              className={`group rounded-lg p-2 text-xs ${
                conversationId === conv.id
                  ? 'bg-accent text-accent-foreground'
                  : 'text-foreground hover:bg-muted'
              }`}
            >
              {renamingId === conv.id ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleRenameSubmit(conv.id);
                  }}
                  className="flex gap-1"
                >
                  <input
                    value={renameTitle}
                    onChange={(e) => setRenameTitle(e.target.value)}
                    aria-label="Rename conversation title"
                    className="w-full rounded border border-input bg-background px-2 py-1 text-xs text-foreground"
                    autoFocus
                  />
                  <button
                    type="submit"
                    className="rounded bg-primary px-2 py-1 text-[11px] font-medium text-primary-foreground"
                  >
                    Save
                  </button>
                </form>
              ) : (
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setShowSidebarMobile(false);
                      navigate(`/chat/${conv.id}`);
                    }}
                    className="min-h-8 min-w-0 flex-1 truncate text-left font-medium"
                    title={conv.title}
                  >
                    {conv.title}
                  </button>
                  <div className="flex shrink-0 gap-1 opacity-80 group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingId(conv.id);
                        setRenameTitle(conv.title);
                      }}
                      className="rounded px-1.5 py-1 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
                      aria-label={`Rename ${conv.title}`}
                    >
                      Rename
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteConv(conv)}
                      className="rounded px-1.5 py-1 text-[11px] text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                      aria-label={`Delete ${conv.title}`}
                    >
                      Del
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );

  return (
    <div className="flex h-[calc(100svh-8.5rem)] min-h-[520px] overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-xs">
      {/* Desktop conversation sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-border md:block">
        {renderSidebarContent()}
      </aside>

      {/* Mobile conversation drawer */}
      {showSidebarMobile ? (
        <div className="fixed inset-0 z-40 flex md:hidden">
          <div className="h-full w-72 border-r border-border bg-card shadow-xl">
            {renderSidebarContent()}
          </div>
          <button
            type="button"
            className="flex-1 bg-slate-950/50"
            aria-label="Close conversations"
            onClick={() => setShowSidebarMobile(false)}
          />
        </div>
      ) : null}

      {/* Main chat pane */}
      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSidebarMobile(true)}
              className="min-h-9 rounded-md border border-border px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted md:hidden"
            >
              Chats
            </button>
            <div className="min-w-0">
              <h1 className="truncate font-heading text-sm font-semibold text-foreground">
                {detailQuery.data?.conversation.title ?? 'Hyundai DriveWise AI Consultant'}
              </h1>
              <p className="text-[11px] text-muted-foreground">
                Grounded brochure Q&amp;A with page-level citations
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowEvidenceMobile(true)}
              className="min-h-9 rounded-md border border-border px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted lg:hidden"
            >
              Evidence
            </button>
            <button
              type="button"
              onClick={() => setShowEvidenceDesktop((v) => !v)}
              className="hidden min-h-9 rounded-md border border-border px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted lg:inline-flex lg:items-center"
            >
              {showEvidenceDesktop ? 'Hide evidence panel' : 'Show evidence panel'}
            </button>
          </div>
        </header>

        {/* Messages area */}
        <div className="flex-1 space-y-4 overflow-y-auto bg-background/70 p-4">
          {messages.length === 0 && !optimisticUserMsg ? (
            <div className="mx-auto max-w-2xl space-y-5 py-6 text-center">
              <div>
                <h2 className="font-heading text-lg font-semibold text-foreground">
                  Ask about your uploaded Hyundai brochures
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Every technical claim is retrieved from your PDF library with exact page
                  citations.
                </p>
              </div>
              <div className="grid gap-2.5 text-left sm:grid-cols-2">
                {STARTER_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void submitPrompt(q)}
                    className="min-h-11 rounded-lg border border-border bg-card px-3.5 py-2.5 text-left text-xs font-medium text-foreground shadow-xs transition-colors hover:border-primary/50 hover:bg-accent/60"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {messages.map((msg) => {
            if (msg.role === 'user') {
              return (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-xl rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-sm text-primary-foreground shadow-xs">
                    {msg.content}
                  </div>
                </div>
              );
            }

            const citations = msg.metadata?.citations ?? [];
            const evidenceStatus = msg.metadata?.evidenceStatus ?? 'partial';
            const followUps = msg.metadata?.followUps ?? [];
            const isSelected = selectedMessageId === msg.id;

            return (
              <div key={msg.id} className="flex justify-start">
                <div
                  className={`w-full max-w-3xl rounded-2xl rounded-bl-sm border bg-card p-4 shadow-xs ${
                    isSelected ? 'border-primary/60 ring-1 ring-primary/30' : 'border-border'
                  }`}
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <EvidenceBadge status={evidenceStatus} />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void copyText(msg.content)}
                        className="min-h-8 rounded border border-border px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        Copy
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMessageId(msg.id);
                          setShowEvidenceDesktop(true);
                          setShowEvidenceMobile(true);
                        }}
                        className="min-h-8 rounded border border-border px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        {isSelected ? 'Inspecting trace' : 'Inspect trace'}
                      </button>
                    </div>
                  </div>

                  <MarkdownMessage
                    content={msg.content}
                    citations={citations}
                    onSelectCitation={(c) => setPreviewCitation(c)}
                  />

                  {citations.length > 0 ? (
                    <div className="mt-3 border-t border-border/80 pt-3">
                      <p className="mb-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                        Sources
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {citations.map((citation) => (
                          <button
                            key={citation.sourceId}
                            type="button"
                            onClick={() => setPreviewCitation(citation)}
                            className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-border bg-muted/50 px-2.5 py-1 text-left text-[11px] text-foreground transition-colors hover:border-primary/50 hover:bg-accent"
                          >
                            <span className="font-mono font-semibold text-primary">
                              [{citation.sourceId}]
                            </span>
                            <span className="font-medium">{citation.documentName}</span>
                            <span className="text-muted-foreground capitalize">
                              {citation.vehicleModel ?? ''}
                              {citation.modelYear ? ` ${citation.modelYear}` : ''}
                              {citation.pageStart != null ? ` · p.${citation.pageStart}` : ''}
                              {` · ${(citation.similarity * 100).toFixed(0)}%`}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {followUps.length > 0 ? (
                    <div className="mt-3 flex flex-wrap gap-1.5 border-t border-border/80 pt-2.5">
                      {followUps.map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => void submitPrompt(f)}
                          className="min-h-8 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-[11px] font-medium text-sky-900 hover:bg-sky-100 dark:border-sky-500/35 dark:bg-sky-500/15 dark:text-sky-200 dark:hover:bg-sky-500/25"
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })}

          {optimisticUserMsg && sending ? (
            <>
              <div className="flex justify-end">
                <div className="max-w-xl rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-sm text-primary-foreground shadow-xs">
                  {optimisticUserMsg}
                </div>
              </div>
              <div className="flex justify-start" aria-live="polite">
                <div
                  data-testid="chat-thinking"
                  className="rounded-2xl rounded-bl-sm border border-border bg-card px-4 py-3 text-xs text-muted-foreground shadow-xs"
                >
                  <span className="inline-block animate-pulse font-medium text-primary">
                    {stageText}
                  </span>
                </div>
              </div>
            </>
          ) : null}

          {sendError ? (
            <ErrorState
              title="Request failed"
              message={sendError.message}
              onRetry={sendError.retryable ? () => void submitPrompt(sendError.prompt) : undefined}
            />
          ) : null}

          <div ref={messagesEndRef} />
        </div>

        {/* Sticky Input bar */}
        <form onSubmit={handleSubmit} className="border-t border-border bg-card p-3">
          <div className="flex items-end gap-2">
            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleTextareaKeyDown}
              aria-label="Ask about Hyundai models, variants, features, or comparisons"
              placeholder="Ask about Hyundai models, variants, features, or comparisons..."
              maxLength={2000}
              disabled={sending}
              className="min-h-10 max-h-32 flex-1 resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="min-h-10 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {sending ? 'Sending…' : 'Send'}
            </button>
          </div>
          <p className="mt-1.5 text-[11px] text-muted-foreground">
            AI answers are generated from your uploaded brochures and are not official Hyundai
            advice. Press Enter to send, Shift+Enter for a new line.
          </p>
        </form>
      </section>

      {/* Desktop Evidence & Retrieval panel */}
      {showEvidenceDesktop ? (
        <aside className="hidden w-80 shrink-0 border-l border-border lg:block">
          <EvidenceRetrievalPanel
            trace={selectedAssistant?.metadata?.trace ?? null}
            evidenceStatus={selectedAssistant?.metadata?.evidenceStatus ?? null}
          />
        </aside>
      ) : null}

      {/* Mobile Evidence drawer */}
      {showEvidenceMobile ? (
        <div className="fixed inset-0 z-40 flex items-end justify-end lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-slate-950/50"
            aria-label="Close evidence panel"
            onClick={() => setShowEvidenceMobile(false)}
          />
          <aside className="relative z-10 h-[80svh] w-full rounded-t-2xl border-t border-border bg-card shadow-2xl sm:h-full sm:w-80 sm:rounded-none sm:border-t-0 sm:border-l">
            <EvidenceRetrievalPanel
              trace={selectedAssistant?.metadata?.trace ?? null}
              evidenceStatus={selectedAssistant?.metadata?.evidenceStatus ?? null}
              onCloseMobile={() => setShowEvidenceMobile(false)}
            />
          </aside>
        </div>
      ) : null}

      <CitationPreviewModal citation={previewCitation} onClose={() => setPreviewCitation(null)} />

      <ConfirmDialog
        open={Boolean(confirmDeleteConv)}
        title="Delete conversation?"
        description={
          confirmDeleteConv
            ? `Delete "${confirmDeleteConv.title}" and all its messages?`
            : ''
        }
        confirmLabel="Delete"
        onConfirm={() => {
          if (confirmDeleteConv) void handleDelete(confirmDeleteConv);
        }}
        onCancel={() => setConfirmDeleteConv(null)}
      />
    </div>
  );
}
