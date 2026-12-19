import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
  Search,
  Sun,
  Moon,
  LogOut,
  CornerDownLeft,
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';

const ROUTE_ITEMS = [
  {
    id: 'route-overview',
    group: 'Workspace',
    label: 'Overview',
    path: '/',
    icon: LayoutDashboard,
    keywords: 'home dashboard workspace summary',
  },
  {
    id: 'route-assistant',
    group: 'Workspace',
    label: 'Assistant',
    path: '/chat',
    icon: MessageSquare,
    keywords: 'chat messages conversation qa ask',
  },
  {
    id: 'route-history',
    group: 'Workspace',
    label: 'History',
    path: '/history',
    icon: History,
    keywords: 'saved logs past runs archive',
  },
  {
    id: 'route-system-design',
    group: 'Architecture',
    label: 'System Design',
    path: '/system-design',
    icon: Network,
    keywords: 'blueprint distributed scale architecture diagram',
  },
  {
    id: 'route-diagram-editor',
    group: 'Architecture',
    label: 'Diagram Editor',
    path: '/diagram-editor',
    icon: PenTool,
    keywords: 'mermaid flowchart sequence canvas svg edit',
  },
  {
    id: 'route-compare',
    group: 'Architecture',
    label: 'Compare Designs',
    path: '/compare',
    icon: GitCompareArrows,
    keywords: 'diff tradeoff alternatives evaluate',
  },
  {
    id: 'route-whatif',
    group: 'Architecture',
    label: 'Impact Simulator',
    path: '/whatif',
    icon: SlidersHorizontal,
    keywords: 'what if scenario load bottleneck failure',
  },
  {
    id: 'route-devops',
    group: 'Engineering',
    label: 'DevOps Configs',
    path: '/devops',
    icon: Container,
    keywords: 'docker kubernetes k8s ci cd pipeline helm yaml',
  },
  {
    id: 'route-code-review',
    group: 'Engineering',
    label: 'Code Review',
    path: '/code-analyzer',
    icon: FileCode2,
    keywords: 'analyze audit refactor lint static review',
  },
  {
    id: 'route-debug',
    group: 'Engineering',
    label: 'Error Debugger',
    path: '/debug',
    icon: Bug,
    keywords: 'stack trace exception crash fix troubleshoot',
  },
  {
    id: 'route-interview',
    group: 'Engineering',
    label: 'Interview Prep',
    path: '/interview',
    icon: GraduationCap,
    keywords: 'practice questions system design prep quiz',
  },
  {
    id: 'route-github',
    group: 'Repository',
    label: 'GitHub Repos',
    path: '/github',
    icon: FolderGit2,
    keywords: 'git repository codebase import sync',
  },
];

const GROUP_ORDER = ['Workspace', 'Architecture', 'Engineering', 'Repository', 'Actions'];
const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function CommandPaletteDialog({ onClose }) {
  const navigate = useNavigate();
  const { toggleTheme, isDark } = useTheme();
  const { logout } = useAuth();

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const panelRef = useRef(null);
  const inputRef = useRef(null);
  const itemRefs = useRef([]);
  const previousFocusRef = useRef(null);

  const allItems = useMemo(() => {
    const routeActions = ROUTE_ITEMS.map((item) => ({
      ...item,
      hint: item.path,
      run: () => {
        navigate(item.path);
        onClose?.();
      },
    }));

    const quickActions = [
      {
        id: 'action-toggle-theme',
        group: 'Actions',
        label: 'Toggle Light/Dark Theme',
        path: '',
        hint: isDark ? 'Switch to light' : 'Switch to dark',
        icon: isDark ? Sun : Moon,
        keywords: 'theme dark light mode appearance color',
        run: () => {
          toggleTheme?.();
          onClose?.();
        },
      },
      {
        id: 'action-sign-out',
        group: 'Actions',
        label: 'Sign Out',
        path: '',
        hint: 'End session',
        icon: LogOut,
        keywords: 'logout exit account session signout',
        destructive: true,
        run: () => {
          logout?.();
          navigate('/login');
          onClose?.();
        },
      },
    ];

    return [...routeActions, ...quickActions];
  }, [isDark, logout, navigate, onClose, toggleTheme]);

  const filteredItems = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return allItems;
    return allItems.filter((item) => {
      const haystack = `${item.label} ${item.group} ${item.path} ${item.keywords}`.toLowerCase();
      return haystack.includes(needle);
    });
  }, [allItems, query]);

  const groupedSections = useMemo(() => {
    const map = new Map();
    filteredItems.forEach((item, flatIndex) => {
      if (!map.has(item.group)) map.set(item.group, []);
      map.get(item.group).push({ item, flatIndex });
    });
    return GROUP_ORDER.filter((group) => map.has(group)).map((group) => ({
      group,
      entries: map.get(group),
    }));
  }, [filteredItems]);

  const safeActiveIndex =
    filteredItems.length > 0 ? Math.min(activeIndex, filteredItems.length - 1) : -1;
  const activeItem = safeActiveIndex >= 0 ? filteredItems[safeActiveIndex] : null;

  useEffect(() => {
    previousFocusRef.current = typeof document !== 'undefined' ? document.activeElement : null;
    inputRef.current?.focus();
    return () => {
      const prev = previousFocusRef.current;
      if (prev && typeof prev.focus === 'function' && prev.isConnected !== false) {
        prev.focus();
      }
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose?.();
        return;
      }
      if (event.key === 'Tab') {
        const panel = panelRef.current;
        if (!panel) return;
        const focusables = Array.from(panel.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
          (el) => !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true'
        );
        if (focusables.length === 0) {
          event.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        if (!panel.contains(active)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        } else if (event.shiftKey && active === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && active === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (safeActiveIndex >= 0) {
      itemRefs.current[safeActiveIndex]?.scrollIntoView({ block: 'nearest' });
    }
  }, [safeActiveIndex]);

  const handleInputKeyDown = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (filteredItems.length === 0) return;
      setActiveIndex((prev) => (prev + 1) % filteredItems.length);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (filteredItems.length === 0) return;
      setActiveIndex((prev) => (prev - 1 + filteredItems.length) % filteredItems.length);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (activeItem) {
        activeItem.run();
      }
    }
  };

  return (
    <div
      className="cmd-palette-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose?.();
        }
      }}
    >
      <div
        ref={panelRef}
        className="cmd-palette"
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        style={{
          display: 'flex',
          flexDirection: 'column',
          maxHeight: '72dvh',
        }}
      >
        {/* Search header */}
        <div
          className="cmd-palette-header"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.625rem',
            padding: '0 0.95rem',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <Search
            size={16}
            strokeWidth={1.85}
            aria-hidden="true"
            style={{ color: 'var(--text-4)', flexShrink: 0 }}
          />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleInputKeyDown}
            placeholder="Jump to a page or run an action…"
            role="combobox"
            aria-expanded="true"
            aria-controls="cmd-palette-listbox"
            aria-activedescendant={activeItem ? `cmd-item-${activeItem.id}` : undefined}
            aria-autocomplete="list"
            aria-label="Search pages and commands"
            className="cmd-palette-input"
            style={{
              flex: 1,
              minWidth: 0,
              borderBottom: 'none',
              padding: '0.9rem 0',
            }}
          />
          <button
            type="button"
            className="cmd-palette-kbd"
            onClick={() => onClose?.()}
            aria-label="Close command palette"
            style={{ cursor: 'pointer', flexShrink: 0 }}
          >
            Esc
          </button>
        </div>

        {/* Results */}
        <div
          id="cmd-palette-listbox"
          role="listbox"
          aria-label="Commands and routes"
          className="cmd-palette-list"
          style={{ flex: 1, minHeight: 0, maxHeight: 'none' }}
        >
          {groupedSections.length === 0 ? (
            <div
              className="cmd-palette-empty"
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <Search size={20} strokeWidth={1.6} aria-hidden="true" style={{ color: 'var(--text-4)' }} />
              <p style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-2)' }}>
                No matching pages or actions
              </p>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-4)' }}>
                Try another keyword like &ldquo;diagram&rdquo;, &ldquo;docker&rdquo;, or &ldquo;theme&rdquo;.
              </p>
              {query && (
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => {
                    setQuery('');
                    setActiveIndex(0);
                    inputRef.current?.focus();
                  }}
                  style={{
                    marginTop: '0.25rem',
                    fontSize: '0.78rem',
                    color: 'var(--accent)',
                    padding: '0.3rem 0.65rem',
                  }}
                >
                  Clear search
                </button>
              )}
            </div>
          ) : (
            groupedSections.map(({ group, entries }, sectionIdx) => (
              <div
                key={group}
                style={{ marginTop: sectionIdx === 0 ? 0 : '0.35rem' }}
              >
                <div className="cmd-palette-group">
                  {group}
                </div>
                {entries.map(({ item, flatIndex }) => {
                  const Icon = item.icon;
                  const isActive = flatIndex === safeActiveIndex;
                  const itemStyle = item.destructive
                    ? isActive
                      ? {
                          justifyContent: 'space-between',
                          background: 'var(--red-soft)',
                          borderColor: 'var(--red-border)',
                          color: 'var(--red)',
                        }
                      : { justifyContent: 'space-between', color: 'var(--red)' }
                    : { justifyContent: 'space-between' };

                  return (
                    <button
                      key={item.id}
                      id={`cmd-item-${item.id}`}
                      ref={(el) => {
                        itemRefs.current[flatIndex] = el;
                      }}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      className={`cmd-palette-item${isActive ? ' active' : ''}`}
                      onMouseEnter={() => setActiveIndex(flatIndex)}
                      onClick={() => item.run()}
                      style={itemStyle}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', minWidth: 0 }}>
                        <Icon
                          size={15}
                          strokeWidth={1.8}
                          aria-hidden="true"
                          style={{
                            flexShrink: 0,
                            color: item.destructive
                              ? 'var(--red)'
                              : isActive
                                ? 'var(--accent)'
                                : 'var(--text-4)',
                          }}
                        />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {item.label}
                        </span>
                      </span>

                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexShrink: 0 }}>
                        <span
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: '0.68rem',
                            color: isActive ? 'var(--text-2)' : 'var(--text-4)',
                          }}
                        >
                          {item.hint}
                        </span>
                        {isActive && (
                          <CornerDownLeft
                            size={12}
                            strokeWidth={2}
                            aria-hidden="true"
                            style={{ color: item.destructive ? 'var(--red)' : 'var(--accent)' }}
                          />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* Footer keyboard hints */}
        <div
          className="cmd-palette-footer"
          style={{ fontFamily: 'var(--font-mono)' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flexWrap: 'wrap' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
              <kbd className="cmd-palette-kbd">↑↓</kbd>
              Navigate
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
              <kbd className="cmd-palette-kbd">↵</kbd>
              Open
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
              <kbd className="cmd-palette-kbd">Esc</kbd>
              Close
            </span>
          </div>
          <span style={{ whiteSpace: 'nowrap' }}>
            {filteredItems.length} {filteredItems.length === 1 ? 'result' : 'results'}
          </span>
        </div>
      </div>
    </div>
  );
}

export default function CommandPalette({ open, onClose }) {
  if (!open) return null;
  return <CommandPaletteDialog onClose={onClose} />;
}
