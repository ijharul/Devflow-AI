import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  MessageSquare,
  Send,
  Square,
  RotateCcw,
  Download,
  Copy,
  Check,
} from 'lucide-react';
import apiClient from '../api/apiClient';
import { useToast } from '../context/ToastContext';
import { sanitizeFilename, downloadTextFile } from '../utils/download';
import { useClipboard } from '../utils/useClipboard';
import PageHeader from '../components/common/PageHeader';
import MessageBubble from '../components/Chat/MessageBubble';
import ErrorMessage from '../components/common/ErrorMessage';

const STORAGE_KEY = 'devflow_chat_thread';
const MAX_STORED_MESSAGES = 50;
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

const loadStoredMessages = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      localStorage.removeItem(STORAGE_KEY);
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
      }));
    if (valid.length !== parsed.length && valid.length === 0) {
      localStorage.removeItem(STORAGE_KEY);
    }
    return valid;
  } catch {
    try {
      localStorage.removeItem(STORAGE_KEY);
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
  const toast = useToast();
  const { copied, copy } = useClipboard(2000);

  const [messages, setMessages] = useState(loadStoredMessages);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [failedPrompt, setFailedPrompt] = useState('');

  const scrollContainerRef = useRef(null);
  const bottomRef = useRef(null);
  const inputRef = useRef(null);
  const stickToBottomRef = useRef(true);
  const abortRef = useRef(null);
  const requestSeqRef = useRef(0);
  const mountedRef = useRef(true);

  const markdownTranscript = useMemo(
    () => formatThreadMarkdown(messages),
    [messages]
  );

  // Persist conversation thread (excluding the welcome message)
  useEffect(() => {
    try {
      if (messages.length === 0) {
        localStorage.removeItem(STORAGE_KEY);
      } else {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify(messages.slice(-MAX_STORED_MESSAGES))
        );
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [messages]);

  // Abort any in-flight request on unmount
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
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
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, loading]);

  const handleScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickToBottomRef.current = distanceFromBottom < NEAR_BOTTOM_THRESHOLD;
  }, []);

  const stopGeneration = useCallback(() => {
    if (!loading) return;
    requestSeqRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
    toast.info('Response stopped');
    inputRef.current?.focus();
  }, [loading, toast]);

  const sendMessage = useCallback(
    async (overrideText) => {
      const raw = typeof overrideText === 'string' ? overrideText : input;
      const trimmed = raw.trim();
      if (!trimmed || loading) return;
      if (trimmed.length > MAX_INPUT_LENGTH) {
        setError(`Message exceeds the ${MAX_INPUT_LENGTH.toLocaleString()} character limit.`);
        return;
      }

      // Build history strictly from real messages (never including WELCOME_MESSAGE)
      const historyPayload = messages
        .slice(-10)
        .map(({ role, content }) => ({ role, content }));

      const userMsg = {
        id: createMessageId(),
        role: 'user',
        content: trimmed,
      };

      const seq = requestSeqRef.current + 1;
      requestSeqRef.current = seq;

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

        setMessages((prev) => [
          ...prev,
          { id: createMessageId(), role: 'assistant', content: reply },
        ]);
      } catch (err) {
        if (!mountedRef.current || requestSeqRef.current !== seq) return;

        const isAborted =
          controller.signal.aborted ||
          err?.name === 'CanceledError' ||
          err?.name === 'AbortError' ||
          err?.code === 'ERR_CANCELED';

        // Remove the unanswered optimistic user message and preserve draft
        setMessages((prev) => prev.filter((m) => m.id !== userMsg.id));
        setInput((prev) => (prev.trim() ? prev : trimmed));

        if (!isAborted) {
          setFailedPrompt(trimmed);
          setError(err?.message || 'Unable to send message. Please try again.');
        }
      } finally {
        if (mountedRef.current && requestSeqRef.current === seq) {
          abortRef.current = null;
          setLoading(false);
          inputRef.current?.focus();
        }
      }
    },
    [input, loading, messages]
  );

  const handleRetry = useCallback(() => {
    const promptToRetry = failedPrompt || input.trim();
    if (!promptToRetry || loading) return;
    sendMessage(promptToRetry);
  }, [failedPrompt, input, loading, sendMessage]);

  const handleClear = useCallback(() => {
    requestSeqRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;

    setLoading(false);
    setError('');
    setFailedPrompt('');
    setMessages([]);
    setInput('');
    stickToBottomRef.current = true;

    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }

    if (inputRef.current) {
      inputRef.current.style.height = 'auto';
      inputRef.current.focus();
    }
    toast.info('Conversation cleared');
  }, [toast]);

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
        maxHeight: 'calc(100dvh - 54px)',
        minHeight: 0,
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
          minHeight: 0,
          overflowY: 'auto',
          background: 'var(--bg-surface)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-lg)',
          padding: '1.25rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
          marginBottom: '0.75rem',
        }}
      >
        <MessageBubble key={WELCOME_MESSAGE.id} message={WELCOME_MESSAGE} />

        {messages.map((msg) => (
          <MessageBubble key={msg.id} message={msg} />
        ))}

        {loading && (
          <div
            role="status"
            aria-live="polite"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem',
            }}
          >
            <div
              style={{
                width: 30,
                height: 30,
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-muted)',
                border: '1px solid var(--border)',
                color: 'var(--text-2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontFamily: 'var(--font-mono)',
                fontSize: '0.625rem',
                fontWeight: 600,
                flexShrink: 0,
              }}
            >
              EA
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

        <div ref={bottomRef} />
      </div>

      {/* Prompt suggestions (shown before the first user message) */}
      {messages.length === 0 && (
        <div style={{ marginBottom: '0.75rem', flexShrink: 0 }}>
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
        <div style={{ flexShrink: 0, marginBottom: '0.625rem' }}>
          <ErrorMessage
            message={error}
            onRetry={failedPrompt || input.trim() ? handleRetry : undefined}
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
