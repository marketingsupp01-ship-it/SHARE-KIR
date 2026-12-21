import {
  extractPhoneFromText,
  formatRupiah,
  normalizePhoneNumber,
  parseNominalInput,
  parseShareloctText,
} from './parsers';

function extractAmountsFromLine(line: string): number[] {
  // Match Indonesian or standard currency numbers like 1.500.000, 1,500,000, Rp 250.000, 500000
  const matches = line.match(/(?:rp\.?\s*)?\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|(?:rp\.?\s*)?\d{4,}/gi);
  if (!matches) return [];
  return matches
    .map((m) => parseNominalInput(m))
    .filter((n) => n >= 100 && n < 1_000_000_000_000);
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
  let totalCandidate = 0;
  let maxCandidate = 0;

  for (const line of lines) {
    const amounts = extractAmountsFromLine(line);
    if (amounts.length === 0) continue;

    const lineMax = Math.max(...amounts);
    if (lineMax > maxCandidate) maxCandidate = lineMax;

    if (/\b(?:dp|uang\s*muka|down\s*payment|panjar)\b/i.test(line)) {
      dp = amounts[amounts.length - 1];
      continue;
    }

    if (
      /\b(?:grand\s*total|total\s*bayar|total\s*tagihan|total\s*nota|total\s*harga|jumlah\s*bayar|total|tagihan|jumlah|subtotal)\b/i.test(
        line
      )
    ) {
      totalCandidate = Math.max(totalCandidate, amounts[amounts.length - 1]);
    }
  }

  const nominal = totalCandidate > 0 ? totalCandidate : maxCandidate;

  // Check for phone and recipient name lines
  const phoneInfo = extractPhoneFromText(rawText);
  let nama = '';
  for (const line of lines) {
    const nameMatch = line.match(/^(?:kepada|penerima|nama|customer|pelanggan|yth\.?)\s*[:\-]\s*(.+)$/i);
    if (nameMatch?.[1]) {
      nama = nameMatch[1].trim();
      break;
    }
  }

  let summary = 'Nota berhasil dibaca di browser.';
  if (nominal > 0 && dp > 0) {
    const sisa = Math.max(0, nominal - dp);
    summary = `Nota ${formatRupiah(nominal)} · DP ${formatRupiah(dp)} · Sisa ${formatRupiah(sisa)}`;
  } else if (nominal > 0) {
    summary = `Tagihan nota terbaca: ${formatRupiah(nominal)}`;
  }

  return {
    nominal,
    dp,
    isLunas,
    nama,
    nomer: phoneInfo.phone ? normalizePhoneNumber(phoneInfo.phone) : '',
    alamat: '',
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

  const addressLines = lines.filter((line) =>
    /\b(?:jl\.?|jalan|gg\.?|gang|no\.?|rt|rw|kec\.?|kab\.?|kota|desa|kel\.?|perum|komplek|blok|raya|km|indonesia)\b/i.test(
      line
    ) || /https?:\/\//i.test(line)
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
    summary: info.phone
      ? `Nomor penerima terbaca: ${info.phone}`
      : 'Tidak menemukan nomor HP yang jelas pada gambar.',
  };
}
