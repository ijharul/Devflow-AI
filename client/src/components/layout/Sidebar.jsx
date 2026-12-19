import { useEffect, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  MessageSquare,
  History,
  Network,
  PenTool,
  GitCompareArrows,
  SlidersHorizontal,
  Container,
  FileCode2,
  Bug,
  GraduationCap,
  FolderGit2,
  X,
} from 'lucide-react';
import apiClient from '../../api/apiClient';

const NAV_SECTIONS = [
  {
    label: 'Workspace',
    items: [
      { to: '/', icon: LayoutDashboard, label: 'Overview' },
      { to: '/chat', icon: MessageSquare, label: 'Assistant' },
      { to: '/history', icon: History, label: 'History' },
    ],
  },
  {
    label: 'Architecture',
    items: [
      { to: '/system-design', icon: Network, label: 'System Design' },
      { to: '/diagram-editor', icon: PenTool, label: 'Diagram Editor' },
      { to: '/compare', icon: GitCompareArrows, label: 'Compare Designs' },
      { to: '/whatif', icon: SlidersHorizontal, label: 'Impact Simulator' },
    ],
  },
  {
    label: 'Engineering',
    items: [
      { to: '/devops', icon: Container, label: 'DevOps Configs' },
      { to: '/code-analyzer', icon: FileCode2, label: 'Code Review' },
      { to: '/debug', icon: Bug, label: 'Error Debugger' },
      { to: '/interview', icon: GraduationCap, label: 'Interview Prep' },
    ],
  },
  {
    label: 'Repository',
    items: [
      { to: '/github', icon: FolderGit2, label: 'GitHub Repos' },
    ],
  },
];

const STATUS_LABELS = {
  online: 'API Online',
  loading: 'Checking…',
  offline: 'Offline',
};

function BrandMark() {
  return (
    <div
      aria-hidden="true"
      style={{
        width: 30,
        height: 30,
        borderRadius: 'var(--radius-sm)',
        background: 'var(--accent)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      <svg
        width="17"
        height="17"
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <rect x="3" y="3" width="7" height="7" rx="1.25" stroke="var(--accent-text)" strokeWidth="2" />
        <rect x="14" y="14" width="7" height="7" rx="1.25" stroke="var(--accent-text)" strokeWidth="2" />
        <path
          d="M10 6.5H15.5C16.6046 6.5 17.5 7.39543 17.5 8.5V14"
          stroke="var(--accent-text)"
          strokeWidth="2"
          strokeLinecap="square"
        />
        <path
          d="M6.5 10V15.5C6.5 16.6046 7.39543 17.5 8.5 17.5H14"
          stroke="var(--accent-text)"
          strokeWidth="2"
          strokeLinecap="square"
          strokeOpacity="0.6"
        />
      </svg>
    </div>
  );
}

export default function Sidebar({ isOpen, onClose }) {
  const [apiStatus, setApiStatus] = useState('loading');
  const sidebarRef = useRef(null);
  const closeBtnRef = useRef(null);
  const previousFocusRef = useRef(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    let mounted = true;

    async function checkHealth() {
      try {
        const res = await apiClient.get('/health', {
          cache: false,
          signal: controller.signal,
        });
        if (!mounted || controller.signal.aborted) return;
        const rawContentType =
          (typeof res?.headers?.get === 'function'
            ? res.headers.get('content-type')
            : undefined) ||
          res?.headers?.['content-type'] ||
          res?.headers?.['Content-Type'] ||
          '';
        const isJson = String(rawContentType).toLowerCase().includes('application/json');
        if (res?.status >= 200 && res?.status < 300 && isJson && res?.data?.success === true) {
          setApiStatus('online');
        } else {
          setApiStatus('offline');
        }
      } catch {
        if (!mounted || controller.signal.aborted) return;
        setApiStatus('offline');
      }
    }

    checkHealth();

    return () => {
      mounted = false;
      controller.abort();
    };
  }, []);

  useEffect(() => {
    const wasOpen = wasOpenRef.current;
    wasOpenRef.current = Boolean(isOpen);

    if (isOpen && !wasOpen) {
      previousFocusRef.current = typeof document !== 'undefined' ? document.activeElement : null;
      const focusTarget =
        closeBtnRef.current ||
        sidebarRef.current?.querySelector('button:not([disabled]), a[href]');
      focusTarget?.focus();
    } else if (!isOpen && wasOpen) {
      const prev = previousFocusRef.current;
      previousFocusRef.current = null;
      if (prev && typeof prev.focus === 'function' && prev.isConnected !== false) {
        prev.focus();
      }
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  return (
    <aside
      id="primary-sidebar"
      ref={sidebarRef}
      className={`sidebar${isOpen ? ' open' : ''}`}
      aria-label="Primary navigation"
    >
      <div
        className="sidebar-logo"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.625rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', minWidth: 0 }}>
          <BrandMark />
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '1rem',
                fontWeight: 700,
                color: 'var(--text-1)',
                lineHeight: 1.05,
                letterSpacing: '-0.02em',
              }}
            >
              DevFlow
            </div>
            <div
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '0.58rem',
                fontWeight: 500,
                color: 'var(--text-4)',
                letterSpacing: '0.07em',
                textTransform: 'uppercase',
                marginTop: 3,
                whiteSpace: 'nowrap',
              }}
            >
              Engineering Studio
            </div>
          </div>
        </div>

        {isOpen && (
          <button
            ref={closeBtnRef}
            type="button"
            className="icon-btn mobile-menu-toggle"
            aria-label="Close navigation"
            onClick={() => onClose?.()}
            style={{
              width: 30,
              height: 30,
              color: 'var(--text-2)',
              flexShrink: 0,
            }}
          >
            <X size={15} strokeWidth={1.9} aria-hidden="true" />
          </button>
        )}
      </div>

      <nav className="sidebar-nav" aria-label="Workspace routes">
        {NAV_SECTIONS.map(({ label, items }) => (
          <div key={label} style={{ marginBottom: '0.25rem' }}>
            <p className="nav-section-label">{label}</p>
            {items.map(({ to, icon: Icon, label: itemLabel }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                onClick={() => onClose?.()}
                className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
              >
                <Icon
                  size={15}
                  strokeWidth={1.8}
                  className="nav-icon"
                  aria-hidden="true"
                />
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {itemLabel}
                </span>
              </NavLink>
            ))}
          </div>
        ))}
      </nav>

      <div className="sidebar-footer">
        <div
          role="status"
          aria-live="polite"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.5rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
            <span className={`status-dot ${apiStatus}`} aria-hidden="true" />
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '0.6875rem',
                fontWeight: 500,
                color: apiStatus === 'offline' ? 'var(--red)' : 'var(--text-3)',
                letterSpacing: '0.01em',
                whiteSpace: 'nowrap',
              }}
            >
              {STATUS_LABELS[apiStatus]}
            </span>
          </div>
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '0.625rem',
              color: 'var(--text-4)',
              letterSpacing: '0.04em',
            }}
          >
            v1
          </span>
        </div>
      </div>
    </aside>
  );
}
