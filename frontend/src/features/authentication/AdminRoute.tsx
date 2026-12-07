import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from './AuthProvider';

/** Guards admin-only routes using the database role from GET /api/auth/me. */
export function AdminRoute() {
  const { loading, session, profile } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-svh items-center justify-center bg-background text-sm text-muted-foreground">
        Checking permissions…
      </div>
    );
  }

  if (!session) {
    return <Navigate to="/login" replace />;
  }

  if (profile?.role !== 'admin') {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
}
