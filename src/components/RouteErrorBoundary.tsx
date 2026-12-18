import { Component, ReactNode } from 'react';
import { reloadForStaleChunk } from '@/lib/staleChunkReload';
import { seoFallbackHtmlFor } from '@/lib/seoFallback';
import { CrashFallbackContent } from '@/components/CrashFallbackContent';

interface Props {
  children: ReactNode;
  routeName?: string;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class RouteErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, errorMessage: error.message };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // A page file from an older build: reload into the current one instead of showing the error.
    if (reloadForStaleChunk(error)) return;
    console.error(
      `[RouteErrorBoundary] Crash in ${this.props.routeName ?? 'unknown route'}:`,
      error,
      info.componentStack,
    );
  }

  handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (this.state.hasError) {
      // A crash on first load: show the page's own prerendered text instead (see lib/seoFallback.ts).
      if (seoFallbackHtmlFor(window.location.pathname)) {
        return <CrashFallbackContent onReload={() => window.location.reload()} />;
      }
      // data-nosnippet: a crawler that renders this message must never use it as the description.
      return (
        <div
          data-nosnippet
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: '60vh',
            gap: '16px',
            padding: '24px',
            textAlign: 'center',
          }}
        >
          <p style={{ fontSize: '14px', color: '#6b7280' }}>
            Something went wrong loading this page.
          </p>
          <button
            onClick={this.handleReset}
            style={{
              padding: '8px 20px',
              borderRadius: '8px',
              border: '1px solid #e5e7eb',
              background: '#fff',
              cursor: 'pointer',
              fontSize: '14px',
            }}
          >
            Try again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default RouteErrorBoundary;
