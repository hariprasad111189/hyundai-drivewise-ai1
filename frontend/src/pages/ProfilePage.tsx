import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionCard } from '@/components/ui/SectionCard';
import { useAuth } from '@/features/authentication/AuthProvider';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { updateProfileName } from '@/services/auth-api';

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

      <button
        type="button"
        onClick={() => void handleLogout()}
        className="min-h-10 rounded-lg border border-rose-300 bg-rose-50 px-4 py-2 text-sm font-medium text-rose-800 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-200 dark:hover:bg-rose-900/40"
      >
        Log out
      </button>
    </div>
  );
}
