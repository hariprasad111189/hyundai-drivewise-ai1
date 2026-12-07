import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { FadeIn } from '@/components/motion';
import { AuthLayout } from '@/features/authentication/AuthLayout';
import { PasswordField } from '@/features/authentication/PasswordField';
import { passwordSchema } from '@/features/authentication/password';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { supabase } from '@/services/supabase';

const registerSchema = z
  .object({
    full_name: z.string().trim().min(1, 'Full name is required').max(120),
    email: z.string().email('Enter a valid email'),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

type RegisterValues = z.infer<typeof registerSchema>;

export function RegisterPage() {
  useDocumentTitle('Create account');
  const navigate = useNavigate();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      full_name: '',
      email: '',
      password: '',
      confirmPassword: '',
    },
  });

  const password = watch('password');
  const confirmPassword = watch('confirmPassword');

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    const { data, error } = await supabase.auth.signUp({
      email: values.email,
      password: values.password,
      options: {
        data: { full_name: values.full_name },
        emailRedirectTo: `${window.location.origin}/login`,
      },
    });

    if (error) {
      setFormError(error.message);
      return;
    }

    if (data.session) {
      navigate('/dashboard', { replace: true });
      return;
    }

    navigate('/verify-email', { replace: true, state: { email: values.email } });
  });

  return (
    <AuthLayout title="Create account" subtitle="Register with email — powered by Supabase Auth.">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <label htmlFor="full_name" className="block text-xs font-medium text-foreground">
            Full name
          </label>
          <input
            id="full_name"
            type="text"
            autoComplete="name"
            className="min-h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground outline-none transition-colors focus:border-ring focus:ring-2 focus:ring-ring/30"
            {...register('full_name')}
          />
          {errors.full_name ? (
            <p className="text-xs text-rose-600 dark:text-rose-400">{errors.full_name.message}</p>
          ) : null}
        </div>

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

        <PasswordField
          id="password"
          label="Password"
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
          {isSubmitting ? 'Creating account…' : 'Create account'}
        </button>
      </form>

      <p className="mt-5 text-center text-sm text-muted-foreground">
        Already registered?{' '}
        <Link to="/login" className="text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
