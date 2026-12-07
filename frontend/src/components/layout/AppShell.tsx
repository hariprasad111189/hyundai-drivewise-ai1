import { useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Menu, X, ChevronDown } from 'lucide-react';
import { useAuth } from '@/features/authentication/AuthProvider';
import { cn } from '@/lib/utils';

type NavItem = {
  label: string;
  to?: string;
  comingSoon?: boolean;
  adminOnly?: boolean;
};

const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', to: '/dashboard' },
  { label: 'AI Consultant', to: '/chat' },
  { label: 'Vehicle Explorer', to: '/vehicles' },
  { label: 'Compare', to: '/compare' },
  { label: 'Smart Car Finder', to: '/finder' },
  { label: 'Brochure Library', to: '/documents' },
  { label: 'My Garage', to: '/garage' },
  { label: 'RAG Analytics', to: '/analytics' },
  { label: 'Evidence Test Lab', to: '/test-lab' },
  { label: 'Conversation History', to: '/history' },
  { label: 'Profile', to: '/profile' },
  { label: 'Admin', to: '/admin', adminOnly: true },
];

function SidebarNav({
  onNavigate,
  isAdmin,
}: {
  onNavigate?: () => void;
  isAdmin: boolean;
}) {
  return (
    <nav className="flex flex-col gap-1 p-3">
      {NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin).map((item) => {
        if (item.comingSoon || !item.to) {
          return (
            <div
              key={item.label}
              className="flex items-center justify-between rounded-lg px-3 py-2 text-sm text-slate-400"
              aria-disabled
            >
              <span>{item.label}</span>
              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-slate-500 uppercase">
                Coming soon
              </span>
            </div>
          );
        }

        return (
          <NavLink
            key={item.label}
            to={item.to}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'rounded-lg px-3 py-2 text-sm font-medium transition',
                isActive
                  ? 'bg-sky-500/15 text-sky-200'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white',
              )
            }
          >
            {item.label}
          </NavLink>
        );
      })}
    </nav>
  );
}

export function AppShell({ children }: { children?: ReactNode }) {
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const isAdmin = profile?.role === 'admin';

  const handleLogout = async () => {
    setMenuOpen(false);
    await signOut();
    navigate('/login', { replace: true });
  };

  return (
    <div className="flex min-h-svh bg-slate-100 text-slate-900">
      <aside className="no-print hidden w-64 shrink-0 border-r border-slate-200 bg-slate-950 text-slate-100 lg:flex lg:flex-col">
        <div className="border-b border-slate-800 px-4 py-5">
          <Link to="/dashboard" className="text-sm font-semibold tracking-[0.18em] text-sky-300 uppercase">
            DriveWise
          </Link>
        </div>
        <div className="flex-1 overflow-y-auto">
          <SidebarNav isAdmin={isAdmin} />
        </div>
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-slate-950/50"
            aria-label="Close menu"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-50 flex h-full w-72 flex-col bg-slate-950 text-slate-100 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-4">
              <span className="text-sm font-semibold tracking-[0.18em] text-sky-300 uppercase">
                DriveWise
              </span>
              <button
                type="button"
                className="rounded p-1 text-slate-300 hover:bg-slate-800"
                onClick={() => setMobileOpen(false)}
                aria-label="Close sidebar"
              >
                <X className="size-5" />
              </button>
            </div>
            <SidebarNav isAdmin={isAdmin} onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
          <button
            type="button"
            className="rounded-md border border-slate-200 p-2 text-slate-700 lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="Open sidebar"
          >
            <Menu className="size-5" />
          </button>

          <p className="hidden text-sm font-medium text-slate-600 lg:block">
            Hyundai DriveWise AI
          </p>

          <div className="relative ml-auto">
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <span className="max-w-[10rem] truncate">
                {profile?.full_name || profile?.email || 'Account'}
              </span>
              <ChevronDown className="size-4 text-slate-400" />
            </button>
            {menuOpen ? (
              <div className="absolute right-0 z-20 mt-2 w-48 rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
                <Link
                  to="/profile"
                  className="block px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                  onClick={() => setMenuOpen(false)}
                >
                  Profile
                </Link>
                <button
                  type="button"
                  className="block w-full px-3 py-2 text-left text-sm text-rose-600 hover:bg-rose-50"
                  onClick={() => void handleLogout()}
                >
                  Log out
                </button>
              </div>
            ) : null}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 print:p-0">{children ?? <Outlet />}</main>
      </div>
    </div>
  );
}
