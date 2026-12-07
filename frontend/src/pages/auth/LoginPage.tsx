import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { z } from 'zod';
import { AuthLayout } from '@/features/authentication/AuthLayout';
import { PasswordField } from '@/features/authentication/PasswordField';
import { passwordSchema } from '@/features/authentication/password';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { supabase } from '@/services/supabase';

const loginSchema = z.object({
  email: z.string().email('Enter a valid email'),
  password: passwordSchema,
});

type LoginValues = z.infer<typeof loginSchema>;

export function LoginPage() {
  useDocumentTitle('Sign in');
  const navigate = useNavigate();
  const location = useLocation();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const password = watch('password');

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    const { error } = await supabase.auth.signInWithPassword({
      email: values.email,
      password: values.password,
    });

    if (error) {
      setFormError(error.message);
      return;
    }

    const redirectTo =
      typeof location.state === 'object' &&
      location.state &&
      'from' in location.state &&
      typeof (location.state as { from?: unknown }).from === 'string'
        ? (location.state as { from: string }).from
        : '/dashboard';

    navigate(redirectTo, { replace: true });
  });

  return (
    <AuthLayout title="Sign in" subtitle="Access your DriveWise workspace.">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <label htmlFor="email" className="block text-sm font-medium text-slate-200">
            Email
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/40"
            {...register('email')}
          />
          {errors.email ? (
            <p className="text-xs text-rose-400">{errors.email.message}</p>
          ) : null}
        </div>

        <PasswordField
          id="password"
          label="Password"
          value={password}
          onChange={(value) => setValue('password', value, { shouldValidate: true })}
          error={errors.password?.message}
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
          {isSubmitting ? 'Signing in…' : 'Sign in'}
        </button>
      </form>

      <div className="mt-5 space-y-2 text-center text-sm text-slate-400">
        <p>
          <Link to="/forgot-password" className="text-sky-300 hover:text-sky-200">
            Forgot password?
          </Link>
        </p>
        <p>
          New here?{' '}
          <Link to="/register" className="text-sky-300 hover:text-sky-200">
            Create an account
          </Link>
        </p>
      </div>
    </AuthLayout>
  );
}
