import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { FadeIn } from '@/components/motion';
import { AuthLayout } from '@/features/authentication/AuthLayout';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { supabase } from '@/services/supabase';

const schema = z.object({
  email: z.string().email('Enter a valid email'),
});

type Values = z.infer<typeof schema>;

export function ForgotPasswordPage() {
  useDocumentTitle('Reset password');
  const [formError, setFormError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { email: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    const { error } = await supabase.auth.resetPasswordForEmail(values.email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });

    if (error) {
      setFormError(error.message);
      return;
    }

    setSent(true);
  });

  return (
    <AuthLayout
      title="Reset password"
      subtitle="We’ll email you a secure Supabase recovery link."
    >
      {sent ? (
        <FadeIn className="space-y-3 text-sm text-foreground">
          <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="size-4" aria-hidden />
            <span className="font-medium">Recovery link sent</span>
          </div>
          <p className="text-muted-foreground">Check your inbox for a password reset link.</p>
          <Link to="/login" className="inline-block text-primary hover:underline">
            Back to sign in
          </Link>
        </FadeIn>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <label htmlFor="email" className="block text-xs font-medium text-foreground">
              Email
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              className="min-h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground outline-none transition-colors focus:border-ring focus:ring-2 focus:ring-ring/30"
              {...register('email')}
            />
            {errors.email ? (
              <p className="text-xs text-rose-600 dark:text-rose-400">{errors.email.message}</p>
            ) : null}
          </div>

          {formError ? (
            <FadeIn y={4} duration={0.2}>
              <p
                role="alert"
                className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-700 dark:text-rose-300"
              >
                {formError}
              </p>
            </FadeIn>
          ) : null}

          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {isSubmitting ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            {isSubmitting ? 'Sending…' : 'Send reset link'}
          </button>
        </form>
      )}
    </AuthLayout>
  );
}
