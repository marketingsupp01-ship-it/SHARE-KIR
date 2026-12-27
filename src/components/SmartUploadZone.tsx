import { useEffect, useRef, useState, type ChangeEvent, type ClipboardEvent, type DragEvent } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Upload, X } from 'lucide-react';
import type { ReactNode } from 'react';

export interface UploadState {
  loading: boolean;
  previewUrl: string | null;
  fileName: string | null;
  summary: string | null;
  error: string | null;
}

interface SmartUploadZoneProps {
  id: string;
  title: string;
  description: string;
  accept: string;
  icon: ReactNode;
  state: UploadState;
  onFileSelected: (file: File) => void;
  onClear: () => void;
  quickTextPlaceholder?: string;
  quickTextLabel?: string;
  onQuickTextSubmit?: (text: string) => void;
  quickTextAutoApply?: (text: string, isExplicit: boolean) => boolean;
  clipboardActionLabel?: string;
  onClipboardActionClick?: () => void;
}

export function SmartUploadZone({
  id,
  title,
  description,
  accept,
  icon,
  state,
  onFileSelected,
  onClear,
  quickTextPlaceholder,
  quickTextLabel,
  onQuickTextSubmit,
  quickTextAutoApply,
  clipboardActionLabel,
  onClipboardActionClick,
}: SmartUploadZoneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [quickText, setQuickText] = useState('');
  const autoApplyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (autoApplyTimerRef.current) window.clearTimeout(autoApplyTimerRef.current);
    };
  }, []);

  const clearAutoApplyTimer = () => {
    if (autoApplyTimerRef.current) {
      window.clearTimeout(autoApplyTimerRef.current);
      autoApplyTimerRef.current = null;
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onFileSelected(file);
    }
    e.target.value = '';
  };

  const handleDragOver = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onFileSelected(file);
    }
  };

  const handleApplyQuickText = (rawText = quickText, isExplicit = true) => {
    clearAutoApplyTimer();
    const trimmed = rawText.trim();
    if (!trimmed) return;
    if (quickTextAutoApply) {
      const applied = quickTextAutoApply(trimmed, isExplicit);
      if (applied) {
        setQuickText('');
      }
      return;
    }
    if (!onQuickTextSubmit) return;
    onQuickTextSubmit(trimmed);
    setQuickText('');
  };

  const handleQuickTextChange = (value: string) => {
    setQuickText(value);
    if (!quickTextAutoApply) return;
    clearAutoApplyTimer();
    const trimmed = value.trim();
    if (!trimmed) return;
    autoApplyTimerRef.current = window.setTimeout(() => {
      const applied = quickTextAutoApply(trimmed, false);
      if (applied) {
        setQuickText('');
      }
    }, 450);
  };

  const handleQuickTextPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    if (!quickTextAutoApply) return;
    const pasted = e.clipboardData.getData('text');
    if (!pasted || !pasted.trim()) return;
    e.preventDefault();
    clearAutoApplyTimer();
    const applied = quickTextAutoApply(pasted.trim(), true);
    if (applied) {
      setQuickText('');
    } else {
      setQuickText(pasted.trim());
    }
  };

  const hasQuickText = Boolean((quickTextAutoApply || onQuickTextSubmit) && quickTextPlaceholder);

  return (
    <div id={`zone-${id}`} className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-1 flex-col">
        <div className="flex items-start justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 text-slate-900">
            <span className="text-slate-600" aria-hidden="true">
              {icon}
            </span>
            <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
          </div>

          {(state.previewUrl || state.fileName || state.summary || state.error) && (
            <button
              type="button"
              onClick={() => {
                clearAutoApplyTimer();
                setQuickText('');
                onClear();
              }}
              aria-label={`Hapus file ${title}`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <label
          htmlFor={id}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`group relative flex flex-1 min-h-28 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed p-3 text-center transition-colors ${
            isDragging
              ? 'border-emerald-600 bg-emerald-50/70'
              : state.error
                ? 'border-red-300 bg-red-50/40 hover:border-red-400'
                : 'border-slate-300 bg-slate-50/60 hover:border-emerald-600 hover:bg-emerald-50/30'
          }`}
        >
          <input
            id={id}
            type="file"
            accept={accept}
            onChange={handleFileChange}
            className="sr-only"
          />

          {state.loading ? (
            <div className="flex flex-col items-center gap-2 py-2">
              <Loader2 className="h-5 w-5 animate-spin text-emerald-700" aria-hidden="true" />
              <span className="text-xs font-medium text-slate-700">Membaca data...</span>
            </div>
          ) : state.previewUrl ? (
            <div className="flex w-full items-center gap-3 text-left">
              <img
                src={state.previewUrl}
                alt={`Pratinjau ${title}`}
                className="h-14 w-14 shrink-0 rounded-md border border-slate-200 object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-slate-900">
                  {state.fileName || 'Gambar diunggah'}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">Klik atau seret untuk ganti file</p>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1.5 py-1">
              <Upload className="h-4 w-4 text-slate-500 group-hover:text-emerald-700 transition-colors" aria-hidden="true" />
              <span className="text-xs font-medium text-slate-700">
                Pilih atau seret file
              </span>
              <span className="text-[11px] leading-snug text-slate-500">{description}</span>
            </div>
          )}
        </label>

        {state.summary && !state.loading && (
          <div className="mt-2.5 flex items-start gap-1.5 text-xs text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
            <span className="leading-snug">{state.summary}</span>
          </div>
        )}

        {state.error && !state.loading && (
          <div role="alert" className="mt-2.5 flex items-start gap-1.5 text-xs text-red-700">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" aria-hidden="true" />
            <span className="leading-snug">{state.error}</span>
          </div>
        )}
      </div>

      {hasQuickText && (
        <div className="mt-3 border-t border-slate-100 pt-3">
          <label htmlFor={`${id}-quick`} className="sr-only">
            {quickTextLabel || title}
          </label>
          <div className="flex items-center gap-1.5">
            <input
              id={`${id}-quick`}
              type="text"
              value={quickText}
              onChange={(e) => handleQuickTextChange(e.target.value)}
              onPaste={handleQuickTextPaste}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleApplyQuickText(quickText, true);
                }
              }}
              placeholder={quickTextPlaceholder}
              className="min-h-8 min-w-0 flex-1 rounded-md border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:bg-white focus:outline-none"
            />
            {!quickTextAutoApply && (
              <button
                type="button"
                onClick={() => handleApplyQuickText(quickText, true)}
                disabled={!quickText.trim()}
                className="min-h-8 rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Isi
              </button>
            )}
          </div>
        </div>
      )}

      {onClipboardActionClick && clipboardActionLabel && (
        <div className="mt-3 border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={onClipboardActionClick}
            disabled={state.loading}
            className="min-h-8 w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            {clipboardActionLabel}
          </button>
        </div>
      )}
    </div>
  );
}
