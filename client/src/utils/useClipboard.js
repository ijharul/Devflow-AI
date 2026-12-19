import { useState, useRef, useCallback, useEffect } from 'react';

function fallbackCopy(text) {
  if (typeof document === 'undefined' || !document.body) return false;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.readOnly = true;
  textarea.setAttribute('aria-hidden', 'true');
  textarea.style.position = 'fixed';
  textarea.style.top = '-9999px';
  textarea.style.left = '-9999px';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  try {
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    document.body.removeChild(textarea);
  }
}

export function useClipboard(timeoutMs = 2000) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState(null);
  const timerRef = useRef(null);
  const mountedRef = useRef(true);
  const seqRef = useRef(0);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimer();
    };
  }, [clearTimer]);

  const reset = useCallback(() => {
    clearTimer();
    seqRef.current += 1;
    if (mountedRef.current) {
      setCopied(false);
      setError(null);
    }
  }, [clearTimer]);

  const copy = useCallback(async (text) => {
    clearTimer();
    seqRef.current += 1;
    const seq = seqRef.current;
    const value = text == null ? '' : String(text);
    let ok = false;

    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === 'function'
    ) {
      try {
        await navigator.clipboard.writeText(value);
        ok = true;
      } catch {
        ok = false;
      }
    }

    if (!mountedRef.current || seq !== seqRef.current) {
      return false;
    }

    if (!ok) {
      ok = fallbackCopy(value);
    }

    if (!mountedRef.current || seq !== seqRef.current) {
      return false;
    }

    if (ok) {
      setCopied(true);
      setError(null);
      if (timeoutMs > 0) {
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          if (mountedRef.current && seq === seqRef.current) {
            setCopied(false);
          }
        }, timeoutMs);
      }
      return true;
    }

    setCopied(false);
    setError('Failed to copy to clipboard');
    return false;
  }, [clearTimer, timeoutMs]);

  return { copied, copy, error, reset };
}
