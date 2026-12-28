# BiBersih

BiBersih adalah aplikasi web PWA untuk mengedit foto langsung dari browser. Aplikasi mendukung penghapusan latar belakang secara lokal, deteksi dan penghapusan watermark dengan bantuan AI, kuas manual untuk area yang perlu diperbaiki, riwayat lokal, serta instalasi di Android dan iOS.

## Fitur Utama

- **Hapus latar belakang** dengan model AI `@imgly/background-removal`
- **Model Cepat dan Detail** untuk menyeimbangkan kecepatan dan kualitas
- **Deteksi watermark** melalui Gemini API dengan pemrosesan fallback manual
- **Kuas hapus latar dan watermark** untuk koreksi area tertentu
- **Latar transparan atau latar berwarna** setelah objek dipotong
- **Unduh dan bagikan gambar** dari browser atau aplikasi native
- **Riwayat edit lokal** sebanyak hingga 8 hasil ringkas
- **PWA offline** dengan cache model AI, aset aplikasi, dan font
- **Antarmuka responsif** untuk desktop, Android, dan iOS

## Teknologi

- React 19 + TypeScript
- Vite 8
- Tailwind CSS 4
- Express
- `@imgly/background-removal` dan ONNX Runtime Web
- Google Gemini API
- vite-plugin-pwa
- WebP, JPEG, dan PNG

## Persyaratan

- Node.js 22 atau lebih baru
- npm atau Bun
- Kunci Gemini API jika fitur deteksi watermark otomatis akan digunakan

Deteksi background tetap dapat dijalankan secara lokal. Model AI background akan diunduh saat pertama kali dipakai, lalu disimpan di cache browser/aplikasi untuk penggunaan offline.

## Instalasi dan Pengembangan

```bash
npm install
cp .env.example .env
npm run dev
```

Aplikasi pengembangan tersedia di `http://localhost:3000`.

Jika menggunakan Bun:

```bash
bun install
cp .env.example .env
bun run dev
```

## Konfigurasi Lingkungan

Salin `.env.example` menjadi `.env`, lalu sesuaikan nilai yang diperlukan.

| Variabel | Wajib | Keterangan |
| --- | --- | --- |
| `GEMINI_API_KEY` | Untuk deteksi otomatis | Kunci API Gemini untuk endpoint deteksi watermark |
| `APP_URL` | Opsional | URL hosting aplikasi untuk integrasi AI Studio atau callback |
| `PORT` | Opsional | Port server, default `3000` |
| `VITE_API_BASE_URL` | Untuk APK native | URL publik server API BiBersih yang dipakai untuk deteksi watermark otomatis |
| `VITE_ADSENSE_CLIENT_ID` | Opsional | Client ID Google AdSense pada versi web |
| `VITE_ADSENSE_SLOT_FOOTER` | Opsional | Slot AdSense untuk banner footer |

Tanpa `GEMINI_API_KEY`, server tetap berjalan dan kuas manual tetap tersedia. Nilai `VITE_*` digunakan saat proses build frontend.

## Build dan Jalankan Produksi

```bash
npm run build
npm start
```

Server Express menyajikan `dist/` di mode produksi dan tersedia di `http://localhost:3000`. Ubah port dengan:

```bash
PORT=8080 npm start
```

## APK Android

APK Android tanpa tanda tangan tidak dapat dipasang. Untuk sideload tanpa membuat atau menyimpan keystore pribadi, gunakan build debug; Gradle menandatangani APK otomatis dengan debug key lokal:

```bash
npm install
npm run android:add # jalankan sekali untuk membuat folder android/
npm run android:sideload
```

Persyaratan build Android: Node.js 24+, JDK 21+, dan Android SDK (disarankan melalui Android Studio). APK siap dipindahkan ke perangkat tersedia di `android/app/build/outputs/apk/debug/app-debug.apk`. Di Android, izinkan instalasi dari sumber tempat APK dibuka jika diminta. Build berikutnya dapat dijalankan lagi dengan `npm run android:sideload`.

APK release harus ditandatangani dengan keystore milik distributor. Simpan file keystore di luar repository dan set environment variable berikut sebelum build; jangan commit keystore maupun rahasianya:

```bash
export ANDROID_KEYSTORE_PATH="/path/aman/bibersih-release.jks"
export ANDROID_KEYSTORE_PASSWORD="..."
export ANDROID_KEY_ALIAS="..."
export ANDROID_KEY_PASSWORD="..."
npm run android:release
```

APK release ada di `android/app/build/outputs/apk/release/app-release.apk`. Build release akan gagal dengan pesan yang jelas jika signing belum disetel. Jaga backup keystore: pembaruan aplikasi yang sudah didistribusikan perlu ditandatangani dengan kunci yang sama.

Fitur hapus latar tetap diproses di perangkat. Deteksi watermark otomatis memerlukan server API terpisah; set `VITE_API_BASE_URL` ke URL publik server saat build APK, dan konfigurasi `GEMINI_API_KEY` di server tersebut. Server mengizinkan origin native Android Capacitor `https://localhost`. Jika base URL belum diisi, aplikasi memberi tahu bahwa deteksi otomatis tidak tersedia dan kuas manual tetap bisa digunakan.

## Skrip Package

| Perintah | Keterangan |
| --- | --- |
| `npm run dev` | Menjalankan server Express dengan middleware Vite |
| `npm run build` | Membuat build produksi ke `dist/` |
| `npm start` | Menjalankan server produksi |
| `npm run preview` | Menjalankan preview Vite |
| `npm run lint` | Memeriksa tipe TypeScript |
| `npm run clean` | Menghapus `dist/` dan `server.js` |
| `npm run android:add` | Membuat proyek Android Capacitor (sekali saja) |
| `npm run android:sync` | Build web dan sinkronkan aset/plugin Android |
| `npm run android:debug` | Membuat APK debug bertanda tangan debug otomatis |
| `npm run android:sideload` | Alias untuk membuat APK debug yang siap dipasang tanpa keystore pribadi |
| `npm run android:release` | Membuat APK release yang signed dengan variabel environment signing |

## Endpoint API

### Pemeriksaan kesehatan

```http
GET /api/health
```

Mengembalikan status server dan apakah `GEMINI_API_KEY` sudah dikonfigurasi.

### Deteksi watermark

```http
POST /api/images/detect-watermarks
Content-Type: application/json
```

Body:

```json
{
  "imageBase64": "<base64 tanpa atau dengan prefix data:image>",
  "mimeType": "image/jpeg"
}
```

Endpoint menerima PNG, JPEG, atau WebP, membatasi pratinjau gambar, dan menerapkan rate limit 20 permintaan per IP dalam 60 detik.

## Batas Berkas Gambar

- Format: PNG, JPG/JPEG, atau WebP
- Ukuran maksimum: 12 MB
- Ukuran kerja: diperkecil hingga maksimum 2048 px pada sisi terpanjang
- Pratinjau deteksi watermark: dikompres menjadi JPEG maksimum 512 px

## Struktur Utama

```text
src/
  components/       Komponen UI editor, riwayat, instalasi PWA, privasi, dan iklan
  hooks/            Status koneksi dan kemampuan instalasi PWA
  lib/              Pemrosesan gambar, model AI, history, AdSense, dan native bridge
  assets/           Contoh foto dan aset aplikasi
  App.tsx           Alur utama aplikasi
  main.tsx          Entry React
public/             Ikon PWA, manifest aset pendukung, dan ads.txt
server.ts           Server Express, API Gemini, dan penyajian Vite/produksi
vite.config.ts      Build Vite, PWA, dan cache Workbox
capacitor.config.ts Konfigurasi pembungkus Android/iOS
```

## PWA dan Platform Native

Vite PWA mendaftarkan service worker dan manifest `BiBersih` secara otomatis. Konfigurasi Capacitor menggunakan:

- App ID: `id.bibersih.app`
- App name: `BiBersih`
- Web directory: `dist`

Build web terlebih dahulu sebelum menyinkronkan atau membuka proyek native yang dikelola oleh pipeline/alat Capacitor.

## Privasi dan Penyimpanan

- Pemrosesan hapus latar berjalan di perangkat.
- Deteksi watermark otomatis hanya mengirim pratinjau kecil saat fitur tersebut dipanggil.
- Hasil dan riwayat edit disimpan di penyimpanan lokal browser/aplikasi.
- Model AI offline dan riwayat dapat dihapus dari halaman Privasi.
- Versi native tidak memuat slot AdSense web.

Foto hasil harus digunakan sesuai hak atau izin yang dimiliki pengguna. Pembaca atau kontributor sebaiknya tidak menggunakan fitur penghapusan watermark untuk melanggar hak cipta.

## Lisensi

Belum ada file lisensi dalam repositori ini. Tambahkan lisensi sebelum mendistribusikan atau memakai ulang proyek secara publik.
