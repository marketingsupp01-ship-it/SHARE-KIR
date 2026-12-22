import Tesseract from 'tesseract.js';
import {
  parseContactOcrText,
  parseNotaOcrText,
  parseShareloctOcrText,
} from './ocrParser';

export async function extractImageInBrowser(
  mode: 'nota' | 'shareloct' | 'contact',
  imageDataUrl: string
) {
  if (typeof Tesseract?.recognize !== 'function') {
    throw new Error('Mesin pembaca gambar browser tidak tersedia.');
  }

  let rawText = '';
  try {
    const res = await Tesseract.recognize(imageDataUrl, 'ind+eng');
    rawText = res.data.text || '';
  } catch {
    try {
      const fallbackRes = await Tesseract.recognize(imageDataUrl, 'eng');
      rawText = fallbackRes.data.text || '';
    } catch (err) {
      const detail = err instanceof Error ? err.message : '';
      throw new Error(
        detail
          ? `Gagal membaca gambar di browser (${detail}). Pastikan koneksi internet stabil atau isi data secara manual.`
          : 'Gagal membaca gambar di browser. Pastikan koneksi internet stabil atau isi data secara manual.'
      );
    }
  }

  if (mode === 'nota') {
    return parseNotaOcrText(rawText);
  }
  if (mode === 'shareloct') {
    return parseShareloctOcrText(rawText);
  }
  return parseContactOcrText(rawText);
}
