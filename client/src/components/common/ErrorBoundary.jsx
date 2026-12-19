import { Component } from 'react';
import { AlertCircle, Home, RefreshCw } from 'lucide-react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    if (import.meta.env?.DEV) {
      console.error('ErrorBoundary caught render error:', error, info);
    }
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  handleReload = () => {
    window.location.reload();
  };

  handleGoHome = () => {
    window.location.assign('/');
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const rawMessage = this.state.error?.message || 'An unexpected rendering error occurred.';
    const briefMessage = rawMessage.length > 280 ? `${rawMessage.slice(0, 277)}…` : rawMessage;

    return (
      <div
        role="alert"
        style={{
          minHeight: '60vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '2rem 1.25rem',
        }}
      >
        <div
          className="card"
          style={{
            width: '100%',
            maxWidth: 520,
            padding: '2rem',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.875rem' }}>
            <div
              aria-hidden="true"
              style={{
                width: 40,
                height: 40,
                borderRadius: 'var(--radius-sm)',
                background: 'var(--red-soft)',
                border: '1px solid var(--red-border)',
                color: 'var(--red)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <AlertCircle size={20} />
            </div>

            <div style={{ minWidth: 0, flex: 1 }}>
              <h2
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: '1.6rem',
                  fontWeight: 400,
                  lineHeight: 1.15,
                  color: 'var(--text-1)',
                  margin: 0,
                }}
              >
                Something went wrong
              </h2>
              <p
                style={{
                  fontSize: '0.875rem',
                  color: 'var(--text-2)',
                  lineHeight: 1.55,
                  marginTop: '0.45rem',
                }}
              >
                This view hit an unexpected error. Try resetting the view, reloading the page, or returning home.
              </p>
            </div>
          </div>

          <div
            className="panel-muted"
            style={{
              marginTop: '1.25rem',
              padding: '0.75rem 0.9rem',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--border)',
              fontFamily: 'var(--font-mono)',
              fontSize: '0.76rem',
              lineHeight: 1.5,
              color: 'var(--text-2)',
              overflowWrap: 'anywhere',
            }}
          >
            {briefMessage}
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.5rem',
              marginTop: '1.5rem',
            }}
          >
            <button type="button" className="btn-primary" onClick={this.handleReset}>
              <RefreshCw size={14} aria-hidden="true" />
              <span>Try Again</span>
            </button>
            <button type="button" className="btn-secondary" onClick={this.handleReload}>
              <span>Reload Page</span>
            </button>
            <button type="button" className="btn-ghost" onClick={this.handleGoHome}>
              <Home size={14} aria-hidden="true" />
              <span>Go Home</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
