import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  onOpenInstallGuide?: () => void;
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  onOpenInstallGuide,
  compact = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    if (isIOS) {
      setShowIOSGuide(true);
      return;
    }
    if (onOpenInstallGuide) {
      onOpenInstallGuide();
    } else {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center justify-center gap-2 rounded-lg bg-[#111318] text-white font-medium hover:bg-[#232730] active:scale-[0.98] transition-[background-color,transform] whitespace-nowrap shrink-0 min-h-[40px] md:min-h-[38px] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] ${
          compact ? 'px-3 py-2 text-xs' : 'px-4 py-2 text-sm'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>{isIOS ? 'Pasang di iOS' : 'Pasang Aplikasi'}</span>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#111318]/45 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl bg-white p-6 pb-8 sm:pb-6 shadow-xl border border-[#E6E8EC]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-[#E6E8EC] sm:hidden" />
            <div className="flex items-start justify-between gap-4">
              <h3
                id="ios-install-title"
                className="font-display text-lg font-semibold text-[#111318]"
              >
                Pasang BiBersih di {isIOS ? 'iPhone / iPad' : 'Perangkat'}
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="min-h-[40px] min-w-[40px] -mt-2 -mr-2 inline-flex items-center justify-center rounded-lg text-[#5F6672] hover:bg-[#F8F9FA] hover:text-[#111318] transition-colors cursor-pointer"
                aria-label="Tutup panduan"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-3 text-sm text-[#5F6672] leading-relaxed">
                <li className="flex gap-3">
                  <span className="font-mono tabular-nums text-[#111318] font-medium shrink-0">
                    1.
                  </span>
                  <span>
                    Ketuk tombol <strong className="text-[#111318] font-medium">Bagikan</strong>{' '}
                    <Share className="inline w-3.5 h-3.5 -mt-0.5 text-[#1D4ED8]" aria-hidden="true" />{' '}
                    di bilah Safari bagian bawah.
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="font-mono tabular-nums text-[#111318] font-medium shrink-0">
                    2.
                  </span>
                  <span>
                    Gulir lalu pilih{' '}
                    <strong className="text-[#111318] font-medium">Tambah ke Layar Utama</strong>.
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="font-mono tabular-nums text-[#111318] font-medium shrink-0">
                    3.
                  </span>
                  <span>
                    Konfirmasi dengan mengetuk <strong className="text-[#111318] font-medium">Tambah</strong> di pojok kanan atas.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-3 text-sm text-[#5F6672] leading-relaxed">
                <li className="flex gap-3">
                  <span className="font-mono tabular-nums text-[#111318] font-medium shrink-0">
                    1.
                  </span>
                  <span>
                    Di Android (Chrome), buka menu titik tiga lalu ketuk{' '}
                    <strong className="text-[#111318] font-medium">Instal aplikasi</strong>.
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="font-mono tabular-nums text-[#111318] font-medium shrink-0">
                    2.
                  </span>
                  <span>
                    Di iOS (Safari), ketuk <strong className="text-[#111318] font-medium">Bagikan</strong> lalu pilih{' '}
                    <strong className="text-[#111318] font-medium">Tambah ke Layar Utama</strong>.
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-6 w-full min-h-[44px] rounded-lg bg-[#111318] text-white text-sm font-medium hover:bg-[#232730] active:scale-[0.98] transition-[background-color,transform] cursor-pointer"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </>
  );
};
