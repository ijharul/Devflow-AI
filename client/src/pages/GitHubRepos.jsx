import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  GitBranch,
  Plus,
  Star,
  Network,
  Container,
  MessageSquare,
  ArrowRight,
  Search,
  RefreshCw,
  Trash2,
  X,
  Check,
  ExternalLink,
  AlertCircle,
} from 'lucide-react';
import apiClient, { invalidateCache } from '../api/apiClient';
import { useToast } from '../context/ToastContext';
import { buildApiUrl } from '../utils/apiBase';
import PageHeader from '../components/common/PageHeader';
import ErrorMessage from '../components/common/ErrorMessage';
import LoadingSpinner from '../components/common/LoadingSpinner';

const OWNER_SEGMENT = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const REPO_SEGMENT = /^[A-Za-z0-9._-]{1,100}$/;
const GITHUB_AUTHORITY_RE = /^https?:\/\/(?:www\.)?github\.com(?:[/?#]|$)/i;

function normalizeGitHubRepoUrl(rawInput) {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) {
    return { valid: false, error: 'Enter a GitHub repository URL or owner/repo.' };
  }
  if (trimmed.includes('\\')) {
    return {
      valid: false,
      error: 'Enter a valid GitHub URL such as https://github.com/owner/repo.',
    };
  }

  let owner;
  let repo;

  if (/^https?:\/\//i.test(trimmed) || /^(?:www\.)?github\.com\//i.test(trimmed)) {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    // Reject explicit userinfo or ports (including :443 which URL normalizes away)
    if (!GITHUB_AUTHORITY_RE.test(withProtocol)) {
      return {
        valid: false,
        error: 'Only standard github.com URLs without credentials or ports are supported.',
      };
    }

    let parsed;
    try {
      parsed = new URL(withProtocol);
    } catch {
      return {
        valid: false,
        error: 'Enter a valid GitHub URL such as https://github.com/owner/repo.',
      };
    }

    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return {
        valid: false,
        error: 'Only github.com repository URLs are supported.',
      };
    }

    const hostname = parsed.hostname.toLowerCase();
    if (hostname !== 'github.com' && hostname !== 'www.github.com') {
      return {
        valid: false,
        error: 'Only github.com repository URLs are supported.',
      };
    }

    if (parsed.username || parsed.password || parsed.port) {
      return {
        valid: false,
        error: 'Only standard github.com URLs without credentials or ports are supported.',
      };
    }

    let pathname = parsed.pathname;
    if (pathname.endsWith('/')) pathname = pathname.slice(0, -1);
    const segments = pathname.replace(/^\//, '').split('/');
    if (segments.length < 2 || !segments[0] || !segments[1]) {
      return {
        valid: false,
        error: 'Include both owner and repository name (https://github.com/owner/repo).',
      };
    }
    if (segments.length > 2) {
      return {
        valid: false,
        error: 'Link directly to the repository root (https://github.com/owner/repo).',
      };
    }

    owner = segments[0];
    repo = segments[1].replace(/\.git$/i, '');
  } else {
    const clean = trimmed.replace(/^\/+|\/+$/g, '');
    const segments = clean.split('/');
    if (segments.length !== 2) {
      return {
        valid: false,
        error: 'Use https://github.com/owner/repo or owner/repo format.',
      };
    }
    owner = segments[0];
    repo = segments[1].replace(/\.git$/i, '');
  }

  if (
    !owner ||
    !repo ||
    owner === '.' ||
    owner === '..' ||
    repo === '.' ||
    repo === '..' ||
    !OWNER_SEGMENT.test(owner) ||
    !REPO_SEGMENT.test(repo)
  ) {
    return {
      valid: false,
      error: 'Repository owner or name contains invalid characters.',
    };
  }

  return {
    valid: true,
    owner,
    repo,
    fullName: `${owner}/${repo}`,
    url: `https://github.com/${owner}/${repo}`,
  };
}

function normalizeRepoUrlKey(url) {
  if (!url || typeof url !== 'string') return '';
  return url.trim().toLowerCase().replace(/\.git$/i, '').replace(/\/+$/, '');
}

function isAbortError(err) {
  return (
    err?.code === 'ERR_CANCELED' ||
    err?.name === 'AbortError' ||
    err?.name === 'CanceledError' ||
    err?.message === 'canceled'
  );
}

function isGitHubDisconnectedError(err) {
  const status = err?.status ?? err?.response?.status;
  const msg = String(err?.message || '').toLowerCase();
  if (msg.includes('not connected') || msg.includes('connect github') || msg.includes('no github')) {
    return true;
  }
  return status === 400 && msg.includes('github');
}

function isSafeHttpUrl(url) {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export default function GitHubRepos() {
  const navigate = useNavigate();
  const toast = useToast();

  const [repos, setRepos] = useState([]);
  const [fetching, setFetching] = useState(true);
  const [importedError, setImportedError] = useState('');
  const [importedSearch, setImportedSearch] = useState('');

  const [userRepos, setUserRepos] = useState([]);
  const [userReposStatus, setUserReposStatus] = useState('loading'); // loading | loaded | disconnected | error
  const [userRefreshing, setUserRefreshing] = useState(false);
  const [userReposError, setUserReposError] = useState('');
  const [userSearch, setUserSearch] = useState('');

  const [repoUrl, setRepoUrl] = useState('');
  const [urlError, setUrlError] = useState('');
  const [importError, setImportError] = useState('');
  const [importingKeys, setImportingKeys] = useState(() => new Set());

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const mountedRef = useRef(true);
  const importedAbortRef = useRef(null);
  const userAbortRef = useRef(null);
  const importInFlightRef = useRef(new Set());
  const deleteInFlightRef = useRef(false);
  const modalRef = useRef(null);
  const cancelDeleteBtnRef = useRef(null);

  const githubAuthUrl = useMemo(() => buildApiUrl('/github/auth'), []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      importedAbortRef.current?.abort();
      userAbortRef.current?.abort();
    };
  }, []);

  const fetchImported = useCallback(async ({ forceInvalidate = false, showSpinner = true } = {}) => {
    importedAbortRef.current?.abort();
    const controller = new AbortController();
    importedAbortRef.current = controller;

    if (forceInvalidate) {
      invalidateCache('/github/repos');
    }
    if (showSpinner) {
      setFetching(true);
    }
    setImportedError('');

    try {
      const { data } = await apiClient.get('/github/repos', {
        cache: false,
        signal: controller.signal,
      });
      if (!mountedRef.current || controller.signal.aborted) return;
      const list = Array.isArray(data?.data) ? data.data : [];
      setRepos(list);
    } catch (err) {
      if (isAbortError(err) || !mountedRef.current) return;
      setImportedError(err?.message || 'Failed to load imported repositories.');
    } finally {
      if (mountedRef.current && importedAbortRef.current === controller) {
        setFetching(false);
      }
    }
  }, []);

  const fetchGitHubUserRepos = useCallback(async ({ forceInvalidate = false, showSpinner = false } = {}) => {
    userAbortRef.current?.abort();
    const controller = new AbortController();
    userAbortRef.current = controller;

    if (forceInvalidate) {
      invalidateCache('/github/user-repos');
    }
    if (showSpinner) {
      setUserReposStatus('loading');
    }
    setUserRefreshing(true);
    setUserReposError('');

    try {
      const { data } = await apiClient.get('/github/user-repos', {
        cache: false,
        signal: controller.signal,
      });
      if (!mountedRef.current || controller.signal.aborted) return;
      if (data?.connected === false) {
        setUserRepos([]);
        setUserReposStatus('disconnected');
        return;
      }
      const list = Array.isArray(data?.data) ? data.data : [];
      setUserRepos(list);
      setUserReposStatus('loaded');
    } catch (err) {
      if (isAbortError(err) || controller.signal.aborted || !mountedRef.current) return;
      if (isGitHubDisconnectedError(err)) {
        setUserRepos([]);
        setUserReposStatus('disconnected');
        setUserReposError('');
      } else {
        setUserReposStatus('error');
        setUserReposError(err?.message || 'Could not reach GitHub API.');
      }
    } finally {
      if (mountedRef.current && userAbortRef.current === controller) {
        setUserRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    const importedController = new AbortController();
    const userController = new AbortController();
    importedAbortRef.current = importedController;
    userAbortRef.current = userController;

    apiClient
      .get('/github/repos', { cache: false, signal: importedController.signal })
      .then(({ data }) => {
        if (!mountedRef.current || importedController.signal.aborted) return;
        setRepos(Array.isArray(data?.data) ? data.data : []);
      })
      .catch((err) => {
        if (isAbortError(err) || importedController.signal.aborted || !mountedRef.current) return;
        setImportedError(err?.message || 'Failed to load imported repositories.');
      })
      .finally(() => {
        if (mountedRef.current && importedAbortRef.current === importedController) {
          setFetching(false);
        }
      });

    apiClient
      .get('/github/user-repos', { cache: false, signal: userController.signal })
      .then(({ data }) => {
        if (!mountedRef.current || userController.signal.aborted) return;
        if (data?.connected === false) {
          setUserRepos([]);
          setUserReposStatus('disconnected');
          return;
        }
        setUserRepos(Array.isArray(data?.data) ? data.data : []);
        setUserReposStatus('loaded');
      })
      .catch((err) => {
        if (isAbortError(err) || userController.signal.aborted || !mountedRef.current) return;
        if (isGitHubDisconnectedError(err)) {
          setUserRepos([]);
          setUserReposStatus('disconnected');
          setUserReposError('');
        } else {
          setUserReposStatus('error');
          setUserReposError(err?.message || 'Could not reach GitHub API.');
        }
      })
      .finally(() => {
        if (mountedRef.current && userAbortRef.current === userController) {
          setUserRefreshing(false);
        }
      });

    return () => {
      importedController.abort();
      userController.abort();
    };
  }, []);

  // Delete modal focus trap, Escape handling, and focus restoration
  useEffect(() => {
    if (!deleteTarget) return undefined;
    const returnFocusEl =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    cancelDeleteBtnRef.current?.focus();

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (!deleteInFlightRef.current) {
          setDeleteTarget(null);
          setDeleteError('');
        }
        return;
      }

      if (e.key !== 'Tab' || !modalRef.current) return;
      const focusable = Array.from(
        modalRef.current.querySelectorAll(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      );
      if (focusable.length === 0) {
        e.preventDefault();
        modalRef.current.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (e.shiftKey) {
        if (active === first || !modalRef.current.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else if (active === last || !modalRef.current.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (mountedRef.current && returnFocusEl && returnFocusEl.isConnected) {
        returnFocusEl.focus();
      }
    };
  }, [deleteTarget]);

  const setKeyImporting = useCallback((key, active) => {
    setImportingKeys((prev) => {
      const next = new Set(prev);
      if (active) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);

  const handleImport = async (rawUrl, rowKey = 'manual') => {
    const validation = normalizeGitHubRepoUrl(rawUrl);
    if (!validation.valid) {
      if (rowKey === 'manual') {
        setUrlError(validation.error);
      } else {
        setImportError(validation.error);
        toast.error(validation.error);
      }
      return;
    }

    if (importInFlightRef.current.has(rowKey)) return;
    importInFlightRef.current.add(rowKey);

    if (rowKey === 'manual') {
      setUrlError('');
    }
    setImportError('');
    setKeyImporting(rowKey, true);

    try {
      const { data } = await apiClient.post('/github/repos/import', {
        repoUrl: validation.url,
      });
      invalidateCache('/github/repos');

      if (!mountedRef.current) return;
      const importedId = data?.data?.id || data?.data?._id;
      if (rowKey === 'manual') {
        setRepoUrl('');
      }
      toast.success(`Imported ${data?.data?.fullName || validation.fullName}`);

      if (importedId) {
        navigate(`/github/${encodeURIComponent(String(importedId))}`);
      } else {
        fetchImported({ forceInvalidate: true });
      }
    } catch (err) {
      if (isAbortError(err) || !mountedRef.current) return;
      const message = err?.message || 'Failed to import repository.';
      setImportError(message);
      toast.error(message);
    } finally {
      importInFlightRef.current.delete(rowKey);
      if (mountedRef.current) {
        setKeyImporting(rowKey, false);
      }
    }
  };

  const openDeleteModal = useCallback((repo) => {
    setDeleteError('');
    setDeleteTarget(repo);
  }, []);

  const closeDeleteModal = useCallback(() => {
    if (deleteInFlightRef.current) return;
    setDeleteTarget(null);
    setDeleteError('');
  }, []);

  const confirmDelete = async () => {
    const targetId = deleteTarget?._id || deleteTarget?.id;
    if (!targetId || deleteInFlightRef.current) return;

    deleteInFlightRef.current = true;
    importedAbortRef.current?.abort();
    setDeleting(true);
    setDeleteError('');

    try {
      await apiClient.delete(`/github/repos/${encodeURIComponent(String(targetId))}`);
      invalidateCache('/github/repos');
      if (!mountedRef.current) return;
      setRepos((prev) => prev.filter((item) => (item._id || item.id) !== targetId));
      toast.success(`Removed ${deleteTarget.fullName || 'repository'}`);
      setDeleteTarget(null);
    } catch (err) {
      if (isAbortError(err) || !mountedRef.current) return;
      const message = err?.message || 'Failed to delete repository.';
      setDeleteError(message);
      toast.error(message);
    } finally {
      deleteInFlightRef.current = false;
      if (mountedRef.current) {
        setDeleting(false);
      }
    }
  };

  const importedLookup = useMemo(() => {
    const byFullName = new Map();
    const byUrl = new Map();

    repos.forEach((repo) => {
      const id = repo?._id || repo?.id;
      if (!id) return;
      if (typeof repo.fullName === 'string' && repo.fullName.trim()) {
        byFullName.set(repo.fullName.trim().toLowerCase(), id);
      }
      const urlKey = normalizeRepoUrlKey(repo.repoUrl);
      if (urlKey) {
        byUrl.set(urlKey, id);
      }
    });

    return { byFullName, byUrl };
  }, [repos]);

  const findImportedRepoId = useCallback(
    (gr) => {
      if (!gr) return null;
      if (typeof gr.full_name === 'string') {
        const match = importedLookup.byFullName.get(gr.full_name.trim().toLowerCase());
        if (match) return match;
      }
      if (gr.owner?.login && gr.name) {
        const match = importedLookup.byFullName.get(`${gr.owner.login}/${gr.name}`.toLowerCase());
        if (match) return match;
      }
      const urlKey = normalizeRepoUrlKey(gr.html_url);
      if (urlKey && importedLookup.byUrl.has(urlKey)) {
        return importedLookup.byUrl.get(urlKey);
      }
      return null;
    },
    [importedLookup]
  );

  const filteredImportedRepos = useMemo(() => {
    const q = importedSearch.trim().toLowerCase();
    if (!q) return repos;
    return repos.filter((repo) => {
      const haystack = [repo?.fullName, repo?.name, repo?.description, repo?.language]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [repos, importedSearch]);

  const filteredUserRepos = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return userRepos;
    return userRepos.filter((gr) => {
      const haystack = [gr?.full_name, gr?.name, gr?.description, gr?.language]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [userRepos, userSearch]);

  const manualImporting = importingKeys.has('manual');
  const isUserLoading = userReposStatus === 'loading' || userRefreshing;
  const isRefreshing = fetching || isUserLoading;
  const solidSpinnerStyle = {
    borderColor: 'color-mix(in srgb, currentColor 30%, transparent)',
    borderTopColor: 'currentColor',
  };

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto' }}>
      <PageHeader
        eyebrow="Source Integration"
        icon={GitBranch}
        iconTone="ink"
        title="GitHub Repositories"
        subtitle="Import any repository to generate architecture diagrams, DevOps configs, and deployment guidance."
        actions={
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => {
                fetchImported({ forceInvalidate: true });
                fetchGitHubUserRepos({ forceInvalidate: true, showSpinner: false });
              }}
              className="btn-secondary"
              disabled={isRefreshing}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
            >
              <RefreshCw
                size={13}
                aria-hidden="true"
                style={isRefreshing ? { animation: 'spin 0.7s linear infinite' } : undefined}
              />
              Refresh
            </button>
            {userReposStatus === 'loaded' ? (
              <span
                className="badge badge-green"
                style={{ padding: '0.42rem 0.75rem', fontSize: '0.75rem' }}
              >
                <Check size={12} aria-hidden="true" />
                GitHub Connected
              </span>
            ) : userReposStatus !== 'loading' ? (
              <a
                href={githubAuthUrl}
                className="btn-secondary"
                title="Links or signs in to your account via GitHub OAuth"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  textDecoration: 'none',
                }}
              >
                <GitBranch size={13} aria-hidden="true" />
                Connect via GitHub
              </a>
            ) : null}
          </div>
        }
      />

      <div
        className="responsive-grid"
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) 340px',
          gap: '1.5rem',
          alignItems: 'start',
        }}
      >
        {/* Main Column */}
        <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Import Box */}
          <section
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: 12,
              padding: '1.25rem',
            }}
          >
            <label
              htmlFor="github-import-input"
              style={{
                display: 'block',
                fontSize: '0.7rem',
                fontWeight: 700,
                color: 'var(--text-3)',
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                marginBottom: '0.625rem',
              }}
            >
              Import Repository
            </label>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleImport(repoUrl, 'manual');
              }}
              noValidate
            >
              <div style={{ display: 'flex', gap: '0.625rem', flexWrap: 'wrap' }}>
                <div style={{ flex: '1 1 240px', minWidth: 0, position: 'relative' }}>
                  <GitBranch
                    size={14}
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      left: 12,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: 'var(--text-4)',
                      pointerEvents: 'none',
                    }}
                  />
                  <input
                    id="github-import-input"
                    type="text"
                    value={repoUrl}
                    onChange={(e) => {
                      setRepoUrl(e.target.value);
                      if (urlError) setUrlError('');
                      if (importError) setImportError('');
                    }}
                    className="input"
                    aria-invalid={Boolean(urlError)}
                    aria-describedby={urlError ? 'github-import-error' : 'github-import-hint'}
                    style={{
                      paddingLeft: '2.25rem',
                      paddingRight: repoUrl ? '2rem' : '0.875rem',
                      borderColor: urlError ? 'var(--red)' : undefined,
                      fontFamily: 'var(--font-mono)',
                      fontSize: '0.8125rem',
                    }}
                    placeholder="https://github.com/owner/repo or owner/repo"
                    autoComplete="off"
                    spellCheck={false}
                  />
                  {repoUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setRepoUrl('');
                        setUrlError('');
                      }}
                      aria-label="Clear repository URL"
                      style={{
                        position: 'absolute',
                        right: 8,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'none',
                        border: 'none',
                        color: 'var(--text-4)',
                        cursor: 'pointer',
                        display: 'flex',
                        padding: 4,
                      }}
                    >
                      <X size={13} aria-hidden="true" />
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={manualImporting || !repoUrl.trim()}
                  className="btn-primary"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                    padding: '0 1.25rem',
                    whiteSpace: 'nowrap',
                    minHeight: 40,
                  }}
                >
                  {manualImporting ? (
                    <>
                      <span
                        className="spinner spinner-sm"
                        style={solidSpinnerStyle}
                        aria-hidden="true"
                      />
                      Importing…
                    </>
                  ) : (
                    <>
                      <Plus size={14} aria-hidden="true" />
                      Import Repo
                    </>
                  )}
                </button>
              </div>

              {urlError ? (
                <p
                  id="github-import-error"
                  role="alert"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    color: 'var(--red)',
                    fontSize: '0.775rem',
                    marginTop: '0.5rem',
                  }}
                >
                  <AlertCircle size={13} aria-hidden="true" />
                  {urlError}
                </p>
              ) : (
                <p
                  id="github-import-hint"
                  style={{
                    fontSize: '0.725rem',
                    color: 'var(--text-4)',
                    marginTop: '0.5rem',
                  }}
                >
                  Supports public repositories, or sign in via GitHub to import private repos.
                </p>
              )}
            </form>

            {importError && (
              <div style={{ marginTop: '0.75rem' }}>
                <ErrorMessage message={importError} onDismiss={() => setImportError('')} />
              </div>
            )}
          </section>

          {/* Imported Repos List */}
          <section>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
                marginBottom: '0.75rem',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <h2
                  style={{
                    fontSize: '0.725rem',
                    fontWeight: 700,
                    color: 'var(--text-3)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.08em',
                  }}
                >
                  Imported Repositories
                </h2>
                {!fetching && (
                  <span
                    style={{
                      fontSize: '0.7rem',
                      fontFamily: 'var(--font-mono)',
                      color: 'var(--text-3)',
                      background: 'var(--bg-muted)',
                      border: '1px solid var(--border)',
                      borderRadius: 99,
                      padding: '1px 7px',
                    }}
                  >
                    {repos.length}
                  </span>
                )}
              </div>

              {repos.length > 0 && (
                <div style={{ position: 'relative', minWidth: 200, maxWidth: 280, flex: '1 1 200px' }}>
                  <Search
                    size={13}
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      left: 10,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: 'var(--text-4)',
                      pointerEvents: 'none',
                    }}
                  />
                  <input
                    type="search"
                    value={importedSearch}
                    onChange={(e) => setImportedSearch(e.target.value)}
                    aria-label="Filter imported repositories"
                    className="input"
                    placeholder="Filter imported…"
                    style={{
                      paddingLeft: '2rem',
                      paddingRight: importedSearch ? '2rem' : '0.75rem',
                      paddingTop: '0.4rem',
                      paddingBottom: '0.4rem',
                      fontSize: '0.8rem',
                    }}
                  />
                  {importedSearch && (
                    <button
                      type="button"
                      onClick={() => setImportedSearch('')}
                      aria-label="Clear imported filter"
                      style={{
                        position: 'absolute',
                        right: 6,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'none',
                        border: 'none',
                        color: 'var(--text-4)',
                        cursor: 'pointer',
                        display: 'flex',
                        padding: 3,
                      }}
                    >
                      <X size={12} aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}
            </div>

            {importedError && (
              <div style={{ marginBottom: '0.75rem' }}>
                <ErrorMessage
                  message={importedError}
                  onRetry={() => fetchImported({ forceInvalidate: true })}
                  onDismiss={() => setImportedError('')}
                />
              </div>
            )}

            {fetching ? (
              <div
                style={{
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border)',
                  borderRadius: 12,
                }}
              >
                <LoadingSpinner
                  message="Loading repositories…"
                  detail="Syncing your workspace records"
                />
              </div>
            ) : repos.length === 0 ? (
              <div
                style={{
                  textAlign: 'center',
                  padding: '3rem 1.5rem',
                  color: 'var(--text-3)',
                  background: 'var(--bg-surface)',
                  borderRadius: 12,
                  border: '1px dashed var(--border-hi)',
                }}
              >
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 10,
                    background: 'var(--bg-muted)',
                    border: '1px solid var(--border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    margin: '0 auto 0.875rem',
                    color: 'var(--text-3)',
                  }}
                >
                  <GitBranch size={20} aria-hidden="true" />
                </div>
                <p style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-1)' }}>
                  No repositories imported yet
                </p>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-3)', marginTop: '0.35rem' }}>
                  Paste a repository URL above or choose one from your connected GitHub account.
                </p>
              </div>
            ) : filteredImportedRepos.length === 0 ? (
              <div
                style={{
                  textAlign: 'center',
                  padding: '2rem 1.25rem',
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border)',
                  borderRadius: 12,
                  color: 'var(--text-3)',
                }}
              >
                <p style={{ fontSize: '0.85rem' }}>
                  No imported repositories match &ldquo;{importedSearch}&rdquo;.
                </p>
                <button
                  type="button"
                  onClick={() => setImportedSearch('')}
                  className="btn-secondary"
                  style={{ marginTop: '0.75rem' }}
                >
                  Clear filter
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {filteredImportedRepos.map((repo) => (
                  <RepoCard
                    key={repo._id || repo.id || repo.fullName}
                    repo={repo}
                    onDelete={() => openDeleteModal(repo)}
                  />
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Sidebar: Account GitHub Repos */}
        <aside
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: 12,
            padding: '1.125rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
            minWidth: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
            <h2
              style={{
                fontSize: '0.725rem',
                fontWeight: 700,
                color: 'var(--text-3)',
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
              }}
            >
              Your GitHub Account
            </h2>
            <button
              type="button"
              onClick={() => fetchGitHubUserRepos({ forceInvalidate: true, showSpinner: false })}
              disabled={isUserLoading}
              className="btn-ghost"
              style={{
                padding: '0.25rem 0.5rem',
                fontSize: '0.725rem',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem',
              }}
            >
              <RefreshCw
                size={12}
                aria-hidden="true"
                style={isUserLoading ? { animation: 'spin 0.7s linear infinite' } : undefined}
              />
              Refresh
            </button>
          </div>

          {userRepos.length > 0 && (userReposStatus === 'loaded' || userReposStatus === 'error') && (
            <div style={{ position: 'relative' }}>
              <Search
                size={13}
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  left: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-4)',
                  pointerEvents: 'none',
                }}
              />
              <input
                type="search"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                aria-label="Filter GitHub account repositories"
                className="input"
                placeholder="Search your repos…"
                style={{
                  paddingLeft: '2rem',
                  paddingRight: userSearch ? '2rem' : '0.75rem',
                  paddingTop: '0.45rem',
                  paddingBottom: '0.45rem',
                  fontSize: '0.8rem',
                }}
              />
              {userSearch && (
                <button
                  type="button"
                  onClick={() => setUserSearch('')}
                  aria-label="Clear GitHub account filter"
                  style={{
                    position: 'absolute',
                    right: 6,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    color: 'var(--text-4)',
                    cursor: 'pointer',
                    display: 'flex',
                    padding: 3,
                  }}
                >
                  <X size={12} aria-hidden="true" />
                </button>
              )}
            </div>
          )}

          {userReposStatus === 'error' && userReposError && (
            <ErrorMessage
              message={userReposError}
              onRetry={() => fetchGitHubUserRepos({ forceInvalidate: true, showSpinner: false })}
              onDismiss={userRepos.length > 0 ? () => setUserReposError('') : undefined}
            />
          )}

          <div style={{ maxHeight: 520, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {userReposStatus === 'loading' && userRepos.length === 0 ? (
              <div style={{ padding: '2rem 0.5rem', textAlign: 'center', color: 'var(--text-3)', fontSize: '0.8rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
                <span className="spinner spinner-sm" aria-hidden="true" />
                Loading from GitHub…
              </div>
            ) : userReposStatus === 'disconnected' ? (
              <div
                style={{
                  padding: '1.25rem 1rem',
                  background: 'var(--bg-muted)',
                  border: '1px solid var(--border)',
                  borderRadius: 10,
                  textAlign: 'center',
                }}
              >
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 9,
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    margin: '0 auto 0.625rem',
                    color: 'var(--text-2)',
                  }}
                >
                  <GitBranch size={16} aria-hidden="true" />
                </div>
                <p style={{ fontSize: '0.825rem', fontWeight: 600, color: 'var(--text-1)' }}>
                  Not connected to GitHub
                </p>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-3)', marginTop: '0.3rem', lineHeight: 1.5 }}>
                  Sign in via GitHub OAuth to link your account and browse your public or private repositories.
                </p>
                <a
                  href={githubAuthUrl}
                  className="btn-primary"
                  title="Links or signs in to your account via GitHub OAuth"
                  style={{
                    marginTop: '0.875rem',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    textDecoration: 'none',
                    fontSize: '0.8rem',
                    padding: '0.5rem 0.9rem',
                  }}
                >
                  <ExternalLink size={12} aria-hidden="true" />
                  Connect via GitHub
                </a>
              </div>
            ) : userReposStatus === 'error' && userRepos.length === 0 ? (
              userReposError ? null : (
                <div style={{ padding: '1.25rem 0.5rem', textAlign: 'center', color: 'var(--text-3)', fontSize: '0.78rem' }}>
                  <p>Could not load repositories from GitHub.</p>
                  <button
                    type="button"
                    onClick={() => fetchGitHubUserRepos({ forceInvalidate: true, showSpinner: false })}
                    className="btn-ghost"
                    style={{ marginTop: '0.35rem', fontSize: '0.75rem' }}
                  >
                    Retry
                  </button>
                </div>
              )
            ) : userRepos.length === 0 ? (
              <p style={{ padding: '1.5rem 0.5rem', textAlign: 'center', color: 'var(--text-3)', fontSize: '0.8rem' }}>
                No repositories found in your GitHub account.
              </p>
            ) : filteredUserRepos.length === 0 ? (
              <div style={{ padding: '1.25rem 0.5rem', textAlign: 'center', color: 'var(--text-3)', fontSize: '0.78rem' }}>
                <p>No matches for &ldquo;{userSearch}&rdquo;.</p>
                <button
                  type="button"
                  onClick={() => setUserSearch('')}
                  className="btn-ghost"
                  style={{ marginTop: '0.35rem', fontSize: '0.75rem' }}
                >
                  Clear filter
                </button>
              </div>
            ) : (
              filteredUserRepos.map((gr) => {
                const rowKey = `gh:${gr.id ?? gr.full_name ?? gr.name}`;
                const isRowImporting = importingKeys.has(rowKey);
                const existingId = findImportedRepoId(gr);

                return (
                  <div
                    key={rowKey}
                    style={{
                      padding: '0.7rem 0.75rem',
                      background: 'var(--bg-elevated)',
                      border: '1px solid var(--border)',
                      borderRadius: 10,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.625rem',
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem', minWidth: 0 }}>
                        <p
                          style={{
                            fontSize: '0.8rem',
                            fontWeight: 600,
                            color: 'var(--text-1)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                          title={gr.full_name || gr.name}
                        >
                          {gr.name || gr.full_name}
                        </p>
                        {gr.private && (
                          <span
                            style={{
                              fontSize: '0.6rem',
                              fontWeight: 600,
                              color: 'var(--text-3)',
                              background: 'var(--bg-muted)',
                              border: '1px solid var(--border)',
                              borderRadius: 4,
                              padding: '1px 5px',
                              flexShrink: 0,
                            }}
                          >
                            Private
                          </span>
                        )}
                      </div>
                      <p style={{ fontSize: '0.68rem', color: 'var(--text-3)', marginTop: 2 }}>
                        {gr.language || 'Repository'}
                      </p>
                    </div>

                    {existingId ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 3,
                            fontSize: '0.65rem',
                            fontWeight: 600,
                            color: 'var(--green)',
                            background: 'var(--green-soft)',
                            border: '1px solid var(--green-border)',
                            borderRadius: 99,
                            padding: '2px 7px',
                          }}
                        >
                          <Check size={10} aria-hidden="true" />
                          Imported
                        </span>
                        <Link
                          to={`/github/${encodeURIComponent(String(existingId))}`}
                          style={{
                            fontSize: '0.7rem',
                            fontWeight: 600,
                            color: 'var(--text-2)',
                            textDecoration: 'none',
                            padding: '3px 7px',
                            border: '1px solid var(--border)',
                            borderRadius: 6,
                            background: 'var(--bg-surface)',
                          }}
                        >
                          Open
                        </Link>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleImport(gr.html_url || gr.full_name, rowKey)}
                        disabled={isRowImporting}
                        className="btn-secondary"
                        aria-label={`Import ${gr.full_name || gr.name}`}
                        style={{
                          padding: '0.3rem 0.65rem',
                          fontSize: '0.7rem',
                          fontWeight: 600,
                          flexShrink: 0,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.3rem',
                        }}
                      >
                        {isRowImporting ? (
                          <>
                            <span
                              className="spinner spinner-sm"
                              style={solidSpinnerStyle}
                              aria-hidden="true"
                            />
                            Importing…
                          </>
                        ) : (
                          'Import'
                        )}
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </aside>
      </div>

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeDeleteModal();
          }}
        >
          <div
            ref={modalRef}
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-repo-title"
            aria-describedby="delete-repo-desc"
            tabIndex={-1}
            style={{ width: '100%', maxWidth: 440, padding: '1.5rem' }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 9,
                  background: 'var(--red-soft)',
                  border: '1px solid var(--red-border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--red)',
                  flexShrink: 0,
                }}
              >
                <AlertCircle size={18} aria-hidden="true" />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <h2
                  id="delete-repo-title"
                  style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-1)' }}
                >
                  Delete imported repository?
                </h2>
                <p
                  id="delete-repo-desc"
                  style={{ fontSize: '0.825rem', color: 'var(--text-3)', marginTop: '0.35rem', lineHeight: 1.55 }}
                >
                  This will remove{' '}
                  <strong style={{ color: 'var(--text-1)', fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}>
                    {deleteTarget.fullName || deleteTarget.name}
                  </strong>{' '}
                  and any generated system design or DevOps artifacts from your workspace. Your GitHub repository is untouched.
                </p>
              </div>
            </div>

            {deleteError && (
              <div style={{ marginTop: '1rem' }}>
                <ErrorMessage message={deleteError} onDismiss={() => setDeleteError('')} />
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.625rem', marginTop: '1.5rem' }}>
              <button
                ref={cancelDeleteBtnRef}
                type="button"
                onClick={closeDeleteModal}
                disabled={deleting}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={deleting}
                className="btn-danger"
                style={{
                  background: 'var(--red)',
                  borderColor: 'var(--red)',
                  color: 'var(--danger-text)',
                }}
              >
                {deleting ? (
                  <>
                    <span
                      className="spinner spinner-sm"
                      style={solidSpinnerStyle}
                      aria-hidden="true"
                    />
                    Deleting…
                  </>
                ) : (
                  <>
                    <Trash2 size={13} aria-hidden="true" />
                    Delete
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function RepoCard({ repo, onDelete }) {
  const id = repo?._id || repo?.id;
  const encodedId = encodeURIComponent(String(id ?? ''));
  const starCount = Number(repo?.stars) || 0;
  const hasDesign = Boolean(repo?.systemDesign);
  const hasDevOps = Boolean(repo?.devopsPipeline);
  const safeUrl = isSafeHttpUrl(repo?.repoUrl) ? repo.repoUrl : null;

  return (
    <article
      style={{
        background: 'var(--bg-surface)',
        border: '1px solid var(--border)',
        borderRadius: 12,
        overflow: 'hidden',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', paddingRight: '0.875rem' }}>
        <Link
          to={`/github/${encodedId}`}
          style={{
            flex: 1,
            minWidth: 0,
            textDecoration: 'none',
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.625rem 0.875rem',
            padding: '1rem 0.5rem 1rem 1.125rem',
          }}
        >
          <div
            style={{
              width: 36,
              height: 36,
              background: 'var(--bg-muted)',
              border: '1px solid var(--border)',
              borderRadius: 9,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              color: 'var(--text-2)',
            }}
          >
            <GitBranch size={16} aria-hidden="true" />
          </div>

          <div style={{ flex: '1 1 180px', minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', minWidth: 0 }}>
              <span
                style={{
                  fontSize: '0.9rem',
                  fontWeight: 600,
                  color: 'var(--text-1)',
                  fontFamily: 'var(--font-sans)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  minWidth: 0,
                  maxWidth: '100%',
                }}
              >
                {repo?.fullName || repo?.name}
              </span>
              {repo?.language && (
                <span
                  style={{
                    fontSize: '0.66rem',
                    fontFamily: 'var(--font-mono)',
                    background: 'var(--bg-muted)',
                    border: '1px solid var(--border)',
                    color: 'var(--text-2)',
                    padding: '1px 7px',
                    borderRadius: 99,
                    fontWeight: 600,
                  }}
                >
                  {repo.language}
                </span>
              )}
              {starCount > 0 && (
                <span
                  style={{
                    fontSize: '0.72rem',
                    color: 'var(--text-3)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                    fontFamily: 'var(--font-mono)',
                  }}
                >
                  <Star size={11} color="var(--yellow)" fill="var(--yellow)" aria-hidden="true" />
                  {starCount.toLocaleString()}
                </span>
              )}
            </div>
            {repo?.description && (
              <p
                style={{
                  fontSize: '0.78rem',
                  color: 'var(--text-3)',
                  marginTop: '0.2rem',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {repo.description}
              </p>
            )}
          </div>

          <div style={{ display: 'flex', gap: '0.4rem', flexShrink: 0, alignItems: 'center', flexWrap: 'wrap' }}>
            {hasDesign && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 3,
                  fontSize: '0.65rem',
                  fontWeight: 600,
                  background: 'var(--green-soft)',
                  border: '1px solid var(--green-border)',
                  color: 'var(--green)',
                  padding: '2px 8px',
                  borderRadius: 99,
                }}
              >
                <Check size={10} aria-hidden="true" />
                Design
              </span>
            )}
            {hasDevOps && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 3,
                  fontSize: '0.65rem',
                  fontWeight: 600,
                  background: 'var(--blue-soft)',
                  border: '1px solid var(--blue-border)',
                  color: 'var(--blue)',
                  padding: '2px 8px',
                  borderRadius: 99,
                }}
              >
                <Check size={10} aria-hidden="true" />
                DevOps
              </span>
            )}
            <ArrowRight size={14} color="var(--text-3)" aria-hidden="true" />
          </div>
        </Link>

        <button
          type="button"
          onClick={onDelete}
          aria-label={`Delete ${repo?.fullName || repo?.name || 'repository'}`}
          title="Delete imported repository"
          className="btn-ghost"
          style={{
            padding: '0.4rem',
            color: 'var(--text-4)',
            borderRadius: 8,
            flexShrink: 0,
          }}
        >
          <Trash2 size={14} aria-hidden="true" />
        </button>
      </div>

      {/* Quick-launch row */}
      <div
        style={{
          borderTop: '1px solid var(--border-sub)',
          background: 'var(--bg-elevated)',
          padding: '0.55rem 1.125rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          flexWrap: 'wrap',
        }}
      >
        {[
          { tab: 'design', icon: Network, label: 'System Design' },
          { tab: 'devops', icon: Container, label: 'DevOps' },
          { tab: 'chat', icon: MessageSquare, label: 'Deploy Chat' },
        ].map(({ tab, icon: Icon, label }) => (
          <Link
            key={tab}
            to={`/github/${encodedId}?tab=${tab}`}
            className="chip"
            style={{
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              fontSize: '0.72rem',
            }}
          >
            <Icon size={11} aria-hidden="true" />
            {label}
          </Link>
        ))}

        {safeUrl && (
          <a
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              marginLeft: 'auto',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3rem',
              fontSize: '0.7rem',
              color: 'var(--text-3)',
              textDecoration: 'none',
            }}
          >
            <ExternalLink size={11} aria-hidden="true" />
            GitHub
          </a>
        )}
      </div>
    </article>
  );
}
