import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { AuthLayout } from '@/features/authentication/AuthLayout';
import { PasswordField } from '@/features/authentication/PasswordField';
import { passwordSchema } from '@/features/authentication/password';
import { supabase } from '@/services/supabase';

const schema = z
  .object({
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

type Values = z.infer<typeof schema>;

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { password: '', confirmPassword: '' },
  });

  const password = watch('password');
  const confirmPassword = watch('confirmPassword');

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN') {
        setReady(true);
      }
    });

    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) setReady(true);
    });

    return () => subscription.unsubscribe();
  }, []);

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    const { error } = await supabase.auth.updateUser({ password: values.password });
    if (error) {
      setFormError(error.message);
      return;
    }
    navigate('/login', { replace: true });
  });

  return (
    <AuthLayout
      title="Choose a new password"
      subtitle="Complete the recovery flow from your email link."
    >
      {!ready ? (
        <p className="text-sm text-slate-400">
          Open this page from the Supabase recovery link in your email. Waiting for session…
        </p>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <PasswordField
            id="password"
            label="New password"
            value={password}
            onChange={(value) => setValue('password', value, { shouldValidate: true })}
            error={errors.password?.message}
            autoComplete="new-password"
            showStrength
          />
          <PasswordField
            id="confirmPassword"
            label="Confirm password"
            value={confirmPassword}
            onChange={(value) => setValue('confirmPassword', value, { shouldValidate: true })}
            error={errors.confirmPassword?.message}
            autoComplete="new-password"
          />

          {formError ? (
            <p className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
              {formError}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-lg bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-60"
          >
            {isSubmitting ? 'Updating…' : 'Update password'}
          </button>
        </form>
      )}

      <p className="mt-5 text-center text-sm text-slate-400">
        <Link to="/login" className="text-sky-300 hover:text-sky-200">
          Back to sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
