import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  MessageSquare,
  Terminal,
  Send,
  Square,
  RotateCcw,
  Download,
  Copy,
  Check,
} from 'lucide-react';
import apiClient from '../api/apiClient';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { sanitizeFilename, downloadTextFile } from '../utils/download';
import { useClipboard } from '../utils/useClipboard';
import PageHeader from '../components/common/PageHeader';
import MessageBubble from '../components/Chat/MessageBubble';
import ErrorMessage from '../components/common/ErrorMessage';

const STORAGE_KEY_PREFIX = 'devflow_chat_thread';
const MAX_STORED_MESSAGES = 50;
const MAX_HISTORY_MESSAGES = 20;
const MAX_HISTORY_CONTENT_LENGTH = 4000;
const MAX_INPUT_LENGTH = 2000;
const MAX_TEXTAREA_HEIGHT = 160;
const NEAR_BOTTOM_THRESHOLD = 80;

const SUGGESTIONS = [
  'Explain the CAP theorem',
  'What is the CQRS pattern?',
  'How does a load balancer work?',
  'Compare microservices vs monolith',
  'How to design a rate limiter?',
  'What is event sourcing?',
];

const WELCOME_MESSAGE = {
  id: 'welcome',
  role: 'assistant',
  content:
    'Ready to help with system design, debugging, infrastructure, and software architecture. Ask a question or choose a prompt below.',
};

const createMessageId = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const loadStoredMessages = (storageKey) => {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      localStorage.removeItem(storageKey);
      return [];
    }
    const valid = parsed
      .filter(
        (m) =>
          m &&
          typeof m === 'object' &&
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.content === 'string' &&
          m.content.trim().length > 0 &&
          m.id !== WELCOME_MESSAGE.id
      )
      .slice(-MAX_STORED_MESSAGES)
      .map((m) => ({
        id: typeof m.id === 'string' && m.id.trim() ? m.id : createMessageId(),
        role: m.role,
        content: m.content,
        ...(typeof m.timestamp === 'string' && m.timestamp ? { timestamp: m.timestamp } : {}),
      }));
    if (valid.length !== parsed.length && valid.length === 0) {
      localStorage.removeItem(storageKey);
    }
    return valid;
  } catch {
    try {
      localStorage.removeItem(storageKey);
    } catch {
      // Ignore storage access errors
    }
    return [];
  }
};

const formatThreadMarkdown = (items) =>
  items
    .map((m) => `### ${m.role === 'user' ? 'You' : 'Assistant'}\n\n${m.content}`)
    .join('\n\n---\n\n');

export default function Chat() {
  const { user } = useAuth();
  const toast = useToast();
  const { copied, copy } = useClipboard(2000);

  const storageKey = `${STORAGE_KEY_PREFIX}:${user?.id || user?._id || 'anon'}`;

  const [thread, setThread] = useState(() => ({
    key: storageKey,
    items: loadStoredMessages(storageKey),
  }));
  const [prevStorageKey, setPrevStorageKey] = useState(storageKey);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [failedPrompt, setFailedPrompt] = useState('');

  if (storageKey !== prevStorageKey) {
    setPrevStorageKey(storageKey);
    setThread({ key: storageKey, items: loadStoredMessages(storageKey) });
    setInput('');
    setLoading(false);
    setError('');
    setFailedPrompt('');
  }

  const messages = useMemo(
    () => (thread.key === storageKey ? thread.items : []),
    [thread, storageKey]
  );

  const setMessages = useCallback(
    (updater) => {
      setThread((prev) => {
        if (prev.key !== storageKey) return prev;
        const nextItems = typeof updater === 'function' ? updater(prev.items) : updater;
        return { key: storageKey, items: nextItems };
      });
    },
    [storageKey]
  );

  const scrollContainerRef = useRef(null);
  const bottomRef = useRef(null);
  const inputRef = useRef(null);
  const stickToBottomRef = useRef(true);
  const abortRef = useRef(null);
  const inFlightRef = useRef(false);
  const pendingMsgRef = useRef(null);
  const requestSeqRef = useRef(0);
  const mountedRef = useRef(true);

  const markdownTranscript = useMemo(
    () => formatThreadMarkdown(messages),
    [messages]
  );

  // Persist conversation thread per user (excluding the welcome message)
  useEffect(() => {
    if (thread.key !== storageKey) return;
    try {
      if (thread.items.length === 0) {
        localStorage.removeItem(storageKey);
      } else {
        localStorage.setItem(
          storageKey,
          JSON.stringify(thread.items.slice(-MAX_STORED_MESSAGES))
        );
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [thread, storageKey]);

  // Cancel any in-flight request when the active user key changes
  useEffect(() => {
    stickToBottomRef.current = true;
    return () => {
      requestSeqRef.current += 1;
      inFlightRef.current = false;
      pendingMsgRef.current = null;
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [storageKey]);

  // Abort any in-flight request on unmount
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      inFlightRef.current = false;
      pendingMsgRef.current = null;
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  // Auto-grow textarea up to MAX_TEXTAREA_HEIGHT
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, MAX_TEXTAREA_HEIGHT)}px`;
  }, [input]);

  // Smart near-bottom autoscroll on new messages or loading state change
  useEffect(() => {
    if (!stickToBottomRef.current) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    bottomRef.current?.scrollIntoView({
      behavior: prefersReduced ? 'auto' : 'smooth',
      block: 'end',
    });
  }, [messages, loading]);

  const handleScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickToBottomRef.current = distanceFromBottom < NEAR_BOTTOM_THRESHOLD;
  }, []);

  const stopGeneration = useCallback(() => {
    if (!inFlightRef.current && !loading) return;
    requestSeqRef.current += 1;
    inFlightRef.current = false;
    abortRef.current?.abort();
    abortRef.current = null;
    const pending = pendingMsgRef.current;
    pendingMsgRef.current = null;
    if (pending) {
      setMessages((prev) => prev.filter((m) => m.id !== pending.id));
      setInput((prev) => (prev.trim() ? prev : pending.text));
    }
    setLoading(false);
    toast.info('Response stopped');
    inputRef.current?.focus();
  }, [loading, setMessages, toast]);

  const sendMessage = useCallback(
    async (overrideText) => {
      const raw = typeof overrideText === 'string' ? overrideText : input;
      const trimmed = raw.trim();
      if (!trimmed || inFlightRef.current || loading) return;
      if (trimmed.length > MAX_INPUT_LENGTH) {
        setError(`Message exceeds the ${MAX_INPUT_LENGTH.toLocaleString()} character limit.`);
        return;
      }

      // Build history strictly from real messages (never including WELCOME_MESSAGE)
      const historyPayload = messages
        .filter((m) => m && (m.role === 'user' || m.role === 'assistant'))
        .slice(-MAX_HISTORY_MESSAGES)
        .map(({ role, content }) => ({
          role,
          content: (typeof content === 'string' ? content : String(content ?? '')).slice(
            0,
            MAX_HISTORY_CONTENT_LENGTH
          ),
        }))
        .filter((m) => m.content.trim().length > 0);

      const userMsg = {
        id: createMessageId(),
        role: 'user',
        content: trimmed,
        timestamp: new Date().toISOString(),
      };

      const seq = requestSeqRef.current + 1;
      requestSeqRef.current = seq;
      inFlightRef.current = true;
      pendingMsgRef.current = { id: userMsg.id, text: trimmed };

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      stickToBottomRef.current = true;
      setInput('');
      setError('');
      setFailedPrompt('');
      setMessages((prev) => [...prev, userMsg]);
      setLoading(true);

      try {
        const { data } = await apiClient.post(
          '/chat/message',
          {
            message: trimmed,
            history: historyPayload,
          },
          { signal: controller.signal }
        );

        if (!mountedRef.current || requestSeqRef.current !== seq) return;

        const reply = data?.data?.reply;
        if (typeof reply !== 'string' || !reply.trim()) {
          throw new Error('Assistant returned an empty response. Please try again.');
        }

        pendingMsgRef.current = null;
        setMessages((prev) => [
          ...prev,
          {
            id: createMessageId(),
            role: 'assistant',
            content: reply,
            timestamp: new Date().toISOString(),
          },
        ]);
      } catch (err) {
        if (!mountedRef.current || requestSeqRef.current !== seq) return;

        const isAborted =
          controller.signal.aborted ||
          err?.name === 'CanceledError' ||
          err?.name === 'AbortError' ||
          err?.code === 'ERR_CANCELED';

        // Remove the unanswered optimistic user message and preserve draft
        pendingMsgRef.current = null;
        setMessages((prev) => prev.filter((m) => m.id !== userMsg.id));
        setInput((prev) => (prev.trim() ? prev : trimmed));

        if (!isAborted) {
          setFailedPrompt(trimmed);
          setError(err?.message || 'Unable to send message. Please try again.');
        }
      } finally {
        if (mountedRef.current && requestSeqRef.current === seq) {
          abortRef.current = null;
          inFlightRef.current = false;
          pendingMsgRef.current = null;
          setLoading(false);
          inputRef.current?.focus();
        }
      }
    },
    [input, loading, messages, setMessages]
  );

  const handleRetry = useCallback(() => {
    const promptToRetry = input.trim() || failedPrompt;
    if (!promptToRetry || inFlightRef.current || loading) return;
    sendMessage(promptToRetry);
  }, [failedPrompt, input, loading, sendMessage]);

  const handleClear = useCallback(() => {
    requestSeqRef.current += 1;
    inFlightRef.current = false;
    pendingMsgRef.current = null;
    abortRef.current?.abort();
    abortRef.current = null;

    setLoading(false);
    setError('');
    setFailedPrompt('');
    setMessages([]);
    setInput('');
    stickToBottomRef.current = true;

    try {
      localStorage.removeItem(storageKey);
    } catch {
      // Ignore storage errors
    }

    if (inputRef.current) {
      inputRef.current.style.height = 'auto';
      inputRef.current.focus();
    }
    toast.info('Conversation cleared');
  }, [setMessages, storageKey, toast]);

  const handleCopyThread = useCallback(async () => {
    if (messages.length === 0) return;
    const ok = await copy(markdownTranscript);
    if (ok !== false) {
      toast.success('Conversation copied as Markdown');
    } else {
      toast.error('Could not copy to clipboard');
    }
  }, [copy, markdownTranscript, messages.length, toast]);

  const handleExportThread = useCallback(() => {
    if (messages.length === 0) return;
    const filename = sanitizeFilename('engineering-assistant-thread.md');
    downloadTextFile(markdownTranscript, filename, 'text/markdown;charset=utf-8');
    toast.success(`Exported ${filename}`);
  }, [markdownTranscript, messages.length, toast]);

  const handlePaste = useCallback(
    (e) => {
      const pasted = e.clipboardData?.getData('text') || '';
      if (!pasted) return;
      const target = e.currentTarget;
      const start = target.selectionStart ?? input.length;
      const end = target.selectionEnd ?? input.length;
      const nextLength = input.length - (end - start) + pasted.length;
      if (nextLength > MAX_INPUT_LENGTH) {
        toast.warning(
          `Message was truncated to ${MAX_INPUT_LENGTH.toLocaleString()} characters.`
        );
      }
    },
    [input.length, toast]
  );

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (!loading && input.trim()) {
        sendMessage();
      }
    }
  };

  const remainingWarning = input.length >= MAX_INPUT_LENGTH - 200;

  return (
    <div
      style={{
        maxWidth: 960,
        margin: '0 auto',
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minHeight: 520,
        maxHeight: 'calc(100dvh - var(--topbar-height))',
      }}
    >
      <div style={{ flexShrink: 0 }}>
        <PageHeader
          eyebrow="ASSISTANT"
          icon={MessageSquare}
          iconTone="accent"
          title="Engineering Assistant"
          subtitle="System design, debugging, and architecture Q&A."
          actions={
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              {messages.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={handleCopyThread}
                    className="btn-secondary"
                    aria-label="Copy conversation as Markdown"
                  >
                    {copied ? <Check size={13} /> : <Copy size={13} />}
                    {copied ? 'Copied' : 'Copy thread'}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportThread}
                    className="btn-secondary"
                    aria-label="Download conversation as Markdown"
                  >
                    <Download size={13} />
                    Export .md
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={handleClear}
                className="btn-secondary"
                disabled={messages.length === 0 && !input && !loading && !error}
              >
                <RotateCcw size={13} />
                Clear
              </button>
            </div>
          }
        />
      </div>

      {/* Scrollable conversation log */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        role="log"
        aria-live="polite"
        aria-label="Conversation messages"
        className="card"
        style={{
          flex: 1,
          minHeight: 200,
          overflowY: 'auto',
          background: 'var(--bg-surface)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-lg)',
          padding: '1.25rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
          marginBottom: error && messages.length > 0 && !loading ? 0 : '0.75rem',
        }}
      >
        <MessageBubble key={WELCOME_MESSAGE.id} message={WELCOME_MESSAGE} />

        {messages.map((msg) => (
          <MessageBubble key={msg.id} message={msg} />
        ))}

        <div ref={bottomRef} />
      </div>

      {loading && (
        <div
          role="status"
          aria-live="polite"
          style={{
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            marginBottom: error ? 0 : '0.75rem',
          }}
        >
          <div
            aria-hidden="true"
            style={{
              width: 30,
              height: 30,
              borderRadius: 'var(--radius-sm)',
              background: 'var(--accent-soft)',
              border: '1px solid var(--accent-border)',
              color: 'var(--accent)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Terminal size={14} strokeWidth={2} />
          </div>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.625rem',
              padding: '0.625rem 0.875rem',
              background: 'var(--bg-muted)',
              border: '1px solid var(--border-sub)',
              borderRadius: 'var(--radius)',
              color: 'var(--text-2)',
              fontSize: '0.8125rem',
            }}
          >
            <span className="spinner spinner-sm" aria-hidden="true" />
            <span>Drafting response...</span>
          </div>
        </div>
      )}

      {/* Prompt suggestions (shown before the first user message) */}
      {messages.length === 0 && (
        <div style={{ marginBottom: error && !loading ? 0 : '0.75rem', flexShrink: 0 }}>
          <p
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '0.6875rem',
              fontWeight: 600,
              color: 'var(--text-4)',
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              marginBottom: '0.5rem',
            }}
          >
            Try asking
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
            {SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                disabled={loading}
                onClick={() => sendMessage(suggestion)}
                className="btn-secondary"
                style={{
                  padding: '0.375rem 0.75rem',
                  fontSize: '0.75rem',
                  borderRadius: 'var(--radius-sm)',
                }}
              >
                {suggestion}
              </button>
            ))}
          </div>
        </div>
      )}

      {error && (
        <div style={{ flexShrink: 0, marginBottom: '0.75rem' }}>
          <ErrorMessage
            message={error}
            onRetry={input.trim() || failedPrompt ? handleRetry : undefined}
            onDismiss={() => setError('')}
          />
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!loading && input.trim()) {
            sendMessage();
          }
        }}
        style={{
          flexShrink: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: '0.375rem',
        }}
      >
        <div style={{ display: 'flex', gap: '0.625rem', alignItems: 'flex-end' }}>
          <textarea
            ref={inputRef}
            id="chat-message-input"
            aria-label="Message"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onPaste={handlePaste}
            onKeyDown={handleKeyDown}
            maxLength={MAX_INPUT_LENGTH}
            rows={1}
            placeholder="Ask a technical question (Enter to send, Shift+Enter for new line)"
            className="input"
            style={{
              flex: 1,
              minHeight: 46,
              maxHeight: MAX_TEXTAREA_HEIGHT,
              resize: 'none',
              overflowY: 'auto',
              lineHeight: 1.55,
              borderRadius: 'var(--radius)',
              padding: '0.6875rem 0.875rem',
              background: 'var(--bg-surface)',
              color: 'var(--text-1)',
            }}
          />

          {loading ? (
            <button
              type="button"
              onClick={stopGeneration}
              className="btn-secondary"
              aria-label="Stop generating response"
              style={{
                height: 46,
                padding: '0 1rem',
                flexShrink: 0,
                borderRadius: 'var(--radius)',
                borderColor: 'var(--accent-border)',
                color: 'var(--accent)',
                background: 'var(--accent-soft)',
              }}
            >
              <Square size={14} />
              Stop
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim()}
              className="btn-primary"
              aria-label="Send message"
              style={{
                height: 46,
                padding: '0 1rem',
                flexShrink: 0,
                borderRadius: 'var(--radius)',
              }}
            >
              <Send size={15} />
              Send
            </button>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.5rem',
            fontSize: '0.6875rem',
            color: 'var(--text-4)',
            padding: '0 0.25rem',
          }}
        >
          <span style={{ fontFamily: 'var(--font-mono)' }}>
            Stored locally in this browser · Enter sends · Shift+Enter newline
          </span>
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              whiteSpace: 'nowrap',
              flexShrink: 0,
              fontVariantNumeric: 'tabular-nums',
              color:
                input.length >= MAX_INPUT_LENGTH
                  ? 'var(--red)'
                  : remainingWarning
                    ? 'var(--yellow)'
                    : 'var(--text-4)',
            }}
          >
            {input.length.toLocaleString()} / {MAX_INPUT_LENGTH.toLocaleString()}
          </span>
        </div>
      </form>
    </div>
  );
}
