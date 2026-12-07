import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

type State = {
  hasError: boolean;
  message: string;
};

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="cockpit-grid flex min-h-svh items-center justify-center bg-background p-6 text-foreground">
        <div
          role="alert"
          className="hud-glow w-full max-w-md rounded-2xl border border-border bg-card p-6 text-center"
        >
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
            <AlertTriangle className="size-6" aria-hidden />
          </div>
          <h1 className="mt-4 font-heading text-lg font-bold text-foreground">
            Something interrupted this view
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{this.state.message}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
            >
              <RotateCcw className="size-3.5" aria-hidden />
              Reload page
            </button>
            <a
              href="/"
              className="inline-flex min-h-10 items-center rounded-lg border border-border px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted"
            >
              Back to home
            </a>
          </div>
        </div>
      </div>
    );
  }
}
