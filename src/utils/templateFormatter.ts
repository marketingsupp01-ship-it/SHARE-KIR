import { formatRupiah, toWhatsAppPhone } from './parsers';

export interface DeliveryFormData {
  nama: string;
  nomer: string;
  alamat: string;
  catatanKhusus: string;
  nominal: number;
  dp?: number;
  isLunas: boolean;
}

export function calculateRemainingTagihan(nominal: number, dp = 0): number {
  const safeNominal = Number.isFinite(nominal) ? Math.max(0, Math.round(nominal)) : 0;
  const safeDp = Number.isFinite(dp) ? Math.max(0, Math.round(dp)) : 0;
  return Math.max(0, safeNominal - safeDp);
}

export function hasDeliveryData(
  data: DeliveryFormData,
  isManualEdit = false,
  manualText = ''
): boolean {
  return Boolean(
    data.nama.trim() ||
      data.nomer.trim() ||
      data.alamat.trim() ||
      data.catatanKhusus.trim() ||
      data.nominal > 0 ||
      (data.dp || 0) > 0 ||
      data.isLunas ||
      (isManualEdit && manualText.trim().length > 0)
  );
}

export function formatRecipientName(name: string): string {
  return name.trim().toLocaleUpperCase('id-ID');
}

export function formatDeliveryTemplate(data: DeliveryFormData): string {
  const namaText = formatRecipientName(data.nama) || 'NAMA';
  const nomerText = data.nomer.trim() || 'NOMER';
  const alamatText = data.alamat.trim();
  const catatanText = data.catatanKhusus.trim();
  const dpAmount = Number.isFinite(data.dp) ? Math.max(0, Math.round(data.dp || 0)) : 0;
  const remainingTagihan = calculateRemainingTagihan(data.nominal, dpAmount);

  let statusLine: string;
  if (data.isLunas) {
    statusLine =
      'SUDAH LUNAS, Nota Bisa langsung bongkar dan ditinggal. Fotokan barang terkirim sebagai bukti.';
  } else if (dpAmount > 0) {
    const dpPart = `DP ${formatRupiah(dpAmount)}`;
    statusLine =
      data.nominal > 0
        ? `BELUM LUNAS. ${dpPart}, Tagihan yang harus dibayar ${formatRupiah(remainingTagihan)}`
        : `BELUM LUNAS. ${dpPart}, Tagihan yang harus dibayar`;
  } else {
    const tagihanText = data.nominal > 0 ? formatRupiah(data.nominal) : '';
    statusLine = tagihanText
      ? `BELUM LUNAS. Tagihan yang harus dibayar ${tagihanText}`
      : 'BELUM LUNAS. Tagihan yang harus dibayar';
  }

  const closingLine = data.isLunas
    ? 'Mohon untuk menghubungi saya jika sudah sampai lokasi. Jika sudah diturunkan Mohon untuk difotokan'
    : 'Mohon untuk menghubungi saya jika sudah sampai lokasi, Jangan dibongkar sampai ada konfirmasi pembayaran dari sales/kantor. Jika sudah diturunkan Mohon untuk difotokan';

  return [
    'Untuk kiriman atas nama',
    namaText,
    '',
    `CATATAN KHUSUS : ${catatanText}`,
    '',
    'Alamat :',
    alamatText,
    '',
    'No Penerima :',
    namaText,
    nomerText,
    '',
    statusLine,
    '',
    closingLine,
    '',
    'Terima Kasih',
  ].join('\n');
}

export function buildWhatsAppUrl(message: string, recipientPhone?: string): string {
  const encoded = encodeURIComponent(message);
  const waNumber = recipientPhone ? toWhatsAppPhone(recipientPhone) : '';
  if (waNumber) {
    return `https://wa.me/${waNumber}?text=${encoded}`;
  }
  return `https://wa.me/?text=${encoded}`;
}
