import { isNativeAppShell } from './nativeBridge';

const CLIENT_ID_PATTERN = /^ca-pub-\d{10,20}$/;

const DEFAULT_ADSENSE_CLIENT_ID = 'ca-pub-4973651731703806';
const DEFAULT_ADSENSE_FOOTER_SLOT = '5384070335';

export interface AdSenseConfig {
  clientId: string;
  footerSlotId: string;
  isConfigured: boolean;
}

export function getAdSenseConfig(): AdSenseConfig {
  const rawClient =
    (import.meta.env.VITE_ADSENSE_CLIENT_ID as string | undefined)?.trim() ||
    DEFAULT_ADSENSE_CLIENT_ID;
  const rawSlot =
    (import.meta.env.VITE_ADSENSE_SLOT_FOOTER as string | undefined)?.trim() ||
    DEFAULT_ADSENSE_FOOTER_SLOT;
  // Web-only: keep AdSense disabled inside native Capacitor shells (AdMob is required on stores)
  const isConfigured =
    !isNativeAppShell() && CLIENT_ID_PATTERN.test(rawClient) && rawSlot.length > 0;
  return {
    clientId: rawClient,
    footerSlotId: rawSlot,
    isConfigured,
  };
}

let scriptPromise: Promise<boolean> | null = null;

export function loadAdSenseScript(clientId: string): Promise<boolean> {
  if (!CLIENT_ID_PATTERN.test(clientId)) {
    return Promise.resolve(false);
  }
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(false);
  }
  if (document.querySelector('script[data-bibersih-adsense="true"]')) {
    return Promise.resolve(true);
  }
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve) => {
    const script = document.createElement('script');
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.dataset.bibersihAdsense = 'true';
    script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(clientId)}`;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });

  return scriptPromise;
}
