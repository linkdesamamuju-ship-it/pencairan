import React, { useCallback, useEffect, useState } from 'react';
import {
  ClipboardList,
  Download,
  FileSpreadsheet,
  FileText,
  RefreshCw,
  UserCircle2,
} from 'lucide-react';
import type { AuthUser, EkinerjaResponse } from '../types.ts';
import { apiFetch } from '../lib/api.ts';
import { formatDateTime, formatNumber, formatRupiah, ROLE_LABELS } from '../lib/formatters.ts';
import {
  BULAN_OPTIONS,
  exportEkinerjaToExcel,
  exportEkinerjaToPdf,
  getBulanLabel,
} from '../lib/ekinerjaExport.ts';
import { EmptyState, NoticeBanner, TableSkeleton } from './UiPrimitives.tsx';

export function EkinerjaView({
  user,
  simulatedRoleActive,
  onOpenProfile,
}: {
  user: AuthUser;
  simulatedRoleActive?: boolean;
  onOpenProfile: () => void;
}) {
  const now = new Date();
  const [bulan, setBulan] = useState<number>(now.getMonth() + 1);
  const [tahun, setTahun] = useState<number>(now.getFullYear());
  const [data, setData] = useState<EkinerjaResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; msg: string } | null>(null);

  const loadData = useCallback(async (targetBulan: number, targetTahun: number) => {
    setLoading(true);
    setFeedback(null);
    try {
      const res = await apiFetch<EkinerjaResponse>(
        `/api/ekinerja?bulan=${targetBulan}&tahun=${targetTahun}`
      );
      setData(res);
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Gagal memuat rekap aktivitas e-Kinerja.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData(bulan, tahun);
  }, [bulan, tahun, loadData]);

  const handleExportExcel = async () => {
    if (!data) return;
    setExportingExcel(true);
    setFeedback(null);
    try {
      await exportEkinerjaToExcel(data, user);
      setFeedback({ tone: 'success', msg: 'Berhasil mengunduh rekap e-Kinerja format Excel (.xlsx).' });
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Gagal mengekspor Excel e-Kinerja.',
      });
    } finally {
      setExportingExcel(false);
    }
  };

  const handleExportPdf = async () => {
    if (!data) return;
    setExportingPdf(true);
    setFeedback(null);
    try {
      await exportEkinerjaToPdf(data, user);
      setFeedback({ tone: 'success', msg: 'Berhasil mengunduh rekap e-Kinerja format PDF (.pdf).' });
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Gagal mengekspor PDF e-Kinerja.',
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const yearOptions = Array.from(
    new Set([...(data?.available_years || []), now.getFullYear(), tahun])
  ).sort((a, b) => b - a);

  const periodeLabel =
    bulan === 0 ? `Tahun ${tahun}` : `${getBulanLabel(bulan)} ${tahun}`;

  const categoryColor = (cat: string) => {
    switch (cat) {
      case 'PENGAJUAN':
        return 'text-pink-900';
      case 'PERSETUJUAN':
        return 'text-amber-800';
      case 'VERIFIKASI':
        return 'text-emerald-800';
      case 'PENOLAKAN':
        return 'text-rose-800';
      case 'HAPUS':
        return 'text-rose-700';
      default:
        return 'text-[#6b4747]';
    }
  };

  return (
    <div className="space-y-5">
      {simulatedRoleActive && (
        <NoticeBanner
          tone="info"
          message="Mode simulasi peran aktif: rekap e-Kinerja tetap menampilkan aktivitas milik akun asli Anda yang sedang masuk."
        />
      )}

      {feedback && (
        <NoticeBanner
          tone={feedback.tone}
          message={feedback.msg}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {/* Employee identity banner */}
      <div className="surface-card p-5 bg-gradient-to-br from-white via-white to-[#fdf2f6]/60 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8c5a70]">
            Identitas Pegawai pada Laporan e-Kinerja
          </p>
          <h2 className="font-display text-base font-bold text-[#361f29]">
            {user.displayName}
          </h2>
          <p className="text-xs text-[#6f535f] flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span>{user.jabatan || ROLE_LABELS[user.role]}</span>
            <span aria-hidden="true" className="opacity-50">·</span>
            <span className="font-mono tabular-nums">{user.nip ? `NIP: ${user.nip}` : 'NIP belum diisi'}</span>
            {user.instansi && (
              <>
                <span aria-hidden="true" className="opacity-50">·</span>
                <span>{user.instansi}</span>
              </>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenProfile}
          className="btn-soft py-2 px-3.5 text-xs whitespace-nowrap shrink-0"
        >
          <UserCircle2 className="h-4 w-4" />
          <span>{user.nip ? 'Ubah Profil' : 'Lengkapi NIP & Jabatan'}</span>
        </button>
      </div>

      {/* Filter & export toolbar */}
      <div className="surface-card p-4 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="ekinerja-bulan" className="block text-xs font-semibold text-[#6f4457]">
              Bulan
            </label>
            <select
              id="ekinerja-bulan"
              value={bulan}
              onChange={(e) => setBulan(Number(e.target.value))}
              className="mt-1 rounded-xl border border-[#e5d2da] bg-[#fffcfd] px-3 py-2 text-xs font-medium text-[#361f29] focus:border-pink-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-pink-500/15"
            >
              {BULAN_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="ekinerja-tahun" className="block text-xs font-semibold text-[#6f4457]">
              Tahun
            </label>
            <select
              id="ekinerja-tahun"
              value={tahun}
              onChange={(e) => setTahun(Number(e.target.value))}
              className="mt-1 rounded-xl border border-[#e5d2da] bg-[#fffcfd] px-3 py-2 text-xs font-medium font-mono tabular-nums text-[#361f29] focus:border-pink-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-pink-500/15"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => void loadData(bulan, tahun)}
            disabled={loading}
            className="btn-secondary py-2 px-3 text-xs whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Muat Ulang</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={loading || exportingExcel || !data}
            className="btn-emerald py-2 px-3.5 text-xs whitespace-nowrap"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>{exportingExcel ? 'Menyiapkan...' : 'Unduh Excel (.xlsx)'}</span>
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={loading || exportingPdf || !data}
            className="btn-primary py-2 px-3.5 text-xs whitespace-nowrap"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>{exportingPdf ? 'Menyiapkan...' : 'Unduh PDF (.pdf)'}</span>
          </button>
        </div>
      </div>

      {/* Summary KPI cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="surface-card p-4">
          <p className="text-xs font-medium text-[#6f535f]">Total Aktivitas</p>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#361f29]">
            {loading ? '—' : formatNumber(data?.summary.total_aktivitas ?? 0)}
          </p>
          <p className="mt-0.5 text-xs text-[#8c6e7b]">Periode {periodeLabel}</p>
        </div>
        <div className="surface-card p-4">
          <p className="text-xs font-medium text-[#6f535f]">Pengajuan Dibuat</p>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-pink-800">
            {loading ? '—' : formatNumber(data?.summary.pengajuan_dibuat ?? 0)}
          </p>
          <p className="mt-0.5 text-xs text-[#8c6e7b]">Berkas diajukan</p>
        </div>
        <div className="surface-card p-4">
          <p className="text-xs font-medium text-[#6f535f]">Setuju / Verifikasi</p>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-emerald-800">
            {loading ? '—' : formatNumber(data?.summary.disetujui_verifikasi ?? 0)}
          </p>
          <p className="mt-0.5 text-xs text-[#8c6e7b] tabular-nums">
            {formatNumber(data?.summary.penolakan ?? 0)} penolakan tercatat
          </p>
        </div>
        <div className="surface-card p-4">
          <p className="text-xs font-medium text-[#6f535f]">Total Nominal Diproses</p>
          <p className="mt-2 text-lg font-bold font-mono tabular-nums text-[#361f29]">
            {loading ? '—' : formatRupiah(data?.summary.total_nominal ?? 0)}
          </p>
          <p className="mt-0.5 text-xs text-[#8c6e7b]">Akumulasi nominal terkait</p>
        </div>
      </div>

      {/* Activity Table */}
      <div className="surface-card overflow-hidden">
        <div className="border-b border-[#f2e5ea] px-4 py-3 flex items-center justify-between gap-2">
          <p className="font-display text-sm font-bold text-[#361f29]">
            Rincian Aktivitas — {periodeLabel}
          </p>
          {data && data.items.length > 0 && (
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={exportingPdf}
              className="btn-soft py-1 px-2.5 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Cetak PDF</span>
            </button>
          )}
        </div>

        {loading ? (
          <TableSkeleton rows={5} cols={5} />
        ) : !data || data.items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={ClipboardList}
              title={`Belum Ada Aktivitas pada ${periodeLabel}`}
              description="Aktivitas Anda (pengajuan, persetujuan Kepala Badan, verifikasi PPTK, penolakan, atau pembaruan data) akan terekam otomatis di sini."
              actionLabel={bulan !== 0 ? 'Tampilkan Semua Bulan' : undefined}
              onAction={bulan !== 0 ? () => setBulan(0) : undefined}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#eedee4] text-left text-sm">
              <thead className="bg-[#fdf4f8] text-xs font-semibold text-[#6f4457]">
                <tr>
                  <th className="px-4 py-3 w-12 text-center">No</th>
                  <th className="px-4 py-3 whitespace-nowrap">Tanggal &amp; Waktu</th>
                  <th className="px-4 py-3 whitespace-nowrap">Jenis Aktivitas</th>
                  <th className="px-4 py-3 whitespace-nowrap">Desa / Rincian</th>
                  <th className="px-4 py-3">Uraian Kegiatan</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Nominal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f3e6eb]">
                {data.items.map((item, idx) => (
                  <tr key={item.id} className="transition-colors hover:bg-[#fdf8fa]">
                    <td className="px-4 py-3 text-center text-xs font-mono tabular-nums text-[#6f535f] align-top">
                      {idx + 1}
                    </td>
                    <td className="px-4 py-3 text-xs font-mono tabular-nums text-[#6f535f] whitespace-nowrap align-top">
                      {formatDateTime(item.created_at)}
                    </td>
                    <td className={`px-4 py-3 text-xs font-semibold whitespace-nowrap align-top ${categoryColor(item.kategori)}`}>
                      {item.label_aksi}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#361f29] align-top whitespace-nowrap">
                      <p className="font-semibold">{item.nama_desa || '-'}</p>
                      {item.detail_singkat && (
                        <p className="text-[#6f535f]">{item.detail_singkat}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#361f29] leading-relaxed align-top">
                      {item.deskripsi}
                    </td>
                    <td className="px-4 py-3 text-right text-xs font-mono tabular-nums text-[#361f29] whitespace-nowrap align-top">
                      {item.nilai_pencairan > 0 ? formatRupiah(item.nilai_pencairan) : '-'}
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
