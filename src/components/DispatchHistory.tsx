import { useMemo, useState } from 'react';
import { Copy, FolderOpen, Search, Trash2 } from 'lucide-react';
import { formatRupiah } from '../utils/parsers';
import type { DispatchRecord } from '../utils/storage';
import { calculateRemainingTagihan } from '../utils/templateFormatter';

interface DispatchHistoryProps {
  records: DispatchRecord[];
  onLoadRecord: (record: DispatchRecord) => void;
  onCopyRecord: (record: DispatchRecord) => void;
  onDeleteRecord: (id: string) => void;
  onClearAll: () => void;
}

type StatusFilter = 'all' | 'unpaid' | 'paid';

export function DispatchHistory({
  records,
  onLoadRecord,
  onCopyRecord,
  onDeleteRecord,
  onClearAll,
}: DispatchHistoryProps) {
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [query, setQuery] = useState('');

  const filteredRecords = useMemo(() => {
    const q = query.trim().toLowerCase();
    return records.filter((item) => {
      if (filter === 'paid' && !item.isLunas) return false;
      if (filter === 'unpaid' && item.isLunas) return false;
      if (!q) return true;
      return (
        item.nama.toLowerCase().includes(q) ||
        item.nomer.toLowerCase().includes(q) ||
        item.alamat.toLowerCase().includes(q)
      );
    });
  }, [records, filter, query]);

  return (
    <section
      id="riwayat-kiriman"
      aria-labelledby="heading-riwayat"
      className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div>
          <h2 id="heading-riwayat" className="text-base font-semibold text-slate-900">
            Riwayat Kiriman Tersimpan
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
            {records.length === 0
              ? 'Belum ada kiriman tersimpan di browser ini.'
              : `${records.length} format kiriman tersimpan`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1" role="group" aria-label="Filter status lunas">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Semua
            </button>
            <button
              type="button"
              onClick={() => setFilter('unpaid')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === 'unpaid' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Belum Lunas
            </button>
            <button
              type="button"
              onClick={() => setFilter('paid')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === 'paid' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sudah Lunas
            </button>
          </div>

          {records.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="min-h-8 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Hapus Semua
            </button>
          )}
        </div>
      </div>

      {records.length > 0 && (
        <div className="relative mt-4">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <label htmlFor="search-riwayat" className="sr-only">
            Cari riwayat kiriman
          </label>
          <input
            id="search-riwayat"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama penerima, nomor HP, atau alamat..."
            className="block min-h-10 w-full rounded-lg border border-slate-200 bg-slate-50/70 pl-9 pr-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:bg-white focus:outline-none"
          />
        </div>
      )}

      {records.length === 0 ? (
        <div className="py-10 text-center">
          <p className="text-sm font-medium text-slate-700">Belum ada data kiriman tersimpan</p>
          <p className="mt-1 text-xs text-slate-500">
            Setelah mengisi form atau mengunggah nota, klik tombol Simpan Riwayat untuk menyimpannya di sini.
          </p>
        </div>
      ) : filteredRecords.length === 0 ? (
        <div className="py-8 text-center">
          <p className="text-sm font-medium text-slate-700">Tidak ada riwayat yang cocok</p>
          <p className="mt-1 text-xs text-slate-500">Ubah kata kunci pencarian atau pilih filter status lain.</p>
        </div>
      ) : (
        <ul data-testid="history-list" className="mt-4 divide-y divide-slate-200">
          {filteredRecords.map((item) => {
            const displayName = item.nama.trim() || 'Tanpa Nama';
            return (
              <li
                key={item.id}
                className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="text-sm font-semibold text-slate-900">{displayName}</span>
                    {item.nomer && (
                      <>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="font-mono text-xs text-slate-600 tabular-nums">{item.nomer}</span>
                      </>
                    )}
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span
                      className={`text-xs font-semibold ${
                        item.isLunas ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {item.isLunas
                        ? 'Sudah Lunas'
                        : item.dp && item.dp > 0
                          ? item.nominal > 0
                            ? `Belum Lunas (DP ${formatRupiah(item.dp)} · Sisa ${formatRupiah(calculateRemainingTagihan(item.nominal, item.dp))})`
                            : `Belum Lunas (DP ${formatRupiah(item.dp)})`
                          : item.nominal > 0
                            ? `Belum Lunas (${formatRupiah(item.nominal)})`
                            : 'Belum Lunas'}
                    </span>
                  </div>
                  {item.alamat && (
                    <p className="mt-1 truncate text-xs text-slate-500">{item.alamat}</p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onLoadRecord(item)}
                    aria-label={`Muat kiriman ${displayName}`}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Muat</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onCopyRecord(item)}
                    aria-label={`Salin kiriman ${displayName}`}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Salin</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteRecord(item.id)}
                    aria-label={`Hapus kiriman ${displayName}`}
                    className="inline-flex min-h-9 items-center justify-center rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
