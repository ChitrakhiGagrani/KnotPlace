import React from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface ModalErrorBoundaryProps {
  children: React.ReactNode;
  title?: string;
  onDismiss?: () => void;
}

interface ModalErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ModalErrorBoundary extends React.Component<
  ModalErrorBoundaryProps,
  ModalErrorBoundaryState
> {
  constructor(props: ModalErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ModalErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected UI error in modal.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('[ModalErrorBoundary]', error);
  }

  handleClose = () => {
    this.setState({ hasError: false, errorMessage: '' });
    this.props.onDismiss?.();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={this.handleClose}
        >
          <div
            className="bg-[#11141C] border border-rose-500/35 rounded-2xl shadow-2xl max-w-md w-full p-5 text-zinc-200 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-rose-300 text-sm font-semibold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{this.props.title || 'Modal Render Error'}</span>
              </div>
              <button
                type="button"
                onClick={this.handleClose}
                className="p-1 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.08] cursor-pointer"
                aria-label="Dismiss error"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-300">{this.state.errorMessage}</p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={this.handleClose}
                className="px-3.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-zinc-100 cursor-pointer"
              >
                Close &amp; Return to Studio
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
