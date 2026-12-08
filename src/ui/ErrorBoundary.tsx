import { Component, ErrorInfo, ReactNode } from 'react';
import { reportClientError } from '../net/errorReporter';
import { useGameStore } from '../store/useGameStore';
import { useOnlineStore } from '../store/useOnlineStore';

export interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'Error inesperado' };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('PokéWorms UI error:', error, info);
    reportClientError('react.errorBoundary', error, true);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="w-full h-full flex items-center justify-center bg-slate-950 text-slate-100 p-6">
          <div className="max-w-md w-full bg-slate-900 p-6 rounded-2xl comic-border text-center space-y-4">
            <h1 className="text-2xl font-black text-rose-400">
              ¡Vaya! Algo explotó de más
            </h1>
            <p className="text-sm text-slate-300">{this.state.message}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                void useOnlineStore.getState().leaveOnlineSession();
                useGameStore.getState().returnToMenu();
              }}
              className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm comic-border-sm cursor-pointer"
            >
              Volver al Menú Principal
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
