import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { trackPageView, setAnalyticsEnabled } from '@/lib/analytics';

export function useAnalytics() {
  const location = useLocation();

  useEffect(() => {
    setAnalyticsEnabled(true);
    trackPageView(location.pathname, document.title);
  }, [location]);
}
