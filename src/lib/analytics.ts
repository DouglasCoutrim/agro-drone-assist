export type AnalyticsEvent =
  | { name: 'page_view'; params: { path: string; title: string } }
  | { name: 'landing_view'; params: Record<string, never> }
  | { name: 'signup_start'; params: { plan: string; cycle?: string; notas_fiscais?: string } }
  | { name: 'signup_complete'; params: { plan: string; organization_id: string } }
  | { name: 'checkout_start'; params: { plan: string; cycle: string; valor: number } }
  | { name: 'checkout_complete'; params: { plan: string; cycle: string; valor: number } }
  | { name: 'subscription_cancel'; params: { plan: string } }
  | { name: 'pricing_view'; params: Record<string, never> };

let enabled = false;

export function setAnalyticsEnabled(value: boolean) {
  enabled = value;
}

function isDev() {
  return typeof window !== 'undefined' && window.location.hostname === 'localhost';
}

export function track(event: AnalyticsEvent) {
  if (!enabled && !isDev()) return;
  if (isDev()) console.log('[analytics]', event.name, event.params);

  // Google Analytics (gtag)
  if (typeof window !== 'undefined' && (window as any).gtag) {
    (window as any).gtag('event', event.name, event.params);
  }

  // Meta Pixel (fbq)
  if (typeof window !== 'undefined' && (window as any).fbq) {
    const fbqEvent = event.name === 'page_view' ? 'PageView' : event.name;
    (window as any).fbq('track', fbqEvent, event.params);
  }
}

export function trackPageView(path: string, title: string) {
  track({ name: 'page_view', params: { path, title } });
}
