import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { trackPageView, setAnalyticsEnabled } from '@/lib/analytics';

export function useAnalytics() {
  const { pathname } = useLocation();
  const lastPath = useRef<string | null>(null);

  useEffect(() => {
    setAnalyticsEnabled(true);
    // Dispara page_view apenas quando a rota muda (mudanças de query/filtros não contam).
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    trackPageView(pathname, document.title);
  }, [pathname]);
}
