import { useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Menu, X, Search, Sun, Moon, LogOut } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';

const ROUTE_META = {
  '/': { section: 'Workspace', label: 'Overview' },
  '/chat': { section: 'Workspace', label: 'Assistant' },
  '/history': { section: 'Workspace', label: 'History' },
  '/system-design': { section: 'Architecture', label: 'System Design' },
  '/diagram-editor': { section: 'Architecture', label: 'Diagram Editor' },
  '/compare': { section: 'Architecture', label: 'Compare Designs' },
  '/whatif': { section: 'Architecture', label: 'Impact Simulator' },
  '/devops': { section: 'Engineering', label: 'DevOps Configs' },
  '/code-analyzer': { section: 'Engineering', label: 'Code Review' },
  '/debug': { section: 'Engineering', label: 'Error Debugger' },
  '/interview': { section: 'Engineering', label: 'Interview Prep' },
  '/github': { section: 'Repository', label: 'GitHub Repos' },
};

function resolveBreadcrumb(pathname) {
  if (ROUTE_META[pathname]) {
    return ROUTE_META[pathname];
  }
  if (pathname.startsWith('/github/')) {
    return { section: 'GitHub', label: 'Repository' };
  }
  return ROUTE_META['/'];
}

function getUserInitials(user) {
  const name = typeof user?.name === 'string' ? user.name.trim() : '';
  if (name) {
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    }
    return parts[0].slice(0, 2).toUpperCase();
  }
  const email = typeof user?.email === 'string' ? user.email.trim() : '';
  if (email) {
    return email[0].toUpperCase();
  }
  return 'U';
}

function getDisplayName(user) {
  const name = typeof user?.name === 'string' ? user.name.trim() : '';
  if (name) {
    return name.split(/\s+/)[0];
  }
  const email = typeof user?.email === 'string' ? user.email.trim() : '';
  if (email) {
    const localPart = email.split('@')[0].trim();
    return localPart || email;
  }
  return 'Account';
}

export default function Navbar({ onToggleSidebar, onOpenPalette, sidebarOpen }) {
  const { user, logout } = useAuth();
  const { toggleTheme, isDark } = useTheme();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const breadcrumb = useMemo(() => resolveBreadcrumb(pathname), [pathname]);
  const initials = useMemo(() => getUserInitials(user), [user]);
  const displayName = useMemo(() => getDisplayName(user), [user]);
  const shortcutLabel = useMemo(() => {
    if (typeof navigator === 'undefined') return 'Ctrl K';
    const platform = navigator.platform || navigator.userAgent || '';
    return /Mac|iPhone|iPad|iPod/i.test(platform) ? '⌘K' : 'Ctrl K';
  }, []);

  const handleLogout = () => {
    logout?.();
    navigate('/login');
  };

  return (
    <header className="topbar">
      {/* Left: mobile menu toggle + route breadcrumb */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', minWidth: 0 }}>
        <button
          type="button"
          className="icon-btn mobile-menu-toggle"
          aria-controls="primary-sidebar"
          aria-label={sidebarOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={Boolean(sidebarOpen)}
          onClick={onToggleSidebar}
          style={{ color: 'var(--text-2)' }}
        >
          {sidebarOpen ? (
            <X size={16} strokeWidth={1.85} aria-hidden="true" />
          ) : (
            <Menu size={16} strokeWidth={1.85} aria-hidden="true" />
          )}
        </button>

        <nav
          aria-label="Breadcrumb"
          style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', minWidth: 0 }}
        >
          <span
            className="desktop-only"
            style={{
              fontSize: '0.78rem',
              fontWeight: 500,
              color: 'var(--text-4)',
              whiteSpace: 'nowrap',
            }}
          >
            {breadcrumb.section}
          </span>
          <span
            className="desktop-only"
            aria-hidden="true"
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '0.75rem',
              color: 'var(--text-4)',
              opacity: 0.75,
            }}
          >
            /
          </span>
          <span
            aria-current="page"
            style={{
              fontSize: '0.84rem',
              fontWeight: 600,
              color: 'var(--text-1)',
              letterSpacing: '-0.01em',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {breadcrumb.label}
          </span>
        </nav>
      </div>

      {/* Right: search trigger, theme toggle, user chip, sign out */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
        <button
          type="button"
          onClick={() => onOpenPalette?.()}
          aria-label={`Jump to page or command (${shortcutLabel})`}
          className="btn-secondary"
          style={{
            height: 32,
            padding: '0 0.55rem',
            gap: '0.45rem',
            fontSize: '0.78rem',
          }}
        >
          <Search size={13} strokeWidth={1.9} aria-hidden="true" />
          <span className="desktop-only">Jump to…</span>
          <kbd
            className="desktop-only"
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '0.625rem',
              fontWeight: 500,
              lineHeight: 1,
              padding: '3px 5px',
              borderRadius: 'var(--radius-xs)',
              background: 'var(--bg-muted)',
              border: '1px solid var(--border)',
              color: 'var(--text-3)',
              marginLeft: '0.15rem',
            }}
          >
            {shortcutLabel}
          </kbd>
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={toggleTheme}
          aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          style={{
            width: 32,
            height: 32,
            color: 'var(--text-2)',
          }}
        >
          {isDark ? (
            <Sun size={15} strokeWidth={1.85} aria-hidden="true" />
          ) : (
            <Moon size={15} strokeWidth={1.85} aria-hidden="true" />
          )}
        </button>

        <span
          className="desktop-only"
          aria-hidden="true"
          style={{
            width: 1,
            height: 18,
            background: 'var(--border)',
            margin: '0 0.15rem',
          }}
        />

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            padding: 3,
            borderRadius: 999,
            background: 'var(--bg-muted)',
            border: '1px solid var(--border)',
            maxWidth: 160,
          }}
          title={user?.email?.trim() || user?.name?.trim() || 'Signed in user'}
        >
          <span
            aria-hidden="true"
            style={{
              width: 24,
              height: 24,
              borderRadius: '50%',
              background: 'var(--ink)',
              color: 'var(--ink-text)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: 'var(--font-mono)',
              fontSize: '0.625rem',
              fontWeight: 600,
              letterSpacing: '0.02em',
              flexShrink: 0,
            }}
          >
            {initials}
          </span>
          <span
            className="desktop-only"
            style={{
              marginLeft: '0.45rem',
              paddingRight: 5,
              fontSize: '0.78rem',
              fontWeight: 500,
              color: 'var(--text-2)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {displayName}
          </span>
        </div>

        <button
          type="button"
          className="icon-btn"
          onClick={handleLogout}
          aria-label="Sign out"
          title="Sign out"
          style={{
            width: 32,
            height: 32,
            color: 'var(--text-3)',
          }}
        >
          <LogOut size={14} strokeWidth={1.85} aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}
