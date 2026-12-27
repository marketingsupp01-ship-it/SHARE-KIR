import { BookmarkPlus, Check, Copy, ExternalLink, Pencil, RotateCw } from 'lucide-react';
import { formatRupiah } from '../utils/parsers';
import {
  buildWhatsAppUrl,
  calculateRemainingTagihan,
  type DeliveryFormData,
} from '../utils/templateFormatter';

interface MessagePreviewProps {
  form: DeliveryFormData;
  messageText: string;
  isManualEdit: boolean;
  copied: boolean;
  savedNotice: boolean;
  onToggleManualEdit: () => void;
  onManualTextChange: (text: string) => void;
  onCopy: () => void;
  onSaveHistory: () => void;
}

export function MessagePreview({
  form,
  messageText,
  isManualEdit,
  copied,
  savedNotice,
  onToggleManualEdit,
  onManualTextChange,
  onCopy,
  onSaveHistory,
}: MessagePreviewProps) {
  const waHref = buildWhatsAppUrl(messageText, form.nomer);
  const dpAmount = Number.isFinite(form.dp) ? Math.max(0, Math.round(form.dp || 0)) : 0;
  const remainingTagihan = calculateRemainingTagihan(form.nominal, dpAmount);

  const unpaidSummaryText =
    dpAmount > 0
      ? form.nominal > 0
        ? `DP ${formatRupiah(dpAmount)} · Sisa ${formatRupiah(remainingTagihan)}`
        : `DP ${formatRupiah(dpAmount)}`
      : form.nominal > 0
        ? formatRupiah(form.nominal)
        : 'Nominal belum diisi';

  return (
    <aside
      aria-labelledby="heading-preview"
      className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 lg:sticky lg:top-20"
    >
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h2 id="heading-preview" className="text-base font-semibold text-slate-900">
            Pratinjau Pesan Kiriman
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 tabular-nums">
            <span className={form.isLunas ? 'font-semibold text-emerald-700' : 'font-semibold text-amber-700'}>
              {form.isLunas ? 'Sudah Lunas' : 'Belum Lunas'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{form.isLunas ? 'Langsung bongkar' : unpaidSummaryText}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleManualEdit}
          className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isManualEdit ? (
            <>
              <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sinkron Otomatis</span>
            </>
          ) : (
            <>
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Edit Manual</span>
            </>
          )}
        </button>
      </div>

      <div className="mt-4">
        {isManualEdit ? (
          <div>
            <label htmlFor="manual-message-editor" className="sr-only">
              Editor teks pesan manual
            </label>
            <textarea
              id="manual-message-editor"
              rows={16}
              value={messageText}
              onChange={(e) => onManualTextChange(e.target.value)}
              className="block w-full rounded-lg border border-emerald-600 bg-slate-50 p-3.5 font-mono text-[13px] leading-relaxed text-slate-900 focus:outline-none"
            />
          </div>
        ) : (
          <pre
            data-testid="message-preview"
            className="max-h-[440px] overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-slate-200 bg-slate-50 p-4 font-mono text-[13px] leading-relaxed text-slate-800"
          >
            {messageText}
          </pre>
        )}
      </div>

      <div className="mt-4 flex flex-col gap-2.5">
        <button
          type="button"
          onClick={onCopy}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
          <span>
            {copied
              ? savedNotice
                ? 'Disalin & Tersimpan!'
                : 'Pesan Berhasil Disalin!'
              : 'Salin Teks Kiriman'}
          </span>
        </button>

        <div className="grid grid-cols-2 gap-2.5">
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <ExternalLink className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            <span>Buka WhatsApp</span>
          </a>

          <button
            type="button"
            onClick={onSaveHistory}
            className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {savedNotice ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                <span>Tersimpan</span>
              </>
            ) : (
              <>
                <BookmarkPlus className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                <span>Simpan Riwayat</span>
              </>
            )}
          </button>
        </div>
      </div>
    </aside>
  );
}
