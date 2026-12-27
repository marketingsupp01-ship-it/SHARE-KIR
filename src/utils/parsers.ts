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

const NOISE_LINE_REGEX =
  /^(?:no\.?\s*hp|nomor\s*hp|no\.?\s*telp|nomor\s*telp|no\.?\s*wa|nomor\s*wa|no\.?|hp|telp|telepon|wa|whatsapp|penerima|kontak|info\s*kontak|info\s*grup|ponsel|seluler|rumah|kantor|lainnya|akun\s*bisnis|business\s*account|online|offline|mengetik|terakhir\s*dilihat.*|pesan|panggilan|video|cari|simpan|edit|bagikan|tersimpan|enkripsi|chat|status|baru|nama|kepada|yth\.?|4g|5g|lte|volte|wifi)$/i;

function isLikelyUiOrNoiseLine(line: string): boolean {
  const cleaned = line.trim();
  if (!cleaned || cleaned.length < 2) return true;
  if (NOISE_LINE_REGEX.test(cleaned)) return true;
  // Clock times like 09:41, 12.30, 14:05 WIB
  if (/^\d{1,2}[:.]\d{2}(?:\s*(?:wib|wita|wit|am|pm))?$/i.test(cleaned)) return true;
  // Battery % / signal strength / pure numbers
  if (/^\d{1,3}\s*%$/.test(cleaned)) return true;
  if (/^[\d\s.+()-]+$/.test(cleaned)) return true;
  // Dates like 22/12/2026 or 22 Des 2026
  if (/^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$/.test(cleaned)) return true;
  // Must contain at least two letters to be a valid name
  const letterCount = (cleaned.match(/[a-zA-Z]/g) || []).length;
  if (letterCount < 2) return true;
  return false;
}

export function cleanCandidateName(raw: string): string {
  return raw
    .replace(/^(?:\d{1,2}[:.]\d{2}(?:\s*(?:wib|wita|wit|am|pm))?\s+)+/i, '')
    .replace(/^(?:info\s+kontak|info\s+grup|akun\s+bisnis|business\s+account)\s+/i, '')
    .replace(/^[~•*>\-:|]+\s*/, '')
    .replace(/\s*[|\-:]+\s*$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function extractPhoneFromText(raw: string): { phone: string; name: string } {
  const text = raw.trim();
  if (!text) return { phone: '', name: '' };

  // Prioritize Indonesian mobile numbers (+628 / 628 / 08) before general fallback phone sequences
  const idMobileRegex = /(?:^|[\s:(])((?:\+62|62|0)[\s.-]?8[0-9\s.-]{6,14})/;
  const fallbackPhoneRegex = /(?:^|[\s:(])((?:\+|0)[1-9][0-9\s.-]{7,15})/;

  const mobileMatch = text.match(idMobileRegex);
  const rawMatch = mobileMatch ?? text.match(fallbackPhoneRegex);
  const matchedPhoneText = rawMatch?.[1]?.trim() || '';
  const match = matchedPhoneText ? ([matchedPhoneText] as const) : null;
  const phone = matchedPhoneText ? normalizePhoneNumber(matchedPhoneText) : '';

  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

  // 1. Check for explicit name label first (same line or next line)
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const labeled = line.match(
      /^(?:nama(?:\s+(?:penerima|pelanggan|toko|kontak))?|kepada(?:\s+yth\.?)?|penerima|customer|pelanggan|pembeli|atas\s+nama|a\/n|kontak|toko)\s*[:\-]\s*(.*)$/i
    );
    if (labeled) {
      let candidate = labeled[1]?.trim() || '';
      if (!candidate && i + 1 < lines.length) {
        candidate = lines[i + 1];
      }
      if (match) {
        candidate = candidate.replace(match[0], '').trim();
      }
      const cleaned = cleanCandidateName(candidate);
      if (cleaned && !isLikelyUiOrNoiseLine(cleaned)) {
        return { phone, name: cleaned };
      }
    }
  }

  // 2. Look near the matched phone number (lines immediately above the phone line are most reliable)
  if (match) {
    const phoneLineIndex = lines.findIndex((line) => line.includes(match[0]));
    if (phoneLineIndex >= 0) {
      // Check same line excluding the phone number first
      const sameLineRest = cleanCandidateName(lines[phoneLineIndex].replace(match[0], ' '));
      if (sameLineRest && !isLikelyUiOrNoiseLine(sameLineRest)) {
        return { phone, name: sameLineRest };
      }

      // Check up to 3 lines immediately above the phone line (closest first)
      for (let offset = 1; offset <= 3; offset += 1) {
        const idx = phoneLineIndex - offset;
        if (idx < 0) break;
        const candidate = cleanCandidateName(lines[idx]);
        if (!isLikelyUiOrNoiseLine(candidate)) {
          return { phone, name: candidate };
        }
      }
    }

    // 3. Fallback scan across remaining lines
    const remaining = text
      .replace(match[0], ' ')
      .split(/\r?\n/)
      .map((line) => cleanCandidateName(line))
      .filter((line) => !isLikelyUiOrNoiseLine(line));

    if (remaining.length > 0) {
      return { phone, name: remaining[0] };
    }
  }

  return { phone, name: '' };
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

export function isUrlOnlyLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  return /^https?:\/\/\S+$/i.test(trimmed);
}

export function mergeAddressLines(
  existingAddress: string,
  incomingAddress: string,
  preferIncomingFirst = false
): string {
  const existingLines = existingAddress
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const incomingLines = incomingAddress
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (existingLines.length === 0) return incomingLines.join('\n');
  if (incomingLines.length === 0) return existingLines.join('\n');

  const ordered = preferIncomingFirst
    ? [...incomingLines, ...existingLines]
    : [...existingLines, ...incomingLines];

  const seen = new Set<string>();
  const unique: string[] = [];
  for (const line of ordered) {
    const key = line.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(line);
    }
  }

  return unique.join('\n');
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

