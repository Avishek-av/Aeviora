import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    let message = 'Something went wrong while loading this view.';
    try {
      const parsed = JSON.parse(error.message);
      if (parsed && typeof parsed.error === 'string') {
        message = parsed.error.includes('Missing or insufficient permissions')
          ? 'You do not have permission to access this record. Please sign in with a verified account and try again.'
          : parsed.error;
      }
    } catch {
      if (error.message && error.message.length < 180) {
        message = error.message;
      }
    }
    return { hasError: true, message };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen portal-canvas flex items-center justify-center p-6">
          <div className="max-w-md w-full stone-card border rounded-xl p-8 text-center relative z-10">
            <div className="w-11 h-11 rounded-lg bg-[#F5ECE8] text-[#8F3E2E] flex items-center justify-center mx-auto mb-4">
              <AlertCircle className="w-5 h-5" />
            </div>
            <h1 className="font-display text-xl font-semibold text-[#231D19] mb-2">
              Unable to display this page
            </h1>
            <p className="text-sm text-[#544940] leading-relaxed mb-6">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#6E5641] text-[#FAF6F0] text-sm font-medium hover:bg-[#5A4534] transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              Reload portal
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
