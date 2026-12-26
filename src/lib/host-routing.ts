/**
 * Roteamento por domínio do LivreOS.
 *
 * O mesmo build atende dois domínios:
 * - www.livreos.net (e o apex livreos.net): site comercial / público;
 * - app.livreos.net: login e sistema autenticado.
 *
 * Em hosts unificados (localhost, preview, domínios próprios) as duas
 * superfícies convivem na mesma origem e os links continuam relativos.
 */

export const APP_HOST = "app.livreos.net";
export const PUBLIC_HOSTS = ["www.livreos.net", "livreos.net"] as const;

export function isAppHost(hostname: string): boolean {
  return hostname === APP_HOST;
}

export function isPublicSiteHost(hostname: string): boolean {
  return (PUBLIC_HOSTS as readonly string[]).includes(hostname);
}

export function isAbsoluteUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

/** Superfície exibida na raiz: app (login/dashboard) no subdomínio, landing nos demais. */
export function rootSurfaceFor(hostname: string): "app" | "landing" {
  return isAppHost(hostname) ? "app" : "landing";
}

/** URL de login: subdomínio dedicado no site público; rota relativa nos demais hosts. */
export function loginUrlFor(hostname: string): string {
  return isPublicSiteHost(hostname) ? `https://${APP_HOST}/auth` : "/auth";
}

/** URL do sistema: subdomínio dedicado no site público; caminho relativo nos demais hosts. */
export function appUrlFor(hostname: string, path = "/"): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return isPublicSiteHost(hostname) ? `https://${APP_HOST}${normalized}` : normalized;
}
