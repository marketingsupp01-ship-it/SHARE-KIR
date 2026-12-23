export interface CropRect {
  /** Normalized 0..1 coordinates */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PreparedOcrImages {
  isLandscape: boolean;
  fullDataUrl: string;
  headerCropDataUrl?: string;
  totalsCropDataUrl?: string;
}

/**
 * Removes long continuous straight horizontal and vertical table border lines
 * while keeping short text strokes (letters/digits) intact.
 */
function removeStraightTableLines(
  luminance: Uint8Array,
  width: number,
  height: number,
  darkThreshold = 175
): Uint8Array {
  const output = new Uint8Array(luminance);
  const isDark = (x: number, y: number) =>
    x >= 0 && x < width && y >= 0 && y < height && luminance[y * width + x] < darkThreshold;

  const minHRun = Math.max(80, Math.floor(width * 0.25));
  const minVRun = Math.max(48, Math.floor(height * 0.25));
  const hMask = new Uint8Array(width * height);
  const vMask = new Uint8Array(width * height);

  // Detect long horizontal lines (table row borders)
  for (let y = 0; y < height; y += 1) {
    let runStart = -1;
    let gap = 0;
    for (let x = 0; x <= width; x += 1) {
      const dark = x < width && isDark(x, y);
      if (dark) {
        if (runStart < 0) runStart = x;
        gap = 0;
      } else if (runStart >= 0) {
        gap += 1;
        if (gap > 2 || x === width) {
          const runEnd = x - gap;
          if (runEnd - runStart + 1 >= minHRun) {
            for (let rx = runStart; rx <= runEnd; rx += 1) {
              hMask[y * width + rx] = 1;
            }
          }
          runStart = -1;
          gap = 0;
        }
      }
    }
  }

  // Detect long vertical lines (table column borders)
  for (let x = 0; x < width; x += 1) {
    let runStart = -1;
    let gap = 0;
    for (let y = 0; y <= height; y += 1) {
      const dark = y < height && isDark(x, y);
      if (dark) {
        if (runStart < 0) runStart = y;
        gap = 0;
      } else if (runStart >= 0) {
        gap += 1;
        if (gap > 2 || y === height) {
          const runEnd = y - gap;
          if (runEnd - runStart + 1 >= minVRun) {
            for (let ry = runStart; ry <= runEnd; ry += 1) {
              vMask[ry * width + x] = 1;
            }
          }
          runStart = -1;
          gap = 0;
        }
      }
    }
  }

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = y * width + x;
      const inH = hMask[idx] === 1;
      const inV = vMask[idx] === 1;
      if (!inH && !inV) continue;

      // Always erase border intersections (removes stray corner dots completely)
      if (inH && inV) {
        output[idx] = 255;
        continue;
      }

      if (inH) {
        const crossesLetter =
          ((isDark(x, y - 3) && !vMask[(y - 3) * width + x]) ||
            (isDark(x, y - 4) && !vMask[(y - 4) * width + x])) &&
          ((isDark(x, y + 3) && !vMask[(y + 3) * width + x]) ||
            (isDark(x, y + 4) && !vMask[(y + 4) * width + x]));
        if (!crossesLetter) output[idx] = 255;
      } else {
        const crossesLetter =
          ((isDark(x - 3, y) && !hMask[y * width + (x - 3)]) ||
            (isDark(x - 4, y) && !hMask[y * width + (x - 4)])) &&
          ((isDark(x + 3, y) && !hMask[y * width + (x + 3)]) ||
            (isDark(x + 4, y) && !hMask[y * width + (x + 4)]));
        if (!crossesLetter) output[idx] = 255;
      }
    }
  }
  return output;
}

function renderCleanedCrop(
  img: HTMLImageElement,
  rect: CropRect,
  targetMinWidth: number,
  maxScale: number,
  stripLines: boolean
): string {
  const srcX = Math.max(0, Math.floor(img.naturalWidth * rect.x));
  const srcY = Math.max(0, Math.floor(img.naturalHeight * rect.y));
  const srcW = Math.max(1, Math.min(img.naturalWidth - srcX, Math.floor(img.naturalWidth * rect.w)));
  const srcH = Math.max(1, Math.min(img.naturalHeight - srcY, Math.floor(img.naturalHeight * rect.h)));

  const scale = Math.min(maxScale, Math.max(1, targetMinWidth / srcW));
  const outW = Math.round(srcW * scale);
  const outH = Math.round(srcH * scale);
  const pad = Math.round(Math.max(24, Math.min(48, outW * 0.03)));

  // Work at native resolution for line removal so thresholds stay exact
  const rawCanvas = document.createElement('canvas');
  rawCanvas.width = srcW;
  rawCanvas.height = srcH;
  const rawCtx = rawCanvas.getContext('2d', { willReadFrequently: true });
  if (!rawCtx) return '';

  rawCtx.fillStyle = '#ffffff';
  rawCtx.fillRect(0, 0, srcW, srcH);
  rawCtx.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, srcW, srcH);

  const imageData = rawCtx.getImageData(0, 0, srcW, srcH);
  const px = imageData.data;
  const lum = new Uint8Array(srcW * srcH);

  for (let i = 0, p = 0; i < lum.length; i += 1, p += 4) {
    // Weighted luminance with mild contrast stretch preserving anti-aliased edges for Tesseract LSTM
    const rawLum = 0.299 * px[p] + 0.587 * px[p + 1] + 0.114 * px[p + 2];
    lum[i] = Math.round(rawLum);
  }

  const cleaned = stripLines ? removeStraightTableLines(lum, srcW, srcH) : lum;

  for (let i = 0, p = 0; i < cleaned.length; i += 1, p += 4) {
    const v = cleaned[i];
    // Soft contrast curve: pure white background, crisp dark text, gentle anti-aliasing
    const contrasted = v > 210 ? 255 : v < 110 ? 0 : Math.round(((v - 110) / 100) * 255);
    px[p] = contrasted;
    px[p + 1] = contrasted;
    px[p + 2] = contrasted;
    px[p + 3] = 255;
  }
  rawCtx.putImageData(imageData, 0, 0);

  // Upscale and pad with clean white margin
  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW + pad * 2;
  outCanvas.height = outH + pad * 2;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) return rawCanvas.toDataURL('image/png');

  outCtx.fillStyle = '#ffffff';
  outCtx.fillRect(0, 0, outCanvas.width, outCanvas.height);
  outCtx.imageSmoothingEnabled = true;
  outCtx.imageSmoothingQuality = 'high';
  outCtx.drawImage(rawCanvas, pad, pad, outW, outH);

  return outCanvas.toDataURL('image/png');
}

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal memuat gambar untuk OCR.'));
    img.src = dataUrl;
  });
}

export async function prepareNotaOcrImages(imageDataUrl: string): Promise<PreparedOcrImages> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return { isLandscape: false, fullDataUrl: imageDataUrl };
  }

  try {
    const img = await loadImage(imageDataUrl);
    const isLandscape = img.naturalWidth > img.naturalHeight * 1.1;

    const fullDataUrl =
      renderCleanedCrop(img, { x: 0, y: 0, w: 1, h: 1 }, 1800, 2, true) || imageDataUrl;

    if (!isLandscape) {
      return { isLandscape: false, fullDataUrl };
    }

    // Isolate right-side recipient block ("Kepada Yth. / Nama / KEC. ...")
    const headerCropDataUrl = renderCleanedCrop(
      img,
      { x: 0.45, y: 0.0, w: 0.54, h: 0.23 },
      1800,
      3,
      true
    );

    // Isolate bottom-right summary table ("HARGA NORMAL / DISKON / TOTAL")
    const totalsCropDataUrl = renderCleanedCrop(
      img,
      { x: 0.45, y: 0.56, w: 0.54, h: 0.30 },
      1800,
      3,
      true
    );

    return {
      isLandscape: true,
      fullDataUrl,
      headerCropDataUrl: headerCropDataUrl || undefined,
      totalsCropDataUrl: totalsCropDataUrl || undefined,
    };
  } catch {
    return { isLandscape: false, fullDataUrl: imageDataUrl };
  }
}

export async function prepareSimpleOcrImage(imageDataUrl: string): Promise<string> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return imageDataUrl;
  }
  try {
    const img = await loadImage(imageDataUrl);
    return renderCleanedCrop(img, { x: 0, y: 0, w: 1, h: 1 }, 1600, 2, false) || imageDataUrl;
  } catch {
    return imageDataUrl;
  }
}
