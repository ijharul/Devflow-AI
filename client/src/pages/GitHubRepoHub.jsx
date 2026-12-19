import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useParams, Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Network,
  Container,
  MessageSquare,
  ArrowLeft,
  GitBranch,
  Send,
  RotateCcw,
  Star,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Layers,
} from 'lucide-react';
import apiClient, { invalidateCache } from '../api/apiClient';
import { useToast } from '../context/ToastContext';
import { toDisplayText, toStringList } from '../utils/displayText';
import PageHeader from '../components/common/PageHeader';
import CodeBlock from '../components/common/CodeBlock';
import CopyButton from '../components/common/CopyButton';
import SafeMarkdown from '../components/common/SafeMarkdown';
import MermaidDiagram from '../components/common/MermaidDiagram';
import ErrorMessage from '../components/common/ErrorMessage';
import LoadingSpinner from '../components/common/LoadingSpinner';
import MessageBubble from '../components/Chat/MessageBubble';

const TABS = [
  { key: 'design', label: 'System Design', icon: Network },
  { key: 'devops', label: 'DevOps', icon: Container },
  { key: 'chat', label: 'Deploy Assistant', icon: MessageSquare },
];

const VALID_TABS = new Set(['design', 'devops', 'chat']);

const SUGGESTIONS = [
  'How do I deploy this to AWS?',
  'Generate Kubernetes manifests',
  'Set up environment variables',
  'Configure Nginx reverse proxy',
  'Deploy to Railway or Render',
  'Set up monitoring and logging',
];

const MAX_CHAT_LENGTH = 2000;

function getTabFromSearch(search = '') {
  const params = new URLSearchParams(search);
  const queryTab = (params.get('tab') || '').toLowerCase();
  return VALID_TABS.has(queryTab) ? queryTab : 'design';
}

function toArray(value) {
  return Array.isArray(value) ? value : [];
}

function isAbortError(err) {
  return (
    err?.code === 'ERR_CANCELED' ||
    err?.name === 'AbortError' ||
    err?.name === 'CanceledError' ||
    err?.message === 'canceled'
  );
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

let msgSeq = 0;
function makeMsg(role, content, extra = {}) {
  msgSeq += 1;
  return { id: `gh-msg-${msgSeq}`, role, content, ...extra };
}

function buildGreeting(fullName) {
  return makeMsg(
    'assistant',
    `Hi — I am the Deploy Assistant for **${fullName || 'this repository'}**. I have context on this repository's directory structure, detected stack, and key configuration files.\n\nAsk me about containerization, CI/CD pipelines, environment variables, or cloud deployment.`,
    { isGreeting: true }
  );
}

const SectionLabel = ({ children }) => (
  <p
    style={{
      fontSize: '0.66rem',
      fontWeight: 700,
      color: 'var(--text-3)',
      textTransform: 'uppercase',
      letterSpacing: '0.09em',
      marginBottom: '0.75rem',
    }}
  >
    {children}
  </p>
);

const StackPill = ({ label, tone = 'neutral' }) => {
  const styles =
    tone === 'accent'
      ? {
          color: 'var(--accent)',
          background: 'var(--accent-soft)',
          border: '1px solid var(--accent-border)',
        }
      : tone === 'teal'
        ? {
            color: 'var(--teal)',
            background: 'var(--teal-soft)',
            border: '1px solid var(--teal-border)',
          }
        : {
            color: 'var(--text-2)',
            background: 'var(--bg-muted)',
            border: '1px solid var(--border)',
          };

  return (
    <span
      style={{
        fontSize: '0.72rem',
        fontFamily: 'var(--font-mono)',
        fontWeight: 600,
        padding: '2px 9px',
        borderRadius: 99,
        ...styles,
      }}
    >
      {label}
    </span>
  );
};

export default function GitHubRepoHub() {
  const { repoId } = useParams();
  return <GitHubRepoHubContent key={repoId} repoId={repoId} />;
}

function GitHubRepoHubContent({ repoId }) {
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();

  // Derive active tab directly from ?tab= query param
  const tab = useMemo(() => getTabFromSearch(location.search), [location.search]);
  const encodedRepoId = useMemo(() => encodeURIComponent(String(repoId ?? '')), [repoId]);

  const [repo, setRepo] = useState(null);
  const [fetching, setFetching] = useState(true);
  const [error, setError] = useState('');

  // Generation state
  const [sdLoading, setSdLoading] = useState(false);
  const [doLoading, setDoLoading] = useState(false);
  const [autoGenerating, setAutoGenerating] = useState(false);
  const [sdResult, setSdResult] = useState(null);
  const [doResult, setDoResult] = useState(null);
  const [sdError, setSdError] = useState('');
  const [doError, setDoError] = useState('');

  // Chat state
  const [messages, setMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState('');

  const bottomRef = useRef(null);
  const inputRef = useRef(null);
  const tabRefs = useRef({});

  // Request lifecycle refs
  const repoEpochRef = useRef(0);
  const chatSeqRef = useRef(0);
  const repoAbortRef = useRef(null);
  const genAbortRef = useRef(null);
  const sdAbortRef = useRef(null);
  const doAbortRef = useRef(null);
  const chatAbortRef = useRef(null);
  const autoGenInFlightRef = useRef(false);
  const sdInFlightRef = useRef(false);
  const doInFlightRef = useRef(false);
  const chatInFlightRef = useRef(false);

  const handleSelectTab = useCallback(
    (nextTab) => {
      if (!VALID_TABS.has(nextTab)) return;
      const params = new URLSearchParams(location.search);
      params.set('tab', nextTab);
      navigate(`/github/${encodedRepoId}?${params.toString()}`, { replace: true });
    },
    [encodedRepoId, location.search, navigate]
  );

  const handleTabKeyDown = useCallback(
    (e, idx) => {
      let nextIdx = null;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % TABS.length;
      else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + TABS.length) % TABS.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = TABS.length - 1;

      if (nextIdx !== null) {
        e.preventDefault();
        const nextKey = TABS[nextIdx].key;
        handleSelectTab(nextKey);
        tabRefs.current[nextKey]?.focus();
      }
    },
    [handleSelectTab]
  );

  const loadRepo = useCallback(async (targetRepoId) => {
    const epoch = repoEpochRef.current;
    repoAbortRef.current?.abort();
    const controller = new AbortController();
    repoAbortRef.current = controller;

    setFetching(true);
    setError('');

    try {
      const { data } = await apiClient.get(
        `/github/repos/${encodeURIComponent(String(targetRepoId ?? ''))}`,
        {
          cache: false,
          signal: controller.signal,
        }
      );
      if (repoEpochRef.current !== epoch || controller.signal.aborted) return;

      const r = data?.data || null;
      if (!r) {
        setError('Repository data could not be loaded.');
        return;
      }
      setRepo(r);
      setSdResult(r.systemDesign || null);
      setDoResult(r.devopsPipeline || null);
      setMessages([buildGreeting(r.fullName || r.name)]);
    } catch (err) {
      if (isAbortError(err) || controller.signal.aborted || repoEpochRef.current !== epoch) return;
      setError(err?.message || 'Failed to load repository.');
    } finally {
      if (repoEpochRef.current === epoch && repoAbortRef.current === controller) {
        setFetching(false);
      }
    }
  }, []);

  // Initial fetch on mount (key={repoId} guarantees full state reset on repo switch)
  useEffect(() => {
    const epoch = repoEpochRef.current;
    const controller = new AbortController();
    repoAbortRef.current = controller;

    apiClient
      .get(`/github/repos/${encodedRepoId}`, {
        cache: false,
        signal: controller.signal,
      })
      .then(({ data }) => {
        if (repoEpochRef.current !== epoch || controller.signal.aborted) return;
        const r = data?.data || null;
        if (!r) {
          setError('Repository data could not be loaded.');
          return;
        }
        setRepo(r);
        setSdResult(r.systemDesign || null);
        setDoResult(r.devopsPipeline || null);
        setMessages([buildGreeting(r.fullName || r.name)]);
      })
      .catch((err) => {
        if (isAbortError(err) || controller.signal.aborted || repoEpochRef.current !== epoch) return;
        setError(err?.message || 'Failed to load repository.');
      })
      .finally(() => {
        if (repoEpochRef.current === epoch && repoAbortRef.current === controller) {
          setFetching(false);
        }
      });

    return () => {
      repoEpochRef.current += 1;
      chatSeqRef.current += 1;
      autoGenInFlightRef.current = false;
      sdInFlightRef.current = false;
      doInFlightRef.current = false;
      chatInFlightRef.current = false;
      controller.abort();
      genAbortRef.current?.abort();
      sdAbortRef.current?.abort();
      doAbortRef.current?.abort();
      chatAbortRef.current?.abort();
    };
  }, [encodedRepoId]);

  // Explicit user-triggered auto-generate (never burns quota automatically on mount)
  const handleAutoGenerate = async () => {
    if (autoGenInFlightRef.current || sdInFlightRef.current || doInFlightRef.current) return;
    const epoch = repoEpochRef.current;

    genAbortRef.current?.abort();
    const controller = new AbortController();
    genAbortRef.current = controller;
    autoGenInFlightRef.current = true;
    sdInFlightRef.current = true;
    doInFlightRef.current = true;

    setAutoGenerating(true);
    setSdLoading(true);
    setDoLoading(true);
    setSdError('');
    setDoError('');

    try {
      const { data } = await apiClient.post(
        `/github/repos/${encodedRepoId}/auto-generate`,
        {},
        { cache: false, signal: controller.signal }
      );
      if (repoEpochRef.current !== epoch || controller.signal.aborted) return;

      const payload = data?.data || {};
      let updatedAny = false;

      if (payload.systemDesign) {
        setSdResult(payload.systemDesign);
        setRepo((prev) => (prev ? { ...prev, systemDesign: payload.systemDesign } : prev));
        updatedAny = true;
      }
      if (payload.devopsPipeline) {
        setDoResult(payload.devopsPipeline);
        setRepo((prev) => (prev ? { ...prev, devopsPipeline: payload.devopsPipeline } : prev));
        updatedAny = true;
      }

      if (payload.errors?.systemDesign) setSdError(payload.errors.systemDesign);
      if (payload.errors?.devopsPipeline) setDoError(payload.errors.devopsPipeline);

      if (updatedAny) {
        invalidateCache('/github/repos');
      }

      if (payload.systemDesign && payload.devopsPipeline) {
        toast.success('System design and DevOps configuration generated.');
      } else if (payload.systemDesign || payload.devopsPipeline) {
        toast.warning('Partial generation completed. Check the tab with an error to retry.');
      } else {
        toast.error('Generation failed. Please retry.');
      }
    } catch (err) {
      if (isAbortError(err) || controller.signal.aborted || repoEpochRef.current !== epoch) return;
      const msg = err?.message || 'Failed to generate repository analysis.';
      setSdError(msg);
      setDoError(msg);
      toast.error(msg);
    } finally {
      if (genAbortRef.current === controller) {
        autoGenInFlightRef.current = false;
        sdInFlightRef.current = false;
        doInFlightRef.current = false;
      }
      if (repoEpochRef.current === epoch && genAbortRef.current === controller) {
        setAutoGenerating(false);
        setSdLoading(false);
        setDoLoading(false);
      }
    }
  };

  // Individual regeneration — preserves previous results until new result arrives or fails
  const regenSD = async () => {
    if (sdInFlightRef.current || autoGenInFlightRef.current) return;
    const epoch = repoEpochRef.current;

    sdAbortRef.current?.abort();
    const controller = new AbortController();
    sdAbortRef.current = controller;
    sdInFlightRef.current = true;

    setSdLoading(true);
    setSdError('');

    try {
      const { data } = await apiClient.post(
        `/github/repos/${encodedRepoId}/system-design`,
        {},
        { cache: false, signal: controller.signal }
      );
      if (repoEpochRef.current !== epoch || controller.signal.aborted) return;

      const result = data?.data || null;
      if (result) {
        setSdResult(result);
        setRepo((prev) => (prev ? { ...prev, systemDesign: result } : prev));
        invalidateCache('/github/repos');
        toast.success('System design generated.');
      }
    } catch (err) {
      if (isAbortError(err) || controller.signal.aborted || repoEpochRef.current !== epoch) return;
      const msg = err?.message || 'Failed to generate system design.';
      setSdError(msg);
      toast.error(msg);
    } finally {
      if (sdAbortRef.current === controller) {
        sdInFlightRef.current = false;
      }
      if (repoEpochRef.current === epoch && sdAbortRef.current === controller) {
        setSdLoading(false);
      }
    }
  };

  const regenDO = async () => {
    if (doInFlightRef.current || autoGenInFlightRef.current) return;
    const epoch = repoEpochRef.current;

    doAbortRef.current?.abort();
    const controller = new AbortController();
    doAbortRef.current = controller;
    doInFlightRef.current = true;

    setDoLoading(true);
    setDoError('');

    try {
      const { data } = await apiClient.post(
        `/github/repos/${encodedRepoId}/devops`,
        {},
        { cache: false, signal: controller.signal }
      );
      if (repoEpochRef.current !== epoch || controller.signal.aborted) return;

      const result = data?.data || null;
      if (result) {
        setDoResult(result);
        setRepo((prev) => (prev ? { ...prev, devopsPipeline: result } : prev));
        invalidateCache('/github/repos');
        toast.success('DevOps configuration generated.');
      }
    } catch (err) {
      if (isAbortError(err) || controller.signal.aborted || repoEpochRef.current !== epoch) return;
      const msg = err?.message || 'Failed to generate DevOps configuration.';
      setDoError(msg);
      toast.error(msg);
    } finally {
      if (doAbortRef.current === controller) {
        doInFlightRef.current = false;
      }
      if (repoEpochRef.current === epoch && doAbortRef.current === controller) {
        setDoLoading(false);
      }
    }
  };

  // Scroll chat to bottom when messages change (honoring prefers-reduced-motion)
  useEffect(() => {
    if (tab === 'chat') {
      const prefersReduced =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      bottomRef.current?.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth' });
    }
  }, [messages, chatLoading, tab]);

  const sendMessage = async (textOverride, retryMessageId = null) => {
    const raw = textOverride !== undefined ? textOverride : chatInput;
    const msg = String(raw || '').trim();
    if (!msg || chatInFlightRef.current || !repo) return;

    if (msg.length > MAX_CHAT_LENGTH) {
      setChatError(`Message must be ${MAX_CHAT_LENGTH} characters or fewer.`);
      return;
    }

    const retryIdx = retryMessageId
      ? messages.findIndex((m) => m.id === retryMessageId)
      : -1;
    if (retryMessageId && (retryIdx === -1 || retryIdx !== messages.length - 1)) return;

    const epoch = repoEpochRef.current;
    const seq = ++chatSeqRef.current;

    chatAbortRef.current?.abort();
    const controller = new AbortController();
    chatAbortRef.current = controller;
    chatInFlightRef.current = true;

    // Exclude greeting and failed turns; truncate to backend limits (20 turns, 4000 chars each)
    const priorMessages = retryMessageId ? messages.slice(0, retryIdx) : messages;
    const historyPayload = priorMessages
      .filter((m) => !m.isGreeting && !m.failed && (m.role === 'user' || m.role === 'assistant'))
      .slice(-20)
      .map(({ role, content }) => ({
        role,
        content: String(content ?? '').slice(0, 4000),
      }));

    const activeMsg = retryMessageId
      ? { ...messages[retryIdx], failed: false, errorText: undefined }
      : makeMsg('user', msg);
    const activeMsgId = activeMsg.id;

    if (textOverride === undefined && !retryMessageId) {
      setChatInput('');
    }
    setChatError('');
    if (retryMessageId) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === retryMessageId ? { ...m, failed: false, errorText: undefined } : m
        )
      );
    } else {
      setMessages((prev) => [...prev, activeMsg]);
    }
    setChatLoading(true);

    try {
      const { data } = await apiClient.post(
        `/github/repos/${encodedRepoId}/deploy-chat`,
        {
          message: msg,
          history: historyPayload,
        },
        { signal: controller.signal }
      );
      if (
        repoEpochRef.current !== epoch ||
        chatSeqRef.current !== seq ||
        controller.signal.aborted
      ) {
        return;
      }
      const rawReply = data?.data?.reply;
      const reply =
        typeof rawReply === 'string' && rawReply.trim()
          ? rawReply
          : toDisplayText(rawReply) || 'No response received. Please retry.';
      setMessages((prev) => [...prev, makeMsg('assistant', reply)]);
    } catch (err) {
      if (
        isAbortError(err) ||
        controller.signal.aborted ||
        repoEpochRef.current !== epoch ||
        chatSeqRef.current !== seq
      ) {
        return;
      }
      const errText = err?.message || 'Failed to send message. Please retry.';
      setMessages((prev) =>
        prev.map((m) => (m.id === activeMsgId ? { ...m, failed: true, errorText: errText } : m))
      );
    } finally {
      if (chatAbortRef.current === controller) {
        chatInFlightRef.current = false;
      }
      if (repoEpochRef.current === epoch && chatSeqRef.current === seq) {
        setChatLoading(false);
        inputRef.current?.focus();
      }
    }
  };

  const handleClearChat = useCallback(() => {
    chatSeqRef.current += 1;
    chatInFlightRef.current = false;
    chatAbortRef.current?.abort();
    setChatLoading(false);
    setChatError('');
    setChatInput('');
    setMessages(repo ? [buildGreeting(repo.fullName || repo.name)] : []);
    inputRef.current?.focus();
  }, [repo]);

  // Derived safe fields for System Design
  const sdTitle = useMemo(() => toDisplayText(sdResult?.title).trim(), [sdResult]);
  const sdOverview = useMemo(() => toDisplayText(sdResult?.overview).trim(), [sdResult]);
  const sdDetectedStack = useMemo(() => toStringList(sdResult?.detectedStack), [sdResult]);
  const sdComponents = useMemo(
    () => toArray(sdResult?.components).filter((c) => c && typeof c === 'object'),
    [sdResult]
  );
  const sdTechStackEntries = useMemo(() => {
    const raw = sdResult?.techStack;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
    return Object.entries(raw).map(([layer, techs]) => [toDisplayText(layer) || layer, toStringList(techs)]);
  }, [sdResult]);
  const sdScalabilityNotes = useMemo(() => toStringList(sdResult?.scalabilityNotes), [sdResult]);
  const sdImprovements = useMemo(() => toStringList(sdResult?.improvements), [sdResult]);

  // Derived safe fields for DevOps
  const doDetectedStack = useMemo(() => toStringList(doResult?.detectedStack), [doResult]);
  const doSteps = useMemo(() => toStringList(doResult?.deploymentSteps), [doResult]);
  const doEnvVars = useMemo(() => toArray(doResult?.environmentVariables), [doResult]);
  const doOptions = useMemo(
    () => toArray(doResult?.deploymentOptions).filter((o) => o && typeof o === 'object'),
    [doResult]
  );

  const safeRepoUrl = isSafeHttpUrl(repo?.repoUrl) ? repo.repoUrl : null;
  const starCount = Number(repo?.stars) || 0;
  const sdDone = Boolean(sdResult);
  const doDone = Boolean(doResult);
  const keyFileCount =
    repo?.keyFiles && typeof repo.keyFiles === 'object' ? Object.keys(repo.keyFiles).length : 0;
  const dirCount = toArray(repo?.structure?.dirs).length;

  const hasAnyNonGreetingMessage = messages.some((m) => !m.isGreeting);

  if (fetching) {
    return (
      <div style={{ maxWidth: 1200, margin: '0 auto' }}>
        <LoadingSpinner message="Loading repository…" detail="Retrieving saved artifacts and context" />
      </div>
    );
  }

  if (error || !repo) {
    return (
      <div style={{ maxWidth: 640, margin: '3rem auto', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <ErrorMessage
          message={error || 'Repository not found.'}
          onRetry={() => loadRepo(repoId)}
        />
        <div>
          <Link
            to="/github"
            className="btn-secondary"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', textDecoration: 'none' }}
          >
            <ArrowLeft size={13} aria-hidden="true" />
            Back to GitHub Repositories
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        maxWidth: 1200,
        margin: '0 auto',
        ...(tab === 'chat'
          ? {
              display: 'flex',
              flexDirection: 'column',
              height: '100%',
              maxHeight: 'calc(100dvh - var(--topbar-height))',
              minHeight: 0,
            }
          : {}),
      }}
    >
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" style={{ marginBottom: '0.75rem', flexShrink: 0 }}>
        <ol
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.45rem',
            listStyle: 'none',
            padding: 0,
            margin: 0,
            fontSize: '0.78rem',
            color: 'var(--text-3)',
          }}
        >
          <li style={{ flexShrink: 0 }}>
            <Link
              to="/github"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                color: 'var(--text-3)',
                textDecoration: 'none',
              }}
            >
              <ArrowLeft size={12} aria-hidden="true" />
              GitHub Repositories
            </Link>
          </li>
          <li aria-hidden="true" style={{ color: 'var(--text-4)', flexShrink: 0 }}>
            /
          </li>
          <li
            aria-current="page"
            style={{
              color: 'var(--text-1)',
              fontWeight: 600,
              fontFamily: 'var(--font-mono)',
              fontSize: '0.75rem',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              minWidth: 0,
            }}
          >
            {repo.fullName || repo.name}
          </li>
        </ol>
      </nav>

      <div style={{ flexShrink: 0 }}>
        <PageHeader
        eyebrow="Repository Workspace"
        icon={GitBranch}
        iconTone="ink"
        title={repo.fullName || repo.name}
        subtitle={
          repo.description ||
          'Review architecture components, container pipelines, and deployment guidance.'
        }
        actions={
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            {repo.language && <StackPill label={repo.language} />}
            {starCount > 0 && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: '0.78rem',
                  fontFamily: 'var(--font-mono)',
                  color: 'var(--text-2)',
                  padding: '0.25rem 0.5rem',
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border)',
                  borderRadius: 8,
                }}
              >
                <Star size={12} color="var(--yellow)" fill="var(--yellow)" aria-hidden="true" />
                {starCount.toLocaleString()}
              </span>
            )}
            {safeRepoUrl && (
              <a
                href={safeRepoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  textDecoration: 'none',
                }}
              >
                <ExternalLink size={12} aria-hidden="true" />
                View on GitHub
              </a>
            )}
          </div>
        }
        />
      </div>

      {/* Ready-state card when neither artifact exists yet (no silent auto-burn!) */}
      {!sdDone && !doDone && !sdLoading && !doLoading && !autoGenerating && (
        <div
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--accent-border)',
            borderRadius: 12,
            padding: '1.125rem 1.25rem',
            marginBottom: '1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
            flexWrap: 'wrap',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', flex: '1 1 280px' }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 9,
                background: 'var(--accent-soft)',
                border: '1px solid var(--accent-border)',
                color: 'var(--accent)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Layers size={17} aria-hidden="true" />
            </div>
            <div>
              <p style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-1)' }}>
                Repository indexed — ready to analyze
              </p>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-3)', marginTop: '0.2rem', lineHeight: 1.5 }}>
                Nothing has been generated yet
                {dirCount > 0 || keyFileCount > 0
                  ? ` (${dirCount} top-level ${dirCount === 1 ? 'directory' : 'directories'}, ${keyFileCount} key ${keyFileCount === 1 ? 'file' : 'files'} captured)`
                  : ''}
                . Generate both blueprints together or run either tab individually.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleAutoGenerate}
            className="btn-primary"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.45rem',
              whiteSpace: 'nowrap',
            }}
          >
            <Layers size={14} aria-hidden="true" />
            Generate Design &amp; DevOps
          </button>
        </div>
      )}

      {/* Active generation status bar */}
      {(sdLoading || doLoading || autoGenerating) && (
        <div
          role="status"
          aria-live="polite"
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--accent-border)',
            borderRadius: 12,
            padding: '0.75rem 1.125rem',
            marginBottom: '1.25rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            flexWrap: 'wrap',
            flexShrink: 0,
          }}
        >
          <span className="spinner spinner-sm" aria-hidden="true" />
          <div style={{ flex: 1, minWidth: 200 }}>
            <p style={{ fontSize: '0.825rem', fontWeight: 600, color: 'var(--text-1)' }}>
              {autoGenerating
                ? 'Generating System Design & DevOps blueprints…'
                : sdLoading && doLoading
                  ? 'Updating System Design and DevOps…'
                  : sdLoading
                    ? 'Generating System Design… previous output stays visible.'
                    : 'Generating DevOps pipeline… previous output stays visible.'}
            </p>
            <div style={{ display: 'flex', gap: '1rem', marginTop: '0.2rem', flexWrap: 'wrap' }}>
              <span
                style={{
                  fontSize: '0.72rem',
                  color: 'var(--text-3)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                {sdLoading ? (
                  <span className="spinner spinner-sm" style={{ width: 10, height: 10 }} aria-hidden="true" />
                ) : sdDone ? (
                  <CheckCircle2 size={12} color="var(--green)" aria-hidden="true" />
                ) : (
                  <span
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: '50%',
                      background: 'var(--text-4)',
                      display: 'inline-block',
                    }}
                  />
                )}
                System Design
              </span>
              <span
                style={{
                  fontSize: '0.72rem',
                  color: 'var(--text-3)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                {doLoading ? (
                  <span className="spinner spinner-sm" style={{ width: 10, height: 10 }} aria-hidden="true" />
                ) : doDone ? (
                  <CheckCircle2 size={12} color="var(--green)" aria-hidden="true" />
                ) : (
                  <span
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: '50%',
                      background: 'var(--text-4)',
                      display: 'inline-block',
                    }}
                  />
                )}
                DevOps Pipeline
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Tab Bar */}
      <div
        role="tablist"
        aria-label="Repository analysis views"
        className="tabs"
        style={{ flexShrink: 0 }}
      >
        {TABS.map(({ key, label, icon: Icon }, idx) => {
          const isActive = tab === key;
          const done = key === 'design' ? sdDone : key === 'devops' ? doDone : false;
          const loading = key === 'design' ? sdLoading : key === 'devops' ? doLoading : false;

          return (
            <button
              key={key}
              id={`tab-${key}`}
              ref={(el) => {
                tabRefs.current[key] = el;
              }}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={`panel-${key}`}
              tabIndex={isActive ? 0 : -1}
              onClick={() => handleSelectTab(key)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              className={isActive ? 'tab active' : 'tab'}
            >
              {loading ? (
                <span className="spinner spinner-sm" style={{ width: 12, height: 12 }} aria-hidden="true" />
              ) : (
                <Icon size={14} aria-hidden="true" />
              )}
              {label}
              {done && !loading && (
                <span
                  aria-label="Generated"
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    background: 'var(--green)',
                    display: 'inline-block',
                  }}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* ── SYSTEM DESIGN PANEL ── */}
      {tab === 'design' && (
        <div
          id="panel-design"
          role="tabpanel"
          aria-labelledby="tab-design"
          style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}
        >
          {sdError && (
            <ErrorMessage
              message={sdError}
              onRetry={regenSD}
              onDismiss={() => setSdError('')}
            />
          )}

          {sdLoading && !sdResult && (
            <div
              style={{
                background: 'var(--bg-surface)',
                border: '1px solid var(--border)',
                borderRadius: 12,
              }}
            >
              <LoadingSpinner
                message="Analyzing repository architecture…"
                detail="Mapping modules, tech stack, scalability notes, and system diagram"
              />
            </div>
          )}

          {!sdLoading && !sdResult && (
            <div
              style={{
                background: 'var(--bg-surface)',
                border: '1px solid var(--border)',
                borderRadius: 12,
                padding: '3rem 1.5rem',
                textAlign: 'center',
              }}
            >
              <div
                style={{
                  width: 48,
                  height: 48,
                  background: 'var(--bg-muted)',
                  border: '1px solid var(--border)',
                  borderRadius: 12,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 1rem',
                  color: 'var(--text-2)',
                }}
              >
                <Network size={22} aria-hidden="true" />
              </div>
              <p style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-1)' }}>
                No system design generated yet
              </p>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-3)', margin: '0.4rem auto 1.25rem', maxWidth: 420, lineHeight: 1.55 }}>
                Analyze the captured file tree and key files to produce an architecture overview, component breakdown, scalability notes, and Mermaid diagram.
              </p>
              <div style={{ display: 'inline-flex', gap: '0.625rem', flexWrap: 'wrap', justifyContent: 'center' }}>
                <button
                  type="button"
                  onClick={regenSD}
                  disabled={sdLoading || autoGenerating}
                  className="btn-primary"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}
                >
                  <Network size={14} aria-hidden="true" />
                  Generate Architecture
                </button>
              </div>
            </div>
          )}

          {sdResult && (
            <>
              {/* Title & Overview — always render header + Regenerate even on partial JSON */}
              <section
                style={{
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border)',
                  borderRadius: 12,
                  padding: '1.25rem',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    gap: '1rem',
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ flex: '1 1 320px', minWidth: 0 }}>
                    <SectionLabel>Architecture Summary</SectionLabel>
                    {sdTitle && (
                      <h2
                        style={{
                          fontSize: '1.15rem',
                          fontWeight: 700,
                          color: 'var(--text-1)',
                          fontFamily: 'var(--font-display)',
                          marginBottom: '0.5rem',
                        }}
                      >
                        {sdTitle}
                      </h2>
                    )}
                    {sdOverview ? (
                      <p style={{ fontSize: '0.875rem', color: 'var(--text-2)', lineHeight: 1.7 }}>
                        {sdOverview}
                      </p>
                    ) : !sdTitle ? (
                      <p style={{ fontSize: '0.825rem', color: 'var(--text-3)', lineHeight: 1.6 }}>
                        Partial architecture output received. Regenerate to refresh the full blueprint.
                      </p>
                    ) : null}
                  </div>

                  <button
                    type="button"
                    onClick={regenSD}
                    disabled={sdLoading || autoGenerating}
                    className="btn-secondary"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      flexShrink: 0,
                    }}
                  >
                    {sdLoading ? (
                      <>
                        <span className="spinner spinner-sm" aria-hidden="true" />
                        Regenerating…
                      </>
                    ) : (
                      <>
                        <RefreshCw size={13} aria-hidden="true" />
                        Regenerate
                      </>
                    )}
                  </button>
                </div>

                {sdDetectedStack.length > 0 && (
                  <div style={{ marginTop: '1rem', paddingTop: '1rem', borderTop: '1px solid var(--border-sub)' }}>
                    <SectionLabel>Detected Stack</SectionLabel>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                      {sdDetectedStack.map((item, idx) => (
                        <StackPill key={`${item}-${idx}`} label={item} tone="accent" />
                      ))}
                    </div>
                  </div>
                )}
              </section>

              {/* Mermaid Diagram */}
              {typeof sdResult.mermaidDiagram === 'string' && sdResult.mermaidDiagram.trim() && (
                <section
                  style={{
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border)',
                    borderRadius: 12,
                    padding: '1.25rem',
                  }}
                >
                  <SectionLabel>Architecture Diagram</SectionLabel>
                  <MermaidDiagram
                    source={sdResult.mermaidDiagram}
                    title={sdTitle || `${repo.fullName || 'Repository'} Architecture`}
                    height={460}
                    showEditorLink
                  />
                </section>
              )}

              {/* Components */}
              {sdComponents.length > 0 && (
                <section
                  style={{
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border)',
                    borderRadius: 12,
                    padding: '1.25rem',
                  }}
                >
                  <SectionLabel>Architecture Components</SectionLabel>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
                      gap: '0.75rem',
                    }}
                  >
                    {sdComponents.map((comp, idx) => {
                      const compName = toDisplayText(comp.name).trim() || `Component ${idx + 1}`;
                      const compType = toDisplayText(comp.type).trim();
                      const compDesc = toDisplayText(comp.description).trim();
                      const compTech = toDisplayText(comp.technology).trim();
                      return (
                        <div
                          key={`${compName}-${idx}`}
                          style={{
                            background: 'var(--bg-elevated)',
                            border: '1px solid var(--border)',
                            borderRadius: 10,
                            padding: '0.9rem',
                          }}
                        >
                          <p style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-1)' }}>
                            {compName}
                          </p>
                          {compType && (
                            <p
                              style={{
                                fontSize: '0.62rem',
                                color: 'var(--accent)',
                                textTransform: 'uppercase',
                                letterSpacing: '0.06em',
                                fontWeight: 700,
                                marginTop: '0.2rem',
                                marginBottom: '0.45rem',
                              }}
                            >
                              {compType}
                            </p>
                          )}
                          {compDesc && (
                            <p style={{ fontSize: '0.775rem', color: 'var(--text-3)', lineHeight: 1.55 }}>
                              {compDesc}
                            </p>
                          )}
                          {compTech && (
                            <code
                              style={{
                                display: 'inline-block',
                                marginTop: '0.5rem',
                                fontSize: '0.7rem',
                                color: 'var(--text-2)',
                                background: 'var(--bg-muted)',
                                border: '1px solid var(--border)',
                                padding: '2px 7px',
                                borderRadius: 6,
                                fontFamily: 'var(--font-mono)',
                              }}
                            >
                              {compTech}
                            </code>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Tech Stack + Scalability Notes + Improvements */}
              {(sdTechStackEntries.length > 0 ||
                sdScalabilityNotes.length > 0 ||
                sdImprovements.length > 0) && (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                    gap: '1rem',
                  }}
                >
                  {sdTechStackEntries.length > 0 && (
                    <section
                      style={{
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--border)',
                        borderRadius: 12,
                        padding: '1.25rem',
                      }}
                    >
                      <SectionLabel>Tech Stack by Layer</SectionLabel>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                        {sdTechStackEntries.map(([layer, techs]) => (
                          <div key={layer}>
                            <p
                              style={{
                                fontSize: '0.64rem',
                                fontWeight: 700,
                                color: 'var(--text-4)',
                                textTransform: 'uppercase',
                                letterSpacing: '0.07em',
                                marginBottom: '0.35rem',
                              }}
                            >
                              {layer}
                            </p>
                            {techs.length > 0 ? (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.375rem' }}>
                                {techs.map((t, idx) => (
                                  <StackPill key={`${layer}-${t}-${idx}`} label={t} />
                                ))}
                              </div>
                            ) : (
                              <p style={{ fontSize: '0.75rem', color: 'var(--text-4)' }}>None specified</p>
                            )}
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {sdScalabilityNotes.length > 0 && (
                    <section
                      style={{
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--border)',
                        borderRadius: 12,
                        padding: '1.25rem',
                      }}
                    >
                      <SectionLabel>Scalability Notes</SectionLabel>
                      <ul
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.625rem',
                          margin: 0,
                          padding: 0,
                          listStyle: 'none',
                        }}
                      >
                        {sdScalabilityNotes.map((note, idx) => (
                          <li key={idx} style={{ display: 'flex', gap: '0.6rem', alignItems: 'flex-start' }}>
                            <span
                              aria-hidden="true"
                              style={{
                                width: 6,
                                height: 6,
                                borderRadius: '50%',
                                background: 'var(--teal)',
                                marginTop: 7,
                                flexShrink: 0,
                              }}
                            />
                            <span style={{ fontSize: '0.8rem', color: 'var(--text-2)', lineHeight: 1.55 }}>
                              {note}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {sdImprovements.length > 0 && (
                    <section
                      style={{
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--border)',
                        borderRadius: 12,
                        padding: '1.25rem',
                      }}
                    >
                      <SectionLabel>Improvement Suggestions</SectionLabel>
                      <ul
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.625rem',
                          margin: 0,
                          padding: 0,
                          listStyle: 'none',
                        }}
                      >
                        {sdImprovements.map((imp, idx) => (
                          <li key={idx} style={{ display: 'flex', gap: '0.6rem', alignItems: 'flex-start' }}>
                            <span
                              aria-hidden="true"
                              style={{
                                width: 6,
                                height: 6,
                                borderRadius: '50%',
                                background: 'var(--accent)',
                                marginTop: 7,
                                flexShrink: 0,
                              }}
                            />
                            <span style={{ fontSize: '0.8rem', color: 'var(--text-2)', lineHeight: 1.55 }}>
                              {imp}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                </div>
              )}

              {/* Detailed Explanation */}
              {typeof sdResult.detailedExplanation === 'string' &&
                sdResult.detailedExplanation.trim() && (
                  <section
                    style={{
                      background: 'var(--bg-surface)',
                      border: '1px solid var(--border)',
                      borderRadius: 12,
                      padding: '1.25rem',
                    }}
                  >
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
                      <p
                        style={{
                          fontSize: '0.66rem',
                          fontWeight: 700,
                          color: 'var(--text-3)',
                          textTransform: 'uppercase',
                          letterSpacing: '0.09em',
                        }}
                      >
                        Architecture Deep Dive
                      </p>
                      <CopyButton text={sdResult.detailedExplanation} label="Copy" size={13} />
                    </div>
                    <SafeMarkdown content={sdResult.detailedExplanation} />
                  </section>
                )}
            </>
          )}
        </div>
      )}

      {/* ── DEVOPS PANEL ── */}
      {tab === 'devops' && (
        <div
          id="panel-devops"
          role="tabpanel"
          aria-labelledby="tab-devops"
          style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}
        >
          {doError && (
            <ErrorMessage
              message={doError}
              onRetry={regenDO}
              onDismiss={() => setDoError('')}
            />
          )}

          {doLoading && !doResult && (
            <div
              style={{
                background: 'var(--bg-surface)',
                border: '1px solid var(--border)',
                borderRadius: 12,
              }}
            >
              <LoadingSpinner
                message="Generating DevOps pipeline…"
                detail="Building Dockerfile, docker-compose.yml, CI/CD workflow, and deployment guide"
              />
            </div>
          )}

          {!doLoading && !doResult && (
            <div
              style={{
                background: 'var(--bg-surface)',
                border: '1px solid var(--border)',
                borderRadius: 12,
                padding: '3rem 1.5rem',
                textAlign: 'center',
              }}
            >
              <div
                style={{
                  width: 48,
                  height: 48,
                  background: 'var(--bg-muted)',
                  border: '1px solid var(--border)',
                  borderRadius: 12,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 1rem',
                  color: 'var(--text-2)',
                }}
              >
                <Container size={22} aria-hidden="true" />
              </div>
              <p style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-1)' }}>
                No DevOps pipeline generated yet
              </p>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-3)', margin: '0.4rem auto 1.25rem', maxWidth: 420, lineHeight: 1.55 }}>
                Generate a production-ready Dockerfile, docker-compose setup, GitHub Actions workflow, environment variable checklist, and deployment guide.
              </p>
              <button
                type="button"
                onClick={regenDO}
                disabled={doLoading || autoGenerating}
                className="btn-primary"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}
              >
                <Container size={14} aria-hidden="true" />
                Generate Pipeline
              </button>
            </div>
          )}

          {doResult && (
            <>
              {/* Detected Stack + Regenerate header */}
              <section
                style={{
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border)',
                  borderRadius: 12,
                  padding: '1.125rem 1.25rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '1rem',
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                  <SectionLabel>Detected Stack</SectionLabel>
                  {doDetectedStack.length > 0 ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                      {doDetectedStack.map((item, idx) => (
                        <StackPill key={`${item}-${idx}`} label={item} tone="teal" />
                      ))}
                    </div>
                  ) : (
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-3)' }}>
                      {repo.language || 'Stack details inferred from repository files.'}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={regenDO}
                  disabled={doLoading || autoGenerating}
                  className="btn-secondary"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    flexShrink: 0,
                  }}
                >
                  {doLoading ? (
                    <>
                      <span className="spinner spinner-sm" aria-hidden="true" />
                      Regenerating…
                    </>
                  ) : (
                    <>
                      <RefreshCw size={13} aria-hidden="true" />
                      Regenerate
                    </>
                  )}
                </button>
              </section>

              {/* Deployment Steps */}
              {doSteps.length > 0 && (
                <section
                  style={{
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border)',
                    borderRadius: 12,
                    padding: '1.25rem',
                  }}
                >
                  <SectionLabel>Deployment Steps</SectionLabel>
                  <ol
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.625rem',
                      margin: 0,
                      padding: 0,
                      listStyle: 'none',
                    }}
                  >
                    {doSteps.map((step, idx) => (
                      <li key={idx} style={{ display: 'flex', gap: '0.7rem', alignItems: 'flex-start' }}>
                        <span
                          style={{
                            width: 22,
                            height: 22,
                            borderRadius: '50%',
                            background: 'var(--blue-soft)',
                            border: '1px solid var(--blue-border)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                            fontSize: '0.66rem',
                            fontWeight: 700,
                            fontFamily: 'var(--font-mono)',
                            color: 'var(--blue)',
                            marginTop: 1,
                          }}
                        >
                          {idx + 1}
                        </span>
                        <span style={{ fontSize: '0.825rem', color: 'var(--text-2)', lineHeight: 1.6 }}>
                          {step}
                        </span>
                      </li>
                    ))}
                  </ol>
                </section>
              )}

              {/* Config Artifacts */}
              {typeof doResult.dockerfile === 'string' && doResult.dockerfile.trim() && (
                <CodeBlock
                  title="Dockerfile"
                  filename="Dockerfile"
                  language="dockerfile"
                  code={doResult.dockerfile}
                  collapsible
                  defaultOpen
                  showDownload
                />
              )}
              {typeof doResult.dockerCompose === 'string' && doResult.dockerCompose.trim() && (
                <CodeBlock
                  title="docker-compose.yml"
                  filename="docker-compose.yml"
                  language="yaml"
                  code={doResult.dockerCompose}
                  collapsible
                  defaultOpen
                  showDownload
                />
              )}
              {typeof doResult.githubActionsYaml === 'string' && doResult.githubActionsYaml.trim() && (
                <CodeBlock
                  title=".github/workflows/ci-cd.yml"
                  filename="ci-cd.yml"
                  language="yaml"
                  code={doResult.githubActionsYaml}
                  collapsible
                  defaultOpen
                  showDownload
                />
              )}

              {/* Environment Variables */}
              {doEnvVars.length > 0 && (
                <section
                  style={{
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border)',
                    borderRadius: 12,
                    padding: '1.25rem',
                  }}
                >
                  <SectionLabel>Required Environment Variables</SectionLabel>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {doEnvVars.map((env, idx) => {
                      const isObj = env && typeof env === 'object';
                      const keyName =
                        (isObj
                          ? toDisplayText(env.key).trim() || toDisplayText(env.name).trim()
                          : toDisplayText(env).trim()) || `VAR_${idx + 1}`;
                      const desc = isObj ? toDisplayText(env.description).trim() : '';
                      const isRequired = isObj && Boolean(env.required);

                      return (
                        <div
                          key={`${keyName}-${idx}`}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.75rem',
                            flexWrap: 'wrap',
                            background: 'var(--bg-elevated)',
                            border: '1px solid var(--border)',
                            borderRadius: 8,
                            padding: '0.625rem 0.875rem',
                          }}
                        >
                          <code
                            style={{
                              fontSize: '0.775rem',
                              color: 'var(--text-1)',
                              background: 'var(--bg-muted)',
                              border: '1px solid var(--border)',
                              padding: '1px 7px',
                              borderRadius: 5,
                              fontFamily: 'var(--font-mono)',
                              fontWeight: 600,
                              flexShrink: 0,
                            }}
                          >
                            {keyName}
                          </code>
                          {desc && (
                            <span style={{ fontSize: '0.78rem', color: 'var(--text-3)', flex: '1 1 180px' }}>
                              {desc}
                            </span>
                          )}
                          {isRequired && (
                            <span
                              style={{
                                marginLeft: 'auto',
                                fontSize: '0.64rem',
                                background: 'var(--red-soft)',
                                border: '1px solid var(--red-border)',
                                color: 'var(--red)',
                                padding: '2px 7px',
                                borderRadius: 99,
                                fontWeight: 700,
                                flexShrink: 0,
                              }}
                            >
                              required
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Deployment Options */}
              {doOptions.length > 0 && (
                <section
                  style={{
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border)',
                    borderRadius: 12,
                    padding: '1.25rem',
                  }}
                >
                  <SectionLabel>Deployment Options</SectionLabel>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
                      gap: '0.75rem',
                    }}
                  >
                    {doOptions.map((opt, idx) => {
                      const optPlatform = toDisplayText(opt.platform).trim() || `Option ${idx + 1}`;
                      const optDesc = toDisplayText(opt.description).trim();
                      const optCost = toDisplayText(opt.cost).trim();
                      const optSteps = toStringList(opt.steps);
                      return (
                        <div
                          key={`${optPlatform}-${idx}`}
                          style={{
                            background: 'var(--bg-elevated)',
                            border: '1px solid var(--border)',
                            borderRadius: 10,
                            padding: '0.9rem',
                          }}
                        >
                          <p style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--blue)' }}>
                            {optPlatform}
                          </p>
                          {optDesc && (
                            <p style={{ fontSize: '0.775rem', color: 'var(--text-3)', marginTop: '0.3rem', lineHeight: 1.55 }}>
                              {optDesc}
                            </p>
                          )}
                          {optCost && (
                            <p style={{ fontSize: '0.72rem', color: 'var(--green)', fontWeight: 600, marginTop: '0.4rem' }}>
                              {optCost}
                            </p>
                          )}
                          {optSteps.length > 0 && (
                            <ol style={{ marginTop: '0.55rem', paddingLeft: '1.1rem', color: 'var(--text-2)' }}>
                              {optSteps.map((step, sIdx) => (
                                <li key={sIdx} style={{ fontSize: '0.74rem', lineHeight: 1.55, marginBottom: '0.2rem' }}>
                                  {step}
                                </li>
                              ))}
                            </ol>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Deployment Guide */}
              {typeof doResult.deploymentGuide === 'string' && doResult.deploymentGuide.trim() && (
                <section
                  style={{
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border)',
                    borderRadius: 12,
                    padding: '1.25rem',
                  }}
                >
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
                    <p
                      style={{
                        fontSize: '0.66rem',
                        fontWeight: 700,
                        color: 'var(--text-3)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.09em',
                      }}
                    >
                      How to Deploy
                    </p>
                    <CopyButton text={doResult.deploymentGuide} label="Copy Guide" size={13} />
                  </div>
                  <SafeMarkdown content={doResult.deploymentGuide} />
                </section>
              )}
            </>
          )}
        </div>
      )}

      {/* ── DEPLOY CHAT PANEL ── */}
      {tab === 'chat' && (
        <div
          id="panel-chat"
          role="tabpanel"
          aria-labelledby="tab-chat"
          style={{
            display: 'flex',
            flexDirection: 'column',
            flex: 1,
            minHeight: 360,
          }}
        >
          {/* Chat toolbar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              marginBottom: '0.625rem',
              flexWrap: 'wrap',
              flexShrink: 0,
            }}
          >
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.75rem', color: 'var(--text-3)' }}>
              <span
                aria-hidden="true"
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  background: 'var(--green)',
                  display: 'inline-block',
                }}
              />
              Context loaded for <strong style={{ color: 'var(--text-2)', fontFamily: 'var(--font-mono)', fontSize: '0.72rem' }}>{repo.fullName || repo.name}</strong>
            </div>

            <button
              type="button"
              onClick={handleClearChat}
              disabled={!hasAnyNonGreetingMessage && !chatLoading && !chatError}
              className="btn-secondary"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.35rem 0.75rem',
                fontSize: '0.75rem',
              }}
            >
              <RotateCcw size={12} aria-hidden="true" />
              Clear Chat
            </button>
          </div>

          {/* Messages */}
          <div
            role="log"
            aria-live="polite"
            aria-label="Deploy Assistant conversation"
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: 12,
              padding: '1.25rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1rem',
              marginBottom: '0.75rem',
            }}
          >
            {messages.map((msg, idx) => (
              <div key={msg.id} style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                <MessageBubble message={msg} />
                {msg.failed && (
                  <div
                    role="alert"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'flex-end',
                      flexWrap: 'wrap',
                      gap: '0.5rem',
                      fontSize: '0.75rem',
                      color: 'var(--red)',
                      paddingRight: '0.25rem',
                    }}
                  >
                    <AlertCircle size={12} aria-hidden="true" />
                    <span style={{ overflowWrap: 'anywhere' }}>
                      {msg.errorText || 'Failed to deliver message.'}
                    </span>
                    {idx === messages.length - 1 && (
                      <button
                        type="button"
                        onClick={() => sendMessage(msg.content, msg.id)}
                        disabled={chatLoading}
                        className="btn-secondary"
                        style={{
                          padding: '0.2rem 0.6rem',
                          fontSize: '0.72rem',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.3rem',
                        }}
                      >
                        <RefreshCw size={11} aria-hidden="true" />
                        Retry
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}

            {chatLoading && (
              <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
                <div
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    background: 'var(--bg-muted)',
                    border: '1px solid var(--border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--text-2)',
                    flexShrink: 0,
                  }}
                >
                  <MessageSquare size={12} aria-hidden="true" />
                </div>
                <div
                  style={{
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border)',
                    borderRadius: '4px 12px 12px 12px',
                    padding: '0.6rem 0.9rem',
                    display: 'inline-flex',
                    gap: '0.5rem',
                    alignItems: 'center',
                    color: 'var(--text-3)',
                    fontSize: '0.8rem',
                  }}
                >
                  <span className="spinner spinner-sm" aria-hidden="true" />
                  Drafting response…
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Starter Suggestions */}
          {!hasAnyNonGreetingMessage && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', marginBottom: '0.75rem', flexShrink: 0 }}>
              {SUGGESTIONS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => sendMessage(prompt)}
                  disabled={chatLoading}
                  className="chip"
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}

          {chatError && (
            <div style={{ marginBottom: '0.5rem', flexShrink: 0 }}>
              <ErrorMessage message={chatError} onDismiss={() => setChatError('')} />
            </div>
          )}

          {/* Composer */}
          <div style={{ flexShrink: 0 }}>
            <label htmlFor="deploy-chat-input" style={{ display: 'block', fontSize: '0.7rem', color: 'var(--text-4)', marginBottom: '0.3rem' }}>
              Press Enter to send, Shift+Enter for newline
            </label>
            <div style={{ display: 'flex', gap: '0.625rem', alignItems: 'flex-end' }}>
              <textarea
                id="deploy-chat-input"
                ref={inputRef}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    sendMessage();
                  }
                }}
                maxLength={MAX_CHAT_LENGTH}
                placeholder="Ask about deployment, Docker, CI/CD, or environment setup…"
                rows={2}
                className="input"
                style={{ flex: 1, resize: 'none', lineHeight: 1.5 }}
              />
              <button
                type="button"
                onClick={() => sendMessage()}
                disabled={chatLoading || !chatInput.trim()}
                aria-label="Send message"
                className="btn-primary"
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 10,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  padding: 0,
                }}
              >
                <Send size={16} aria-hidden="true" />
              </button>
            </div>
            {chatInput.length > 1600 && (
              <p
                style={{
                  fontSize: '0.7rem',
                  color: chatInput.length >= MAX_CHAT_LENGTH ? 'var(--red)' : 'var(--text-4)',
                  textAlign: 'right',
                  marginTop: '0.25rem',
                  fontFamily: 'var(--font-mono)',
                }}
              >
                {chatInput.length}/{MAX_CHAT_LENGTH}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
