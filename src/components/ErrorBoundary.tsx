import React from 'react';
import { RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    console.error('BiBersih runtime error:', error);
  }

  private handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <main className="min-h-screen bg-white text-[#111318] flex items-center justify-center p-6">
          <div className="max-w-sm text-center">
            <h1 className="font-display text-xl font-semibold tracking-tight">
              Terjadi kendala pada tampilan
            </h1>
            <p className="mt-2 text-sm text-[#5F6672] leading-relaxed">
              Aplikasi mengalami gangguan sementara. Foto yang sedang Anda edit tetap aman di
              perangkat Anda.
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="mt-6 min-h-[44px] px-5 py-2.5 rounded-lg bg-[#111318] text-white text-sm font-medium inline-flex items-center justify-center gap-2 hover:bg-[#232730] cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Muat Ulang BiBersih</span>
            </button>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}
