import {
  parseContactOcrText,
  parseNotaOcrText,
  parseShareloctOcrText,
} from './ocrParser';

export async function extractImageInBrowser(
  mode: 'nota' | 'shareloct' | 'contact',
  imageDataUrl: string
) {
  const tesseract = await import('tesseract.js');
  const recognizeFn =
    typeof tesseract.recognize === 'function'
      ? tesseract.recognize
      : (tesseract as unknown as { default?: { recognize?: typeof tesseract.recognize } }).default?.recognize;

  if (!recognizeFn) {
    throw new Error('Mesin pembaca gambar browser tidak tersedia.');
  }

  let rawText = '';
  try {
    const res = await recognizeFn(imageDataUrl, 'ind+eng');
    rawText = res.data.text || '';
  } catch {
    const fallbackRes = await recognizeFn(imageDataUrl, 'eng');
    rawText = fallbackRes.data.text || '';
  }

  if (mode === 'nota') {
    return parseNotaOcrText(rawText);
  }
  if (mode === 'shareloct') {
    return parseShareloctOcrText(rawText);
  }
  return parseContactOcrText(rawText);
}
