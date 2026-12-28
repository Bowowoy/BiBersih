import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_BASE64_LENGTH = 3 * 1024 * 1024; // ~2.2 MB raw (client sends 512px JPEG preview)

// Simple in-memory sliding-window rate limiter to protect AI API quota
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 20;
const RATE_MAX_BUCKETS = 500;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(req: express.Request): boolean {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const bucket = rateBuckets.get(ip);

  if (!bucket || now > bucket.resetAt) {
    if (!bucket) {
      for (const [key, value] of rateBuckets.entries()) {
        if (now > value.resetAt) rateBuckets.delete(key);
      }
      if (rateBuckets.size >= RATE_MAX_BUCKETS) return false;
    }

    rateBuckets.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }

  if (bucket.count >= RATE_MAX_REQUESTS) {
    return false;
  }
  bucket.count += 1;
  return true;
}

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

function hasValidImageSignature(base64: string, mimeType: string): boolean {
  try {
    const header = Buffer.from(base64.slice(0, 24), 'base64');
    if (header.length < 12) return false;
    if (mimeType === 'image/png') {
      return header[0] === 0x89 && header[1] === 0x50 && header[2] === 0x4e && header[3] === 0x47;
    }
    if (mimeType === 'image/jpeg') {
      return header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
    }
    if (mimeType === 'image/webp') {
      return (
        header.subarray(0, 4).toString('ascii') === 'RIFF' &&
        header.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    }
    return false;
  } catch {
    return false;
  }
}

function validateImagePayload(body: unknown):
  | { ok: true; base64: string; mimeType: string }
  | { ok: false; status: number; message: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, status: 400, message: 'Permintaan tidak valid.' };
  }
  const data = body as { imageBase64?: unknown; mimeType?: unknown };
  if (typeof data.imageBase64 !== 'string' || !data.imageBase64.trim()) {
    return { ok: false, status: 400, message: 'Data gambar wajib dikirim.' };
  }
  if (typeof data.mimeType !== 'string' || !ALLOWED_MIME_TYPES.has(data.mimeType)) {
    return {
      ok: false,
      status: 400,
      message: 'Format gambar harus PNG, JPG, atau WEBP.',
    };
  }
  const cleaned = data.imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();
  if (!cleaned || cleaned.length > MAX_BASE64_LENGTH) {
    return {
      ok: false,
      status: 413,
      message: 'Ukuran pratinjau gambar terlalu besar untuk deteksi otomatis.',
    };
  }
  if (!hasValidImageSignature(cleaned, data.mimeType)) {
    return {
      ok: false,
      status: 400,
      message: 'Isi berkas gambar tidak valid.',
    };
  }
  return { ok: true, base64: cleaned, mimeType: data.mimeType };
}

function mapGeminiError(error: unknown): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error);
  const lower = raw.toLowerCase();
  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 403,
      message:
        'Layanan deteksi otomatis tidak tersedia sementara. Gunakan kuas manual untuk menghapus watermark.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429')) {
    return {
      status: 429,
      message:
        'Batas permintaan AI sementara tercapai. Tunggu beberapa saat atau gunakan kuas manual.',
    };
  }
  return {
    status: 502,
    message: 'Gagal memproses deteksi watermark saat ini. Coba lagi atau gunakan kuas manual.',
  };
}

function clampBox(value: unknown, fallback: number): number {
  const num = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.max(0, Math.min(1000, Math.round(num)));
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('TIMEOUT')), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Baseline security headers (avoid X-Frame-Options so AI Studio preview iframe works)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    next();
  });

  app.use((req, res, next) => {
    if (req.get('Origin') !== 'https://localhost') {
      next();
      return;
    }

    res.setHeader('Access-Control-Allow-Origin', 'https://localhost');
    res.setHeader('Vary', 'Origin');
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      aiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  app.post('/api/images/detect-watermarks', async (req, res) => {
    if (!checkRateLimit(req)) {
      res.status(429).json({
        error: 'Terlalu banyak permintaan dalam 1 menit. Tunggu sebentar lalu coba lagi.',
      });
      return;
    }

    const validated = validateImagePayload(req.body);
    if (!validated.ok) {
      res.status(validated.status).json({ error: validated.message });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Layanan AI belum dikonfigurasi. Gunakan kuas manual untuk menghapus watermark.',
      });
      return;
    }

    try {
      const interaction = await withTimeout(
        ai.interactions.create({
          model: 'gemini-3.5-flash-lite',
          store: false,
          system_instruction:
            'Pendeteksi watermark cepat. Cari teks/logo overlay semi-transparan atau berulang (skala 0-1000). Jika tidak ada, kembalikan hasWatermark false dan array kosong.',
          input: [
            {
              type: 'image',
              mime_type: validated.mimeType,
              data: validated.base64,
            },
            {
              type: 'text',
              text: 'Deteksi semua watermark pada gambar ini dan berikan summary singkat bahasa Indonesia.',
            },
          ],
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                hasWatermark: { type: 'boolean' },
                summary: { type: 'string' },
                watermarkRegions: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      ymin: { type: 'integer' },
                      xmin: { type: 'integer' },
                      ymax: { type: 'integer' },
                      xmax: { type: 'integer' },
                      label: { type: 'string' },
                      polarity: { type: 'string' },
                    },
                    required: ['ymin', 'xmin', 'ymax', 'xmax', 'label', 'polarity'],
                  },
                },
              },
              required: ['hasWatermark', 'summary', 'watermarkRegions'],
            },
          },
        }),
        12_000
      );

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Respons deteksi watermark kosong. Silakan coba lagi.' });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        hasWatermark?: boolean;
        summary?: string;
        watermarkRegions?: Array<{
          ymin?: number;
          xmin?: number;
          ymax?: number;
          xmax?: number;
          label?: string;
          polarity?: string;
        }>;
      };

      const regions = Array.isArray(parsed.watermarkRegions)
        ? parsed.watermarkRegions
            .slice(0, 12)
            .map((r) => {
              const ymin = clampBox(r.ymin, 0);
              const xmin = clampBox(r.xmin, 0);
              const ymax = clampBox(r.ymax, 0);
              const xmax = clampBox(r.xmax, 0);
              return {
                ymin: Math.min(ymin, ymax),
                xmin: Math.min(xmin, xmax),
                ymax: Math.max(ymin, ymax),
                xmax: Math.max(xmin, xmax),
                label: typeof r.label === 'string' && r.label.trim() ? r.label.trim() : 'Watermark',
                polarity:
                  r.polarity === 'light' || r.polarity === 'dark' ? r.polarity : 'mixed',
              };
            })
            .filter((r) => r.ymax - r.ymin >= 8 && r.xmax - r.xmin >= 8)
        : [];

      res.json({
        hasWatermark: Boolean(parsed.hasWatermark && regions.length > 0),
        summary:
          typeof parsed.summary === 'string' && parsed.summary.trim()
            ? parsed.summary.trim()
            : regions.length > 0
              ? `Terdeteksi ${regions.length} area watermark pada foto.`
              : 'Tidak ditemukan watermark yang mencolok pada foto.',
        watermarkRegions: regions,
      });
    } catch (error) {
      if (error instanceof Error && error.message === 'TIMEOUT') {
        res.status(504).json({
          error: 'Deteksi watermark terlalu lama. Gunakan Kuas Hapus Watermark untuk hasil instan.',
        });
        return;
      }
      const mapped = mapGeminiError(error);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { maxAge: '1h' }));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Endpoint tidak ditemukan.' });
        return;
      }
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(503).send('Aplikasi belum dibangun. Jalankan npm run build.');
      }
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BiBersih server berjalan di http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Gagal memulai server BiBersih:', err);
  process.exit(1);
});
