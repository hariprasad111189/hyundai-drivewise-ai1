import { Link, useLocation } from 'react-router-dom';
import { AuthLayout } from '@/features/authentication/AuthLayout';

export function VerifyEmailPage() {
  const location = useLocation();
  const email =
    typeof location.state === 'object' &&
    location.state &&
    'email' in location.state &&
    typeof (location.state as { email?: unknown }).email === 'string'
      ? (location.state as { email: string }).email
      : null;

  return (
    <AuthLayout
      title="Verify your email"
      subtitle="We sent a confirmation link via Supabase Auth."
    >
      <div className="space-y-4 text-sm text-foreground">
        <p>
          {email
            ? `Check ${email} and click the verification link to activate your account.`
            : 'Check your inbox and click the verification link to activate your account.'}
        </p>
        <p className="text-muted-foreground">
          After verifying, return here to sign in and continue to your dashboard.
        </p>
        <Link
          to="/login"
          className="inline-flex min-h-10 items-center rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
        >
          Go to sign in
        </Link>
      </div>
    </AuthLayout>
  );
}
