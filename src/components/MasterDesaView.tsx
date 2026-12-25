import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  MasterDesa,
  MasterDesaMismatchItem,
  MasterDesaMissingItem,
  MasterDesaSyncPreview,
  UserRole,
} from '../types.ts';
import { apiFetch } from '../lib/api.ts';
import { formatDateTime, formatNumber } from '../lib/formatters.ts';
import { normalizeVillageRows } from '../lib/excelUtils.ts';
import {
  ConfirmModal,
  EmptyState,
  ModalShell,
  NoticeBanner,
  TableSkeleton,
} from './UiPrimitives.tsx';

export function MasterDesaView({
  items,
  loading,
  effectiveRole,
  onBulkAdd,
  onUpdateKecamatan,
  onUpdateDesa,
  onDelete,
  onNavigateSettings,
}: {
  items: MasterDesa[];
  loading: boolean;
  effectiveRole: UserRole;
  onBulkAdd: (rows: { nama_desa: string; kecamatan: string }[]) => Promise<{
    inserted: number;
    updated: number;
    skippedDuplicate: number;
  }>;
  onUpdateKecamatan: (id: string, kecamatan: string) => Promise<void>;
  onUpdateDesa: (id: string, payload: { nama_desa: string; kecamatan: string }) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onNavigateSettings: () => void;
}) {
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<'nama_desa' | 'kecamatan' | 'updated_at'>('nama_desa');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [bulkLoading, setBulkLoading] = useState(false);
  const [editTarget, setEditTarget] = useState<MasterDesa | null>(null);
  const [editNamaDesa, setEditNamaDesa] = useState('');
  const [editKecamatan, setEditKecamatan] = useState('');
  const [editLoading, setEditLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<MasterDesa | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error' | 'info'; msg: string } | null>(null);

  // Sync / matching state from PMD submissions
  const [syncPreview, setSyncPreview] = useState<MasterDesaSyncPreview>({
    missing_in_master: [],
    mismatched: [],
  });
  const [syncLoading, setSyncLoading] = useState(false);
  const [syncActionKey, setSyncActionKey] = useState<string | null>(null);
  const [confirmBulkUpdateOpen, setConfirmBulkUpdateOpen] = useState(false);

  const isAdmin = effectiveRole === 'admin';

  const loadSyncPreview = useCallback(
    async (showCleanNotice = false) => {
      if (!isAdmin) return;
      setSyncLoading(true);
      try {
        const res = await apiFetch<MasterDesaSyncPreview>('/api/master-desa/sync-preview');
        setSyncPreview(res);
        if (
          showCleanNotice &&
          res.missing_in_master.length === 0 &&
          res.mismatched.length === 0
        ) {
          setFeedback({
            tone: 'success',
            msg: 'Seluruh desa dan kecamatan dari pengajuan PMD sudah cocok dengan Master Desa.',
          });
        }
      } catch (err) {
        if (showCleanNotice) {
          setFeedback({
            tone: 'error',
            msg: err instanceof Error ? err.message : 'Gagal mencocokkan data pengajuan PMD.',
          });
        }
      } finally {
        setSyncLoading(false);
      }
    },
    [isAdmin]
  );

  useEffect(() => {
    void loadSyncPreview(false);
  }, [items, loadSyncPreview]);

  const handleToggleSort = (key: 'nama_desa' | 'kecamatan' | 'updated_at') => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'updated_at' ? 'desc' : 'asc');
    }
  };

  const renderSortIcon = (key: 'nama_desa' | 'kecamatan' | 'updated_at') => {
    if (sortKey !== key) {
      return <ArrowUpDown className="h-3.5 w-3.5 text-[#a68585] shrink-0" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3.5 w-3.5 text-pink-800 shrink-0" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-pink-800 shrink-0" />
    );
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = !q
      ? [...items]
      : items.filter(
          (m) =>
            m.nama_desa.toLowerCase().includes(q) ||
            m.kecamatan.toLowerCase().includes(q)
        );
    base.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'nama_desa') {
        cmp = a.nama_desa.localeCompare(b.nama_desa, 'id');
      } else if (sortKey === 'kecamatan') {
        cmp = (a.kecamatan || '').localeCompare(b.kecamatan || '', 'id');
        if (cmp === 0) cmp = a.nama_desa.localeCompare(b.nama_desa, 'id');
      } else {
        cmp = (a.updated_at || '').localeCompare(b.updated_at || '');
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return base;
  }, [items, search, sortKey, sortDir]);

  const kecamatanCount = useMemo(() => {
    const set = new Set<string>();
    items.forEach((m) => {
      if (m.kecamatan) set.add(m.kecamatan.toUpperCase());
    });
    return set.size;
  }, [items]);

  const handleBulkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = bulkText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const rawPairs = lines.map((line) => {
      const parts = line.split(/[;\t,]/);
      return {
        nama: parts[0] || '',
        kec: parts.slice(1).join(' ').trim(),
      };
    });

    const existingSet = new Set(items.map((i) => i.nama_desa.toUpperCase()));
    const parsed = normalizeVillageRows(rawPairs, existingSet);
    if (parsed.uniqueValid.length === 0) {
      setFeedback({ tone: 'error', msg: 'Tidak ada nama desa valid yang dapat diproses.' });
      return;
    }

    setBulkLoading(true);
    setFeedback(null);
    try {
      const res = await onBulkAdd(parsed.uniqueValid);
      setFeedback({
        tone: 'success',
        msg: `Master desa diperbarui: ${res.inserted} ditambahkan, ${res.updated} diperbarui kecamatan, ${res.skippedDuplicate} duplikat dilewati.`,
      });
      setBulkText('');
      setBulkOpen(false);
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Gagal menambah master desa.',
      });
    } finally {
      setBulkLoading(false);
    }
  };

  const handleAddSingleMissing = async (row: MasterDesaMissingItem) => {
    setSyncActionKey(`add:${row.nama_desa}`);
    setFeedback(null);
    try {
      await onBulkAdd([{ nama_desa: row.nama_desa, kecamatan: row.kecamatan }]);
      setFeedback({
        tone: 'success',
        msg: `Desa ${row.nama_desa}${row.kecamatan ? ` (Kec. ${row.kecamatan})` : ''} berhasil ditambahkan ke Master Desa.`,
      });
      await loadSyncPreview(false);
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Gagal menambahkan desa ke Master Desa.',
      });
    } finally {
      setSyncActionKey(null);
    }
  };

  const handleAddAllMissing = async () => {
    if (syncPreview.missing_in_master.length === 0) return;
    setSyncActionKey('add:all');
    setFeedback(null);
    try {
      const res = await onBulkAdd(
        syncPreview.missing_in_master.map((m) => ({
          nama_desa: m.nama_desa,
          kecamatan: m.kecamatan,
        }))
      );
      setFeedback({
        tone: 'success',
        msg: `${res.inserted} desa baru dari pengajuan PMD telah ditambahkan ke Master Desa.`,
      });
      await loadSyncPreview(false);
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Gagal menambahkan desa dari pengajuan.',
      });
    } finally {
      setSyncActionKey(null);
    }
  };

  const handleUpdateSingleMismatch = async (row: MasterDesaMismatchItem) => {
    setSyncActionKey(`upd:${row.master_id}`);
    setFeedback(null);
    try {
      await onUpdateKecamatan(row.master_id, row.pengajuan_kecamatan);
      setFeedback({
        tone: 'success',
        msg: `Kecamatan Desa ${row.nama_desa} diperbarui menjadi ${row.pengajuan_kecamatan}.`,
      });
      await loadSyncPreview(false);
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Gagal memperbarui kecamatan desa.',
      });
    } finally {
      setSyncActionKey(null);
    }
  };

  const handleUpdateAllMismatched = async () => {
    if (syncPreview.mismatched.length === 0) return;
    setSyncActionKey('upd:all');
    setConfirmBulkUpdateOpen(false);
    setFeedback(null);
    try {
      const res = await onBulkAdd(
        syncPreview.mismatched.map((m) => ({
          nama_desa: m.nama_desa,
          kecamatan: m.pengajuan_kecamatan,
        }))
      );
      setFeedback({
        tone: 'success',
        msg: `${res.updated} data kecamatan pada Master Desa telah diperbarui sesuai pengajuan PMD.`,
      });
      await loadSyncPreview(false);
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Gagal memperbarui data kecamatan.',
      });
    } finally {
      setSyncActionKey(null);
    }
  };

  const openEditModal = (m: MasterDesa) => {
    setEditTarget(m);
    setEditNamaDesa(m.nama_desa);
    setEditKecamatan(m.kecamatan || '');
    setFeedback(null);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    if (!editNamaDesa.trim()) {
      setFeedback({ tone: 'error', msg: 'Nama desa tidak boleh kosong.' });
      return;
    }
    setEditLoading(true);
    setFeedback(null);
    try {
      await onUpdateDesa(editTarget.id, {
        nama_desa: editNamaDesa.trim(),
        kecamatan: editKecamatan.trim(),
      });
      setFeedback({
        tone: 'success',
        msg: `Data Master Desa "${editNamaDesa.trim().toUpperCase()}" berhasil diperbarui.`,
      });
      setEditTarget(null);
      await loadSyncPreview(false);
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Gagal memperbarui data desa.',
      });
    } finally {
      setEditLoading(false);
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
        msg: `Desa ${deleteTarget.nama_desa} telah dihapus dari daftar Master Desa.`,
      });
      setDeleteTarget(null);
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Gagal menghapus desa.',
      });
    } finally {
      setDeleteLoading(false);
    }
  };

  const hasSyncFindings =
    syncPreview.missing_in_master.length > 0 || syncPreview.mismatched.length > 0;

  return (
    <div className="space-y-5">
      {feedback && (
        <NoticeBanner
          tone={feedback.tone}
          message={feedback.msg}
          onDismiss={() => setFeedback(null)}
        />
      )}

      <div className="surface-card p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-base font-bold text-[#361f29]">
            Master Desa Kabupaten Mamuju
          </h2>
          <p className="text-xs text-[#6f535f] tabular-nums mt-0.5">
            {formatNumber(items.length)} desa terdaftar
            <span aria-hidden="true" className="mx-1.5 opacity-50">·</span>
            {formatNumber(kecamatanCount)} kecamatan
            {isAdmin && (
              <>
                <span aria-hidden="true" className="mx-1.5 opacity-50">·</span>
                Desa baru dari pengajuan PMD masuk otomatis
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9b7c89]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama desa / kecamatan..."
              className="w-52 rounded-xl border border-[#e5d2da] bg-[#fffcfd] py-2 pl-9 pr-3 text-xs text-[#361f29] placeholder:text-[#a68c97] transition-colors focus:border-pink-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-pink-500/15"
            />
          </div>

          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => void loadSyncPreview(true)}
                disabled={syncLoading || Boolean(syncActionKey)}
                className="btn-secondary py-2 px-3 text-xs whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncLoading ? 'animate-spin' : ''}`} />
                <span>Cocokkan Pengajuan</span>
              </button>
              <button
                type="button"
                onClick={onNavigateSettings}
                className="btn-secondary py-2 px-3 text-xs whitespace-nowrap"
              >
                Impor Excel / CSV
              </button>
              <button
                type="button"
                onClick={() => setBulkOpen(true)}
                className="btn-primary py-2 px-3.5 text-xs whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Tambah Massal</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Matching & Sync Findings from PMD submissions */}
      {isAdmin && hasSyncFindings && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="h-4 w-4 text-amber-800 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-amber-950">
                  Hasil Pencocokan dengan Pengajuan PMD
                </h3>
                <p className="text-xs text-amber-900/90 mt-0.5">
                  Ditemukan{' '}
                  {syncPreview.missing_in_master.length > 0 && (
                    <strong>{syncPreview.missing_in_master.length} desa belum terdaftar</strong>
                  )}
                  {syncPreview.missing_in_master.length > 0 && syncPreview.mismatched.length > 0 && ' dan '}
                  {syncPreview.mismatched.length > 0 && (
                    <strong>{syncPreview.mismatched.length} perbedaan kecamatan</strong>
                  )}
                  . Pilih untuk menambahkan atau memperbarui Master Desa bila sesuai.
                </p>
              </div>
            </div>
          </div>

          {/* Missing villages (historical submissions before auto-sync) */}
          {syncPreview.missing_in_master.length > 0 && (
            <div className="rounded-lg border border-amber-200/80 bg-white overflow-hidden">
              <div className="flex items-center justify-between gap-2 bg-[#fdf6ec] px-3.5 py-2.5 border-b border-amber-100">
                <p className="text-xs font-semibold text-[#4a2c2c]">
                  Desa Baru dari Pengajuan PMD Belum di Master ({syncPreview.missing_in_master.length})
                </p>
                <button
                  type="button"
                  disabled={Boolean(syncActionKey)}
                  onClick={handleAddAllMissing}
                  className="btn-primary py-1.5 px-3 text-xs whitespace-nowrap"
                >
                  {syncActionKey === 'add:all' ? 'Menambahkan...' : 'Tambahkan Semua'}
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-[#f3e7e7] text-xs">
                  <thead className="bg-[#fffafa] text-[#6b4444]">
                    <tr>
                      <th className="px-3.5 py-2 text-left">Nama Desa</th>
                      <th className="px-3.5 py-2 text-left">Kecamatan (Pengajuan)</th>
                      <th className="px-3.5 py-2 text-center">Jml. Pengajuan</th>
                      <th className="px-3.5 py-2 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f5eaea]">
                    {syncPreview.missing_in_master.map((row) => (
                      <tr key={row.nama_desa}>
                        <td className="px-3.5 py-2 font-semibold text-[#4a2c2c]">
                          {row.nama_desa}
                        </td>
                        <td className="px-3.5 py-2 text-[#6b4747]">
                          {row.kecamatan || '(Belum diisi)'}
                        </td>
                        <td className="px-3.5 py-2 text-center font-mono tabular-nums text-[#785454]">
                          {row.pengajuan_count}
                        </td>
                        <td className="px-3.5 py-2 text-right">
                          <button
                            type="button"
                            disabled={Boolean(syncActionKey)}
                            onClick={() => void handleAddSingleMissing(row)}
                            className="btn-soft py-1 px-2.5 text-xs whitespace-nowrap"
                          >
                            <Plus className="h-3 w-3" />
                            <span>
                              {syncActionKey === `add:${row.nama_desa}` ? 'Menyimpan...' : 'Tambahkan'}
                            </span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Mismatched kecamatan */}
          {syncPreview.mismatched.length > 0 && (
            <div className="rounded-lg border border-amber-200/80 bg-white overflow-hidden">
              <div className="flex items-center justify-between gap-2 bg-[#fdf6ec] px-3.5 py-2.5 border-b border-amber-100">
                <p className="text-xs font-semibold text-[#4a2c2c]">
                  Perbedaan Data Kecamatan ({syncPreview.mismatched.length})
                </p>
                <button
                  type="button"
                  disabled={Boolean(syncActionKey)}
                  onClick={() => setConfirmBulkUpdateOpen(true)}
                  className="rounded-md bg-amber-700 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-50 whitespace-nowrap"
                >
                  {syncActionKey === 'upd:all' ? 'Memperbarui...' : 'Perbarui Semua'}
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-[#f3e7e7] text-xs">
                  <thead className="bg-[#fffafa] text-[#6b4444]">
                    <tr>
                      <th className="px-3.5 py-2 text-left">Nama Desa</th>
                      <th className="px-3.5 py-2 text-left">Kecamatan di Master</th>
                      <th className="px-3.5 py-2 text-left">Kecamatan di Pengajuan PMD</th>
                      <th className="px-3.5 py-2 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f5eaea]">
                    {syncPreview.mismatched.map((row) => (
                      <tr key={row.master_id}>
                        <td className="px-3.5 py-2 font-semibold text-[#4a2c2c]">
                          {row.nama_desa}
                        </td>
                        <td className="px-3.5 py-2 text-[#785454]">
                          {row.master_kecamatan || '(Kosong)'}
                        </td>
                        <td className="px-3.5 py-2 font-medium text-amber-900">
                          {row.pengajuan_kecamatan}
                        </td>
                        <td className="px-3.5 py-2 text-right">
                          <button
                            type="button"
                            disabled={Boolean(syncActionKey)}
                            onClick={() => void handleUpdateSingleMismatch(row)}
                            className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            <span>
                              {syncActionKey === `upd:${row.master_id}` ? 'Memperbarui...' : 'Perbarui'}
                            </span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="surface-card overflow-hidden">
        {loading ? (
          <TableSkeleton rows={6} cols={4} />
        ) : filtered.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={MapPin}
              title={items.length === 0 ? 'Daftar Master Desa Masih Kosong' : 'Tidak Ditemukan'}
              description={
                items.length === 0
                  ? isAdmin
                    ? 'Desa baru dari pengajuan PMD akan otomatis masuk di sini. Anda juga dapat menambahkan massal dengan format NAMA_DESA; KECAMATAN atau impor Excel/CSV.'
                    : 'Admin Utama belum menambahkan daftar master desa Kabupaten Mamuju.'
                  : 'Coba kata kunci pencarian lain.'
              }
              actionLabel={items.length === 0 && isAdmin ? 'Tambah Massal via Teks' : undefined}
              onAction={items.length === 0 && isAdmin ? () => setBulkOpen(true) : undefined}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#eedee4] text-left text-sm">
              <thead className="bg-[#fdf4f8] text-xs font-semibold text-[#6f4457]">
                <tr>
                  <th className="px-4 py-3 w-14 text-center">No</th>
                  <th
                    className="px-4 py-3 whitespace-nowrap"
                    aria-sort={sortKey === 'nama_desa' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleSort('nama_desa')}
                      className="inline-flex items-center gap-1.5 font-semibold hover:text-pink-800 transition-colors cursor-pointer"
                    >
                      <span>Nama Desa</span>
                      {renderSortIcon('nama_desa')}
                    </button>
                  </th>
                  <th
                    className="px-4 py-3 whitespace-nowrap"
                    aria-sort={sortKey === 'kecamatan' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleSort('kecamatan')}
                      className="inline-flex items-center gap-1.5 font-semibold hover:text-pink-800 transition-colors cursor-pointer"
                    >
                      <span>Kecamatan</span>
                      {renderSortIcon('kecamatan')}
                    </button>
                  </th>
                  <th
                    className="px-4 py-3 whitespace-nowrap"
                    aria-sort={sortKey === 'updated_at' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleSort('updated_at')}
                      className="inline-flex items-center gap-1.5 font-semibold hover:text-pink-800 transition-colors cursor-pointer"
                    >
                      <span>Diperbarui</span>
                      {renderSortIcon('updated_at')}
                    </button>
                  </th>
                  {isAdmin && <th className="px-4 py-3 text-right w-40 whitespace-nowrap">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f3e6eb]">
                {filtered.map((m, idx) => (
                  <tr key={m.id} className="transition-colors hover:bg-[#fdf8fa]">
                    <td className="px-4 py-3 text-center text-xs font-mono tabular-nums text-[#6f535f]">
                      {idx + 1}
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#361f29]">{m.nama_desa}</td>
                    <td className="px-4 py-3 text-[#6f535f]">{m.kecamatan || '-'}</td>
                    <td className="px-4 py-3 text-xs text-[#6f535f] tabular-nums whitespace-nowrap">
                      {formatDateTime(m.updated_at)}
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(m)}
                            className="btn-secondary py-1 px-2.5 text-xs"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(m)}
                            className="btn-danger-outline py-1 px-2.5"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Hapus</span>
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Bulk Text Add Modal */}
      <ModalShell
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title="Tambah Master Desa Massal via Teks"
        subtitle="Satu desa per baris dengan format: NAMA_DESA; KECAMATAN"
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleBulkSubmit} className="space-y-4">
          <div className="rounded-lg border border-[#f0e2e2] bg-[#fffafa] p-3 text-xs text-[#6b4747] leading-relaxed">
            Awalan seperti &ldquo;Desa&rdquo;, &ldquo;Kel.&rdquo;, dan &ldquo;Kec.&rdquo; dibersihkan otomatis.
            Nama desa diubah menjadi huruf kapital dan duplikat akan digabung secara otomatis.
          </div>
          <div>
            <label htmlFor="bulk-desa-text" className="block text-sm font-medium text-[#4a2c2c]">
              Daftar Desa
            </label>
            <textarea
              id="bulk-desa-text"
              rows={8}
              required
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={'Desa Bambu; Kec. Mamuju\nDesa Botteng; Kec. Simboro\nDesa Kalukku; Kec. Kalukku'}
              className="mt-1.5 block w-full rounded-xl border border-[#e5d2da] bg-[#fffcfd] px-3 py-2 font-mono text-xs text-[#361f29] placeholder:text-[#a68c97] focus:border-pink-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-pink-500/15"
            />
          </div>
          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setBulkOpen(false)}
              disabled={bulkLoading}
              className="btn-secondary"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={bulkLoading}
              className="btn-primary"
            >
              {bulkLoading ? 'Memproses...' : 'Simpan Daftar Desa'}
            </button>
          </div>
        </form>
      </ModalShell>

      <ConfirmModal
        open={confirmBulkUpdateOpen}
        title="Perbarui Semua Kecamatan yang Berbeda?"
        description={`Sebanyak ${syncPreview.mismatched.length} desa pada Master Desa akan diperbarui kecamatannya mengikuti data terbaru dari pengajuan PMD.`}
        confirmLabel="Ya, Perbarui Semua"
        loading={syncActionKey === 'upd:all'}
        onConfirm={() => void handleUpdateAllMismatched()}
        onCancel={() => setConfirmBulkUpdateOpen(false)}
      />

      {/* Edit Master Desa Modal */}
      <ModalShell
        open={Boolean(editTarget)}
        onClose={() => (editLoading ? undefined : setEditTarget(null))}
        title="Edit Data Master Desa"
        subtitle="Awalan Desa/Kel./Kec. dibersihkan dan diubah menjadi huruf kapital otomatis."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleEditSubmit} className="space-y-4">
          <div>
            <label htmlFor="edit-nama-desa" className="block text-sm font-medium text-[#4a2c2c]">
              Nama Desa <span className="text-rose-700">*</span>
            </label>
            <input
              id="edit-nama-desa"
              type="text"
              required
              maxLength={150}
              value={editNamaDesa}
              onChange={(e) => setEditNamaDesa(e.target.value)}
              placeholder="Contoh: BAMBU"
              className="mt-1.5 block w-full rounded-lg border border-[#dcc7c7] bg-white px-3 py-2 text-sm text-[#4a2c2c] focus:border-pink-700 focus:outline-none focus:ring-2 focus:ring-pink-700/15"
            />
          </div>
          <div>
            <label htmlFor="edit-kecamatan-desa" className="block text-sm font-medium text-[#4a2c2c]">
              Kecamatan
            </label>
            <input
              id="edit-kecamatan-desa"
              type="text"
              maxLength={150}
              value={editKecamatan}
              onChange={(e) => setEditKecamatan(e.target.value)}
              placeholder="Contoh: MAMUJU"
              className="mt-1.5 block w-full rounded-lg border border-[#dcc7c7] bg-white px-3 py-2 text-sm text-[#4a2c2c] focus:border-pink-700 focus:outline-none focus:ring-2 focus:ring-pink-700/15"
            />
          </div>
          <div className="flex items-center justify-end gap-2.5 border-t border-[#f2e5ea] pt-4">
            <button
              type="button"
              onClick={() => setEditTarget(null)}
              disabled={editLoading}
              className="btn-secondary"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={editLoading}
              className="btn-primary"
            >
              {editLoading ? 'Menyimpan...' : 'Simpan Perubahan'}
            </button>
          </div>
        </form>
      </ModalShell>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Hapus Data Master Desa?"
        description={
          deleteTarget
            ? `Desa ${deleteTarget.nama_desa}${deleteTarget.kecamatan ? ` (Kec. ${deleteTarget.kecamatan})` : ''} akan dihapus dari daftar referensi Master Desa. Data pengajuan yang sudah ada tetap tersimpan.`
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
