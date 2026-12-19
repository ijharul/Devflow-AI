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

function CommandPaletteDialog({ onClose }) {
  const navigate = useNavigate();
  const { toggleTheme, isDark } = useTheme();
  const { logout } = useAuth();

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef(null);
  const itemRefs = useRef([]);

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
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose?.();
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
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose?.();
        }
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        background: 'rgba(20, 18, 16, 0.45)',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        padding: '12vh 1rem 1.5rem',
      }}
    >
      <div
        className="cmd-palette-panel"
        style={{
          width: '100%',
          maxWidth: 560,
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-hi)',
          borderRadius: 'var(--radius-lg)',
          boxShadow: 'var(--shadow-lg)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          maxHeight: '72vh',
        }}
      >
        {/* Search header */}
        <div
          className="cmd-palette-header"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.625rem',
            padding: '0.85rem 1rem',
            borderBottom: '1px solid var(--border)',
            background: 'var(--bg-surface)',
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
              border: 'none',
              outline: 'none',
              background: 'transparent',
              color: 'var(--text-1)',
              fontFamily: 'var(--font-sans)',
              fontSize: '0.92rem',
              lineHeight: 1.4,
            }}
          />
          <button
            type="button"
            onClick={() => onClose?.()}
            aria-label="Close command palette"
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '0.65rem',
              fontWeight: 500,
              color: 'var(--text-3)',
              background: 'var(--bg-muted)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-xs)',
              padding: '3px 6px',
              cursor: 'pointer',
              flexShrink: 0,
            }}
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
          style={{
            overflowY: 'auto',
            padding: '0.5rem',
            flex: 1,
          }}
        >
          {groupedSections.length === 0 ? (
            <div
              className="cmd-palette-empty"
              style={{
                padding: '2.25rem 1rem',
                textAlign: 'center',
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
                style={{ marginTop: sectionIdx === 0 ? 0 : '0.5rem' }}
              >
                <div
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.625rem',
                    fontWeight: 600,
                    textTransform: 'uppercase',
                    letterSpacing: '0.08em',
                    color: 'var(--text-4)',
                    padding: '0.35rem 0.625rem 0.25rem',
                  }}
                >
                  {group}
                </div>
                {entries.map(({ item, flatIndex }) => {
                  const Icon = item.icon;
                  const isActive = flatIndex === safeActiveIndex;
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
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.75rem',
                        padding: '0.55rem 0.625rem',
                        borderRadius: 'var(--radius-sm)',
                        border: isActive
                          ? '1px solid var(--accent-border)'
                          : '1px solid transparent',
                        background: isActive
                          ? item.destructive
                            ? 'var(--red-soft)'
                            : 'var(--accent-soft)'
                          : 'transparent',
                        color: item.destructive
                          ? 'var(--red)'
                          : isActive
                            ? 'var(--text-1)'
                            : 'var(--text-2)',
                        cursor: 'pointer',
                        textAlign: 'left',
                        fontFamily: 'var(--font-sans)',
                        fontSize: '0.84rem',
                        fontWeight: isActive ? 600 : 500,
                        transition: 'background 0.1s ease, border-color 0.1s ease',
                      }}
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
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            padding: '0.55rem 0.9rem',
            borderTop: '1px solid var(--border)',
            background: 'var(--bg-muted)',
            fontFamily: 'var(--font-mono)',
            fontSize: '0.65rem',
            color: 'var(--text-4)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flexWrap: 'wrap' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
              <kbd style={kbdStyle}>↑↓</kbd>
              Navigate
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
              <kbd style={kbdStyle}>↵</kbd>
              Open
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
              <kbd style={kbdStyle}>Esc</kbd>
              Close
            </span>
          </div>
          <span>
            {filteredItems.length} {filteredItems.length === 1 ? 'result' : 'results'}
          </span>
        </div>
      </div>
    </div>
  );
}

const kbdStyle = {
  fontFamily: 'var(--font-mono)',
  fontSize: '0.625rem',
  fontWeight: 500,
  lineHeight: 1.1,
  padding: '2px 5px',
  borderRadius: 'var(--radius-xs)',
  background: 'var(--bg-surface)',
  border: '1px solid var(--border)',
  color: 'var(--text-3)',
};

export default function CommandPalette({ open, onClose }) {
  if (!open) return null;
  return <CommandPaletteDialog onClose={onClose} />;
}
