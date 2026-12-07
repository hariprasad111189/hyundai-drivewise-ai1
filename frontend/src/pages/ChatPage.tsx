import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CitationPreviewModal } from '@/features/chatbot/CitationPreviewModal';
import { EvidenceBadge } from '@/features/chatbot/EvidenceBadge';
import { EvidenceRetrievalPanel } from '@/features/chatbot/EvidenceRetrievalPanel';
import { MarkdownMessage } from '@/features/chatbot/MarkdownMessage';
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
    <div className="flex h-full flex-col bg-white">
      <div className="flex items-center justify-between border-b border-slate-200 px-3 py-3">
        <span className="text-xs font-semibold tracking-wide text-slate-700 uppercase">
          Conversations
        </span>
        <button
          type="button"
          onClick={() => {
            setShowSidebarMobile(false);
            navigate('/chat');
          }}
          className="rounded-md bg-sky-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-sky-500"
        >
          + New chat
        </button>
      </div>
      <div className="flex-1 space-y-1 overflow-y-auto p-2">
        {conversations.length === 0 ? (
          <p className="p-3 text-xs text-slate-500">No conversations yet. Ask a question to start.</p>
        ) : (
          conversations.map((conv) => (
            <div
              key={conv.id}
              className={`group rounded-lg p-2 text-xs ${
                conversationId === conv.id
                  ? 'bg-sky-50 text-sky-900'
                  : 'text-slate-700 hover:bg-slate-50'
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
                    className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                    autoFocus
                  />
                  <button
                    type="submit"
                    className="rounded bg-sky-600 px-2 py-1 text-[11px] text-white"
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
                    className="min-w-0 flex-1 truncate text-left font-medium"
                    title={conv.title}
                  >
                    {conv.title}
                  </button>
                  <div className="flex shrink-0 gap-1 opacity-70 group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingId(conv.id);
                        setRenameTitle(conv.title);
                      }}
                      className="rounded px-1 py-0.5 text-[11px] text-slate-500 hover:bg-slate-200"
                      aria-label={`Rename ${conv.title}`}
                    >
                      Rename
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteConv(conv)}
                      className="rounded px-1 py-0.5 text-[11px] text-rose-600 hover:bg-rose-50"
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
    <div className="flex h-[calc(100vh-8rem)] min-h-[540px] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      {/* Desktop conversation sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 md:block">
        {renderSidebarContent()}
      </aside>

      {/* Mobile conversation drawer */}
      {showSidebarMobile ? (
        <div className="fixed inset-0 z-40 flex md:hidden">
          <div className="h-full w-72 border-r border-slate-200 bg-white shadow-xl">
            {renderSidebarContent()}
          </div>
          <button
            type="button"
            className="flex-1 bg-slate-950/40"
            aria-label="Close conversations"
            onClick={() => setShowSidebarMobile(false)}
          />
        </div>
      ) : null}

      {/* Main chat pane */}
      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSidebarMobile(true)}
              className="rounded-md border border-slate-300 px-2.5 py-1 text-xs text-slate-700 md:hidden"
            >
              Chats
            </button>
            <div>
              <h1 className="text-sm font-semibold text-slate-900">
                {detailQuery.data?.conversation.title ?? 'Hyundai DriveWise AI Consultant'}
              </h1>
              <p className="text-[11px] text-slate-500">
                Grounded brochure Q&amp;A with page-level citations
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowEvidenceMobile(true)}
              className="rounded-md border border-slate-300 px-2.5 py-1 text-xs text-slate-700 lg:hidden"
            >
              Evidence
            </button>
            <button
              type="button"
              onClick={() => setShowEvidenceDesktop((v) => !v)}
              className="hidden rounded-md border border-slate-300 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50 lg:inline-flex"
            >
              {showEvidenceDesktop ? 'Hide evidence panel' : 'Show evidence panel'}
            </button>
          </div>
        </header>

        {/* Messages area */}
        <div className="flex-1 space-y-4 overflow-y-auto bg-slate-50 p-4">
          {messages.length === 0 && !optimisticUserMsg ? (
            <div className="mx-auto max-w-2xl space-y-5 py-8 text-center">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Ask about your uploaded Hyundai brochures
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Every technical claim is retrieved from your PDF library with exact page
                  citations.
                </p>
              </div>
              <div className="grid gap-2 text-left sm:grid-cols-2">
                {STARTER_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void submitPrompt(q)}
                    className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-700 shadow-xs transition hover:border-sky-300 hover:bg-sky-50"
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
                  <div className="max-w-xl rounded-2xl rounded-br-sm bg-sky-600 px-4 py-2.5 text-sm text-white shadow-xs">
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
                  className={`w-full max-w-3xl rounded-2xl rounded-bl-sm border bg-white p-4 shadow-xs ${
                    isSelected ? 'border-sky-300 ring-1 ring-sky-200' : 'border-slate-200'
                  }`}
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <EvidenceBadge status={evidenceStatus} />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void copyText(msg.content)}
                        className="rounded border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-50"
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
                        className="rounded border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-50"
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
                    <div className="mt-3 border-t border-slate-100 pt-3">
                      <p className="mb-1.5 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                        Sources
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {citations.map((citation) => (
                          <button
                            key={citation.sourceId}
                            type="button"
                            onClick={() => setPreviewCitation(citation)}
                            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-left text-[11px] text-slate-700 hover:border-sky-300 hover:bg-sky-50"
                          >
                            <span className="font-mono font-semibold text-sky-800">
                              [{citation.sourceId}]
                            </span>
                            <span className="font-medium">{citation.documentName}</span>
                            <span className="text-slate-500 capitalize">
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
                    <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-100 pt-2.5">
                      {followUps.map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => void submitPrompt(f)}
                          className="rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-[11px] font-medium text-sky-800 hover:bg-sky-100"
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
                <div className="max-w-xl rounded-2xl rounded-br-sm bg-sky-600 px-4 py-2.5 text-sm text-white shadow-xs">
                  {optimisticUserMsg}
                </div>
              </div>
              <div className="flex justify-start">
                <div
                  data-testid="chat-thinking"
                  className="rounded-2xl rounded-bl-sm border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 shadow-xs"
                >
                  <span className="inline-block animate-pulse font-medium text-sky-700">
                    {stageText}
                  </span>
                </div>
              </div>
            </>
          ) : null}

          {sendError ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800"
            >
              <span>{sendError.message}</span>
              {sendError.retryable ? (
                <button
                  type="button"
                  onClick={() => void submitPrompt(sendError.prompt)}
                  className="rounded-md border border-rose-300 bg-white px-2.5 py-1 font-medium text-rose-700 hover:bg-rose-100"
                >
                  Retry
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Input bar */}
        <form onSubmit={handleSubmit} className="border-t border-slate-200 bg-white p-3">
          <div className="flex gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about Hyundai models, variants, features, or comparisons..."
              maxLength={2000}
              disabled={sending}
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-50"
            >
              {sending ? 'Sending…' : 'Send'}
            </button>
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">
            AI answers are generated from your uploaded brochures and are not official Hyundai
            advice.
          </p>
        </form>
      </section>

      {/* Desktop Evidence & Retrieval panel */}
      {showEvidenceDesktop ? (
        <aside className="hidden w-80 shrink-0 border-l border-slate-200 lg:block">
          <EvidenceRetrievalPanel
            trace={selectedAssistant?.metadata?.trace ?? null}
            evidenceStatus={selectedAssistant?.metadata?.evidenceStatus ?? null}
          />
        </aside>
      ) : null}

      {/* Mobile Evidence drawer */}
      {showEvidenceMobile ? (
        <div className="fixed inset-0 z-40 flex justify-end lg:hidden">
          <button
            type="button"
            className="flex-1 bg-slate-950/40"
            aria-label="Close evidence panel"
            onClick={() => setShowEvidenceMobile(false)}
          />
          <aside className="h-full w-80 max-w-full border-l border-slate-200 bg-white shadow-xl">
            <EvidenceRetrievalPanel
              trace={selectedAssistant?.metadata?.trace ?? null}
              evidenceStatus={selectedAssistant?.metadata?.evidenceStatus ?? null}
              onCloseMobile={() => setShowEvidenceMobile(false)}
            />
          </aside>
        </div>
      ) : null}

      <CitationPreviewModal citation={previewCitation} onClose={() => setPreviewCitation(null)} />

      {confirmDeleteConv ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
            <h2 className="text-base font-semibold text-slate-900">Delete conversation?</h2>
            <p className="mt-1 text-xs text-slate-600">
              Delete &ldquo;{confirmDeleteConv.title}&rdquo; and all its messages?
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteConv(null)}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-xs text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleDelete(confirmDeleteConv)}
                className="rounded-md bg-rose-600 px-3 py-1.5 text-xs font-medium text-white"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
