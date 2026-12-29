import { Component, type ErrorInfo, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AlertTriangle, ArrowLeft, RefreshCw, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { reportError } from "@/lib/error-monitoring";

/**
 * Rede de segurança contra tela branca (Plano 1, 2026-12-29).
 *
 * Um erro de renderização em qualquer tela (foi o caso de Clientes) derrubava
 * a árvore inteira do React e o usuário via só uma página branca, sem saída.
 * Este boundary captura o erro, registra no console com o contexto da rota
 * (via `reportError`, sem dado pessoal) e mostra uma tela amigável em
 * português com três saídas: tentar de novo, voltar e recarregar.
 *
 * Uso no roteamento principal: `RouteErrorBoundary` (abaixo) envolve as rotas
 * em `App.tsx` e reseta sozinho ao trocar de rota. O `ErrorBoundary` puro
 * também pode envolver um trecho menor da tela, se um dia fizer sentido.
 */
export interface ErrorBoundaryProps {
  children: ReactNode;
  /** Rota atual, para o registro do erro. Sem ela, usa o caminho da URL. */
  route?: string;
  /**
   * Quando este valor muda (troca de rota), um erro exibido é limpo e os
   * filhos voltam a renderizar — o usuário nunca fica preso na tela de erro.
   */
  resetKey?: string;
  /** Ação do botão "Voltar". Padrão: voltar no histórico do navegador. */
  onBack?: () => void;
  /** Ação do botão "Recarregar". Padrão: recarregar a página. */
  onReload?: () => void;
  /** Chamado ao clicar em "Tentar de novo", antes de re-renderizar os filhos. */
  onRetry?: () => void;
  title?: string;
  description?: string;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, _info: ErrorInfo): void {
    // Só rota, mensagem e stack resumida, sem dado pessoal (ver
    // src/lib/error-monitoring.ts). Monitoramento externo é desligado
    // por padrão; o registro no console acontece sempre.
    reportError(error, this.props.route);
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  private handleRetry = (): void => {
    this.props.onRetry?.();
    this.setState({ error: null });
  };

  private handleBack = (): void => {
    if (this.props.onBack) {
      this.props.onBack();
    } else if (typeof window !== "undefined") {
      window.history.back();
    }
  };

  private handleReload = (): void => {
    if (this.props.onReload) {
      this.props.onReload();
    } else if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  render(): ReactNode {
    if (!this.state.error) {
      return this.props.children;
    }

    const title = this.props.title ?? "Algo deu errado nesta tela";
    const description =
      this.props.description ??
      "A página encontrou um problema e não conseguiu abrir. Tente de novo; se continuar acontecendo, volte para a tela anterior ou recarregue a página.";

    return (
      <main
        role="alert"
        data-testid="error-boundary-fallback"
        className="flex min-h-[100dvh] items-center justify-center bg-background px-4 py-10"
      >
        <div className="w-full max-w-lg rounded-2xl border border-emerald-950/[0.07] bg-card p-6 text-center shadow-[0_1px_2px_rgba(3,20,15,0.04),0_24px_60px_-38px_rgba(3,20,15,0.35)] sm:p-8">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-2xl font-bold text-foreground">{title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{description}</p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-center">
            <Button type="button" className="min-h-11 flex-1 gradient-primary sm:flex-none" onClick={this.handleRetry}>
              <RotateCcw className="mr-2 h-4 w-4" aria-hidden="true" /> Tentar de novo
            </Button>
            <Button type="button" variant="outline" className="min-h-11 flex-1 sm:flex-none" onClick={this.handleBack}>
              <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" /> Voltar
            </Button>
            <Button type="button" variant="outline" className="min-h-11 flex-1 sm:flex-none" onClick={this.handleReload}>
              <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" /> Recarregar
            </Button>
          </div>
          <p className="mt-4 text-xs text-muted-foreground">
            Se o problema persistir, avise o suporte informando em qual tela ele aconteceu.
          </p>
        </div>
      </main>
    );
  }
}

/**
 * Boundary ligado ao roteamento: conhece a rota atual (para o registro do
 * erro), reseta ao trocar de rota e o botão "Voltar" navega para a tela
 * anterior. Deve ficar dentro do `BrowserRouter`, envolvendo as rotas.
 */
export function RouteErrorBoundary({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <ErrorBoundary
      route={location.pathname}
      resetKey={location.pathname}
      onBack={() => navigate(-1)}
    >
      {children}
    </ErrorBoundary>
  );
}

export default ErrorBoundary;
