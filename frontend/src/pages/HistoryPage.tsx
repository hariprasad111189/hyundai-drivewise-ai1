import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import {
  deleteConversation,
  listConversations,
  renameConversation,
  type ConversationItem,
} from '@/services/chat-api';

export function HistoryPage() {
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Conversation History
          </h1>
          <p className="text-sm text-slate-600">
            Search, open, rename, or delete your AI Consultant conversations.
          </p>
        </div>
        <Link
          to="/chat"
          className="rounded-lg bg-sky-600 px-3 py-2 text-xs font-medium text-white hover:bg-sky-500"
        >
          + New conversation
        </Link>
      </div>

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
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Search conversations by title..."
          className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        />
        <button
          type="submit"
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          Search
        </button>
      </form>

      {historyQuery.isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-16 animate-pulse rounded-xl bg-slate-200/70" />
          ))}
        </div>
      ) : null}

      {historyQuery.isError ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {historyQuery.error instanceof Error ? historyQuery.error.message : 'Unable to load history'}
        </div>
      ) : null}

      {!historyQuery.isLoading && !historyQuery.isError ? (
        items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
            No conversations found.
          </div>
        ) : (
          <div className="space-y-2">
            {items.map((conv) => (
              <div
                key={conv.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs shadow-xs"
              >
                <div className="min-w-0 flex-1">
                  {renamingId === conv.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleRename(conv.id);
                      }}
                      className="flex gap-2"
                    >
                      <input
                        value={renameTitle}
                        onChange={(e) => setRenameTitle(e.target.value)}
                        className="flex-1 rounded border border-slate-300 px-2 py-1 text-xs"
                        autoFocus
                      />
                      <button
                        type="submit"
                        className="rounded bg-sky-600 px-2.5 py-1 text-white"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingId(null)}
                        className="rounded border border-slate-300 px-2.5 py-1 text-slate-600"
                      >
                        Cancel
                      </button>
                    </form>
                  ) : (
                    <>
                      <Link
                        to={`/chat/${conv.id}`}
                        className="block truncate text-sm font-semibold text-slate-900 hover:text-sky-700"
                      >
                        {conv.title}
                      </Link>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {conv.message_count ?? 0} messages · Updated{' '}
                        {new Date(conv.updated_at).toLocaleString()}
                      </p>
                    </>
                  )}
                </div>

                <div className="flex shrink-0 gap-2">
                  <Link
                    to={`/chat/${conv.id}`}
                    className="rounded-md border border-sky-300 bg-sky-50 px-2.5 py-1 font-medium text-sky-800 hover:bg-sky-100"
                  >
                    Open
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setRenamingId(conv.id);
                      setRenameTitle(conv.title);
                    }}
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(conv)}
                    className="rounded-md border border-rose-200 bg-white px-2.5 py-1 font-medium text-rose-700 hover:bg-rose-50"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      ) : null}

      <div className="flex items-center justify-between text-xs text-slate-600">
        <span>
          Page {page} of {totalPages} ({total} total)
        </span>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded border border-slate-300 bg-white px-3 py-1 disabled:opacity-40"
          >
            Previous
          </button>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="rounded border border-slate-300 bg-white px-3 py-1 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>

      {confirmDelete ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl">
            <h2 className="text-sm font-semibold text-slate-900">Delete conversation?</h2>
            <p className="mt-1 text-xs text-slate-600">
              Permanently delete <strong>{confirmDelete.title}</strong> and its messages?
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="rounded border border-slate-300 px-3 py-1.5 text-xs text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleDelete()}
                className="rounded bg-rose-600 px-3 py-1.5 text-xs font-medium text-white"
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
