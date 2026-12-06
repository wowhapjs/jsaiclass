import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): State {
    let readable = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(error.message) as {
        error?: string;
        operationType?: string;
        path?: string;
      };
      if (parsed && parsed.error) {
        readable = `Application error (${parsed.operationType || 'read'} · ${parsed.path || ''}): ${parsed.error}`;
      }
    } catch {
      // Plain error message
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  handleReset = (): void => {
    this.setState({ hasError: false, message: '' });
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F7F7F5] text-[#111113] flex items-center justify-center px-6 py-12">
          <div className="w-full max-w-lg bg-white border border-[#E4E4E7] rounded-2xl p-8 space-y-5">
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#71717A]">ICC Media Class · Notice</p>
              <h1 className="font-display text-2xl font-semibold tracking-tight text-[#111113]">
                Something went wrong while loading this page
              </h1>
              <p className="text-sm text-[#52525B] leading-relaxed break-words">
                {this.state.message}
              </p>
            </div>
            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={this.handleReset}
                className="px-4 py-2 text-sm font-medium bg-[#111113] text-white rounded-lg hover:bg-[#27272A] transition-colors whitespace-nowrap"
              >
                Try Again
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 text-sm font-medium border border-[#E4E4E7] text-[#111113] rounded-lg hover:bg-[#F4F4F5] transition-colors whitespace-nowrap"
              >
                Reload Page
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
