import { AlertCircle, Check, Copy } from 'lucide-react';
import { useClipboard } from '../../utils/useClipboard';

export default function CopyButton({
  text,
  label = 'Copy',
  copiedLabel = 'Copied',
  className = 'btn-ghost',
  size = 14,
  ariaLabel,
  style,
  disabled = false,
}) {
  const { copied, copy, error } = useClipboard();

  const handleClick = async () => {
    try {
      await copy(text == null ? '' : String(text));
    } catch {
      // Handled internally by useClipboard; avoid unhandled promise rejections.
    }
  };

  const hasError = Boolean(!copied && error);
  const displayText = copied ? copiedLabel : hasError ? (label ? 'Failed' : '') : label;
  const computedAriaLabel = copied
    ? copiedLabel || 'Copied'
    : hasError
      ? typeof error === 'string' && error.trim()
        ? error
        : 'Copy failed'
      : ariaLabel || displayText || 'Copy to clipboard';

  return (
    <button
      type="button"
      className={className}
      aria-label={computedAriaLabel}
      title={computedAriaLabel}
      data-copied={copied ? 'true' : undefined}
      data-error={hasError ? 'true' : undefined}
      onClick={handleClick}
      disabled={disabled}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: displayText ? '0.375rem' : 0,
        ...style,
        color: copied ? 'var(--green)' : hasError ? 'var(--red)' : style?.color,
      }}
    >
      {copied ? (
        <Check size={size} aria-hidden="true" style={{ color: 'var(--green)', flexShrink: 0 }} />
      ) : hasError ? (
        <AlertCircle size={size} aria-hidden="true" style={{ color: 'var(--red)', flexShrink: 0 }} />
      ) : (
        <Copy size={size} aria-hidden="true" style={{ flexShrink: 0 }} />
      )}
      {displayText ? <span>{displayText}</span> : null}
    </button>
  );
}
