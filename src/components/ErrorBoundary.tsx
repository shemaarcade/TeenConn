import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected display error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--tc-canvas)] text-[var(--tc-ink)]">
          <div className="tc-card max-w-md w-full p-6 text-center space-y-4">
            <AlertTriangle className="w-8 h-8 text-amber-500 mx-auto" />
            <h1 className="font-display font-semibold text-xl">Something went wrong</h1>
            <p className="text-sm text-[var(--tc-muted)] break-words">{this.state.message.slice(0, 220)}</p>
            <button
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="tc-btn-primary px-4 py-2 text-sm font-medium inline-flex items-center gap-2"
            >
              <RotateCcw className="w-4 h-4" />
              Try again
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
