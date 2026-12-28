import React from 'react';
import { ArrowUpRight, Download, Trash2 } from 'lucide-react';
import type { LocalHistoryItem } from '../types';
import { EDIT_MODES } from '../lib/constants';
import { sanitizeDownloadFilename, triggerBlobDownload } from '../lib/nativeBridge';

interface HistoryViewProps {
  items: LocalHistoryItem[];
  onReopen: (item: LocalHistoryItem) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
  onGoToEditor: () => void;
}

function formatTime(ts: number): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  items,
  onReopen,
  onDelete,
  onClearAll,
  onGoToEditor,
}) => {
  const modeLabel = (id: string) => EDIT_MODES.find((m) => m.id === id)?.label ?? id;

  const handleQuickDownload = async (item: LocalHistoryItem) => {
    try {
      const res = await fetch(item.resultDataUrl);
      const blob = await res.blob();
      triggerBlobDownload(blob, sanitizeDownloadFilename(item.fileName));
    } catch {
      const a = document.createElement('a');
      a.href = item.resultDataUrl;
      a.download = sanitizeDownloadFilename(item.fileName);
      a.click();
    }
  };

  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
      <div className="flex items-end justify-between gap-4 border-b border-[#E6E8EC] pb-5">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#111318] text-balance">
            Riwayat Edit Lokal
          </h1>
          <p className="mt-1.5 text-sm text-[#5F6672]">
            Tersimpan sementara di perangkat ini untuk privasi penuh.
          </p>
        </div>

        {items.length > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            className="min-h-[40px] px-3 py-2 text-xs font-medium text-[#DC2626] hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Hapus Semua
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="py-20 text-center max-w-md mx-auto">
          <p className="font-display text-lg font-medium text-[#111318]">
            Belum ada foto yang disimpan
          </p>
          <p className="mt-2 text-sm text-[#5F6672]">
            Setiap hasil yang selesai diproses akan muncul otomatis di sini agar mudah dibuka dan
            diunduh kembali.
          </p>
          <button
            type="button"
            onClick={onGoToEditor}
            className="mt-6 min-h-[44px] px-5 py-2.5 rounded-lg bg-[#111318] text-white text-sm font-medium hover:bg-[#232730] active:scale-[0.98] transition-[background-color,transform] cursor-pointer"
          >
            Buka Editor Foto
          </button>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {items.map((item) => {
            const isTransparent = item.bgColor === 'transparent' && item.mode !== 'remove_watermark';
            return (
              <article
                key={item.id}
                className="group flex flex-col border-b border-[#E6E8EC] pb-4"
              >
                <button
                  type="button"
                  onClick={() => onReopen(item)}
                  className={`relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-[#E6E8EC] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1D4ED8] ${
                    isTransparent ? 'checkerboard-bg' : 'bg-[#F8F9FA]'
                  }`}
                  style={!isTransparent ? { backgroundColor: item.bgColor } : undefined}
                >
                  <img
                    src={item.resultDataUrl}
                    alt={item.fileName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain transition-transform duration-200 group-hover:scale-[1.03]"
                  />
                </button>

                <div className="mt-3 flex-1">
                  <p className="text-sm font-medium text-[#111318] truncate">{item.fileName}</p>
                  <p className="mt-0.5 text-xs text-[#5F6672] flex items-center gap-1.5 flex-wrap">
                    <span>{modeLabel(item.mode)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {item.width}×{item.height}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatTime(item.createdAt)}</span>
                  </p>
                </div>

                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onReopen(item)}
                    className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E6E8EC] text-xs font-medium text-[#111318] hover:bg-[#F8F9FA] transition-colors cursor-pointer"
                  >
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Buka</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickDownload(item)}
                    className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-[#E6E8EC] text-[#111318] hover:bg-[#F8F9FA] transition-colors cursor-pointer"
                    aria-label={`Unduh ${item.fileName}`}
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(item.id)}
                    className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-[#E6E8EC] text-[#5F6672] hover:text-[#DC2626] hover:bg-red-50 transition-colors cursor-pointer"
                    aria-label={`Hapus ${item.fileName}`}
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
