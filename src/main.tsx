import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { installGlobalErrorHandlers } from "./lib/observability";

// As fontes da interface são carregadas no index.html (Plus Jakarta Sans + JetBrains Mono).

// Erros globais e promises rejeitadas vão para o mesmo relatório mínimo do
// ErrorBoundary (observabilidade preparada e desligada por padrão, sem rede
// e sem dado pessoal). ResizeObserver inofensivo é ignorado lá dentro.
if (typeof window !== "undefined") {
  installGlobalErrorHandlers(window);
}

// No app-shell Service Worker registration: prevents background updates from closing open forms.

const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
