import { createContext, useContext, useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { CheckCircle, XCircle, AlertTriangle, Info, X } from 'lucide-react';

const ToastContext = createContext(null);
const MAX_TOASTS = 5;

let uid = 0;

const ICONS = {
  success: CheckCircle,
  error: XCircle,
  warning: AlertTriangle,
  info: Info,
};

const COLORS = {
  success: 'var(--green)',
  error: 'var(--red)',
  warning: 'var(--yellow)',
  info: 'var(--blue)',
};

function ToastItem({ toast, onRemove }) {
  const Icon = ICONS[toast.type] || Info;
  const color = COLORS[toast.type] || COLORS.info;
  const role = toast.type === 'error' ? 'alert' : 'status';

  return (
    <div className={`toast toast-${toast.type}`} role={role}>
      <Icon size={16} color={color} aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }} />
      <div className="toast-body">
        {toast.title && <p className="toast-title">{toast.title}</p>}
        {toast.message && (
          <p className={toast.title ? 'toast-msg' : 'toast-title'}>{toast.message}</p>
        )}
      </div>
      <button
        type="button"
        className="toast-close"
        onClick={() => onRemove(toast.id)}
        aria-label="Dismiss notification"
      >
        <X size={13} aria-hidden="true" />
      </button>
    </div>
  );
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const toastsRef = useRef([]);
  const timersRef = useRef(new Map());

  const clearTimer = useCallback((id) => {
    const timerId = timersRef.current.get(id);
    if (timerId !== undefined) {
      clearTimeout(timerId);
      timersRef.current.delete(id);
    }
  }, []);

  const remove = useCallback((id) => {
    clearTimer(id);
    const next = toastsRef.current.filter((item) => item.id !== id);
    toastsRef.current = next;
    setToasts(next);
  }, [clearTimer]);

  const add = useCallback((type, message, { title, duration = 4000 } = {}) => {
    const id = ++uid;
    const nextList = [...toastsRef.current, { id, type, message, title }];
    const overflow = nextList.length - MAX_TOASTS;

    if (overflow > 0) {
      for (const evicted of nextList.slice(0, overflow)) {
        clearTimer(evicted.id);
      }
    }

    const kept = overflow > 0 ? nextList.slice(overflow) : nextList;
    toastsRef.current = kept;
    setToasts(kept);

    if (duration > 0) {
      const timerId = setTimeout(() => {
        remove(id);
      }, duration);
      timersRef.current.set(id, timerId);
    }
  }, [clearTimer, remove]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timerId of timers.values()) {
        clearTimeout(timerId);
      }
      timers.clear();
    };
  }, []);

  const toast = useMemo(
    () => ({
      success: (msg, opts) => add('success', msg, opts),
      error: (msg, opts) => add('error', msg, opts),
      warning: (msg, opts) => add('warning', msg, opts),
      info: (msg, opts) => add('info', msg, opts),
    }),
    [add]
  );

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="toast-container" aria-live="polite" aria-atomic="false">
        {toasts.map((item) => (
          <ToastItem key={item.id} toast={item} onRemove={remove} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be inside ToastProvider');
  return ctx;
}
