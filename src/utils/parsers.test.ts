import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractImageFileFromClipboard,
  extractPhoneFromText,
  formatRupiah,
  isUrlOnlyLine,
  mergeAddressLines,
  normalizePhoneNumber,
  parseNominalInput,
  parseShareloctText,
  parseVCard,
  toWhatsAppPhone,
} from './parsers';
import {
  buildWhatsAppUrl,
  calculateRemainingTagihan,
  formatDeliveryTemplate,
  formatRecipientName,
  hasDeliveryData,
} from './templateFormatter';
import { upsertDispatchHistory } from './storage';
import {
  parseContactOcrText,
  parseNotaOcrText,
  parseShareloctOcrText,
} from './ocrParser';

test('parseNotaOcrText extracts total nominal, DP, phone, and lunas status', () => {
  const notaText = [
    'NOTA PENJUALAN',
    'Kepada: Toko Sumber Jaya',
    'HP: 0812-3456-7890',
    'Subtotal Rp 2.000.000',
    'DP / Uang Muka Rp 500.000',
    'Total Tagihan Rp 2.000.000',
  ].join('\n');

  const parsed = parseNotaOcrText(notaText);
  assert.equal(parsed.nominal, 2000000);
  assert.equal(parsed.dp, 500000);
  assert.equal(parsed.isLunas, false);
  assert.equal(parsed.nama, 'Toko Sumber Jaya');
  assert.equal(parsed.nomer, '081234567890');

  const multiLineNota = parseNotaOcrText(
    'BPW UPGRADE\nNo Nota: INV-2026\nKepada Yth :\nCV Berkah Abadi\nTotal Rp 1.250.000'
  );
  assert.equal(multiLineNota.nama, 'CV Berkah Abadi');
  assert.equal(multiLineNota.nominal, 1250000);

  const inlineNota = parseNotaOcrText(
    'Tgl: 22-12-2026   Kepada: Ibu Ratna   Telp: 081299988877\nTotal Rp 450.000'
  );
  assert.equal(inlineNota.nama, 'Ibu Ratna');
  assert.equal(inlineNota.nomer, '081299988877');

  const proformaInvoice = parseNotaOcrText(
    [
      'PROFORMA INVOICE',
      'Jember, 22 Desember 2026',
      'Kepada Yth.',
      'SADI WIDIANTO',
      'KEC. RANDUAGUNG LMJ',
      'No NAMA BARANG Satuan Qty Harga JUMLAH',
      '1 BESI BETON ULIR 10MM X 12M SNI BTG 50 77.000 Rp 3.850.000',
      '2 BESI BETON POLOS 8MM X 12M SNI BTG 50 48.700 Rp 2.435.000',
      '3 BESI BETON POLOS 6MM X 12M SNI BTG 50 28.600 Rp 1.430.000',
      'HARGA NORMAL Rp 7.785.000',
      'DISKON Rp 70.000',
      'TOTAL Rp 7.715.000',
      'PERHATIAN :',
      'Hormat Kami,',
    ].join('\n')
  );
  assert.equal(proformaInvoice.nominal, 7715000);
  assert.equal(proformaInvoice.nama, 'SADI WIDIANTO');
  assert.equal(proformaInvoice.alamat, 'KEC. RANDUAGUNG LMJ');
  assert.equal(proformaInvoice.nomer, '');
  assert.equal(proformaInvoice.isLunas, false);

  const noisyPostDiskon = parseNotaOcrText(
    [
      'PROFORMA INVOICE Jember, 22 Desember 2026',
      'Kepada Yang Terhormat',
      'SADI WIDIANTO',
      'KEC. RANDUAGUNG LMJ',
      'HARGA NORMAL Rp 7.785.000',
      'DISKON Rp 70.000',
      'T0TAL Rp 7.715.000',
    ].join('\n')
  );
  assert.equal(noisyPostDiskon.nominal, 7715000);
  assert.equal(noisyPostDiskon.nama, 'SADI WIDIANTO');
  assert.equal(noisyPostDiskon.alamat, 'KEC. RANDUAGUNG LMJ');

  const missingTotalLabel = parseNotaOcrText(
    [
      'Kepada Yth.',
      'BAPAK HENDRA',
      'KEC. SUMBERSARI',
      'HARGA NORMAL Rp 5.000.000',
      'DISKON Rp 250.000',
    ].join('\n')
  );
  assert.equal(missingTotalLabel.nominal, 4750000);
  assert.equal(missingTotalLabel.nama, 'BAPAK HENDRA');
  assert.equal(missingTotalLabel.alamat, 'KEC. SUMBERSARI');

  // Even when all three labels are garbled by OCR, math triple (7.785.000 - 70.000 = 7.715.000) resolves exact TOTAL
  const garbledLabelsMathProof = parseNotaOcrText(
    [
      'Kepada Ylh.',
      'SADI WIDIANTO',
      'KEC. RANDUAGUNG LMJ',
      'H4RGA N0RMAL | Rp 7.785.000',
      'D1SK0M | Rp 70.000',
      '10TA1 | Rp 7.715.000',
    ].join('\n')
  );
  assert.equal(garbledLabelsMathProof.nominal, 7715000);
  assert.equal(garbledLabelsMathProof.nama, 'SADI WIDIANTO');
  assert.equal(garbledLabelsMathProof.alamat, 'KEC. RANDUAGUNG LMJ');
  assert.ok(garbledLabelsMathProof.summary.includes('KEC. RANDUAGUNG LMJ'));

  // Wrapped summary rows where amounts land on the next line
  const wrappedRows = parseNotaOcrText(
    [
      'Kepada Yth.',
      'SADI WIDIANTO',
      'KEC. RANDUAGUNG LMJ',
      'HARGA NORMAL',
      'Rp 7.785.000',
      'DISKON',
      'Rp 70.000',
      'TOTAL',
      'Rp 7.715.000',
    ].join('\n')
  );
  assert.equal(wrappedRows.nominal, 7715000);

  const lunasNota = parseNotaOcrText('Total Bayar Rp 750.000\nSTATUS: LUNAS');
  assert.equal(lunasNota.nominal, 750000);
  assert.equal(lunasNota.isLunas, true);
});

test('parseShareloctOcrText and parseContactOcrText extract address and phone', () => {
  const shareloct = parseShareloctOcrText(
    'Lokasi Terkini\nJl. Gajah Mada No. 18, Kec. Kaliwates, Jember\n-8.1723, 113.6995'
  );
  assert.ok(shareloct.alamat.includes('Jl. Gajah Mada No. 18'));
  assert.equal(shareloct.coordinates, '-8.1723, 113.6995');

  const contact = parseContactOcrText('Pak Anton Besi\n+62 813-5566-7788');
  assert.equal(contact.nomer, '081355667788');
  assert.equal(contact.nama, 'Pak Anton Besi');
});

test('parseNominalInput parses Indonesian formatted currency and numbers', () => {
  assert.equal(parseNominalInput('1500000'), 1500000);
  assert.equal(parseNominalInput('Rp 1.500.000'), 1500000);
  assert.equal(parseNominalInput('Rp 2.450.000,00'), 2450000);
  assert.equal(parseNominalInput('750000.00'), 750000);
  assert.equal(parseNominalInput(''), 0);
});

test('formatRupiah formats Indonesian currency cleanly', () => {
  assert.equal(formatRupiah(1500000), 'Rp 1.500.000');
  assert.equal(formatRupiah(0), 'Rp 0');
});

test('normalizePhoneNumber and toWhatsAppPhone standardize Indonesian numbers', () => {
  assert.equal(normalizePhoneNumber('+62 812-3456-7890'), '081234567890');
  assert.equal(normalizePhoneNumber('6281398765432'), '081398765432');
  assert.equal(normalizePhoneNumber('81211112222'), '081211112222');
  assert.equal(toWhatsAppPhone('0812-3456-7890'), '6281234567890');
});

test('extractPhoneFromText extracts phone and accompanying name while ignoring UI noise', () => {
  const result = extractPhoneFromText('Pak Budi\n+62 812-9988-7766');
  assert.equal(result.phone, '081299887766');
  assert.equal(result.name, 'Pak Budi');

  const whatsappScreenshot = extractPhoneFromText(
    [
      '09:41',
      '4G',
      '88%',
      'Info kontak',
      '~ Toko Maju Jaya',
      '+62 812-3344-5566',
      'Ponsel',
      'Akun Bisnis',
    ].join('\n')
  );
  assert.equal(whatsappScreenshot.phone, '081233445566');
  assert.equal(whatsappScreenshot.name, 'Toko Maju Jaya');

  const labeledContact = extractPhoneFromText('No HP: 081200001111\nNama: Ibu Sari');
  assert.equal(labeledContact.phone, '081200001111');
  assert.equal(labeledContact.name, 'Ibu Sari');

  const flattenedContact = extractPhoneFromText('09:41 Info kontak ~ Toko Maju Jaya +62 812-3344-5566');
  assert.equal(flattenedContact.phone, '081233445566');
  assert.equal(flattenedContact.name, 'Toko Maju Jaya');
});

test('parseVCard extracts contact name, phone, and address', () => {
  const vcf = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    'FN:Toko Sumber Rejeki',
    'TEL;TYPE=CELL:+62 811-2233-4455',
    'ADR;TYPE=WORK:;;Jl. Merdeka No. 12;Bandung;Jawa Barat;40111;Indonesia',
    'END:VCARD',
  ].join('\n');

  const parsed = parseVCard(vcf);
  assert.equal(parsed.name, 'Toko Sumber Rejeki');
  assert.equal(parsed.phone, '081122334455');
  assert.equal(parsed.address, 'Jl. Merdeka No. 12, Bandung, Jawa Barat, 40111, Indonesia');
});

test('parseShareloctText parses Google Maps URL, coordinates, and KML', () => {
  const urlResult = parseShareloctText(
    'Lokasi: Gudang Utama\nhttps://maps.google.com/?q=-6.2088,106.8456'
  );
  assert.equal(urlResult.coordinates, '-6.2088, 106.8456');
  assert.equal(
    urlResult.address,
    'Gudang Utama\nhttps://maps.google.com/?q=-6.2088,106.8456'
  );

  const kmlResult = parseShareloctText(
    '<kml><Placemark><name>Toko Jaya</name><coordinates>106.8456,-6.2088,0</coordinates></Placemark></kml>'
  );
  assert.equal(kmlResult.coordinates, '-6.2088, 106.8456');
  assert.ok(kmlResult.address.includes('Toko Jaya'));
});

test('formatDeliveryTemplate outputs exact BELUM LUNAS and SUDAH LUNAS templates', () => {
  const belumLunas = formatDeliveryTemplate({
    nama: 'Budi Santoso',
    nomer: '081234567890',
    alamat: 'Jl. Sudirman No. 45, Jakarta Selatan',
    catatanKhusus: 'Hubungi sebelum bongkar',
    nominal: 1500000,
    isLunas: false,
  });

  assert.ok(belumLunas.includes('Untuk kiriman atas nama\nBUDI SANTOSO'));
  assert.ok(belumLunas.includes('CATATAN KHUSUS : Hubungi sebelum bongkar'));
  assert.ok(belumLunas.includes('Alamat :\nJl. Sudirman No. 45, Jakarta Selatan'));
  assert.ok(belumLunas.includes('No Penerima :\nBUDI SANTOSO\n081234567890'));
  assert.ok(belumLunas.includes('BELUM LUNAS. Tagihan yang harus dibayar Rp 1.500.000'));
  assert.ok(belumLunas.includes('Jangan dibongkar sampai ada konfirmasi pembayaran dari sales/kantor.'));
  assert.ok(belumLunas.endsWith('Terima Kasih'));

  const sudahLunas = formatDeliveryTemplate({
    nama: 'Budi Santoso',
    nomer: '081234567890',
    alamat: 'Jl. Sudirman No. 45, Jakarta Selatan',
    catatanKhusus: '',
    nominal: 1500000,
    isLunas: true,
  });

  assert.ok(
    sudahLunas.includes(
      'SUDAH LUNAS, Nota Bisa langsung bongkar dan ditinggal. Fotokan barang terkirim sebagai bukti.'
    )
  );
  assert.equal(sudahLunas.includes('BELUM LUNAS'), false);
  assert.equal(sudahLunas.includes('Jangan dibongkar'), false);

  const denganDp = formatDeliveryTemplate({
    nama: 'CV Maju',
    nomer: '081234567890',
    alamat: 'Jl. Kenanga No. 1',
    catatanKhusus: '',
    nominal: 2000000,
    dp: 500000,
    isLunas: false,
  });
  assert.ok(
    denganDp.includes('BELUM LUNAS. DP Rp 500.000, Tagihan yang harus dibayar Rp 1.500.000')
  );

  assert.equal(calculateRemainingTagihan(2000000, 500000), 1500000);
  assert.equal(calculateRemainingTagihan(1000000, 1200000), 0);
  assert.equal(calculateRemainingTagihan(1000000, 0), 1000000);
});

test('buildWhatsAppUrl encodes text and optional recipient phone', () => {
  const urlWithPhone = buildWhatsAppUrl('Halo', '081234567890');
  assert.equal(urlWithPhone, 'https://wa.me/6281234567890?text=Halo');

  const urlGeneric = buildWhatsAppUrl('Halo');
  assert.equal(urlGeneric, 'https://wa.me/?text=Halo');
});

test('extractImageFileFromClipboard extracts image files and ignores plain text', () => {
  const mockPng = new File(['abc'], 'screenshot.png', { type: 'image/png' });
  const fromItems = extractImageFileFromClipboard({
    items: [
      { kind: 'string', type: 'text/plain', getAsFile: () => null },
      { kind: 'file', type: 'image/png', getAsFile: () => mockPng },
    ],
  });
  assert.equal(fromItems, mockPng);

  const fromFiles = extractImageFileFromClipboard({
    files: [mockPng],
  });
  assert.equal(fromFiles, mockPng);

  const textOnly = extractImageFileFromClipboard({
    items: [{ kind: 'string', type: 'text/plain', getAsFile: () => null }],
    files: [],
  });
  assert.equal(textOnly, null);
});

test('hasDeliveryData detects empty vs populated forms accurately', () => {
  const emptyForm = {
    nama: '',
    nomer: '',
    alamat: '',
    catatanKhusus: '',
    nominal: 0,
    dp: 0,
    isLunas: false,
  };
  assert.equal(hasDeliveryData(emptyForm), false);
  assert.equal(hasDeliveryData({ ...emptyForm, nama: '   ' }), false);
  assert.equal(hasDeliveryData({ ...emptyForm, nama: 'Budi' }), true);
  assert.equal(hasDeliveryData({ ...emptyForm, nominal: 500000 }), true);
  assert.equal(hasDeliveryData({ ...emptyForm, dp: 100000 }), true);
  assert.equal(hasDeliveryData({ ...emptyForm, isLunas: true }), true);
  assert.equal(hasDeliveryData(emptyForm, true, 'Pesan kustom'), true);
  assert.equal(hasDeliveryData(emptyForm, true, '   '), false);
});

test('formatRecipientName trims and uppercases recipient names', () => {
  assert.equal(formatRecipientName('  toko sinar makmur (pak hendra)  '), 'TOKO SINAR MAKMUR (PAK HENDRA)');
  assert.equal(formatRecipientName('Budi Santoso'), 'BUDI SANTOSO');
  assert.equal(formatRecipientName('   '), '');
});

test('mergeAddressLines keeps nota address and appends shareloct link on a new line', () => {
  assert.equal(isUrlOnlyLine('https://maps.app.goo.gl/abc123'), true);
  assert.equal(isUrlOnlyLine('KEC. RANDUAGUNG LMJ'), false);

  assert.equal(
    mergeAddressLines('KEC. RANDUAGUNG LMJ', 'https://maps.app.goo.gl/abc123'),
    'KEC. RANDUAGUNG LMJ\nhttps://maps.app.goo.gl/abc123'
  );
  assert.equal(
    mergeAddressLines(
      'KEC. RANDUAGUNG LMJ\nhttps://maps.app.goo.gl/abc123',
      'https://maps.app.goo.gl/abc123'
    ),
    'KEC. RANDUAGUNG LMJ\nhttps://maps.app.goo.gl/abc123'
  );
  assert.equal(
    mergeAddressLines('https://maps.app.goo.gl/abc123', 'KEC. RANDUAGUNG LMJ', true),
    'KEC. RANDUAGUNG LMJ\nhttps://maps.app.goo.gl/abc123'
  );
});

test('upsertDispatchHistory replaces loaded record in place and allows same name with different phone', () => {
  const initial = upsertDispatchHistory(
    [],
    {
      nama: 'Sadi Widianto',
      nomer: '0812-1111-2222',
      alamat: 'KEC. RANDUAGUNG LMJ',
      catatanKhusus: '',
      nominal: 7715000,
      dp: 0,
      isLunas: false,
    },
    'pesan awal'
  );
  assert.equal(initial.length, 1);
  const firstId = initial[0].id;

  // Editing the loaded record replaces it instead of duplicating, even if phone changed
  const edited = upsertDispatchHistory(
    initial,
    {
      nama: 'Sadi Widianto',
      nomer: '0812-1111-9999',
      alamat: 'KEC. RANDUAGUNG LMJ\nhttps://maps.app.goo.gl/abc',
      catatanKhusus: 'Titip gudang',
      nominal: 7715000,
      dp: 500000,
      isLunas: false,
    },
    'pesan edit',
    firstId
  );
  assert.equal(edited.length, 1);
  assert.equal(edited[0].id, firstId);
  assert.equal(edited[0].nomer, '0812-1111-9999');
  assert.equal(edited[0].dp, 500000);

  // New entry with same name AND same phone updates the existing entry (no duplicate)
  const samePerson = upsertDispatchHistory(
    edited,
    {
      nama: 'sadi widianto',
      nomer: '+62 812-1111-9999',
      alamat: 'KEC. RANDUAGUNG LMJ',
      catatanKhusus: 'Update terbaru',
      nominal: 8000000,
      dp: 0,
      isLunas: true,
    },
    'pesan update'
  );
  assert.equal(samePerson.length, 1);
  assert.equal(samePerson[0].nominal, 8000000);
  assert.equal(samePerson[0].isLunas, true);

  // New entry with same name BUT DIFFERENT phone number is kept as a separate recipient
  const diffPerson = upsertDispatchHistory(
    samePerson,
    {
      nama: 'SADI WIDIANTO',
      nomer: '0813-5555-6666',
      alamat: 'KEC. SUMBERSARI',
      catatanKhusus: '',
      nominal: 1500000,
      dp: 0,
      isLunas: false,
    },
    'pesan orang beda'
  );
  assert.equal(diffPerson.length, 2);
  assert.equal(diffPerson[0].nomer, '0813-5555-6666');
  assert.equal(diffPerson[1].nomer, '+62 812-1111-9999');
});

