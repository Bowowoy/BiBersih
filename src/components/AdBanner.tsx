import React, { useEffect, useRef, useState } from 'react';
import { getAdSenseConfig, loadAdSenseScript } from '../lib/adsense';

declare global {
  interface Window {
    adsbygoogle?: Array<Record<string, unknown>>;
  }
}

export const AdBanner: React.FC = React.memo(() => {
  const config = getAdSenseConfig();
  const insRef = useRef<HTMLModElement | null>(null);
  const pushedRef = useRef(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!config.isConfigured || pushedRef.current) return;

    let cancelled = false;
    loadAdSenseScript(config.clientId).then((loaded) => {
      if (cancelled || !loaded || !insRef.current || pushedRef.current) {
        if (!loaded && !cancelled) setFailed(true);
        return;
      }
      try {
        window.adsbygoogle = window.adsbygoogle || [];
        window.adsbygoogle.push({});
        pushedRef.current = true;
      } catch {
        setFailed(true);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [config.clientId, config.isConfigured]);

  // Do not render an empty placeholder frame or hidden ad when unconfigured or blocked
  if (!config.isConfigured || failed) {
    return null;
  }

  return (
    <aside
      aria-label="Iklan"
      className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 mt-10 mb-6"
    >
      <div className="border-t border-[#E6E8EC] pt-4">
        <p className="text-[11px] text-[#5F6672] mb-2">Iklan</p>
        <div className="w-full overflow-hidden rounded-lg bg-[#F8F9FA] min-h-[90px]">
          <ins
            ref={insRef}
            className="adsbygoogle"
            style={{ display: 'block' }}
            data-ad-client={config.clientId}
            data-ad-slot={config.footerSlotId}
            data-ad-format="auto"
            data-full-width-responsive="true"
          />
        </div>
      </div>
    </aside>
  );
});

AdBanner.displayName = 'AdBanner';
