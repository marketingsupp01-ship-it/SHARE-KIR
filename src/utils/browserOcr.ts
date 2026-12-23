import Tesseract from 'tesseract.js';
import { prepareNotaOcrImages, prepareSimpleOcrImage } from './imagePreprocess';
import {
  parseContactOcrText,
  parseNotaOcrText,
  parseShareloctOcrText,
} from './ocrParser';

async function createOcrWorker(): Promise<Tesseract.Worker> {
  try {
    return await Tesseract.createWorker('ind+eng');
  } catch {
    return await Tesseract.createWorker('eng');
  }
}

export async function extractImageInBrowser(
  mode: 'nota' | 'shareloct' | 'contact',
  imageDataUrl: string
) {
  if (typeof Tesseract?.createWorker !== 'function') {
    throw new Error('Mesin pembaca gambar browser tidak tersedia.');
  }

  let worker: Tesseract.Worker | null = null;
  try {
    worker = await createOcrWorker();
    await worker.setParameters({
      preserve_interword_spaces: '1',
    });

    if (mode === 'nota') {
      const prepared = await prepareNotaOcrImages(imageDataUrl);

      // Run targeted cropped passes first for landscape invoices (much higher accuracy than full table scan)
      let headerText = '';
      let totalsText = '';

      if (prepared.isLandscape && prepared.headerCropDataUrl && prepared.totalsCropDataUrl) {
        await worker.setParameters({
          tessedit_pageseg_mode: Tesseract.PSM.SINGLE_BLOCK,
        });
        const headerRes = await worker.recognize(prepared.headerCropDataUrl);
        headerText = headerRes.data.text || '';

        const totalsRes = await worker.recognize(prepared.totalsCropDataUrl);
        totalsText = totalsRes.data.text || '';
      }

      // Parse cropped regions first
      const cropCombined = [headerText, totalsText].filter(Boolean).join('\n');
      const cropParsed = cropCombined ? parseNotaOcrText(cropCombined) : null;

      // Also run full image pass if any required field is missing (or portrait/thermal receipt)
      let fullParsed: ReturnType<typeof parseNotaOcrText> | null = null;
      if (
        !cropParsed ||
        cropParsed.nominal <= 0 ||
        !cropParsed.nama ||
        !cropParsed.alamat
      ) {
        await worker.setParameters({
          tessedit_pageseg_mode: Tesseract.PSM.AUTO,
        });
        const fullRes = await worker.recognize(prepared.fullDataUrl);
        fullParsed = parseNotaOcrText(fullRes.data.text || '');
      }

      if (cropParsed && fullParsed) {
        const nominal = cropParsed.nominal > 0 ? cropParsed.nominal : fullParsed.nominal;
        const dp = cropParsed.dp > 0 ? cropParsed.dp : fullParsed.dp;
        const nama = cropParsed.nama || fullParsed.nama;
        const alamat = cropParsed.alamat || fullParsed.alamat;
        const nomer = cropParsed.nomer || fullParsed.nomer;
        const isLunas = cropParsed.isLunas || fullParsed.isLunas;
        const parts: string[] = [];
        if (nominal > 0 && dp > 0) {
          parts.push(`Nota Rp ${new Intl.NumberFormat('id-ID').format(nominal)} · DP Rp ${new Intl.NumberFormat('id-ID').format(dp)} · Sisa Rp ${new Intl.NumberFormat('id-ID').format(Math.max(0, nominal - dp))}`);
        } else if (nominal > 0) {
          parts.push(`Tagihan nota terbaca: Rp ${new Intl.NumberFormat('id-ID').format(nominal)}`);
        } else {
          parts.push('Nota berhasil dibaca di browser.');
        }
        if (nama) parts.push(nama);
        if (alamat) parts.push(alamat);

        return {
          nominal,
          dp,
          isLunas,
          nama,
          nomer,
          alamat,
          summary: parts.join(' · '),
        };
      }

      return cropParsed ?? fullParsed ?? parseNotaOcrText('');
    }

    const cleanedUrl = await prepareSimpleOcrImage(imageDataUrl);
    await worker.setParameters({
      tessedit_pageseg_mode: Tesseract.PSM.AUTO,
    });
    const res = await worker.recognize(cleanedUrl);
    const rawText = res.data.text || '';

    if (mode === 'shareloct') {
      return parseShareloctOcrText(rawText);
    }
    return parseContactOcrText(rawText);
  } catch (err) {
    const detail = err instanceof Error ? err.message : '';
    throw new Error(
      detail
        ? `Gagal membaca gambar di browser (${detail}). Pastikan koneksi internet stabil atau isi data secara manual.`
        : 'Gagal membaca gambar di browser. Pastikan koneksi internet stabil atau isi data secara manual.'
    );
  } finally {
    if (worker) {
      await worker.terminate().catch(() => {});
    }
  }
}
