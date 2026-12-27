import { useEffect, useMemo, useRef, useState } from 'react';
import { FileSpreadsheet, MapPin, Phone } from 'lucide-react';
import { DeliveryForm } from './components/DeliveryForm';
import { DispatchHistory } from './components/DispatchHistory';
import { MessagePreview } from './components/MessagePreview';
import { SmartUploadZone, type UploadState } from './components/SmartUploadZone';
import { TopBar } from './components/TopBar';
import {
  extractImageFileFromClipboard,
  extractPhoneFromText,
  formatRupiah,
  normalizePhoneNumber,
  parseNominalInput,
  parseShareloctText,
  parseVCard,
} from './utils/parsers';
import {
  loadDispatchHistory,
  saveDispatchHistory,
  type DispatchRecord,
} from './utils/storage';
import {
  calculateRemainingTagihan,
  formatDeliveryTemplate,
  formatRecipientName,
  hasDeliveryData,
  type DeliveryFormData,
} from './utils/templateFormatter';
import { extractImageInBrowser } from './utils/browserOcr';

const INITIAL_FORM: DeliveryFormData = {
  nama: '',
  nomer: '',
  alamat: '',
  catatanKhusus: '',
  nominal: 0,
  dp: 0,
  isLunas: false,
};

const INITIAL_UPLOAD_STATE: UploadState = {
  loading: false,
  previewUrl: null,
  fileName: null,
  summary: null,
  error: null,
};

function fileToBase64DataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Gagal membaca file.'));
      }
    };
    reader.onerror = () => reject(new Error('Gagal membaca file.'));
    reader.readAsDataURL(file);
  });
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

async function extractImageSmart(
  mode: 'nota' | 'shareloct' | 'contact',
  imageBase64: string,
  mimeType: string
) {
  try {
    const response = await fetch('/api/extract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode, imageBase64, mimeType }),
    });

    const contentType = response.headers.get('content-type') || '';
    if (
      response.status === 404 ||
      response.status === 405 ||
      !contentType.includes('application/json')
    ) {
      return await extractImageInBrowser(mode, imageBase64);
    }

    const result = await response.json();
    if (!response.ok || !result.ok) {
      throw new Error(result.error || 'Gagal membaca gambar.');
    }
    return result.data;
  } catch (error) {
    if (error instanceof TypeError) {
      return await extractImageInBrowser(mode, imageBase64);
    }
    throw error;
  }
}

export default function App() {
  const [form, setForm] = useState<DeliveryFormData>(INITIAL_FORM);
  const [isNamaManual, setIsNamaManual] = useState(false);
  const [isAlamatManual, setIsAlamatManual] = useState(false);
  const [isManualEdit, setIsManualEdit] = useState(false);
  const [manualText, setManualText] = useState('');

  const [notaUpload, setNotaUpload] = useState<UploadState>(INITIAL_UPLOAD_STATE);
  const [shareloctUpload, setShareloctUpload] = useState<UploadState>(INITIAL_UPLOAD_STATE);
  const [contactUpload, setContactUpload] = useState<UploadState>(INITIAL_UPLOAD_STATE);

  const [copied, setCopied] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [history, setHistory] = useState<DispatchRecord[]>(() => loadDispatchHistory());
  const copyTimerRef = useRef<number | null>(null);
  const savedTimerRef = useRef<number | null>(null);

  const generatedMessage = useMemo(() => formatDeliveryTemplate(form), [form]);
  const activeMessage = isManualEdit ? manualText : generatedMessage;

  useEffect(() => {
    saveDispatchHistory(history);
  }, [history]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);
    };
  }, []);

  const showCopiedNotice = () => {
    setCopied(true);
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopied(false), 2200);
  };

  const showSavedNotice = () => {
    setSavedNotice(true);
    if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);
    savedTimerRef.current = window.setTimeout(() => setSavedNotice(false), 2200);
  };

  const triggerCopy = async (textToCopy = activeMessage) => {
    await copyTextSafe(textToCopy);
    showCopiedNotice();
  };

  const handleToggleManualEdit = () => {
    if (!isManualEdit) {
      setManualText(generatedMessage);
      setIsManualEdit(true);
    } else {
      setIsManualEdit(false);
    }
  };

  const handleFillSample = () => {
    setForm({
      nama: 'TOKO SINAR MAKMUR (PAK HENDRA)',
      nomer: '081234567890',
      alamat:
        'Jl. Raya Bekasi Km 18 No. 42, Cakung, Jakarta Timur\nhttps://maps.google.com/?q=-6.1914,106.9355',
      catatanKhusus: 'Titip ke bagian gudang belakang, hubungi 15 menit sebelum tiba',
      nominal: 1850000,
      dp: 350000,
      isLunas: false,
    });
    setIsNamaManual(false);
    setIsAlamatManual(false);
    setIsManualEdit(false);
  };

  const handleReset = () => {
    setForm(INITIAL_FORM);
    setIsNamaManual(false);
    setIsAlamatManual(false);
    setIsManualEdit(false);
    setManualText('');
    setNotaUpload(INITIAL_UPLOAD_STATE);
    setShareloctUpload(INITIAL_UPLOAD_STATE);
    setContactUpload(INITIAL_UPLOAD_STATE);
  };

  const handleSaveHistory = () => {
    const newRecord: DispatchRecord = {
      ...form,
      nama: formatRecipientName(form.nama),
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString(),
      formattedMessage: activeMessage,
    };
    setHistory((prev) => [newRecord, ...prev]);
    showSavedNotice();
  };

  const handleCopyAndReset = async () => {
    const textToCopy = activeMessage;
    const snapshotForm = {
      ...form,
      nama: formatRecipientName(form.nama),
    };
    const shouldSave = hasDeliveryData(snapshotForm, isManualEdit, manualText);

    await copyTextSafe(textToCopy);

    if (shouldSave) {
      const newRecord: DispatchRecord = {
        ...snapshotForm,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        createdAt: new Date().toISOString(),
        formattedMessage: textToCopy,
      };
      setHistory((prev) => [newRecord, ...prev]);
      showSavedNotice();
    }

    handleReset();
    showCopiedNotice();
  };

  const handleLoadRecord = (record: DispatchRecord) => {
    setForm({
      nama: formatRecipientName(record.nama),
      nomer: record.nomer,
      alamat: record.alamat,
      catatanKhusus: record.catatanKhusus,
      nominal: record.nominal,
      dp: record.dp || 0,
      isLunas: record.isLunas,
    });
    setIsNamaManual(Boolean(record.nama.trim()));
    setIsAlamatManual(Boolean(record.alamat.trim()));
    setIsManualEdit(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNotaFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setNotaUpload({
        ...INITIAL_UPLOAD_STATE,
        fileName: file.name,
        error: 'Unggah file gambar nota berformat PNG, JPG, atau WEBP.',
      });
      return;
    }

    try {
      const dataUrl = await fileToBase64DataUrl(file);
      setNotaUpload({
        loading: true,
        previewUrl: dataUrl,
        fileName: file.name,
        summary: null,
        error: null,
      });

      const data = (await extractImageSmart('nota', dataUrl, file.type)) as {
        nominal?: number;
        dp?: number;
        isLunas?: boolean;
        nama?: string;
        nomer?: string;
        alamat?: string;
        summary?: string;
      };

      const parsedNominal = parseNominalInput(data.nominal ?? 0);
      const parsedDp = parseNominalInput(data.dp ?? 0);
      const remainingAfterDp = calculateRemainingTagihan(parsedNominal, parsedDp);

      setForm((prev) => ({
        ...prev,
        nominal: parsedNominal > 0 ? parsedNominal : prev.nominal,
        dp: parsedDp > 0 ? parsedDp : prev.dp,
        isLunas: Boolean(data.isLunas),
        nama:
          data.nama?.trim() && (!prev.nama.trim() || !isNamaManual)
            ? formatRecipientName(data.nama)
            : prev.nama,
        nomer: prev.nomer.trim()
          ? prev.nomer
          : data.nomer?.trim()
            ? normalizePhoneNumber(data.nomer)
            : prev.nomer,
        alamat:
          data.alamat?.trim() && (!prev.alamat.trim() || !isAlamatManual)
            ? data.alamat.trim()
            : prev.alamat,
      }));

      setNotaUpload({
        loading: false,
        previewUrl: dataUrl,
        fileName: file.name,
        summary:
          data.summary ||
          (parsedNominal > 0 && parsedDp > 0
            ? `Nota ${formatRupiah(parsedNominal)} · DP ${formatRupiah(parsedDp)} · Sisa ${formatRupiah(remainingAfterDp)}`
            : parsedNominal > 0
              ? `Tagihan nota terbaca: ${formatRupiah(parsedNominal)}`
              : 'Nota berhasil dipindai.'),
        error: null,
      });
    } catch (error) {
      setNotaUpload((prev) => ({
        ...prev,
        loading: false,
        error: error instanceof Error ? error.message : 'Gagal memproses gambar nota.',
      }));
    }
  };

  const handleShareloctFile = async (file: File) => {
    const isTextLike =
      file.type.startsWith('text/') ||
      /\.(kml|gpx|txt|loc)$/i.test(file.name);

    if (isTextLike) {
      try {
        const text = await file.text();
        const parsed = parseShareloctText(text);
        if (!parsed.address) {
          throw new Error('Tidak menemukan alamat atau koordinat di file tersebut.');
        }
        setForm((prev) => ({ ...prev, alamat: parsed.address }));
        setIsAlamatManual(true);
        setShareloctUpload({
          loading: false,
          previewUrl: null,
          fileName: file.name,
          summary: parsed.coordinates
            ? `Shareloct terbaca (${parsed.coordinates})`
            : 'Alamat shareloct berhasil diisi.',
          error: null,
        });
      } catch (error) {
        setShareloctUpload({
          ...INITIAL_UPLOAD_STATE,
          fileName: file.name,
          error: error instanceof Error ? error.message : 'Gagal membaca file lokasi.',
        });
      }
      return;
    }

    if (!file.type.startsWith('image/')) {
      setShareloctUpload({
        ...INITIAL_UPLOAD_STATE,
        fileName: file.name,
        error: 'Unggah screenshot peta/shareloct (JPG/PNG) atau file .kml/.gpx/.txt.',
      });
      return;
    }

    try {
      const dataUrl = await fileToBase64DataUrl(file);
      setShareloctUpload({
        loading: true,
        previewUrl: dataUrl,
        fileName: file.name,
        summary: null,
        error: null,
      });

      const data = (await extractImageSmart('shareloct', dataUrl, file.type)) as {
        alamat?: string;
        coordinates?: string;
        nama?: string;
        summary?: string;
      };

      const cleanAddress = data.alamat?.trim() || '';
      const coords = data.coordinates?.trim() || '';
      const combinedAddress =
        cleanAddress && coords && !cleanAddress.includes(coords)
          ? `${cleanAddress}\nhttps://maps.google.com/?q=${coords.replace(/\s+/g, '')}`
          : cleanAddress || (coords ? `https://maps.google.com/?q=${coords.replace(/\s+/g, '')}` : '');

      if (combinedAddress) {
        setForm((prev) => ({
          ...prev,
          alamat: combinedAddress,
          nama: prev.nama.trim()
            ? prev.nama
            : data.nama?.trim()
              ? formatRecipientName(data.nama)
              : prev.nama,
        }));
        setIsAlamatManual(true);
      }

      setShareloctUpload({
        loading: false,
        previewUrl: dataUrl,
        fileName: file.name,
        summary: data.summary || 'Alamat dari gambar shareloct berhasil diisi.',
        error: null,
      });
    } catch (error) {
      setShareloctUpload((prev) => ({
        ...prev,
        loading: false,
        error: error instanceof Error ? error.message : 'Gagal memproses gambar shareloct.',
      }));
    }
  };

  const handleShareloctQuickText = (rawText: string) => {
    const parsed = parseShareloctText(rawText);
    if (!parsed.address) return;
    setForm((prev) => ({ ...prev, alamat: parsed.address }));
    setIsAlamatManual(true);
    setShareloctUpload({
      loading: false,
      previewUrl: null,
      fileName: null,
      summary: parsed.coordinates
        ? `Shareloct diterapkan (${parsed.coordinates})`
        : 'Tautan / alamat shareloct berhasil diisi.',
      error: null,
    });
  };

  const handleContactFile = async (file: File) => {
    const isVcfOrText =
      file.type === 'text/vcard' ||
      file.type === 'text/x-vcard' ||
      file.type.startsWith('text/') ||
      /\.(vcf|vcard|txt)$/i.test(file.name);

    if (isVcfOrText) {
      try {
        const text = await file.text();
        const isVcf = /BEGIN:VCARD/i.test(text) || /\.(vcf|vcard)$/i.test(file.name);
        const vcfParsed = isVcf ? parseVCard(text) : null;
        const textParsed = isVcf ? null : extractPhoneFromText(text);
        const parsedPhone = vcfParsed?.phone || textParsed?.phone || '';
        const parsedName = vcfParsed?.name || textParsed?.name || '';
        const parsedAddress = vcfParsed?.address || '';

        if (!parsedPhone && !parsedName) {
          throw new Error('Nomor HP tidak ditemukan di file kontak.');
        }

        setForm((prev) => ({
          ...prev,
          nomer: parsedPhone || prev.nomer,
          nama:
            parsedName.trim() && (!prev.nama.trim() || !isNamaManual)
              ? formatRecipientName(parsedName)
              : prev.nama,
          alamat: parsedAddress && !prev.alamat.trim() ? parsedAddress : prev.alamat,
        }));

        setContactUpload({
          loading: false,
          previewUrl: null,
          fileName: file.name,
          summary: `Nomor penerima terisi: ${parsedPhone || parsedName}`,
          error: null,
        });
      } catch (error) {
        setContactUpload({
          ...INITIAL_UPLOAD_STATE,
          fileName: file.name,
          error: error instanceof Error ? error.message : 'Gagal membaca file kontak.',
        });
      }
      return;
    }

    if (!file.type.startsWith('image/')) {
      setContactUpload({
        ...INITIAL_UPLOAD_STATE,
        fileName: file.name,
        error: 'Unggah screenshot nomor/kontak (JPG/PNG) atau file kartu kontak .vcf.',
      });
      return;
    }

    try {
      const dataUrl = await fileToBase64DataUrl(file);
      setContactUpload({
        loading: true,
        previewUrl: dataUrl,
        fileName: file.name,
        summary: null,
        error: null,
      });

      const data = (await extractImageSmart('contact', dataUrl, file.type)) as {
        nomer?: string;
        nama?: string;
        summary?: string;
      };

      const normalizedPhone = data.nomer ? normalizePhoneNumber(data.nomer) : '';

      setForm((prev) => ({
        ...prev,
        nomer: normalizedPhone || prev.nomer,
        nama:
          data.nama?.trim() && (!prev.nama.trim() || !isNamaManual)
            ? formatRecipientName(data.nama)
            : prev.nama,
      }));

      setContactUpload({
        loading: false,
        previewUrl: dataUrl,
        fileName: file.name,
        summary:
          data.summary ||
          (data.nama?.trim() && normalizedPhone
            ? `Terisi: ${formatRecipientName(data.nama)} · ${normalizedPhone}`
            : normalizedPhone
              ? `Nomor penerima terisi: ${normalizedPhone}`
              : 'Kontak berhasil dipindai.'),
        error: null,
      });
    } catch (error) {
      setContactUpload((prev) => ({
        ...prev,
        loading: false,
        error: error instanceof Error ? error.message : 'Gagal memproses gambar kontak.',
      }));
    }
  };

  const handleContactQuickText = (rawText: string) => {
    const parsed = extractPhoneFromText(rawText);
    if (!parsed.phone) {
      setContactUpload({
        ...INITIAL_UPLOAD_STATE,
        error: 'Nomor HP tidak terbaca dari teks yang dimasukkan.',
      });
      return;
    }

    setForm((prev) => ({
      ...prev,
      nomer: parsed.phone,
      nama:
        parsed.name.trim() && (!prev.nama.trim() || !isNamaManual)
          ? formatRecipientName(parsed.name)
          : prev.nama,
    }));

    setContactUpload({
      loading: false,
      previewUrl: null,
      fileName: null,
      summary: parsed.name
        ? `Terisi: ${formatRecipientName(parsed.name)} · ${parsed.phone}`
        : `Nomor penerima terisi: ${parsed.phone}`,
      error: null,
    });
  };

  const handlePasteNotaFromClipboard = async () => {
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.read !== 'function') {
        throw new Error('UNSUPPORTED');
      }
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imageType = item.types.find((type) => type.startsWith('image/'));
        if (imageType) {
          const blob = await item.getType(imageType);
          const ext = imageType.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
          const file = new File([blob], `nota-clipboard.${ext}`, { type: imageType });
          await handleNotaFile(file);
          return;
        }
      }
      setNotaUpload((prev) => ({
        ...prev,
        error: 'Clipboard tidak berisi gambar. Salin gambar nota lalu tekan Ctrl+V.',
      }));
    } catch {
      setNotaUpload((prev) => ({
        ...prev,
        error: 'Tekan Ctrl+V langsung di halaman ini untuk menempel gambar nota dari clipboard.',
      }));
    }
  };

  const pasteHandlersRef = useRef({
    nota: handleNotaFile,
    shareloct: handleShareloctFile,
    contact: handleContactFile,
  });

  useEffect(() => {
    pasteHandlersRef.current = {
      nota: handleNotaFile,
      shareloct: handleShareloctFile,
      contact: handleContactFile,
    };
  });

  useEffect(() => {
    const handleGlobalPaste = (event: ClipboardEvent) => {
      const imageFile = extractImageFileFromClipboard(event.clipboardData);
      if (!imageFile) return;

      event.preventDefault();
      const targetEl = event.target instanceof Element ? event.target : document.activeElement;

      if (targetEl?.closest('#zone-upload-shareloct')) {
        void pasteHandlersRef.current.shareloct(imageFile);
        return;
      }
      if (targetEl?.closest('#zone-upload-nomer')) {
        void pasteHandlersRef.current.contact(imageFile);
        return;
      }
      void pasteHandlersRef.current.nota(imageFile);
    };

    window.addEventListener('paste', handleGlobalPaste);
    return () => {
      window.removeEventListener('paste', handleGlobalPaste);
    };
  }, []);

  return (
    <div id="top" className="min-h-screen bg-slate-50 text-slate-900">
      <TopBar copied={copied} onCopy={() => void handleCopyAndReset()} />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <div className="mb-6">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl [text-wrap:balance]">
            Format Pesan Kiriman &amp; Ekstraksi Nota
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-600">
            Unggah foto nota, shareloct, atau kontak penerima untuk mengisi format pesan pengiriman WhatsApp secara otomatis.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          <div className="space-y-6 lg:col-span-7">
            <section id="upload-otomatis" aria-labelledby="heading-upload">
              <div className="mb-3 flex items-baseline justify-between gap-4">
                <h2 id="heading-upload" className="text-sm font-semibold text-slate-900">
                  Unggah Otomatis
                </h2>
                <span className="text-xs text-slate-500">
                  Foto nota · Shareloct · Kontak
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <SmartUploadZone
                  id="upload-nota"
                  title="Upload Nota"
                  description="Foto/tempel Ctrl+V untuk isi nominal tagihan"
                  accept="image/*"
                  icon={<FileSpreadsheet className="h-4 w-4" />}
                  state={notaUpload}
                  onFileSelected={handleNotaFile}
                  onClear={() => setNotaUpload(INITIAL_UPLOAD_STATE)}
                  clipboardActionLabel="Tempel Nota (Ctrl+V)"
                  onClipboardActionClick={handlePasteNotaFromClipboard}
                />

                <SmartUploadZone
                  id="upload-shareloct"
                  title="Upload Shareloct"
                  description="Screenshot Maps/WA atau file .kml/.gpx"
                  accept="image/*,.kml,.gpx,.txt"
                  icon={<MapPin className="h-4 w-4" />}
                  state={shareloctUpload}
                  onFileSelected={handleShareloctFile}
                  onClear={() => setShareloctUpload(INITIAL_UPLOAD_STATE)}
                  quickTextPlaceholder="Link Maps / alamat..."
                  quickTextLabel="Tempel link shareloct atau alamat"
                  onQuickTextSubmit={handleShareloctQuickText}
                />

                <SmartUploadZone
                  id="upload-nomer"
                  title="Upload Nomor HP"
                  description="Screenshot kontak/chat WA atau file .vcf"
                  accept="image/*,.vcf,.vcard,.txt"
                  icon={<Phone className="h-4 w-4" />}
                  state={contactUpload}
                  onFileSelected={handleContactFile}
                  onClear={() => setContactUpload(INITIAL_UPLOAD_STATE)}
                  quickTextPlaceholder="Nomor / teks kontak..."
                  quickTextLabel="Tempel nomor HP atau teks kontak"
                  onQuickTextSubmit={handleContactQuickText}
                />
              </div>
            </section>

            <DeliveryForm
              form={form}
              onChange={(updater) => {
                setForm((prev) => {
                  const next = updater(prev);
                  if (next.nama !== prev.nama) {
                    setIsNamaManual(Boolean(next.nama.trim()));
                  }
                  if (next.alamat !== prev.alamat) {
                    setIsAlamatManual(Boolean(next.alamat.trim()));
                  }
                  return next;
                });
                setIsManualEdit(false);
              }}
              onFillSample={handleFillSample}
              onReset={handleReset}
            />

            <DispatchHistory
              records={history}
              onLoadRecord={handleLoadRecord}
              onCopyRecord={(record) => triggerCopy(record.formattedMessage)}
              onDeleteRecord={(id) =>
                setHistory((prev) => prev.filter((item) => item.id !== id))
              }
              onClearAll={() => setHistory([])}
            />
          </div>

          <div className="lg:col-span-5">
            <MessagePreview
              form={form}
              messageText={activeMessage}
              isManualEdit={isManualEdit}
              copied={copied}
              savedNotice={savedNotice}
              onToggleManualEdit={handleToggleManualEdit}
              onManualTextChange={setManualText}
              onCopy={() => void handleCopyAndReset()}
              onSaveHistory={handleSaveHistory}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
