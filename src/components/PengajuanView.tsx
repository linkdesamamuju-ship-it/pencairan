import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  Plus,
  Printer,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import type {
  DesaPencairan,
  JenisPencairan,
  MasterDesa,
  StatusPengajuan,
  UserRole,
} from '../types.ts';
import {
  formatDateTime,
  formatNumber,
  formatRupiah,
  isValidHttpsUrl,
  JENIS_LIST,
  STATUS_LABELS,
} from '../lib/formatters.ts';
import { exportPengajuanToExcel } from '../lib/excelUtils.ts';
import {
  ConfirmModal,
  EmptyState,
  ModalShell,
  NoticeBanner,
  StatusText,
  TableSkeleton,
} from './UiPrimitives.tsx';

export function PengajuanView({
  items,
  masterDesa,
  loading,
  effectiveRole,
  initialStatusFilter,
  onClearInitialStatus,
  onOpenCreate,
  onDelete,
  onKabanDecision,
  onPptkDecision,
}: {
  items: DesaPencairan[];
  masterDesa: MasterDesa[];
  loading: boolean;
  effectiveRole: UserRole;
  initialStatusFilter: StatusPengajuan | '';
  onClearInitialStatus: () => void;
  onOpenCreate: () => void;
  onDelete: (id: string) => Promise<void>;
  onKabanDecision: (id: string, action: 'APPROVE' | 'REJECT', note: string) => Promise<void>;
  onPptkDecision: (id: string, action: 'APPROVE' | 'REJECT', note: string) => Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [desaFilter, setDesaFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusPengajuan | ''>(initialStatusFilter);
  const [jenisFilter, setJenisFilter] = useState<JenisPencairan | ''>('');

  const [detailItem, setDetailItem] = useState<DesaPencairan | null>(null);
  const [decisionTarget, setDecisionTarget] = useState<{
    item: DesaPencairan;
    stage: 'kaban' | 'pptk';
    action: 'APPROVE' | 'REJECT';
  } | null>(null);
  const [decisionNote, setDecisionNote] = useState('');
  const [decisionLoading, setDecisionLoading] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<DesaPencairan | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const [exporting, setExporting] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; msg: string } | null>(null);

  React.useEffect(() => {
    if (initialStatusFilter) {
      setStatusFilter(initialStatusFilter);
      onClearInitialStatus();
    }
  }, [initialStatusFilter, onClearInitialStatus]);

  const desaOptions = useMemo(() => {
    const set = new Set<string>();
    masterDesa.forEach((m) => set.add(m.nama_desa.toUpperCase()));
    items.forEach((i) => set.add(i.nama_desa.toUpperCase()));
    return Array.from(set).sort();
  }, [masterDesa, items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (desaFilter && it.nama_desa.toUpperCase() !== desaFilter) return false;
      if (statusFilter && it.status !== statusFilter) return false;
      if (jenisFilter && it.jenis_pencairan !== jenisFilter) return false;
      if (q) {
        const hay = [
          it.nama_desa,
          it.kecamatan,
          it.jenis_pencairan,
          it.catatan,
          it.kaban_note,
          it.pptk_note,
          it.created_by_name,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, desaFilter, statusFilter, jenisFilter, search]);

  const totalFilteredNominal = useMemo(
    () => filtered.reduce((acc, r) => acc + r.nilai_pencairan, 0),
    [filtered]
  );

  const handleExportExcel = async () => {
    setExporting(true);
    setFeedback(null);
    try {
      await exportPengajuanToExcel(filtered);
      setFeedback({ tone: 'success', msg: `Berhasil mengekspor ${filtered.length} baris ke berkas Excel (.xlsx).` });
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Gagal mengekspor Excel.',
      });
    } finally {
      setExporting(false);
    }
  };

  const handleConfirmDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!decisionTarget) return;
    if (decisionTarget.action === 'REJECT' && !decisionNote.trim()) {
      setFeedback({ tone: 'error', msg: 'Catatan alasan penolakan wajib diisi.' });
      return;
    }
    setDecisionLoading(true);
    setFeedback(null);
    try {
      if (decisionTarget.stage === 'kaban') {
        await onKabanDecision(decisionTarget.item.id, decisionTarget.action, decisionNote.trim());
      } else {
        await onPptkDecision(decisionTarget.item.id, decisionTarget.action, decisionNote.trim());
      }
      setFeedback({
        tone: 'success',
        msg:
          decisionTarget.action === 'APPROVE'
            ? decisionTarget.stage === 'kaban'
              ? `Pengajuan Desa ${decisionTarget.item.nama_desa} disetujui Kepala Badan dan diteruskan ke PPTK.`
              : `Pengajuan Desa ${decisionTarget.item.nama_desa} diverifikasi PPTK (Siap SPP SIPD).`
            : `Pengajuan Desa ${decisionTarget.item.nama_desa} telah ditolak dengan catatan.`,
      });
      setDecisionTarget(null);
      setDecisionNote('');
      setDetailItem(null);
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Gagal memproses keputusan.',
      });
    } finally {
      setDecisionLoading(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteLoading(true);
    setFeedback(null);
    try {
      await onDelete(deleteTarget.id);
      setFeedback({
        tone: 'success',
        msg: `Pengajuan Desa ${deleteTarget.nama_desa} berhasil dihapus.`,
      });
      setDeleteTarget(null);
      if (detailItem?.id === deleteTarget.id) setDetailItem(null);
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Gagal menghapus pengajuan.',
      });
    } finally {
      setDeleteLoading(false);
    }
  };

  const canDelete = (item: DesaPencairan) => {
    if (effectiveRole === 'admin') return true;
    if (effectiveRole === 'pmd' && item.status === 'MENUNGGU_KABAN') return true;
    return false;
  };

  const canKabanReview = (item: DesaPencairan) =>
    (effectiveRole === 'kaban' || effectiveRole === 'admin') &&
    item.status === 'MENUNGGU_KABAN';

  const canPptkReview = (item: DesaPencairan) =>
    (effectiveRole === 'pptk' || effectiveRole === 'admin') &&
    item.status === 'MENUNGGU_PPTK';

  return (
    <div className="space-y-5">
      {/* Print letterhead */}
      <div className="print-only mb-4 border-b-2 border-[#4a2c2c] pb-3">
        <h1 className="text-lg font-bold text-[#4a2c2c]">
          PEMERINTAH KABUPATEN MAMUJU — BPKAD
        </h1>
        <p className="text-sm text-[#4a2c2c]">
          Daftar Pengajuan Pencairan Desa Kab. Mamuju
        </p>
        <p className="text-xs text-[#785454] mt-1">
          Dicetak: {formatDateTime(new Date().toISOString())} · Total: {filtered.length} berkas · {formatRupiah(totalFilteredNominal)}
        </p>
      </div>

      {feedback && (
        <div className="no-print">
          <NoticeBanner
            tone={feedback.tone}
            message={feedback.msg}
            onDismiss={() => setFeedback(null)}
          />
        </div>
      )}

      {/* Toolbar & Filters */}
      <div className="no-print surface-card p-4 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-[#361f29]">
              Data Pengajuan Pencairan Desa
            </h2>
            <p className="text-xs text-[#6f535f] tabular-nums mt-0.5">
              Menampilkan {formatNumber(filtered.length)} dari {formatNumber(items.length)} pengajuan
              <span aria-hidden="true" className="mx-1.5 opacity-50">·</span>
              Total nominal: <strong className="text-[#361f29]">{formatRupiah(totalFilteredNominal)}</strong>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={exporting || filtered.length === 0}
              className="btn-secondary py-2 px-3 text-xs whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{exporting ? 'Menyiapkan...' : 'Ekspor Excel'}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              disabled={filtered.length === 0}
              className="btn-secondary py-2 px-3 text-xs whitespace-nowrap shrink-0"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Cetak</span>
            </button>
            {(effectiveRole === 'pmd' || effectiveRole === 'admin') && (
              <button
                type="button"
                onClick={onOpenCreate}
                className="btn-primary py-2 px-3.5 text-xs whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Pengajuan Baru</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9b7c89]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari desa, catatan, atau pengaju..."
              className="block w-full rounded-xl border border-[#e5d2da] bg-[#fffcfd] py-2 pl-9 pr-3 text-xs text-[#361f29] placeholder:text-[#a68c97] transition-colors focus:border-pink-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-pink-500/15"
            />
          </div>

          <select
            value={desaFilter}
            onChange={(e) => setDesaFilter(e.target.value)}
            aria-label="Filter desa"
            className="block w-full rounded-xl border border-[#e5d2da] bg-[#fffcfd] px-3 py-2 text-xs text-[#361f29] transition-colors focus:border-pink-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-pink-500/15"
          >
            <option value="">Semua Desa</option>
            {desaOptions.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusPengajuan | '')}
            aria-label="Filter status"
            className="block w-full rounded-xl border border-[#e5d2da] bg-[#fffcfd] px-3 py-2 text-xs text-[#361f29] transition-colors focus:border-pink-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-pink-500/15"
          >
            <option value="">Semua Status</option>
            {(Object.keys(STATUS_LABELS) as StatusPengajuan[]).map((st) => (
              <option key={st} value={st}>
                {STATUS_LABELS[st]}
              </option>
            ))}
          </select>

          <select
            value={jenisFilter}
            onChange={(e) => setJenisFilter(e.target.value as JenisPencairan | '')}
            aria-label="Filter jenis pencairan"
            className="block w-full rounded-xl border border-[#e5d2da] bg-[#fffcfd] px-3 py-2 text-xs text-[#361f29] transition-colors focus:border-pink-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-pink-500/15"
          >
            <option value="">Semua Jenis</option>
            {JENIS_LIST.map((j) => (
              <option key={j} value={j}>
                {j}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Data Table */}
      <div className="surface-card overflow-hidden">
        {loading ? (
          <TableSkeleton rows={6} cols={6} />
        ) : filtered.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={FileSpreadsheet}
              title={items.length === 0 ? 'Belum Ada Data Pengajuan' : 'Tidak Ada Hasil yang Sesuai Filter'}
              description={
                items.length === 0
                  ? 'Ajukan pencairan dana desa beserta dokumen PDF pendukung untuk memulai alur verifikasi.'
                  : 'Ubah kata kunci pencarian atau setel ulang filter desa, status, maupun jenis pencairan.'
              }
              actionLabel={
                items.length === 0 && (effectiveRole === 'pmd' || effectiveRole === 'admin')
                  ? 'Buat Pengajuan Baru'
                  : undefined
              }
              onAction={
                items.length === 0 && (effectiveRole === 'pmd' || effectiveRole === 'admin')
                  ? onOpenCreate
                  : undefined
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="print-table min-w-full divide-y divide-[#eedee4] text-left text-sm">
              <thead className="bg-[#fdf4f8] text-xs font-semibold text-[#6f4457]">
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap">Desa / Kecamatan</th>
                  <th className="px-4 py-3 whitespace-nowrap">Jenis &amp; Tahap</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Nilai Pencairan</th>
                  <th className="px-4 py-3 whitespace-nowrap">Status</th>
                  <th className="px-4 py-3 whitespace-nowrap">Diajukan</th>
                  <th className="no-print px-4 py-3 text-right whitespace-nowrap">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f3e6eb]">
                {filtered.map((item) => (
                  <tr
                    key={item.id}
                    className="transition-colors hover:bg-[#fdf8fa]"
                  >
                    <td className="px-4 py-3 align-top">
                      <p className="font-semibold text-[#361f29]">{item.nama_desa}</p>
                      <p className="text-xs text-[#6f535f]">
                        {item.kecamatan ? `Kec. ${item.kecamatan}` : 'Kab. Mamuju'}
                      </p>
                    </td>
                    <td className="px-4 py-3 align-top whitespace-nowrap">
                      <span className="font-semibold text-[#361f29]">{item.jenis_pencairan}</span>
                      <span className="mx-1.5 text-[#cbb3be]" aria-hidden="true">·</span>
                      <span className="text-xs text-[#6f535f]">Tahap {item.tahap_pencairan}</span>
                    </td>
                    <td className="px-4 py-3 align-top text-right font-mono tabular-nums font-semibold text-[#361f29] whitespace-nowrap">
                      {formatRupiah(item.nilai_pencairan)}
                    </td>
                    <td className="px-4 py-3 align-top">
                      <StatusText status={item.status} />
                      {(item.status === 'DITOLAK' && (item.pptk_note || item.kaban_note)) && (
                        <p className="mt-1 max-w-[200px] truncate text-xs text-rose-800">
                          {item.pptk_note || item.kaban_note}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 align-top text-xs text-[#6f535f] whitespace-nowrap tabular-nums">
                      <p>{formatDateTime(item.created_at)}</p>
                      <p className="mt-0.5 text-[#9b7c89]">{item.created_by_name}</p>
                    </td>
                    <td className="no-print px-4 py-3 align-top text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {isValidHttpsUrl(item.dokumen_pdf) ? (
                          <a
                            href={item.dokumen_pdf}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn-secondary py-1 px-2.5 text-xs"
                            title="Buka dokumen PDF"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            <span>PDF</span>
                          </a>
                        ) : (
                          <span
                            className="inline-flex items-center gap-1 rounded-[10px] border border-[#e5d2da] bg-[#faf4f7] py-1 px-2.5 text-xs text-[#9b7c89]"
                            title="Tautan dokumen tidak valid"
                          >
                            PDF Tidak Valid
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => setDetailItem(item)}
                          className="btn-secondary py-1 px-2.5 text-xs"
                          title="Lihat detail"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>Detail</span>
                        </button>
                        {canKabanReview(item) && (
                          <button
                            type="button"
                            onClick={() => {
                              setDecisionNote('');
                              setDecisionTarget({ item, stage: 'kaban', action: 'APPROVE' });
                            }}
                            className="inline-flex items-center gap-1 rounded-[10px] bg-gradient-to-br from-amber-600 to-amber-700 px-2.5 py-1 text-xs font-semibold text-white shadow-sm transition-all hover:brightness-105 cursor-pointer"
                          >
                            <span>Tinjau Kaban</span>
                          </button>
                        )}
                        {canPptkReview(item) && (
                          <button
                            type="button"
                            onClick={() => {
                              setDecisionNote('');
                              setDecisionTarget({ item, stage: 'pptk', action: 'APPROVE' });
                            }}
                            className="inline-flex items-center gap-1 rounded-[10px] bg-gradient-to-br from-sky-600 to-sky-700 px-2.5 py-1 text-xs font-semibold text-white shadow-sm transition-all hover:brightness-105 cursor-pointer"
                          >
                            <span>Verifikasi PPTK</span>
                          </button>
                        )}
                        {canDelete(item) && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            className="btn-danger-outline p-1.5"
                            title="Hapus pengajuan"
                            aria-label={`Hapus pengajuan Desa ${item.nama_desa}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Detail Modal */}
      <ModalShell
        open={Boolean(detailItem)}
        onClose={() => setDetailItem(null)}
        title={detailItem ? `Detail Pengajuan — Desa ${detailItem.nama_desa}` : 'Detail'}
        subtitle={detailItem ? `ID: ${detailItem.id}` : undefined}
      >
        {detailItem && (
          <div className="space-y-5 text-sm">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 rounded-lg border border-[#f0e2e2] bg-[#fffafa] p-4">
              <div>
                <p className="text-xs text-[#785454]">Desa / Kecamatan</p>
                <p className="font-semibold text-[#4a2c2c] mt-0.5">
                  {detailItem.nama_desa}
                  {detailItem.kecamatan ? ` · Kec. ${detailItem.kecamatan}` : ''}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#785454]">Status Terkini</p>
                <div className="mt-1">
                  <StatusText status={detailItem.status} full />
                </div>
              </div>
              <div>
                <p className="text-xs text-[#785454]">Jenis &amp; Tahap Pencairan</p>
                <p className="font-medium text-[#4a2c2c] mt-0.5">
                  {detailItem.jenis_pencairan} · Tahap {detailItem.tahap_pencairan}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#785454]">Nilai Pencairan</p>
                <p className="font-bold font-mono tabular-nums text-[#4a2c2c] mt-0.5">
                  {formatRupiah(detailItem.nilai_pencairan)}
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs text-[#785454]">Catatan Pengajuan PMD</p>
                <p className="mt-0.5 text-[#4a2c2c] whitespace-pre-wrap">
                  {detailItem.catatan || 'Tidak ada catatan.'}
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs text-[#785454]">Dokumen Pendukung PDF</p>
                {isValidHttpsUrl(detailItem.dokumen_pdf) ? (
                  <a
                    href={detailItem.dokumen_pdf}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 inline-flex items-center gap-1.5 text-pink-800 font-medium hover:underline break-all"
                  >
                    <ExternalLink className="h-4 w-4 shrink-0" />
                    <span>{detailItem.dokumen_pdf}</span>
                  </a>
                ) : (
                  <span className="mt-1 inline-block text-xs text-rose-700 break-all">
                    Tautan dokumen tidak valid ({detailItem.dokumen_pdf})
                  </span>
                )}
              </div>
            </div>

            {/* Stage trail */}
            <div className="space-y-3 border-t border-[#f0e2e2] pt-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="font-semibold text-[#4a2c2c]">1. Pengajuan Operator PMD</p>
                  <p className="text-xs text-[#785454]">
                    {detailItem.created_by_name} · {formatDateTime(detailItem.created_at)}
                  </p>
                </div>
              </div>

              <div className="flex items-start justify-between gap-4 border-t border-[#f5eaea] pt-3">
                <div>
                  <p className="font-semibold text-[#4a2c2c]">2. Keputusan Kepala Badan BPKAD</p>
                  {detailItem.kaban_approved_at ? (
                    <>
                      <p className="text-xs text-[#785454]">
                        {detailItem.kaban_approved_by} · {formatDateTime(detailItem.kaban_approved_at)}
                      </p>
                      {detailItem.kaban_note && (
                        <p className="mt-1 text-xs text-[#4a2c2c]">Catatan: {detailItem.kaban_note}</p>
                      )}
                    </>
                  ) : (
                    <p className="text-xs text-[#9a7676]">Belum ditinjau.</p>
                  )}
                </div>
              </div>

              <div className="flex items-start justify-between gap-4 border-t border-[#f5eaea] pt-3">
                <div>
                  <p className="font-semibold text-[#4a2c2c]">3. Verifikasi PPTK BPKAD</p>
                  {detailItem.pptk_verified_at ? (
                    <>
                      <p className="text-xs text-[#785454]">
                        {detailItem.pptk_verified_by} · {formatDateTime(detailItem.pptk_verified_at)}
                      </p>
                      {detailItem.pptk_note && (
                        <p className="mt-1 text-xs text-[#4a2c2c]">Catatan: {detailItem.pptk_note}</p>
                      )}
                    </>
                  ) : (
                    <p className="text-xs text-[#9a7676]">Belum diverifikasi.</p>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#f0e2e2] pt-4">
              {canKabanReview(detailItem) && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setDecisionNote('');
                      setDecisionTarget({ item: detailItem, stage: 'kaban', action: 'REJECT' });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-4 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-50"
                  >
                    <XCircle className="h-4 w-4" />
                    <span>Tolak (Kaban)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDecisionNote('');
                      setDecisionTarget({ item: detailItem, stage: 'kaban', action: 'APPROVE' });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Setujui ke PPTK</span>
                  </button>
                </>
              )}
              {canPptkReview(detailItem) && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setDecisionNote('');
                      setDecisionTarget({ item: detailItem, stage: 'pptk', action: 'REJECT' });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-4 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-50"
                  >
                    <XCircle className="h-4 w-4" />
                    <span>Tolak (PPTK)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDecisionNote('');
                      setDecisionTarget({ item: detailItem, stage: 'pptk', action: 'APPROVE' });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Verifikasi Siap SPP SIPD</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="btn-secondary text-xs"
              >
                Tutup
              </button>
            </div>
          </div>
        )}
      </ModalShell>

      {/* Kaban / PPTK Decision Modal */}
      <ModalShell
        open={Boolean(decisionTarget)}
        onClose={() => {
          setDecisionTarget(null);
          setDecisionNote('');
        }}
        title={
          decisionTarget?.stage === 'kaban'
            ? 'Persetujuan Kepala Badan BPKAD'
            : 'Verifikasi PPTK BPKAD'
        }
        subtitle={
          decisionTarget
            ? `Desa ${decisionTarget.item.nama_desa} · ${decisionTarget.item.jenis_pencairan} Tahap ${decisionTarget.item.tahap_pencairan} · ${formatRupiah(decisionTarget.item.nilai_pencairan)}`
            : undefined
        }
        maxWidthClass="max-w-lg"
      >
        {decisionTarget && (
          <form onSubmit={handleConfirmDecision} className="space-y-4">
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#f9ecec] p-1">
              <button
                type="button"
                onClick={() =>
                  setDecisionTarget((prev) => (prev ? { ...prev, action: 'APPROVE' } : null))
                }
                className={`rounded-md py-2 text-xs font-semibold transition-colors ${
                  decisionTarget.action === 'APPROVE'
                    ? 'bg-emerald-700 text-white'
                    : 'text-[#6b4444] hover:text-[#4a2c2c]'
                }`}
              >
                {decisionTarget.stage === 'kaban' ? 'Setujui ke PPTK' : 'Setujui (Siap SPP SIPD)'}
              </button>
              <button
                type="button"
                onClick={() =>
                  setDecisionTarget((prev) => (prev ? { ...prev, action: 'REJECT' } : null))
                }
                className={`rounded-md py-2 text-xs font-semibold transition-colors ${
                  decisionTarget.action === 'REJECT'
                    ? 'bg-rose-700 text-white'
                    : 'text-[#6b4444] hover:text-[#4a2c2c]'
                }`}
              >
                Tolak Pengajuan
              </button>
            </div>

            <div>
              <label htmlFor="decision-note" className="block text-sm font-medium text-[#4a2c2c]">
                Catatan {decisionTarget.action === 'REJECT' ? <span className="text-rose-700">* (Wajib)</span> : '(Opsional)'}
              </label>
              <textarea
                id="decision-note"
                rows={4}
                required={decisionTarget.action === 'REJECT'}
                value={decisionNote}
                onChange={(e) => setDecisionNote(e.target.value)}
                placeholder={
                  decisionTarget.action === 'REJECT'
                    ? 'Tuliskan alasan penolakan atau perbaikan dokumen yang diperlukan...'
                    : 'Tambahkan catatan persetujuan atau instruksi verifikasi...'
                }
                className="mt-1.5 block w-full rounded-xl border border-[#e5d2da] bg-[#fffcfd] px-3 py-2 text-sm text-[#361f29] placeholder:text-[#a68c97] focus:border-pink-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-pink-500/15"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDecisionTarget(null)}
                disabled={decisionLoading}
                className="btn-secondary"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={decisionLoading}
                className={`rounded-[10px] px-4 py-2 text-[13px] font-semibold text-white shadow-sm transition-all disabled:opacity-60 cursor-pointer ${
                  decisionTarget.action === 'APPROVE'
                    ? 'bg-gradient-to-br from-emerald-600 to-emerald-700 hover:brightness-105'
                    : 'bg-gradient-to-br from-rose-600 to-rose-800 hover:brightness-105'
                }`}
              >
                {decisionLoading
                  ? 'Menyimpan...'
                  : decisionTarget.action === 'APPROVE'
                  ? 'Konfirmasi Persetujuan'
                  : 'Konfirmasi Penolakan'}
              </button>
            </div>
          </form>
        )}
      </ModalShell>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Hapus Pengajuan Pencairan?"
        description={
          deleteTarget
            ? `Pengajuan ${deleteTarget.jenis_pencairan} Tahap ${deleteTarget.tahap_pencairan} untuk Desa ${deleteTarget.nama_desa} sebesar ${formatRupiah(deleteTarget.nilai_pencairan)} akan dihapus permanen dan dicatat dalam riwayat audit.`
            : ''
        }
        confirmLabel="Ya, Hapus"
        destructive
        loading={deleteLoading}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
