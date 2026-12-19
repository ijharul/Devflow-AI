import { Check, Copy } from 'lucide-react';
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
  const { copied, copy } = useClipboard();

  const handleClick = async () => {
    try {
      await copy(text == null ? '' : String(text));
    } catch {
      // Handled internally by useClipboard; avoid unhandled promise rejections.
    }
  };

  const displayText = copied ? copiedLabel : label;
  const computedAriaLabel = ariaLabel || displayText || (copied ? 'Copied' : 'Copy to clipboard');

  return (
    <button
      type="button"
      className={className}
      aria-label={computedAriaLabel}
      title={computedAriaLabel}
      onClick={handleClick}
      disabled={disabled}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: displayText ? '0.375rem' : 0,
        color: copied ? 'var(--green)' : undefined,
        ...style,
      }}
    >
      {copied ? (
        <Check size={size} aria-hidden="true" style={{ color: 'var(--green)', flexShrink: 0 }} />
      ) : (
        <Copy size={size} aria-hidden="true" style={{ flexShrink: 0 }} />
      )}
      {displayText ? <span>{displayText}</span> : null}
    </button>
  );
}
