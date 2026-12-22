import {
  cleanCandidateName,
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

const NOTA_HEADER_NOISE_REGEX =
  /^(?:nota|faktur|invoice|struk|kwitansi|penjualan|pembelian|tanggal|tgl|kasir|admin|sales|total|subtotal|grand\s*total|dp|uang\s*muka|lunas|belum\s*lunas|terima\s*kasih|rp\.?.*|bpw(?:\s+upgrade)?)$/i;

function sanitizeNotaRecipientName(raw: string): string {
  const withoutTrailingFields = raw
    .replace(/\b(?:telp|tlp|hp|wa|no\.?\s*hp|alamat|tanggal|tgl|nota|faktur|kasir)\b\s*[:\-]?.*/i, '')
    .trim();
  const cleaned = cleanCandidateName(withoutTrailingFields).replace(/^\.+|\.+$/g, '').trim();
  if (!cleaned || cleaned.length < 2) return '';
  if (NOTA_HEADER_NOISE_REGEX.test(cleaned)) return '';
  if (/^[\d\s.,/:-]+$/.test(cleaned)) return '';
  if (/^(?:jl\.?|jalan|gg\.?|gang|komplek|perum)\b/i.test(cleaned)) return '';
  const letterCount = (cleaned.match(/[a-zA-Z]/g) || []).length;
  return letterCount >= 2 ? cleaned : '';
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

  // Check for phone and recipient name lines (supports inline labels and next-line values)
  const phoneInfo = extractPhoneFromText(rawText);
  let nama = '';
  const labelPattern =
    /\b(?:kepada\s+yth\.?|kepada|tuan\s*\/?\s*toko|tn\.?\s*\/?\s*ny\.?|bpk\.?\s*\/?\s*ibu|nama\s+(?:penerima|pelanggan|pembeli|toko)|penerima|customer|pelanggan|pembeli|atas\s+nama|a\/n|bill\s+to|ship\s+to|yth\.?|nama)\b\s*[:\-]?\s*(.*)$/i;

  for (let i = 0; i < lines.length; i += 1) {
    const nameMatch = lines[i].match(labelPattern);
    if (nameMatch) {
      let candidate = sanitizeNotaRecipientName(nameMatch[1] || '');
      if (!candidate && i + 1 < lines.length) {
        candidate = sanitizeNotaRecipientName(lines[i + 1]);
      }
      if (candidate) {
        nama = candidate;
        break;
      }
    }
  }

  if (!nama && phoneInfo.name) {
    nama = sanitizeNotaRecipientName(phoneInfo.name);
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
