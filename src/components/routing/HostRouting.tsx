import { Navigate } from "react-router-dom";
import Auth from "@/pages/Auth";
import Landing from "@/pages/Landing";
import { ExternalRedirect } from "@/components/routing/ExternalRedirect";
import { appUrlFor, loginUrlFor, rootSurfaceFor } from "@/lib/host-routing";

function currentHostname(): string {
  return typeof window !== "undefined" ? window.location.hostname : "";
}

/**
 * Rota raiz ("/"):
 * - app.livreos.net → tela de login (o Auth redireciona quem já tem sessão para o painel);
 * - www.livreos.net, apex e hosts unificados → landing comercial.
 */
export function RootEntry() {
  return rootSurfaceFor(currentHostname()) === "app" ? <Auth /> : <Landing />;
}

/** Rota "/login": redirecionamento compatível para o login. */
export function LoginRedirect() {
  const url = loginUrlFor(currentHostname());
  if (url === "/auth") return <Navigate to="/auth" replace />;
  return <ExternalRedirect to={url} />;
}

/** Rota "/app": leva ao sistema (login ou dashboard conforme a sessão). */
export function AppEntry() {
  const url = appUrlFor(currentHostname(), "/");
  if (url === "/") return <Auth />;
  return <ExternalRedirect to={url} />;
}
