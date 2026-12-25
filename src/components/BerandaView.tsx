import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  FileCheck2,
  FileSearch,
  MapPin,
  Plus,
  XCircle,
} from 'lucide-react';
import type {
  RiwayatAudit,
  StatistikSummary,
  StatusPengajuan,
  UserRole,
} from '../types.ts';
import {
  formatDateTime,
  formatNumber,
  formatRupiah,
  JENIS_LIST,
} from '../lib/formatters.ts';
import { EmptyState } from './UiPrimitives.tsx';

export function BerandaView({
  stats,
  recentLogs,
  loading,
  effectiveRole,
  onNavigate,
  onOpenCreate,
  onFilterStatus,
}: {
  stats: StatistikSummary | null;
  recentLogs: RiwayatAudit[];
  loading: boolean;
  effectiveRole: UserRole;
  onNavigate: (tab: string) => void;
  onOpenCreate: () => void;
  onFilterStatus: (status: StatusPengajuan) => void;
}) {
  const statusCards: {
    key: StatusPengajuan;
    label: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
    toneClass: string;
  }[] = [
    {
      key: 'MENUNGGU_KABAN',
      label: 'Menunggu Kaban',
      subtitle: 'Perlu persetujuan Kepala Badan',
      icon: Clock,
      toneClass: 'text-amber-800',
    },
    {
      key: 'MENUNGGU_PPTK',
      label: 'Menunggu PPTK',
      subtitle: 'Perlu verifikasi kesiapan SPP SIPD',
      icon: FileSearch,
      toneClass: 'text-sky-800',
    },
    {
      key: 'DISETUJUI',
      label: 'Siap SPP SIPD',
      subtitle: 'Telah disetujui Kaban dan PPTK',
      icon: CheckCircle2,
      toneClass: 'text-emerald-800',
    },
    {
      key: 'DITOLAK',
      label: 'Ditolak',
      subtitle: 'Dikembalikan dengan catatan',
      icon: XCircle,
      toneClass: 'text-rose-800',
    },
  ];

  const totalNilai = stats?.total_nilai ?? 0;

  return (
    <div className="space-y-6">
      {/* Summary Header Band */}
      <div className="surface-card p-6 bg-gradient-to-br from-white via-white to-[#fdf2f6]/65">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#8c5a70]">
              Ringkasan Pencairan Desa Kab. Mamuju
            </p>
            <div className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <p className="text-3xl font-bold tracking-tight text-[#361f29] font-mono tabular-nums">
                {loading ? 'Memuat...' : formatRupiah(totalNilai)}
              </p>
              <span className="text-sm text-[#6f535f] tabular-nums">
                {formatNumber(stats?.total_pengajuan ?? 0)} pengajuan
                <span aria-hidden="true" className="mx-1.5 opacity-50">·</span>
                {formatNumber(stats?.total_desa_mengajukan ?? 0)} dari{' '}
                {formatNumber(stats?.total_desa_master ?? 0)} desa terdaftar
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {(effectiveRole === 'pmd' || effectiveRole === 'admin') && (
              <button
                type="button"
                onClick={onOpenCreate}
                className="btn-primary whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                <span>Pengajuan Baru</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('pengajuan')}
              className="btn-secondary whitespace-nowrap shrink-0"
            >
              <span>Lihat Semua Data</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* 4 Status KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {statusCards.map((card) => {
          const data = stats?.per_status[card.key] ?? { count: 0, nilai: 0 };
          const Icon = card.icon;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => onFilterStatus(card.key)}
              className="surface-card group flex flex-col justify-between p-5 text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-pink-300 cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${card.toneClass}`}>
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{card.label}</span>
                </span>
                <span className="text-xs font-mono tabular-nums text-[#6f535f] group-hover:text-pink-700 transition-colors">
                  {formatNumber(data.count)} berkas
                </span>
              </div>
              <p className="mt-4 text-xl font-bold font-mono tabular-nums text-[#361f29]">
                {loading ? '—' : formatRupiah(data.nilai)}
              </p>
              <p className="mt-1 text-xs text-[#6f535f]">{card.subtitle}</p>
            </button>
          );
        })}
      </div>

      {/* Workflow + Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Jenis & Tahap breakdown */}
        <div className="surface-card lg:col-span-7 p-6">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#f2e5ea]">
            <div>
              <h3 className="font-display text-base font-bold text-[#361f29]">
                Sebaran Nominal per Jenis Pencairan
              </h3>
              <p className="text-xs text-[#6f535f] mt-0.5">
                Akumulasi seluruh pengajuan ADD, DD, SILTAP, BLT, dan BHP.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('rekapitulasi')}
              className="btn-soft py-1.5 px-3 text-xs whitespace-nowrap shrink-0"
            >
              Rekap Desa
            </button>
          </div>

          <div className="mt-5 space-y-4">
            {JENIS_LIST.map((jenis) => {
              const info = stats?.per_jenis[jenis] ?? { count: 0, nilai: 0 };
              const pct = totalNilai > 0 ? Math.min(100, (info.nilai / totalNilai) * 100) : 0;
              return (
                <div key={jenis}>
                  <div className="flex items-center justify-between gap-4 text-sm">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-display font-bold text-[#361f29] w-16 shrink-0">
                        {jenis}
                      </span>
                      <span className="text-xs text-[#6f535f] tabular-nums">
                        {formatNumber(info.count)} pengajuan
                      </span>
                    </div>
                    <div className="text-right font-mono tabular-nums text-sm font-semibold text-[#361f29] whitespace-nowrap">
                      {formatRupiah(info.nilai)}
                    </div>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#f5e7ee]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-pink-500 to-rose-700 transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Tahap strip */}
          <div className="mt-6 pt-5 border-t border-[#f2e5ea] grid grid-cols-2 sm:grid-cols-4 gap-4">
            {(['1', '2', '3', '4'] as const).map((t) => {
              const info = stats?.per_tahap[t] ?? { count: 0, nilai: 0 };
              return (
                <div key={t} className="min-w-0">
                  <p className="text-xs font-medium text-[#6f535f]">Tahap {t}</p>
                  <p className="mt-1 text-sm font-bold font-mono tabular-nums text-[#361f29] truncate">
                    {formatRupiah(info.nilai)}
                  </p>
                  <p className="text-xs text-[#8c6e7b] tabular-nums">
                    {formatNumber(info.count)} berkas
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Alur Verifikasi & Audit Terbaru */}
        <div className="lg:col-span-5 space-y-6">
          <div className="surface-card p-6">
            <h3 className="font-display text-base font-bold text-[#361f29]">
              Alur Persetujuan Pencairan
            </h3>
            <ol className="mt-4 space-y-3.5 text-sm text-[#573a46]">
              <li className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-pink-50 to-rose-100 text-xs font-bold text-pink-800 shadow-[inset_0_0_0_1px_rgba(244,114,182,0.28)]">
                  1
                </span>
                <div>
                  <p className="font-semibold text-[#361f29]">Operator PMD Mengajukan</p>
                  <p className="text-xs text-[#6f535f] mt-0.5 leading-relaxed">
                    Unggah PDF terkompresi (maks. 5 MB) ke Google Drive resmi → status Menunggu Kaban.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-pink-50 to-rose-100 text-xs font-bold text-pink-800 shadow-[inset_0_0_0_1px_rgba(244,114,182,0.28)]">
                  2
                </span>
                <div>
                  <p className="font-semibold text-[#361f29]">Persetujuan Kepala Badan</p>
                  <p className="text-xs text-[#6f535f] mt-0.5 leading-relaxed">
                    Meninjau berkas dan menyetujui (lanjut ke PPTK) atau menolak disertai catatan.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-pink-50 to-rose-100 text-xs font-bold text-pink-800 shadow-[inset_0_0_0_1px_rgba(244,114,182,0.28)]">
                  3
                </span>
                <div>
                  <p className="font-semibold text-[#361f29]">Verifikasi PPTK BPKAD</p>
                  <p className="text-xs text-[#6f535f] mt-0.5 leading-relaxed">
                    Finalisasi berkas hingga status Disetujui (Siap SPP SIPD).
                  </p>
                </div>
              </li>
            </ol>
          </div>

          <div className="surface-card p-6">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#f2e5ea]">
              <h3 className="font-display text-base font-bold text-[#361f29]">
                Aktivitas Terbaru
              </h3>
              {effectiveRole === 'admin' && (
                <button
                  type="button"
                  onClick={() => onNavigate('riwayat')}
                  className="text-xs font-semibold text-pink-700 hover:text-pink-900 hover:underline whitespace-nowrap shrink-0"
                >
                  Semua Log
                </button>
              )}
            </div>
            {recentLogs.length === 0 ? (
              <p className="mt-4 text-sm text-[#6f535f]">
                Belum ada aktivitas pencairan yang tercatat.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-[#f3e6eb]">
                {recentLogs.slice(0, 4).map((log) => (
                  <li key={log.id} className="py-2.5 text-xs">
                    <p className="font-medium text-[#361f29] leading-snug">
                      {log.deskripsi}
                    </p>
                    <p className="mt-1 text-[#6f535f] tabular-nums">
                      {log.pelaku}
                      <span aria-hidden="true" className="mx-1.5 opacity-50">·</span>
                      {log.peran.toUpperCase()}
                      <span aria-hidden="true" className="mx-1.5 opacity-50">·</span>
                      {formatDateTime(log.created_at)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Onboarding hint if empty */}
      {!loading && stats && stats.total_desa_master === 0 && (
        <EmptyState
          icon={MapPin}
          title="Daftar Master Desa Belum Tersedia"
          description={
            effectiveRole === 'admin'
              ? 'Tambahkan daftar nama desa Kabupaten Mamuju secara massal melalui teks atau impor file Excel/CSV di Pengaturan Admin agar operator mudah memilih desa.'
              : 'Admin Utama belum mengimpor daftar referensi master desa Kabupaten Mamuju. Anda tetap dapat mengetik nama desa secara manual saat membuat pengajuan.'
          }
          actionLabel={effectiveRole === 'admin' ? 'Kelola Master Desa' : undefined}
          onAction={effectiveRole === 'admin' ? () => onNavigate('master-desa') : undefined}
        />
      )}

      {!loading && stats && stats.total_desa_master > 0 && stats.total_pengajuan === 0 && (
        <EmptyState
          icon={FileCheck2}
          title="Belum Ada Pengajuan Pencairan"
          description="Mulai ajukan berkas pencairan ADD, DD, SILTAP, BLT, atau BHP beserta tautan dokumen PDF resmi di Google Drive."
          actionLabel={
            effectiveRole === 'pmd' || effectiveRole === 'admin'
              ? 'Buat Pengajuan Pertama'
              : undefined
          }
          onAction={
            effectiveRole === 'pmd' || effectiveRole === 'admin'
              ? onOpenCreate
              : undefined
          }
        />
      )}
    </div>
  );
}
