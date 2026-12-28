import React from 'react';
import { Check, Download, Share, ShieldCheck, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface InstallGuideViewProps {
  onOpenPrivacy?: () => void;
}

export const InstallGuideView: React.FC<InstallGuideViewProps> = ({ onOpenPrivacy }) => {
  const { isInstallable, isInstalled, install } = usePWAInstall();

  return (
    <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
      <div className="border-b border-[#E6E8EC] pb-6">
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#111318] text-balance">
          Pasang BiBersih di Perangkat Anda
        </h1>
        <p className="mt-2 text-sm sm:text-base text-[#5F6672] max-w-2xl leading-relaxed">
          BiBersih adalah aplikasi web progresif (PWA) ringan yang bisa dipasang langsung ke layar
          utama Android dan iOS, serta sudah disiapkan agar dapat dikemas dengan Capacitor untuk
          Google Play Store dan Apple App Store.
        </p>

        {isInstalled ? (
          <p className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-[#15803D]">
            <Check className="w-4 h-4" aria-hidden="true" />
            <span>BiBersih sudah terpasang di perangkat ini.</span>
          </p>
        ) : isInstallable ? (
          <button
            type="button"
            onClick={install}
            className="mt-5 min-h-[44px] inline-flex items-center gap-2 rounded-lg bg-[#111318] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#232730] active:scale-[0.98] transition-[background-color,transform] cursor-pointer"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Pasang Sekarang</span>
          </button>
        ) : null}
      </div>

      <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-10">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#111318] flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-[#1D4ED8]" aria-hidden="true" />
            <span>01. Android (Chrome / Edge)</span>
          </h2>
          <ol className="mt-4 space-y-3 text-sm text-[#5F6672] leading-relaxed">
            <li className="flex gap-3">
              <span className="font-mono tabular-nums text-[#111318] font-medium">1.</span>
              <span>Buka BiBersih di browser Google Chrome atau Microsoft Edge.</span>
            </li>
            <li className="flex gap-3">
              <span className="font-mono tabular-nums text-[#111318] font-medium">2.</span>
              <span>
                Ketuk tombol <strong className="text-[#111318] font-medium">Pasang Aplikasi</strong>{' '}
                di atas, atau buka menu titik tiga kanan atas.
              </span>
            </li>
            <li className="flex gap-3">
              <span className="font-mono tabular-nums text-[#111318] font-medium">3.</span>
              <span>
                Pilih <strong className="text-[#111318] font-medium">Instal aplikasi</strong> lalu
                konfirmasi untuk menampilkan ikon BiBersih di layar utama.
              </span>
            </li>
          </ol>
        </div>

        <div>
          <h2 className="font-display text-lg font-semibold text-[#111318] flex items-center gap-2">
            <Share className="w-4 h-4 text-[#1D4ED8]" aria-hidden="true" />
            <span>02. iPhone &amp; iPad (Safari)</span>
          </h2>
          <ol className="mt-4 space-y-3 text-sm text-[#5F6672] leading-relaxed">
            <li className="flex gap-3">
              <span className="font-mono tabular-nums text-[#111318] font-medium">1.</span>
              <span>Pastikan halaman ini dibuka menggunakan browser Safari.</span>
            </li>
            <li className="flex gap-3">
              <span className="font-mono tabular-nums text-[#111318] font-medium">2.</span>
              <span>
                Ketuk ikon <strong className="text-[#111318] font-medium">Bagikan</strong> di bilah
                bawah Safari.
              </span>
            </li>
            <li className="flex gap-3">
              <span className="font-mono tabular-nums text-[#111318] font-medium">3.</span>
              <span>
                Pilih{' '}
                <strong className="text-[#111318] font-medium">Tambah ke Layar Utama</strong> dan
                ketuk <strong className="text-[#111318] font-medium">Tambah</strong>.
              </span>
            </li>
          </ol>
        </div>
      </div>

      {/* Store-readiness checklist for Capacitor packaging */}
      <div className="mt-10 border-t border-[#E6E8EC] pt-8">
        <h2 className="font-display text-base font-semibold text-[#111318] flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#1D4ED8]" aria-hidden="true" />
          <span>Kesiapan Rilis Play Store &amp; App Store (Capacitor)</span>
        </h2>
        <p className="mt-2 text-sm text-[#5F6672] leading-relaxed max-w-2xl">
          Proyek ini sudah menyertakan konfigurasi Capacitor (<span className="font-mono text-xs text-[#111318]">id.bibersih.app</span>),
          ikon adaptif &amp; maskable, area aman layar penuh (notch &amp; gesture bar), layar pemulihan
          error, serta halaman Kebijakan Privasi &amp; Ketentuan. Build akhir ke file{' '}
          <span className="font-mono text-xs text-[#111318]">.aab</span> dan{' '}
          <span className="font-mono text-xs text-[#111318]">.ipa</span> dilakukan di Android Studio
          dan Xcode menggunakan perintah <span className="font-mono text-xs text-[#111318]">npx cap add android / ios</span>.
        </p>

        {onOpenPrivacy && (
          <button
            type="button"
            onClick={onOpenPrivacy}
            className="mt-4 min-h-[40px] px-4 py-2 rounded-lg border border-[#E6E8EC] text-xs font-medium text-[#111318] hover:bg-[#F8F9FA] transition-colors cursor-pointer"
          >
            Buka Kebijakan Privasi &amp; Ketentuan
          </button>
        )}
      </div>
    </section>
  );
};
