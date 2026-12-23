import {
  cleanCandidateName,
  extractPhoneFromText,
  formatRupiah,
  normalizePhoneNumber,
  parseNominalInput,
  parseShareloctText,
} from './parsers';

function extractAmountsFromLine(line: string): number[] {
  // Strip currency noise like "Rp." / "RP" followed by OCR spaces between digit groups
  const normalizedLine = line.replace(/(rp\.?\s*)(\d{1,3})\s+(\d{3})(?:\s+(\d{3}))?/gi, (_m, _p, a, b, c) =>
    c ? `Rp ${a}.${b}.${c}` : `Rp ${a}.${b}`
  );
  // Match Indonesian or standard currency numbers like 7.715.000, 1,500,000, Rp 250.000, 500000
  const matches = normalizedLine.match(
    /(?:rp\.?\s*)?\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|(?:rp\.?\s*)?\d{4,}/gi
  );
  if (!matches) return [];
  return matches
    .map((m) => parseNominalInput(m))
    .filter((n) => n >= 100 && n < 1_000_000_000_000);
}

const NOTA_HEADER_NOISE_REGEX =
  /^(?:proforma\s*invoice|nota(?:\s+penjualan)?|faktur(?:\s+penjualan)?|invoice|struk|kwitansi|penjualan|pembelian|tanggal|tgl|kasir|admin|sales|total|t0tal|subtotal|sub\s*total|harga\s*normal|diskon|discount|disc\.?|potongan|grand\s*total|dp|uang\s*muka|lunas|belum\s*lunas|terima\s*kasih|hormat\s*kami|perhatian|no\.?\s*nama\s*barang.*|satuan|qty|harga|jumlah|rp\.?.*|bpw(?:\s+upgrade)?)$/i;

const ADDRESS_LINE_REGEX =
  /\b(?:kec\.?|kecamatan|jl\.?|jalan|gg\.?|gang|desa|ds\.?|kel\.?|kelurahan|kab\.?|kabupaten|kota|dusun|dsn\.?|rt\.?\s*\d|rw\.?\s*\d|perum\.?|komplek|blok|raya|km\.?\s*\d)\b/i;

const NOTA_TABLE_OR_FOOTER_REGEX =
  /^(?:\d+\s+besi|no\.?\s+nama\s+barang|nama\s+barang|satuan\b|qty\b|harga\s+normal|diskon\b|discount\b|total\b|t0tal\b|perhatian\b|hormat\s+kami|mohon\s+cek|jika\s+sudah\s+sesuai|barang\s+yang\s+sudah)/i;

const DATE_LINE_REGEX =
  /(?:^[a-zA-Z\s]{2,25},\s*\d{1,2}\s+[a-zA-Z]+\s+\d{4}$|^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$|^\d{1,2}\s+(?:jan|feb|mar|apr|mei|may|jun|jul|agu|aug|sep|okt|oct|nov|des|dec)[a-z]*\s+\d{4}$)/i;

function stripTableBorderNoise(line: string): string {
  return line
    .replace(/^[|[\](){}_—–\-•*:]+/, '')
    .replace(/[|[\](){}_—–\-]+$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function sanitizeNotaRecipientName(raw: string): string {
  const withoutTrailingFields = raw
    .replace(/\b(?:telp|tlp|hp|wa|no\.?\s*hp|alamat|tanggal|tgl|nota|faktur|kasir)\b\s*[:\-]?.*/i, '')
    .trim();
  const cleaned = cleanCandidateName(stripTableBorderNoise(withoutTrailingFields))
    .replace(/^\.+|\.+$/g, '')
    .trim();
  if (!cleaned || cleaned.length < 2) return '';
  if (NOTA_HEADER_NOISE_REGEX.test(cleaned)) return '';
  if (NOTA_TABLE_OR_FOOTER_REGEX.test(cleaned)) return '';
  if (DATE_LINE_REGEX.test(cleaned)) return '';
  if (ADDRESS_LINE_REGEX.test(cleaned)) return '';
  if (/^[\d\s.,/:-]+$/.test(cleaned)) return '';
  const letterCount = (cleaned.match(/[a-zA-Z]/g) || []).length;
  return letterCount >= 2 ? cleaned : '';
}

function sanitizeNotaAddress(raw: string): string {
  const cleaned = stripTableBorderNoise(raw)
    .replace(/^(?:alamat(?:\s+kirim|\s+tujuan|\s+penerima)?)\s*[:\-]\s*/i, '')
    .trim();
  if (!cleaned || cleaned.length < 3) return '';
  if (NOTA_TABLE_OR_FOOTER_REGEX.test(cleaned)) return '';
  if (DATE_LINE_REGEX.test(cleaned)) return '';
  if (/^(?:hormat\s+kami|perhatian|kepada|yth\.?|yang\s+terhormat|proforma\s+invoice)$/i.test(cleaned)) {
    return '';
  }
  const letterCount = (cleaned.match(/[a-zA-Z]/g) || []).length;
  return letterCount >= 3 ? cleaned : '';
}

function extractRecipientAndAddress(lines: string[]): { nama: string; alamat: string } {
  let nama = '';
  let alamat = '';
  let recipientBlockIndex = -1;

  // Prioritize explicit "Kepada Yang Terhormat" / "Kepada Yth." headers first
  const primaryLabelPattern =
    /\b(?:kepada\s+(?:yang\s+terhormat|yth\.?|y\.?\s*t\.?\s*h\.?)|yang\s+terhormat|kepada)\b\s*[:\-.,]?\s*(.*)$/i;
  const secondaryLabelPattern =
    /\b(?:tuan\s*\/?\s*toko|tn\.?\s*\/?\s*ny\.?|bpk\.?\s*\/?\s*ibu|nama\s+(?:penerima|pelanggan|pembeli|toko)|penerima|customer|pelanggan|pembeli|atas\s+nama|a\/n|bill\s+to|ship\s+to|yth\.?|nama)\b\s*[:\-]?\s*(.*)$/i;

  const findMatch = (pattern: RegExp) => {
    for (let i = 0; i < lines.length; i += 1) {
      const cleanedLine = stripTableBorderNoise(lines[i]);
      if (/^nama\s+barang\b/i.test(cleanedLine)) continue;
      const m = cleanedLine.match(pattern);
      if (m) {
        return { index: i, trailing: m[1] || '' };
      }
    }
    return null;
  };

  const matched = findMatch(primaryLabelPattern) || findMatch(secondaryLabelPattern);
  if (matched) {
    recipientBlockIndex = matched.index;
    let namaIndex = -1;
    const inlineCandidate = sanitizeNotaRecipientName(matched.trailing);
    if (inlineCandidate) {
      nama = inlineCandidate;
      namaIndex = matched.index;
    } else {
      // Look 1-3 lines immediately below "Kepada Yth." / "Kepada Yang Terhormat"
      for (let j = matched.index + 1; j < Math.min(lines.length, matched.index + 4); j += 1) {
        const line = stripTableBorderNoise(lines[j]);
        if (!line || DATE_LINE_REGEX.test(line)) continue;
        if (NOTA_TABLE_OR_FOOTER_REGEX.test(line)) break;
        if (ADDRESS_LINE_REGEX.test(line)) {
          const addr = sanitizeNotaAddress(line);
          if (addr && !alamat) alamat = addr;
          break;
        }
        const nextCandidate = sanitizeNotaRecipientName(line);
        if (nextCandidate) {
          nama = nextCandidate;
          namaIndex = j;
          break;
        }
      }
    }

    // Read address line(s) right beneath the recipient name (e.g. "KEC. RANDUAGUNG LMJ")
    if (namaIndex >= 0 && !alamat) {
      const addrLines: string[] = [];
      for (let k = namaIndex + 1; k < Math.min(lines.length, namaIndex + 4); k += 1) {
        const line = stripTableBorderNoise(lines[k]);
        if (!line || DATE_LINE_REGEX.test(line)) continue;
        if (NOTA_TABLE_OR_FOOTER_REGEX.test(line)) break;
        if (ADDRESS_LINE_REGEX.test(line)) {
          const cleanedAddr = sanitizeNotaAddress(line);
          if (cleanedAddr) addrLines.push(cleanedAddr);
        } else if (addrLines.length > 0 && !/\b(?:telp|tlp|hp|wa|08\d{6,})\b/i.test(line)) {
          // Stop if it doesn't look like a continuation
          break;
        }
      }
      if (addrLines.length > 0) {
        alamat = addrLines.join(', ');
      }
    }
  }

  // Fallback address scan across the nota (before table/footer) for lines containing "KEC." / "JL." / "DESA" / "KAB."
  if (!alamat) {
    const startIdx = recipientBlockIndex >= 0 ? recipientBlockIndex : 0;
    for (let i = startIdx; i < lines.length; i += 1) {
      const line = stripTableBorderNoise(lines[i]);
      if (NOTA_TABLE_OR_FOOTER_REGEX.test(line)) {
        if (i > startIdx + 2) break;
        continue;
      }
      if (/\b(?:kec\.?|kecamatan|jl\.?|jalan|desa|ds\.?|kel\.?|kelurahan|kab\.?|kabupaten|dusun|dsn\.?)\b/i.test(line)) {
        const cleanedAddr = sanitizeNotaAddress(line);
        if (cleanedAddr) {
          alamat = cleanedAddr;
          break;
        }
      }
    }
  }

  return { nama, alamat };
}

export function parseNotaOcrText(rawText: string): {
  nominal: number;
  dp: number;
  isLunas: boolean;
  nama: string;
  nomer: string;
  alamat: string;
  summary: string;
} {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const normalizedFull = rawText.toLowerCase();
  const isLunas =
    /\b(?:lunas|paid)\b/i.test(normalizedFull) &&
    !/\bbelum\s+lunas\b/i.test(normalizedFull);

  let dp = 0;
  let hargaNormal = 0;
  let diskonAmount = 0;
  let diskonIndex = -1;
  let totalAfterDiskon = 0;
  let postDiskonFallback = 0;
  let explicitTotal = 0;
  let maxCandidate = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const amounts = extractAmountsFromLine(line);
    if (amounts.length === 0) {
      if (/\b(?:diskon|discount|disc\.?|potongan)\b/i.test(line)) {
        diskonIndex = i;
      }
      continue;
    }

    const lastAmount = amounts[amounts.length - 1];
    const lineMax = Math.max(...amounts);

    if (/\b(?:dp|uang\s*muka|down\s*payment|panjar)\b/i.test(line)) {
      dp = lastAmount;
      continue;
    }

    if (/\b(?:diskon|discount|disc\.?|potongan)\b/i.test(line)) {
      diskonIndex = i;
      diskonAmount = lastAmount;
      continue;
    }

    if (/\b(?:harga\s*normal|sub\s*total|subtotal|jumlah\s*harga)\b/i.test(line)) {
      hargaNormal = Math.max(hargaNormal, lastAmount);
      if (lineMax > maxCandidate) maxCandidate = lineMax;
      continue;
    }

    const isTotalLine =
      /\b(?:grand\s*total|total\s*bayar|total\s*tagihan|total\s*nota|total\s*harga|total\s*akhir|jumlah\s*bayar|total|t[o0]t[a4]l|iotal|tagihan)\b/i.test(
        line
      ) && !/^\s*no\.?\s+nama\s+barang/i.test(line);

    if (isTotalLine) {
      if (diskonIndex >= 0 && i > diskonIndex) {
        totalAfterDiskon = lastAmount;
      } else {
        explicitTotal = lastAmount;
      }
    } else if (
      diskonIndex >= 0 &&
      i > diskonIndex &&
      i <= diskonIndex + 3 &&
      postDiskonFallback === 0 &&
      !/\b(?:perhatian|hormat|surat\s+jalan|ditukar|dikembalikan)\b/i.test(line)
    ) {
      // OCR may garble the "TOTAL" label right beneath "DISKON"
      postDiskonFallback = lastAmount;
    }

    if (lineMax > maxCandidate) maxCandidate = lineMax;
  }

  let nominal = 0;
  if (totalAfterDiskon > 0) {
    nominal = totalAfterDiskon;
  } else if (hargaNormal > 0 && diskonAmount > 0 && hargaNormal > diskonAmount) {
    nominal = hargaNormal - diskonAmount;
  } else if (
    postDiskonFallback > 0 &&
    diskonAmount > 0 &&
    maxCandidate > postDiskonFallback &&
    postDiskonFallback >= diskonAmount
  ) {
    nominal = postDiskonFallback;
  } else if (explicitTotal > 0) {
    nominal =
      diskonAmount > 0 && hargaNormal > 0 && explicitTotal === hargaNormal && explicitTotal > diskonAmount
        ? explicitTotal - diskonAmount
        : explicitTotal;
  } else if (diskonAmount > 0 && maxCandidate > diskonAmount) {
    nominal = maxCandidate - diskonAmount;
  } else {
    nominal = maxCandidate;
  }

  const phoneInfo = extractPhoneFromText(rawText);
  const { nama: extractedNama, alamat } = extractRecipientAndAddress(lines);
  const nama = extractedNama || sanitizeNotaRecipientName(phoneInfo.name);

  let summary = 'Nota berhasil dibaca di browser.';
  if (nominal > 0 && dp > 0) {
    const sisa = Math.max(0, nominal - dp);
    summary = `Nota ${formatRupiah(nominal)} · DP ${formatRupiah(dp)} · Sisa ${formatRupiah(sisa)}`;
  } else if (nominal > 0) {
    summary = `Tagihan nota terbaca: ${formatRupiah(nominal)}`;
  }
  if (nama) {
    summary = `${summary} · ${nama}`;
  }

  return {
    nominal,
    dp,
    isLunas,
    nama,
    nomer: phoneInfo.phone ? normalizePhoneNumber(phoneInfo.phone) : '',
    alamat,
    summary,
  };
}

export function parseShareloctOcrText(rawText: string): {
  alamat: string;
  coordinates: string;
  nama: string;
  summary: string;
} {
  const parsed = parseShareloctText(rawText);
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 4 && !/^\d{1,2}[:.]\d{2}$/.test(l));

  const addressLines = lines.filter(
    (line) => ADDRESS_LINE_REGEX.test(line) || /https?:\/\//i.test(line)
  );

  let alamat = '';
  if (addressLines.length > 0) {
    alamat = addressLines.join(', ');
    if (parsed.coordinates && !alamat.includes(parsed.coordinates)) {
      alamat = `${alamat}\nhttps://maps.google.com/?q=${parsed.coordinates.replace(/\s+/g, '')}`;
    }
  } else {
    alamat = parsed.address;
  }

  return {
    alamat,
    coordinates: parsed.coordinates,
    nama: '',
    summary: parsed.coordinates
      ? `Lokasi terbaca (${parsed.coordinates})`
      : alamat
        ? 'Alamat dari screenshot terbaca.'
        : 'Teks lokasi dipindai.',
  };
}

export function parseContactOcrText(rawText: string): {
  nomer: string;
  nama: string;
  summary: string;
} {
  const info = extractPhoneFromText(rawText);
  return {
    nomer: info.phone,
    nama: info.name,
    summary:
      info.name && info.phone
        ? `Terisi: ${info.name} · ${info.phone}`
        : info.phone
          ? `Nomor penerima terisi: ${info.phone}`
          : info.name
            ? `Nama penerima terbaca: ${info.name}`
            : 'Tidak menemukan nomor HP yang jelas pada gambar.',
  };
}
