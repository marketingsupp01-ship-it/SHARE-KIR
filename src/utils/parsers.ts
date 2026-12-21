export function parseNominalInput(raw: string | number): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? Math.max(0, Math.round(raw)) : 0;
  }
  const trimmed = raw.trim();
  if (!trimmed) return 0;

  // Strip currency prefix/labels and whitespace
  const cleaned = trimmed.replace(/rp\.?/gi, '').replace(/\s+/g, '');

  // If ends with a decimal separator followed by 1 or 2 digits (e.g. 1.500.000,00 or 250000.50),
  // drop or round the fractional cents rather than merging them as whole digits.
  const withoutTrailingCents = cleaned.replace(/[.,]\d{1,2}$/, '');
  const digitsOnly = withoutTrailingCents.replace(/\D/g, '');
  if (!digitsOnly) return 0;

  const parsed = Number.parseInt(digitsOnly, 10);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
}

export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  return `Rp ${new Intl.NumberFormat('id-ID').format(safe)}`;
}

export function normalizePhoneNumber(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  // Keep only digits
  let digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';

  // Convert Indonesian country code 62... to local 0...
  if (digits.startsWith('62') && digits.length >= 10) {
    digits = `0${digits.slice(2)}`;
  } else if (digits.startsWith('8') && digits.length >= 9) {
    digits = `0${digits}`;
  }

  return digits;
}

export function toWhatsAppPhone(raw: string): string {
  const normalized = normalizePhoneNumber(raw);
  if (!normalized) return '';
  if (normalized.startsWith('0')) {
    return `62${normalized.slice(1)}`;
  }
  return normalized;
}

export function extractPhoneFromText(raw: string): { phone: string; name: string } {
  const text = raw.trim();
  if (!text) return { phone: '', name: '' };

  // Match Indonesian mobile/landline patterns first, then general phone sequences
  const phoneRegex = /(?:\+62|62|0)[\s.-]?8[0-9\s.-]{6,14}|\+?[0-9][0-9\s.-]{7,15}/;
  const match = text.match(phoneRegex);
  const phone = match ? normalizePhoneNumber(match[0]) : '';

  let name = '';
  if (match) {
    const remaining = text
      .replace(match[0], ' ')
      .split(/\r?\n/)
      .map((line) => line.replace(/[:\-|]+/g, ' ').trim())
      .filter((line) => line.length >= 2 && !/^(no\.?|hp|telp|wa|whatsapp|penerima|kontak)$/i.test(line));
    if (remaining.length > 0) {
      name = remaining[0];
    }
  }

  return { phone, name };
}

export function parseVCard(vcfText: string): { name: string; phone: string; address: string } {
  const lines = vcfText.split(/\r?\n/);
  let name = '';
  let phone = '';
  let address = '';

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (/^FN(?:;[^:]*)?:/i.test(line)) {
      const value = line.split(':').slice(1).join(':').trim();
      if (value && !name) name = value;
    } else if (/^N(?:;[^:]*)?:/i.test(line) && !name) {
      const parts = line
        .split(':')
        .slice(1)
        .join(':')
        .split(';')
        .map((p) => p.trim())
        .filter(Boolean);
      if (parts.length > 0) {
        name = parts.reverse().join(' ');
      }
    } else if (/^TEL(?:;[^:]*)?:/i.test(line) && !phone) {
      const value = line.split(':').slice(1).join(':').trim();
      phone = normalizePhoneNumber(value);
    } else if (/^ADR(?:;[^:]*)?:/i.test(line) && !address) {
      const parts = line
        .split(':')
        .slice(1)
        .join(':')
        .split(';')
        .map((p) => p.trim())
        .filter(Boolean);
      if (parts.length > 0) {
        address = parts.join(', ');
      }
    }
  }

  return { name, phone, address };
}

export function parseShareloctText(raw: string): {
  address: string;
  coordinates: string;
  mapUrl: string;
} {
  const text = raw.trim();
  if (!text) return { address: '', coordinates: '', mapUrl: '' };

  // Check for KML/GPX tags
  if (text.includes('<kml') || text.includes('<Placemark') || text.includes('<gpx')) {
    const nameMatch = text.match(/<name>([\s\S]*?)<\/name>/i);
    const addrMatch = text.match(/<address>([\s\S]*?)<\/address>/i);
    const kmlCoordMatch = text.match(/<coordinates>\s*([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)/i);
    const gpxMatch = text.match(/lat=["']([+-]?\d+(?:\.\d+)?)["']\s+lon=["']([+-]?\d+(?:\.\d+)?)["']/i);

    let coordinates = '';
    if (kmlCoordMatch) {
      // KML coordinates are lng,lat
      coordinates = `${kmlCoordMatch[2]}, ${kmlCoordMatch[1]}`;
    } else if (gpxMatch) {
      coordinates = `${gpxMatch[1]}, ${gpxMatch[2]}`;
    }

    const mapUrl = coordinates
      ? `https://maps.google.com/?q=${coordinates.replace(/\s+/g, '')}`
      : '';
    const label = addrMatch?.[1]?.trim() || nameMatch?.[1]?.trim() || '';
    const address = [label, mapUrl].filter(Boolean).join('\n');
    return { address, coordinates, mapUrl };
  }

  // Extract any URL present
  const urlMatch = text.match(/https?:\/\/[^\s]+/i);
  const mapUrlFromText = urlMatch ? urlMatch[0] : '';

  // Try extracting coordinates from URL or raw text (lat, lng)
  const coordRegex = /(-?\d{1,2}\.\d{3,8})\s*,\s*(-?\d{1,3}\.\d{3,8})/;
  const coordMatch = text.match(coordRegex);
  const coordinates = coordMatch ? `${coordMatch[1]}, ${coordMatch[2]}` : '';

  // Extract Google Maps place name from /maps/place/<Place+Name>/
  let placeFromUrl = '';
  if (mapUrlFromText) {
    const placeMatch = mapUrlFromText.match(/\/maps\/place\/([^/@?]+)/i);
    if (placeMatch?.[1]) {
      try {
        placeFromUrl = decodeURIComponent(placeMatch[1].replace(/\+/g, ' ')).trim();
      } catch {
        placeFromUrl = placeMatch[1].replace(/\+/g, ' ').trim();
      }
    }
  }

  const mapUrl =
    mapUrlFromText ||
    (coordinates ? `https://maps.google.com/?q=${coordinates.replace(/\s+/g, '')}` : '');

  // Extract non-URL descriptive lines
  const textWithoutUrl = mapUrlFromText ? text.replace(mapUrlFromText, '').trim() : text;
  const cleanedText = textWithoutUrl
    .replace(/^lokasi\s*:\s*/i, '')
    .replace(/^share\s*loc(?:ation|t)?\s*:\s*/i, '')
    .trim();

  if (cleanedText && mapUrlFromText) {
    return {
      address: `${cleanedText}\n${mapUrlFromText}`,
      coordinates,
      mapUrl: mapUrlFromText,
    };
  }

  if (placeFromUrl && mapUrlFromText) {
    return {
      address: `${placeFromUrl}\n${mapUrlFromText}`,
      coordinates,
      mapUrl: mapUrlFromText,
    };
  }

  if (mapUrlFromText) {
    return {
      address: mapUrlFromText,
      coordinates,
      mapUrl: mapUrlFromText,
    };
  }

  if (coordinates && cleanedText === coordinates) {
    return {
      address: `Koordinat: ${coordinates}\n${mapUrl}`,
      coordinates,
      mapUrl,
    };
  }

  return {
    address: cleanedText || text,
    coordinates,
    mapUrl,
  };
}

export interface ClipboardItemLike {
  kind: string;
  type: string;
  getAsFile: () => File | null;
}

export interface ClipboardDataLike {
  files?: ArrayLike<File>;
  items?: ArrayLike<ClipboardItemLike>;
}

export function extractImageFileFromClipboard(
  clipboardData: ClipboardDataLike | null | undefined,
  defaultName = 'nota-clipboard.png'
): File | null {
  if (!clipboardData) return null;

  if (clipboardData.items) {
    for (let i = 0; i < clipboardData.items.length; i += 1) {
      const item = clipboardData.items[i];
      if (item && item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          if (file.name && file.name.trim().length > 0) {
            return file;
          }
          const ext = item.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
          return new File([file], defaultName.replace(/\.png$/i, `.${ext}`), {
            type: item.type,
          });
        }
      }
    }
  }

  if (clipboardData.files) {
    for (let i = 0; i < clipboardData.files.length; i += 1) {
      const file = clipboardData.files[i];
      if (file && file.type.startsWith('image/')) {
        return file;
      }
    }
  }

  return null;
}

