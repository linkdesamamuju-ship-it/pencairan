import React, { useMemo, useState } from 'react';
import { BarChart3, Printer, Search } from 'lucide-react';
import type { RekapDesaItem } from '../types.ts';
import { formatDateTime, formatNumber, formatRupiah } from '../lib/formatters.ts';
import { EmptyState, TableSkeleton } from './UiPrimitives.tsx';

export function RekapitulasiView({
  items,
  loading,
}: {
  items: RekapDesaItem[];
  loading: boolean;
}) {
  const [search, setSearch] = useState('');
  const [onlyActive, setOnlyActive] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((r) => {
      if (onlyActive && r.total_pengajuan === 0) return false;
      if (q) {
        return (
          r.nama_desa.toLowerCase().includes(q) ||
          r.kecamatan.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [items, search, onlyActive]);

  const totals = useMemo(() => {
    return filtered.reduce(
      (acc, r) => ({
        pengajuan: acc.pengajuan + r.total_pengajuan,
        nilai: acc.nilai + r.total_nilai,
        disetujuiNilai: acc.disetujuiNilai + r.disetujui_nilai,
      }),
      { pengajuan: 0, nilai: 0, disetujuiNilai: 0 }
    );
  }, [filtered]);

  return (
    <div className="space-y-5">
      <div className="print-only mb-4 border-b-2 border-[#4a2c2c] pb-3">
        <h1 className="text-lg font-bold text-[#4a2c2c]">
          PEMERINTAH KABUPATEN MAMUJU — BPKAD
        </h1>
        <p className="text-sm text-[#4a2c2c]">
          Rekapitulasi Pencairan Dana Desa per Desa — Kabupaten Mamuju
        </p>
        <p className="text-xs text-[#785454] mt-1">
          Dicetak: {formatDateTime(new Date().toISOString())} · {filtered.length} desa · Total: {formatRupiah(totals.nilai)}
        </p>
      </div>

      <div className="no-print surface-card p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-base font-bold text-[#361f29]">
            Rekapitulasi Pencairan per Desa
          </h2>
          <p className="text-xs text-[#6f535f] tabular-nums mt-0.5">
            {formatNumber(filtered.length)} desa
            <span aria-hidden="true" className="mx-1.5 opacity-50">·</span>
            {formatNumber(totals.pengajuan)} berkas
            <span aria-hidden="true" className="mx-1.5 opacity-50">·</span>
            Total diajukan: <strong className="text-[#361f29]">{formatRupiah(totals.nilai)}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9b7c89]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari desa / kecamatan..."
              className="w-52 rounded-xl border border-[#e5d2da] bg-[#fffcfd] py-2 pl-9 pr-3 text-xs text-[#361f29] placeholder:text-[#a68c97] transition-colors focus:border-pink-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-pink-500/15"
            />
          </div>
          <label className="inline-flex items-center gap-2 rounded-xl border border-[#e5d2da] bg-white px-3 py-2 text-xs font-medium text-[#361f29] cursor-pointer whitespace-nowrap hover:bg-[#fdf4f8] transition-colors">
            <input
              type="checkbox"
              checked={onlyActive}
              onChange={(e) => setOnlyActive(e.target.checked)}
              className="accent-pink-700"
            />
            <span>Hanya yang mengajukan</span>
          </label>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={filtered.length === 0}
            className="btn-secondary py-2 px-3 text-xs whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Cetak</span>
          </button>
        </div>
      </div>

      <div className="surface-card overflow-hidden">
        {loading ? (
          <TableSkeleton rows={6} cols={6} />
        ) : filtered.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={BarChart3}
              title="Belum Ada Data Rekapitulasi"
              description="Data rekapitulasi akan terisi otomatis berdasarkan master desa dan pengajuan pencairan."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="print-table min-w-full divide-y divide-[#eedee4] text-left text-sm">
              <thead className="bg-[#fdf4f8] text-xs font-semibold text-[#6f4457]">
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap">Nama Desa</th>
                  <th className="px-4 py-3 whitespace-nowrap">Kecamatan</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Jml. Berkas</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Total Diajukan</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Siap SPP SIPD</th>
                  <th className="px-4 py-3 text-center whitespace-nowrap">Rincian Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f3e6eb]">
                {filtered.map((r) => (
                  <tr key={r.nama_desa} className="transition-colors hover:bg-[#fdf8fa]">
                    <td className="px-4 py-3 font-semibold text-[#361f29] whitespace-nowrap">
                      {r.nama_desa}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#6f535f] whitespace-nowrap">
                      {r.kecamatan || '-'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#361f29]">
                      {formatNumber(r.total_pengajuan)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-[#361f29] whitespace-nowrap">
                      {formatRupiah(r.total_nilai)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-800 font-semibold whitespace-nowrap">
                      {formatRupiah(r.disetujui_nilai)}
                    </td>
                    <td className="px-4 py-3 text-center text-xs text-[#6f4457] tabular-nums whitespace-nowrap">
                      <span>Kaban: {r.menunggu_kaban}</span>
                      <span className="mx-1.5 text-[#cbb3be]" aria-hidden="true">·</span>
                      <span>PPTK: {r.menunggu_pptk}</span>
                      <span className="mx-1.5 text-[#cbb3be]" aria-hidden="true">·</span>
                      <span className="text-emerald-800 font-medium">Setuju: {r.disetujui}</span>
                      <span className="mx-1.5 text-[#cbb3be]" aria-hidden="true">·</span>
                      <span className="text-rose-800 font-medium">Tolak: {r.ditolak}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-[#fdf4f8] text-xs font-bold text-[#361f29]">
                <tr>
                  <td className="px-4 py-3" colSpan={2}>
                    TOTAL KESELURUHAN ({formatNumber(filtered.length)} desa)
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {formatNumber(totals.pengajuan)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {formatRupiah(totals.nilai)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-800">
                    {formatRupiah(totals.disetujuiNilai)}
                  </td>
                  <td className="px-4 py-3" />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
