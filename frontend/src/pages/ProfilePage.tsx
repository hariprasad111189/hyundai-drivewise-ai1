import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { z } from 'zod';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionCard } from '@/components/ui/SectionCard';
import { useAuth } from '@/features/authentication/AuthProvider';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { deleteMyAccount, updateProfileName } from '@/services/auth-api';
import { supabase } from '@/services/supabase';

const schema = z.object({
  full_name: z.string().trim().min(1, 'Full name is required').max(120),
});

type Values = z.infer<typeof schema>;

export function ProfilePage() {
  useDocumentTitle('Profile');
  const { profile, refreshProfile, signOut } = useAuth();
  const navigate = useNavigate();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { full_name: profile?.full_name ?? '' },
  });

  useEffect(() => {
    reset({ full_name: profile?.full_name ?? '' });
  }, [profile, reset]);

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    setMessage(null);
    try {
      await updateProfileName(values.full_name);
      await refreshProfile();
      setMessage('Profile updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update profile');
    }
  });

  const handleLogout = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deleteConfirmText.trim() !== 'DELETE') {
      setDeleteError('Type DELETE in all caps to confirm.');
      return;
    }

    setDeleteError(null);
    setDeleting(true);
    try {
      await deleteMyAccount();
      await supabase.auth.signOut();
      toast.success('Your account and uploaded data have been permanently deleted.');
      navigate('/', { replace: true });
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Unable to delete account');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <PageHeader title="Profile" description="Manage your DriveWise account details." />

      <SectionCard>
        <dl className="space-y-3 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">Email</dt>
            <dd className="font-medium text-foreground">{profile?.email ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Role</dt>
            <dd className="font-medium text-foreground capitalize">{profile?.role ?? 'user'}</dd>
          </div>
        </dl>

        <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
          <div className="space-y-1.5">
            <label htmlFor="full_name" className="block text-sm font-medium text-foreground">
              Full name
            </label>
            <input
              id="full_name"
              type="text"
              className="min-h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
              {...register('full_name')}
            />
            {errors.full_name ? (
              <p className="text-xs text-rose-600 dark:text-rose-400">
                {errors.full_name.message}
              </p>
            ) : null}
          </div>

          {error ? <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p> : null}
          {message ? (
            <p className="text-sm text-emerald-600 dark:text-emerald-400">{message}</p>
          ) : null}

          <button
            type="submit"
            disabled={isSubmitting}
            className="min-h-10 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {isSubmitting ? 'Saving…' : 'Save changes'}
          </button>
        </form>
      </SectionCard>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="min-h-10 rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium text-foreground hover:bg-muted"
        >
          Log out
        </button>

        <button
          type="button"
          onClick={() => {
            setDeleteConfirmText('');
            setDeleteError(null);
            setDeleteDialogOpen(true);
          }}
          className="min-h-10 rounded-lg border border-rose-300 bg-rose-50 px-4 py-2 text-sm font-medium text-rose-800 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-200 dark:hover:bg-rose-900/40"
        >
          Delete my account
        </button>
      </div>

      {deleteDialogOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-xl">
            <h2 id="delete-account-title" className="text-lg font-semibold text-foreground">
              Delete account permanently
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              This will permanently remove your profile, uploaded PDFs, extracted chunks, chats,
              saved garage vehicles, and recommendations. This action cannot be undone.
            </p>
            <form onSubmit={(e) => void handleDeleteAccount(e)} className="mt-4 space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="delete-confirm-input"
                  className="block text-xs font-medium text-foreground"
                >
                  Type <span className="font-mono font-semibold">DELETE</span> to confirm
                </label>
                <input
                  id="delete-confirm-input"
                  type="text"
                  autoComplete="off"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder="DELETE"
                  className="min-h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
                />
              </div>

              {deleteError ? (
                <p className="text-xs text-rose-600 dark:text-rose-400">{deleteError}</p>
              ) : null}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setDeleteDialogOpen(false)}
                  className="min-h-10 rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-60"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={deleting || deleteConfirmText.trim() !== 'DELETE'}
                  className="min-h-10 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  {deleting ? 'Deleting…' : 'Confirm delete'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
