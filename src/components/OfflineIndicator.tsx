import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-5 left-4 right-4 sm:right-auto z-40 flex items-center gap-2.5 rounded-lg bg-[#111318] px-4 py-2.5 text-xs font-medium text-white shadow-lg border border-white/10"
    >
      <WifiOff className="w-4 h-4 shrink-0 text-amber-300" aria-hidden="true" />
      <span>Mode offline aktif — alat edit lokal tetap siap dipakai.</span>
    </div>
  );
};
