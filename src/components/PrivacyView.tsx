import React, { useState } from 'react';
import { ShieldCheck, Trash2 } from 'lucide-react';

interface PrivacyViewProps {
  historyCount: number;
  cachedModels: { fast: boolean; hq: boolean };
  onClearHistory: () => void;
  onClearModelCache: () => Promise<void>;
  onBackToEditor: () => void;
}

export const PrivacyView: React.FC<PrivacyViewProps> = ({
  historyCount,
  cachedModels,
  onClearHistory,
  onClearModelCache,
  onBackToEditor,
}) => {
  const [isClearingCache, setIsClearingCache] = useState(false);

  const handleClearCache = async () => {
    setIsClearingCache(true);
    try {
      await onClearModelCache();
    } finally {
      setIsClearingCache(false);
    }
  };

  const hasCachedModel = cachedModels.fast || cachedModels.hq;

  return (
    <section className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
      <div className="border-b border-[#E6E8EC] pb-6">
        <div className="inline-flex items-center gap-2 text-xs font-medium text-[#1D4ED8] mb-2">
          <ShieldCheck className="w-4 h-4" aria-hidden="true" />
          <span>Transparansi Data &amp; Kepatuhan Toko Aplikasi</span>
        </div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#111318] text-balance">
          Kebijakan Privasi &amp; Ketentuan
        </h1>
        <p className="mt-2 text-xs text-[#5F6672]">
          Terakhir diperbarui: Desember 2026 · Berlaku untuk aplikasi web, Android, dan iOS
          BiBersih.
        </p>
      </div>

      <div className="mt-8 space-y-8 text-sm text-[#5F6672] leading-relaxed">
        <div>
          <h2 className="font-display text-base font-semibold text-[#111318]">
            1. Pemrosesan Foto di Perangkat Anda
          </h2>
          <p className="mt-2">
            Fitur <strong className="font-medium text-[#111318]">Hapus Latar</strong> berjalan
            sepenuhnya secara lokal di perangkat Anda menggunakan model AI offline. Foto asli dan
            hasil PNG transparan tidak diunggah maupun disimpan ke server kami.
          </p>
        </div>

        <div>
          <h2 className="font-display text-base font-semibold text-[#111318]">
            2. Deteksi Watermark Otomatis (Opsional)
          </h2>
          <p className="mt-2">
            Hanya ketika Anda secara eksplisit menekan{' '}
            <strong className="font-medium text-[#111318]">Deteksi &amp; Hapus Watermark</strong>{' '}
            atau <strong className="font-medium text-[#111318]">Bersihkan Keduanya</strong>,
            pratinjau foto berukuran kecil (maksimal 512 px) dikirim sementara ke server proxy kami
            untuk menentukan koordinat area watermark. Pratinjau tidak disimpan untuk pelatihan
            model maupun riwayat server. Jika Anda memilih mode kuas manual, tidak ada data foto
            yang meninggalkan perangkat.
          </p>
        </div>

        <div>
          <h2 className="font-display text-base font-semibold text-[#111318]">
            3. Penyimpanan Lokal &amp; Data Cache AI
          </h2>
          <p className="mt-2">
            Riwayat edit (maksimal 8 pratinjau ringkas) dan model AI offline disimpan di memori
            browser/aplikasi perangkat Anda saja. Anda memegang kendali penuh untuk menghapus
            seluruh data lokal tersebut kapan saja melalui tombol di bawah ini.
          </p>

          <div className="mt-4 flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              disabled={historyCount === 0}
              onClick={onClearHistory}
              className="min-h-[42px] px-4 py-2 rounded-lg border border-[#E6E8EC] text-xs font-medium text-[#111318] inline-flex items-center justify-center gap-2 hover:bg-[#F8F9FA] disabled:opacity-45 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5 text-[#DC2626]" aria-hidden="true" />
              <span>Hapus Riwayat Lokal ({historyCount})</span>
            </button>

            <button
              type="button"
              disabled={!hasCachedModel || isClearingCache}
              onClick={() => void handleClearCache()}
              className="min-h-[42px] px-4 py-2 rounded-lg border border-[#E6E8EC] text-xs font-medium text-[#111318] inline-flex items-center justify-center gap-2 hover:bg-[#F8F9FA] disabled:opacity-45 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5 text-[#DC2626]" aria-hidden="true" />
              <span>
                {isClearingCache
                  ? 'Menghapus cache AI...'
                  : hasCachedModel
                    ? 'Hapus Cache Model AI'
                    : 'Cache Model Kosong'}
              </span>
            </button>
          </div>
        </div>

        <div>
          <h2 className="font-display text-base font-semibold text-[#111318]">
            4. Izin Perangkat &amp; Iklan Web (Google AdSense)
          </h2>
          <p className="mt-2">
            BiBersih hanya meminta akses kamera atau galeri saat Anda memilih foto untuk diedit.
            Kami tidak mengakses lokasi GPS, kontak, atau mikrofon. Pada versi web, BiBersih
            menampilkan slot iklan non-intrusif melalui Google AdSense yang dapat menggunakan
            cookie pihak ketiga sesuai kebijakan privasi Google. Pada versi aplikasi native
            (Android/iOS), slot AdSense web tidak dimuat.
          </p>
        </div>

        <div>
          <h2 className="font-display text-base font-semibold text-[#111318]">
            5. Ketentuan Penggunaan
          </h2>
          <p className="mt-2">
            Anda menyatakan memiliki hak atau izin sah atas setiap foto yang Anda edit dengan
            BiBersih. Fitur pembersih watermark hanya ditujukan untuk memulihkan foto pribadi,
            desain milik sendiri, atau aset yang Anda miliki lisensinya—dilarang digunakan untuk
            melanggar hak cipta pihak lain.
          </p>
        </div>

        <div className="border-t border-[#E6E8EC] pt-6">
          <h2 className="font-display text-base font-semibold text-[#111318]">
            6. Kontak Pengembang
          </h2>
          <p className="mt-2">
            Untuk pertanyaan privasi atau permintaan dukungan pengguna sebelum rilis Play Store /
            App Store, perbarui alamat kontak resmi Anda di halaman ini (contoh:{' '}
            <span className="font-mono text-xs text-[#111318]">dukungan@bibersih.app</span>).
          </p>
          <button
            type="button"
            onClick={onBackToEditor}
            className="mt-5 min-h-[42px] px-4 py-2 rounded-lg bg-[#111318] text-white text-xs font-medium hover:bg-[#232730] transition-colors cursor-pointer"
          >
            Kembali ke Editor
          </button>
        </div>
      </div>
    </section>
  );
};
