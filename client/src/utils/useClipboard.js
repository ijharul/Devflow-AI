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

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => clearTimer, [clearTimer]);

  const copy = useCallback(async (text) => {
    clearTimer();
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

    if (!ok) {
      ok = fallbackCopy(value);
    }

    if (ok) {
      setCopied(true);
      setError(null);
      if (timeoutMs > 0) {
        timerRef.current = setTimeout(() => {
          setCopied(false);
          timerRef.current = null;
        }, timeoutMs);
      }
      return true;
    }

    setCopied(false);
    setError('Failed to copy to clipboard');
    return false;
  }, [clearTimer, timeoutMs]);

  return { copied, copy, error };
}
