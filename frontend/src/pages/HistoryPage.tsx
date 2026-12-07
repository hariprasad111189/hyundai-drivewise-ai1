import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { PageHeader } from '@/components/ui/PageHeader';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import {
  deleteConversation,
  listConversations,
  renameConversation,
  type ConversationItem,
} from '@/services/chat-api';

export function HistoryPage() {
  useDocumentTitle('Conversation History');
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameTitle, setRenameTitle] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<ConversationItem | null>(null);

  const pageSize = 15;
  const historyQuery = useQuery({
    queryKey: ['conversations-history', page, searchTerm],
    queryFn: () => listConversations(page, pageSize, searchTerm),
  });

  const handleRename = async (id: string) => {
    const trimmed = renameTitle.trim();
    if (!trimmed) return;
    try {
      await renameConversation(id, trimmed);
      setRenamingId(null);
      await queryClient.invalidateQueries({ queryKey: ['conversations-history'] });
      await queryClient.invalidateQueries({ queryKey: ['conversations'] });
      toast.success('Conversation renamed');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Rename failed');
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    try {
      await deleteConversation(confirmDelete.id);
      setConfirmDelete(null);
      await queryClient.invalidateQueries({ queryKey: ['conversations-history'] });
      await queryClient.invalidateQueries({ queryKey: ['conversations'] });
      toast.success('Conversation deleted');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const items = historyQuery.data?.items ?? [];
  const total = historyQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        title="Conversation History"
        description="Search, open, rename, or delete your AI Consultant conversations."
        actions={
          <Link
            to="/chat"
            className="inline-flex min-h-10 items-center rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
          >
            + New conversation
          </Link>
        }
      />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setSearchTerm(searchInput.trim());
        }}
        className="flex gap-2"
      >
        <input
          type="search"
          aria-label="Search conversations by title"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Search conversations by title..."
          className="min-h-10 flex-1 rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground"
        />
        <button
          type="submit"
          className="min-h-10 rounded-lg border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted"
        >
          Search
        </button>
      </form>

      {historyQuery.isLoading ? (
        <LoadingSkeleton variant="table" count={4} label="Loading conversation history" />
      ) : null}

      {historyQuery.isError ? (
        <ErrorState
          title="Unable to load history"
          message={historyQuery.error instanceof Error ? historyQuery.error.message : 'Unable to load history'}
          onRetry={() => void historyQuery.refetch()}
        />
      ) : null}

      {!historyQuery.isLoading && !historyQuery.isError ? (
        items.length === 0 ? (
          <EmptyState
            title="No conversations found"
            description="Start a new AI Consultant session or adjust your search filter."
            actionLabel="Open AI Consultant"
            actionTo="/chat"
          />
        ) : (
          <div className="space-y-2">
            {items.map((conv) => (
              <div
                key={conv.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 text-xs shadow-xs"
              >
                <div className="min-w-0 flex-1">
                  {renamingId === conv.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleRename(conv.id);
                      }}
                      className="flex flex-wrap gap-2"
                    >
                      <input
                        value={renameTitle}
                        onChange={(e) => setRenameTitle(e.target.value)}
                        aria-label="Rename conversation title"
                        className="min-h-9 flex-1 rounded border border-input bg-background px-2.5 py-1 text-xs text-foreground"
                        autoFocus
                      />
                      <button
                        type="submit"
                        className="min-h-9 rounded bg-primary px-3 py-1 font-semibold text-primary-foreground"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingId(null)}
                        className="min-h-9 rounded border border-border px-3 py-1 text-muted-foreground hover:bg-muted"
                      >
                        Cancel
                      </button>
                    </form>
                  ) : (
                    <>
                      <Link
                        to={`/chat/${conv.id}`}
                        className="block truncate text-sm font-semibold text-foreground hover:text-primary"
                      >
                        {conv.title}
                      </Link>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {conv.message_count ?? 0} messages · Updated{' '}
                        {new Date(conv.updated_at).toLocaleString()}
                      </p>
                    </>
                  )}
                </div>

                <div className="flex shrink-0 gap-2">
                  <Link
                    to={`/chat/${conv.id}`}
                    className="inline-flex min-h-9 items-center rounded-md border border-sky-300 bg-accent px-3 py-1 font-semibold text-accent-foreground hover:opacity-90"
                  >
                    Open
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setRenamingId(conv.id);
                      setRenameTitle(conv.title);
                    }}
                    className="min-h-9 rounded-md border border-border bg-card px-3 py-1 font-medium text-foreground hover:bg-muted"
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(conv)}
                    className="min-h-9 rounded-md border border-rose-300 bg-card px-3 py-1 font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-500/40 dark:text-rose-300 dark:hover:bg-rose-950/40"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      ) : null}

      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          Page {page} of {totalPages} ({total} total)
        </span>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="min-h-9 rounded border border-border bg-card px-3 py-1 text-foreground disabled:opacity-40"
          >
            Previous
          </button>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="min-h-9 rounded border border-border bg-card px-3 py-1 text-foreground disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Delete conversation?"
        description={
          confirmDelete
            ? `Permanently delete "${confirmDelete.title}" and all its messages?`
            : ''
        }
        confirmLabel="Delete"
        onConfirm={() => void handleDelete()}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
