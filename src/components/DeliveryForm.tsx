import { Check, RotateCcw, Sparkles } from 'lucide-react';
import { formatRupiah, normalizePhoneNumber, parseNominalInput } from '../utils/parsers';
import {
  calculateRemainingTagihan,
  type DeliveryFormData,
} from '../utils/templateFormatter';

interface DeliveryFormProps {
  form: DeliveryFormData;
  onChange: (updater: (prev: DeliveryFormData) => DeliveryFormData) => void;
  onFillSample: () => void;
  onReset: () => void;
}

export function DeliveryForm({ form, onChange, onFillSample, onReset }: DeliveryFormProps) {
  const dpAmount = Number.isFinite(form.dp) ? Math.max(0, Math.round(form.dp || 0)) : 0;
  const remainingTagihan = calculateRemainingTagihan(form.nominal, dpAmount);

  const handleNominalChange = (value: string) => {
    const numeric = parseNominalInput(value);
    onChange((prev) => ({ ...prev, nominal: numeric }));
  };

  const handleDpChange = (value: string) => {
    const numeric = parseNominalInput(value);
    onChange((prev) => ({ ...prev, dp: numeric }));
  };

  const handleNormalizePhone = () => {
    onChange((prev) => ({
      ...prev,
      nomer: normalizePhoneNumber(prev.nomer),
    }));
  };

  return (
    <section
      id="data-kiriman"
      aria-labelledby="heading-data-kiriman"
      className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 sm:flex-nowrap">
        <div className="min-w-0">
          <h2 id="heading-data-kiriman" className="text-base font-semibold text-slate-900">
            Data Penerima &amp; Tagihan
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Lengkapi atau sesuaikan data sebelum menyalin pesan.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onFillSample}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            <span>Isi Contoh</span>
          </button>
          <button
            type="button"
            onClick={onReset}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-red-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset Form</span>
          </button>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="nama" className="block text-xs font-semibold text-slate-700">
            Nama Penerima
          </label>
          <input
            id="nama"
            type="text"
            value={form.nama}
            onChange={(e) => {
              const input = e.target;
              const start = input.selectionStart;
              const end = input.selectionEnd;
              const upperValue = input.value.toLocaleUpperCase('id-ID');
              onChange((prev) => ({ ...prev, nama: upperValue }));
              if (start !== null && end !== null) {
                window.requestAnimationFrame(() => {
                  input.setSelectionRange(start, end);
                });
              }
            }}
            placeholder="Contoh: TOKO SINAR JAYA / BUDI"
            className="mt-1.5 block min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm uppercase text-slate-900 placeholder:normal-case placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
          />
        </div>

        <div>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="nomer" className="block text-xs font-semibold text-slate-700">
              Nomor HP Penerima
            </label>
            {form.nomer.trim() && (
              <button
                type="button"
                onClick={handleNormalizePhone}
                className="text-[11px] font-medium text-emerald-700 hover:underline cursor-pointer"
              >
                Rapikan 08xx
              </button>
            )}
          </div>
          <input
            id="nomer"
            type="tel"
            value={form.nomer}
            onChange={(e) => onChange((prev) => ({ ...prev, nomer: e.target.value }))}
            placeholder="Contoh: 081234567890"
            className="mt-1.5 block min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 tabular-nums placeholder:font-sans placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
          />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="alamat" className="block text-xs font-semibold text-slate-700">
            Alamat &amp; Titik Shareloct
          </label>
          <textarea
            id="alamat"
            rows={3}
            value={form.alamat}
            onChange={(e) => onChange((prev) => ({ ...prev, alamat: e.target.value }))}
            placeholder="Alamat lengkap tujuan atau tautan Google Maps hasil shareloct..."
            className="mt-1.5 block w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
          />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="catatanKhusus" className="block text-xs font-semibold text-slate-700">
            Catatan Khusus
          </label>
          <input
            id="catatanKhusus"
            type="text"
            value={form.catatanKhusus}
            onChange={(e) => onChange((prev) => ({ ...prev, catatanKhusus: e.target.value }))}
            placeholder="Opsional, contoh: Kirim sebelum jam 3 sore / Hubungi satpam"
            className="mt-1.5 block min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
          />
        </div>
      </div>

      <div className="mt-5 space-y-4 border-t border-slate-100 pt-5">
        <label
          htmlFor="is-lunas"
          className={`flex min-h-14 cursor-pointer items-start gap-3 rounded-lg border p-3.5 transition-colors ${
            form.isLunas
              ? 'border-emerald-600 bg-emerald-50/70'
              : 'border-slate-200 bg-slate-50/60 hover:border-slate-300'
          }`}
        >
          <span className="relative mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center">
            <input
              id="is-lunas"
              type="checkbox"
              checked={form.isLunas}
              onChange={(e) => onChange((prev) => ({ ...prev, isLunas: e.target.checked }))}
              className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
            <span
              aria-hidden="true"
              className={`pointer-events-none flex h-5 w-5 items-center justify-center rounded border transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-emerald-700 ${
                form.isLunas
                  ? 'border-emerald-700 bg-emerald-700 text-white'
                  : 'border-slate-300 bg-white text-transparent'
              }`}
            >
              <Check className="h-3.5 w-3.5 stroke-[3]" />
            </span>
          </span>

          <span className="min-w-0">
            <span className="block text-sm font-semibold text-slate-900">
              Nota Sudah Lunas
            </span>
            <span className="mt-0.5 block text-xs leading-snug text-slate-600">
              {form.isLunas
                ? 'Status: SUDAH LUNAS · Bisa langsung bongkar & ditinggal.'
                : 'Centang jika pembayaran sudah lunas tanpa tagihan di tempat.'}
            </span>
          </span>
        </label>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="nominal" className="block text-xs font-semibold text-slate-700">
              Total Nominal Nota
            </label>
            <div className="relative mt-1.5">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 font-mono text-sm font-medium text-slate-500"
              >
                Rp
              </span>
              <input
                id="nominal"
                type="text"
                inputMode="numeric"
                disabled={form.isLunas}
                value={form.nominal > 0 ? new Intl.NumberFormat('id-ID').format(form.nominal) : ''}
                onChange={(e) => handleNominalChange(e.target.value)}
                placeholder="0"
                className={`block min-h-11 w-full rounded-lg border pl-10 pr-3.5 py-2 font-mono text-sm font-semibold tabular-nums transition-colors focus:outline-none ${
                  form.isLunas
                    ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                    : 'border-slate-200 bg-white text-slate-900 focus:border-emerald-700'
                }`}
              />
            </div>
          </div>

          <div>
            <label htmlFor="dp" className="block text-xs font-semibold text-slate-700">
              Nominal DP (Opsional)
            </label>
            <div className="relative mt-1.5">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 font-mono text-sm font-medium text-slate-500"
              >
                Rp
              </span>
              <input
                id="dp"
                type="text"
                inputMode="numeric"
                disabled={form.isLunas}
                value={dpAmount > 0 ? new Intl.NumberFormat('id-ID').format(dpAmount) : ''}
                onChange={(e) => handleDpChange(e.target.value)}
                placeholder="0"
                className={`block min-h-11 w-full rounded-lg border pl-10 pr-3.5 py-2 font-mono text-sm font-semibold tabular-nums transition-colors focus:outline-none ${
                  form.isLunas
                    ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                    : 'border-slate-200 bg-white text-slate-900 focus:border-emerald-700'
                }`}
              />
            </div>
          </div>
        </div>

        <p data-testid="tagihan-summary" className="text-xs text-slate-600 tabular-nums">
          {form.isLunas
            ? 'Tagihan dan DP dilewati karena nota berstatus SUDAH LUNAS.'
            : dpAmount > 0 && form.nominal > 0
              ? `Total Nota ${formatRupiah(form.nominal)} − DP ${formatRupiah(dpAmount)} = Tagihan yang harus dibayar ${formatRupiah(remainingTagihan)}`
              : dpAmount > 0
                ? `DP ${formatRupiah(dpAmount)} terisi · Masukkan nominal nota untuk menghitung sisa tagihan.`
                : form.nominal > 0
                  ? `Tagihan yang harus dibayar: ${formatRupiah(form.nominal)}`
                  : 'Otomatis terisi saat mengunggah gambar nota atau menempel Ctrl+V.'}
        </p>
      </div>
    </section>
  );
}
