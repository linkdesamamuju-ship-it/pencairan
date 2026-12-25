import React, { useMemo, useState } from 'react';
import { History, Search } from 'lucide-react';
import type { RiwayatAudit } from '../types.ts';
import { formatDateTime, formatNumber } from '../lib/formatters.ts';
import { EmptyState, TableSkeleton } from './UiPrimitives.tsx';

export function RiwayatView({
  items,
  loading,
}: {
  items: RiwayatAudit[];
  loading: boolean;
}) {
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((r) =>
      [r.aksi, r.deskripsi, r.pelaku, r.peran, r.entitas]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [items, search]);

  return (
    <div className="space-y-5">
      <div className="surface-card p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-base font-bold text-[#361f29]">
            Riwayat Audit Pencairan Desa Kab. Mamuju
          </h2>
          <p className="text-xs text-[#6f535f] tabular-nums mt-0.5">
            {formatNumber(filtered.length)} catatan aktivitas audit
          </p>
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9b7c89]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari aksi, pelaku, atau desa..."
            className="w-full sm:w-64 rounded-xl border border-[#e5d2da] bg-[#fffcfd] py-2 pl-9 pr-3 text-xs text-[#361f29] placeholder:text-[#a68c97] transition-colors focus:border-pink-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-pink-500/15"
          />
        </div>
      </div>

      <div className="surface-card overflow-hidden">
        {loading ? (
          <TableSkeleton rows={6} cols={4} />
        ) : filtered.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={History}
              title="Belum Ada Riwayat Audit"
              description="Seluruh aktivitas pengajuan, persetujuan Kepala Badan, verifikasi PPTK, penghapusan, dan pembaruan data desa oleh petugas akan tercatat otomatis di sini."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#eedee4] text-left text-sm">
              <thead className="bg-[#fdf4f8] text-xs font-semibold text-[#6f4457]">
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap">Waktu</th>
                  <th className="px-4 py-3 whitespace-nowrap">Aksi</th>
                  <th className="px-4 py-3">Deskripsi Aktivitas</th>
                  <th className="px-4 py-3 whitespace-nowrap">Pelaku / Peran</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f3e6eb]">
                {filtered.map((log) => (
                  <tr key={log.id} className="transition-colors hover:bg-[#fdf8fa]">
                    <td className="px-4 py-3 text-xs font-mono tabular-nums text-[#6f535f] whitespace-nowrap align-top">
                      {formatDateTime(log.created_at)}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold text-pink-800 whitespace-nowrap align-top">
                      {log.aksi.replace(/_/g, ' ')}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#361f29] leading-relaxed align-top">
                      {log.deskripsi}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#6f535f] whitespace-nowrap align-top">
                      <p className="font-semibold text-[#361f29]">{log.pelaku}</p>
                      <p className="text-[#9b7c89]">{log.peran.toUpperCase()}</p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
