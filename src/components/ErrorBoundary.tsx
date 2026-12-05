import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
  detail: string | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '', detail: null };
  }

  static getDerivedStateFromError(error: Error): State {
    let message = error.message || 'An unexpected error occurred.';
    let detail: string | null = null;

    try {
      const parsed = JSON.parse(error.message) as {
        error?: string;
        operationType?: string;
        path?: string;
      };
      if (parsed && parsed.error) {
        message = parsed.error;
        detail = `${parsed.operationType ?? 'operation'} on ${parsed.path ?? 'database'}`;
      }
    } catch {
      // Plain error string
    }

    return { hasError: true, message, detail };
  }

  componentDidCatch(error: Error) {
    console.error('DuoSpend ErrorBoundary caught:', error);
  }

  handleReset = () => {
    this.setState({ hasError: false, message: '', detail: null });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F7EAE8] flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-white rounded-3xl border border-[#DEE6EE] p-8 shadow-sm">
            <div className="w-12 h-12 rounded-2xl bg-[#FDF2F2] text-[#C84B4B] flex items-center justify-center mb-5">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-[#1B2836] mb-2">
              Something went wrong
            </h1>
            <p className="text-sm text-[#495E73] leading-relaxed mb-4">
              {this.state.message}
            </p>
            {this.state.detail && (
              <p className="text-xs font-mono text-[#687D91] bg-[#EFF4F8] rounded-xl px-3.5 py-2.5 mb-6 break-all">
                {this.state.detail}
              </p>
            )}
            <button
              type="button"
              onClick={this.handleReset}
              className="w-full min-h-[44px] px-5 py-3 rounded-xl sage-gradient text-white text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-95 transition-opacity"
            >
              <RotateCcw className="w-4 h-4" />
              Reload DuoSpend
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
