import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'Ocurrió un error inesperado.',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('App ErrorBoundary:', error, info);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-screen w-screen items-center justify-center bg-[#0e1015] p-6 text-center text-[#f4efe6]">
          <div className="max-w-md border border-[#f59e0b]/40 bg-[#17191f] p-7">
            <h2 className="font-display text-2xl font-bold text-[#fbbf24]">Asfalto Rojo</h2>
            <p className="mt-2 text-xs text-[#c7bfb4]">
              Se produjo un problema de conexión o permisos con el servicio en la nube.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 bg-[#f59e0b] px-5 py-2.5 text-xs font-bold text-[#111317] hover:bg-[#fbbf24]"
            >
              Recargar juego
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
