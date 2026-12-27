import dotenv from 'dotenv';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function getSchemaAndPrompt(mode: 'nota' | 'shareloct' | 'contact') {
  if (mode === 'nota') {
    return {
      systemInstruction:
        'Anda adalah asisten ekstraksi data nota/faktur pengiriman barang Indonesia. Baca gambar nota dengan teliti dan kembalikan JSON terstruktur saja.',
      prompt:
        'Ekstrak data dari gambar nota/proforma invoice/struk ini: 1) nominal: ambil angka TOTAL akhir SETELAH dikurangi DISKON/potongan (contoh jika tertulis HARGA NORMAL Rp 7.785.000, DISKON Rp 70.000, TOTAL Rp 7.715.000 maka isi 7715000, BUKAN harga normal/subtotal), tetap sebelum dikurangi DP bila ada baris DP terpisah; jika tidak terbaca isi 0. 2) dp: nominal DP / uang muka yang sudah dibayar jika tertulis di nota dalam angka bulat Rupiah (isi 0 jika tidak ada DP). 3) isLunas: true HANYA jika di nota tertulis jelas stempel/status LUNAS atau PAID dengan sisa tagihan 0, selain itu false. 4) nama: nama penerima tepat di bawah/setelah tulisan "Kepada Yth." atau "Kepada Yang Terhormat" atau "Kepada" (contoh: SADI WIDIANTO). JANGAN mengambil nama pengirim/kop nota atau judul invoice; kosongkan jika tidak tercantum. 5) nomer: nomor HP penerima jika tercantum (kosongkan jika tidak ada). 6) alamat: alamat/lokasi penerima tepat di bawah nama pada blok "Kepada Yth.", termasuk baris yang diawali "KEC." / "Kecamatan" / "JL." / "DESA" / "KAB." / "KOTA" (contoh: KEC. RANDUAGUNG LMJ); kosongkan jika tidak ada. 7) summary: ringkasan singkat 1 baris dalam bahasa Indonesia.',
      schema: {
        type: 'object',
        properties: {
          nominal: { type: 'integer', description: 'Total akhir nota setelah dikurangi diskon dalam Rupiah (bilangan bulat)' },
          dp: { type: 'integer', description: 'Nominal DP / uang muka jika ada dalam Rupiah (bilangan bulat)' },
          isLunas: { type: 'boolean', description: 'Apakah nota bertanda LUNAS' },
          nama: { type: 'string', description: 'Nama pelanggan/penerima pada blok Kepada Yth. bila ada' },
          nomer: { type: 'string', description: 'Nomor HP penerima bila ada' },
          alamat: { type: 'string', description: 'Alamat penerima (termasuk KEC./JL./DESA) dari blok Kepada Yth. bila ada' },
          summary: { type: 'string', description: 'Ringkasan singkat hasil pembacaan nota' },
        },
        required: ['nominal', 'dp', 'isLunas', 'nama', 'nomer', 'alamat', 'summary'],
      },
    };
  }

  if (mode === 'shareloct') {
    return {
      systemInstruction:
        'Anda adalah asisten ekstraksi alamat dari tangkapan layar share location (WhatsApp, Google Maps, Grab/Gojek) atau teks lokasi. Kembalikan JSON terstruktur saja.',
      prompt:
        'Ekstrak informasi lokasi dari gambar atau teks shareloct ini untuk kurir pengiriman. 1) alamat: alamat lengkap termasuk nama toko/gedung, jalan, kelurahan/kecamatan, kota, dan koordinat atau link maps bila terlihat. 2) coordinates: koordinat lintang,bujur bila terlihat (kosongkan jika tidak ada). 3) nama: nama tempat/toko tujuan jika jelas terlihat sebagai nama tujuan (kosongkan jika hanya nama jalan atau teks UI). 4) summary: ringkasan singkat 1 baris dalam bahasa Indonesia.',
      schema: {
        type: 'object',
        properties: {
          alamat: { type: 'string', description: 'Alamat lengkap siap kirim untuk kurir' },
          coordinates: { type: 'string', description: 'Koordinat lintang dan bujur bila ada' },
          nama: { type: 'string', description: 'Nama tempat/toko tujuan bila ada' },
          summary: { type: 'string', description: 'Ringkasan singkat hasil pembacaan lokasi' },
        },
        required: ['alamat', 'coordinates', 'nama', 'summary'],
      },
    };
  }

  return {
    systemInstruction:
      'Anda adalah asisten ekstraksi nomor telepon dan nama kontak dari gambar tangkapan layar WhatsApp, kartu nama, atau teks kontak. Kembalikan JSON terstruktur saja.',
    prompt:
      'Ekstrak nomor HP dan nama kontak/penerima dari gambar atau teks kontak ini. 1) nomer: nomor HP utama yang terlihat dalam format lokal Indonesia (contoh 081234567890). 2) nama: nama asli orang/toko/kontak tersebut (ABAIKAN jam layar HP seperti 09:41, tulisan UI seperti Info kontak, Ponsel, Akun Bisnis, Tersimpan, Terakhir dilihat; kosongkan jika memang tidak ada nama). 3) summary: ringkasan singkat 1 baris dalam bahasa Indonesia.',
    schema: {
      type: 'object',
      properties: {
        nomer: { type: 'string', description: 'Nomor HP penerima' },
        nama: { type: 'string', description: 'Nama penerima/kontak bila terlihat' },
        summary: { type: 'string', description: 'Ringkasan singkat hasil pembacaan kontak' },
      },
      required: ['nomer', 'nama', 'summary'],
    },
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/extract', async (req, res) => {
    try {
      const { mode, imageBase64, mimeType, text } = req.body ?? {};

      if (mode !== 'nota' && mode !== 'shareloct' && mode !== 'contact') {
        res.status(400).json({ error: 'Mode ekstraksi tidak valid.' });
        return;
      }

      const hasImage = typeof imageBase64 === 'string' && imageBase64.length > 0;
      const hasText = typeof text === 'string' && text.trim().length > 0;

      if (!hasImage && !hasText) {
        res.status(400).json({ error: 'Harap unggah gambar atau masukkan teks terlebih dahulu.' });
        return;
      }

      const normalizedMime =
        typeof mimeType === 'string' && mimeType.toLowerCase() === 'image/jpg'
          ? 'image/jpeg'
          : typeof mimeType === 'string'
            ? mimeType.toLowerCase()
            : 'image/jpeg';

      if (hasImage && !ALLOWED_MIME_TYPES.has(normalizedMime)) {
        res.status(400).json({ error: 'Format gambar harus PNG, JPG, WEBP, atau GIF.' });
        return;
      }

      const ai = getGeminiClient();
      const { systemInstruction, prompt, schema } = getSchemaAndPrompt(mode);

      const contentBlocks: Array<
        | { type: 'image'; mime_type: string; data: string }
        | { type: 'text'; text: string }
      > = [];

      if (hasImage) {
        const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
        contentBlocks.push({
          type: 'image',
          mime_type: normalizedMime,
          data: cleanBase64,
        });
      }

      contentBlocks.push({
        type: 'text',
        text: hasText ? `${prompt}\n\nTeks masukan:\n${text.trim()}` : prompt,
      });

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: contentBlocks,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema,
        },
        store: false,
      });

      const rawOutput = interaction.output_text?.trim();
      if (!rawOutput) {
        res.status(502).json({ error: 'Model tidak mengembalikan hasil pembacaan. Coba gambar yang lebih jelas.' });
        return;
      }

      const parsed = JSON.parse(rawOutput);
      res.json({ ok: true, data: parsed });
    } catch (error) {
      const err = error as { message?: string; status?: number };
      const message = err?.message || 'Terjadi kesalahan saat memproses file.';

      if (message === 'GEMINI_API_KEY_MISSING') {
        res.status(500).json({
          error: 'API key Gemini belum dikonfigurasi di Settings > Secrets.',
        });
        return;
      }

      if (err?.status === 403 || message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')) {
        res.status(403).json({
          error: 'API key Gemini tidak valid atau belum aktif. Periksa Settings > Secrets.',
        });
        return;
      }

      if (err?.status === 429 || message.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error: 'Batas permintaan API tercapai sementara. Tunggu beberapa saat lalu coba lagi.',
        });
        return;
      }

      console.error('Extract endpoint error:', error);
      res.status(500).json({
        error: 'Gagal membaca gambar secara otomatis. Pastikan gambar jelas atau isi secara manual.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      plugins: hmrDisabled
        ? [
            {
              name: 'skip-vite-ws-when-hmr-disabled',
              enforce: 'post',
              transform(code, id) {
                if (id.includes('/vite/dist/client/client.mjs')) {
                  return code.replace(
                    'transport.connect(createHMRHandler(handleMessage));',
                    '/* HMR disabled */'
                  );
                }
                return null;
              },
            },
          ]
        : [],
      server: {
        middlewareMode: true,
        ...(hmrDisabled ? { ws: false } : {}),
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
