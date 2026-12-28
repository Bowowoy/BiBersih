import type { BgSwatch, EditMode, SamplePhoto } from '../types';

export const SAMPLE_PHOTOS: SamplePhoto[] = [
  {
    id: 'headphones',
    title: 'Headphone Studio',
    caption: 'Uji hapus latar produk',
    src: '/src/assets/images/sample_product_headphones_1798427002232.jpg',
    defaultMode: 'remove_bg',
    aspectClass: 'aspect-[4/3]',
  },
  {
    id: 'portrait',
    title: 'Potret Studio',
    caption: 'Uji detail tepi rambut',
    src: '/src/assets/images/sample_portrait_studio_1798427002083.jpg',
    defaultMode: 'remove_bg',
    aspectClass: 'aspect-[4/3]',
  },
  {
    id: 'cafe-watermark',
    title: 'Kafe Ber-Watermark',
    caption: 'Uji hapus teks SAMPLE',
    src: '/src/assets/images/sample_cafe_watermarked_1798427003259.jpg',
    defaultMode: 'remove_watermark',
    aspectClass: 'aspect-[4/3]',
  },
];

export const BG_SWATCHES: BgSwatch[] = [
  { id: 'transparent', label: 'Transparan', value: 'transparent' },
  { id: 'white', label: 'Putih', value: '#FFFFFF' },
  { id: 'soft-gray', label: 'Abu Lembut', value: '#F1F3F5' },
  { id: 'charcoal', label: 'Hitam', value: '#111318' },
  { id: 'cobalt', label: 'Biru Studio', value: '#1D4ED8' },
  { id: 'sand', label: 'Krem Hangat', value: '#F3ECE1' },
];

export const EDIT_MODES: Array<{ id: EditMode; label: string; desc: string }> = [
  {
    id: 'remove_bg',
    label: 'Hapus Latar',
    desc: 'Hasil PNG transparan bersih siap ganti warna latar.',
  },
  {
    id: 'remove_watermark',
    label: 'Hapus Watermark',
    desc: 'Deteksi otomatis teks/logo overlay lalu rekonstruksi halus.',
  },
  {
    id: 'both',
    label: 'Keduanya',
    desc: 'Bersihkan watermark terlebih dahulu lalu hapus latar belakang.',
  },
];

export const MODEL_SIZE_ESTIMATES = {
  fast: '~40 MB',
  hq: '~84 MB',
} as const;
