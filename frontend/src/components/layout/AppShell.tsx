import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bookmark,
  CarFront,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  FileText,
  FlaskConical,
  GitCompareArrows,
  History,
  LayoutDashboard,
  Menu,
  MessageSquareText,
  Moon,
  Shield,
  Sun,
  UserCircle,
  X,
  type LucideIcon,
} from 'lucide-react';
import { PageTransition } from '@/components/motion';
import { BrandMark } from '@/components/ui/BrandMark';
import { useAuth } from '@/features/authentication/AuthProvider';
import { useTheme } from '@/features/theme/ThemeProvider';
import { cn } from '@/lib/utils';

type NavItem = {
  label: string;
  to: string;
  icon: LucideIcon;
  adminOnly?: boolean;
};

type NavGroup = {
  title: string;
  items: NavItem[];
};

const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Workspace',
    items: [
      { label: 'Dashboard', to: '/dashboard', icon: LayoutDashboard },
      { label: 'AI Consultant', to: '/chat', icon: MessageSquareText },
      { label: 'Smart Car Finder', to: '/finder', icon: Compass },
      { label: 'My Garage', to: '/garage', icon: Bookmark },
    ],
  },
  {
    title: 'Intelligence',
    items: [
      { label: 'Vehicle Explorer', to: '/vehicles', icon: CarFront },
      { label: 'Compare', to: '/compare', icon: GitCompareArrows },
      { label: 'RAG Analytics', to: '/analytics', icon: BarChart3 },
      { label: 'Evidence Test Lab', to: '/test-lab', icon: FlaskConical },
    ],
  },
  {
    title: 'Library',
    items: [
      { label: 'Brochure Library', to: '/documents', icon: FileText },
      { label: 'Conversation History', to: '/history', icon: History },
    ],
  },
  {
    title: 'Account',
    items: [
      { label: 'Profile', to: '/profile', icon: UserCircle },
      { label: 'Admin', to: '/admin', icon: Shield, adminOnly: true },
    ],
  },
];

const ROUTE_TITLES: { prefix: string; title: string }[] = [
  { prefix: '/dashboard', title: 'Dashboard' },
  { prefix: '/chat', title: 'AI Consultant' },
  { prefix: '/finder', title: 'Smart Car Finder' },
  { prefix: '/garage', title: 'My Garage' },
  { prefix: '/vehicles/', title: 'Vehicle Details' },
  { prefix: '/vehicles', title: 'Vehicle Explorer' },
  { prefix: '/compare', title: 'Comparison Studio' },
  { prefix: '/analytics', title: 'RAG Analytics' },
  { prefix: '/test-lab', title: 'Evidence Test Lab' },
  { prefix: '/documents/search-test', title: 'Search Test' },
  { prefix: '/documents', title: 'Brochure Library' },
  { prefix: '/history', title: 'Conversation History' },
  { prefix: '/profile', title: 'Profile' },
  { prefix: '/admin', title: 'Admin Console' },
];

function resolveRouteTitle(pathname: string): string {
  const match = ROUTE_TITLES.find((r) => pathname.startsWith(r.prefix));
  return match?.title ?? 'DriveWise Workspace';
}

function SidebarNav({
  onNavigate,
  isAdmin,
  collapsed = false,
}: {
  onNavigate?: () => void;
  isAdmin: boolean;
  collapsed?: boolean;
}) {
  return (
    <nav aria-label="Workspace navigation" className="flex flex-col gap-5 p-3">
      {NAV_GROUPS.map((group) => {
        const visibleItems = group.items.filter((item) => !item.adminOnly || isAdmin);
        if (visibleItems.length === 0) return null;
        return (
          <div key={group.title} className="space-y-1">
            {!collapsed ? (
              <p className="px-3 pb-1 text-[10px] font-semibold tracking-[0.14em] text-slate-400 uppercase">
                {group.title}
              </p>
            ) : null}
            {visibleItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={onNavigate}
                  title={collapsed ? item.label : undefined}
                  aria-label={collapsed ? item.label : undefined}
                  className={({ isActive }) =>
                    cn(
                      'flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-all duration-150',
                      collapsed ? 'justify-center px-2' : '',
                      isActive
                        ? 'bg-sky-500/15 text-sky-200 ring-1 ring-sky-400/35 shadow-[0_0_16px_-4px_rgba(56,189,248,0.5)]'
                        : 'text-slate-300 hover:bg-slate-800/80 hover:text-white',
                    )
                  }
                >
                  <Icon className="size-4 shrink-0" aria-hidden />
                  {!collapsed ? <span className="truncate">{item.label}</span> : null}
                </NavLink>
              );
            })}
          </div>
        );
      })}
    </nav>
  );
}

const SIDEBAR_STORAGE_KEY = 'drivewise-sidebar-collapsed';

export function AppShell({ children }: { children?: ReactNode }) {
  const { profile, signOut } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage?.getItem(SIDEBAR_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const isAdmin = profile?.role === 'admin';
  const currentTitle = resolveRouteTitle(location.pathname);

  useEffect(() => {
    try {
      window.localStorage?.setItem(SIDEBAR_STORAGE_KEY, String(collapsed));
    } catch {
      // Ignore storage errors.
    }
  }, [collapsed]);

  useEffect(() => {
    if (!mobileOpen && !menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileOpen(false);
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, menuOpen]);

  const handleLogout = async () => {
    setMenuOpen(false);
    await signOut();
    navigate('/login', { replace: true });
  };

  return (
    <div className="flex min-h-svh bg-background text-foreground">
      <a
        href="#app-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-primary-foreground"
      >
        Skip to content
      </a>

      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'no-print hidden shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-all duration-150 lg:flex',
          collapsed ? 'w-[4.5rem]' : 'w-64',
        )}
      >
        <div
          className={cn(
            'flex items-center border-b border-sidebar-border py-4',
            collapsed ? 'justify-center px-2' : 'justify-between px-4',
          )}
        >
          <Link
            to="/dashboard"
            className="flex items-center gap-2.5 overflow-hidden"
            title="DriveWise Dashboard"
          >
            <BrandMark className="size-8" />
            {!collapsed ? (
              <span className="font-heading text-sm font-bold tracking-[0.16em] text-sky-300 uppercase">
                DriveWise
              </span>
            ) : null}
          </Link>
          {!collapsed ? (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <ChevronLeft className="size-4" />
            </button>
          ) : null}
        </div>

        {collapsed ? (
          <div className="flex justify-center border-b border-sidebar-border py-2">
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
        ) : null}

        <div className="flex-1 overflow-y-auto">
          <SidebarNav isAdmin={isAdmin} collapsed={collapsed} />
        </div>

        {!collapsed ? (
          <div className="border-t border-sidebar-border px-4 py-3 text-[11px] leading-relaxed text-slate-400">
            Independent technical assessment project. Not affiliated with or endorsed by Hyundai
            Motor India.
          </div>
        ) : null}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen ? (
        <div className="no-print fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-slate-950/60 backdrop-blur-[1px]"
            aria-label="Close menu"
            onClick={() => setMobileOpen(false)}
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
            className="relative z-50 flex h-full w-72 flex-col bg-sidebar text-sidebar-foreground shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-sidebar-border px-4 py-4">
              <div className="flex items-center gap-2.5">
                <BrandMark className="size-7" />
                <span className="font-heading text-sm font-bold tracking-[0.16em] text-sky-300 uppercase">
                  DriveWise
                </span>
              </div>
              <button
                type="button"
                className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800"
                onClick={() => setMobileOpen(false)}
                aria-label="Close sidebar"
              >
                <X className="size-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              <SidebarNav isAdmin={isAdmin} onNavigate={() => setMobileOpen(false)} />
            </div>
            <div className="border-t border-sidebar-border px-4 py-3 text-[11px] leading-relaxed text-slate-400">
              Independent technical assessment project. Not affiliated with or endorsed by Hyundai
              Motor India.
            </div>
          </aside>
        </div>
      ) : null}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-border bg-card/90 px-4 py-2.5 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-border bg-background text-foreground lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Open sidebar"
            >
              <Menu className="size-5" />
            </button>

            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-foreground">{currentTitle}</p>
              <p className="hidden truncate text-[11px] text-muted-foreground sm:block">
                Hyundai DriveWise AI
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-border bg-background text-foreground transition-colors hover:bg-muted"
            >
              {theme === 'dark' ? (
                <Sun className="size-4" aria-hidden />
              ) : (
                <Moon className="size-4" aria-hidden />
              )}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((open) => !open)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-muted sm:text-sm"
              >
                <span className="max-w-[9rem] truncate sm:max-w-[12rem]">
                  {profile?.full_name || profile?.email || 'Account'}
                </span>
                <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
              </button>
              {menuOpen ? (
                <div
                  role="menu"
                  className="absolute right-0 z-20 mt-2 w-48 rounded-lg border border-border bg-popover py-1 text-popover-foreground shadow-lg"
                >
                  <Link
                    to="/profile"
                    role="menuitem"
                    className="block px-3 py-2 text-sm text-foreground hover:bg-muted"
                    onClick={() => setMenuOpen(false)}
                  >
                    Profile
                  </Link>
                  <button
                    type="button"
                    role="menuitem"
                    className="block w-full px-3 py-2 text-left text-sm text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                    onClick={() => void handleLogout()}
                  >
                    Log out
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <main id="app-main" className="min-w-0 flex-1 p-4 sm:p-6 print:p-0">
          <PageTransition routeKey={location.pathname}>
            {children ?? <Outlet />}
          </PageTransition>
        </main>

        <footer className="no-print border-t border-border bg-card/50 px-4 py-3 text-center text-[11px] text-muted-foreground sm:px-6 lg:hidden">
          Independent technical assessment project. Not affiliated with or endorsed by Hyundai Motor
          India.
        </footer>
      </div>
    </div>
  );
}
