import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FolderCheck,
  HardDrive,
  Link2,
  Loader2,
  RefreshCw,
  Save,
  Unlink,
  Upload,
} from 'lucide-react';
import type { DesaSettings, MasterDesa } from '../types.ts';
import {
  clearInMemoryDriveToken,
  connectGoogleDriveAccount,
  getInMemoryDriveEmail,
  getInMemoryDriveToken,
} from '../lib/firebase.ts';
import { DriveApiError, ensureDriveFolder } from '../lib/drive.ts';
import {
  downloadMasterDesaTemplate,
  parseVillageImportFile,
  type ParsedVillagePreviewRow,
} from '../lib/excelUtils.ts';
import { formatDateTime, formatNumber, isValidHttpsUrl } from '../lib/formatters.ts';
import { ConfirmModal, NoticeBanner } from './UiPrimitives.tsx';

export function PengaturanAdminView({
  settings,
  masterDesa,
  onSaveSettings,
  onImportMasterDesa,
  onDriveSessionChanged,
}: {
  settings: DesaSettings | null;
  masterDesa: MasterDesa[];
  onSaveSettings: (payload: {
    drive_account_email: string;
    drive_folder_name: string;
    drive_folder_id: string;
    share_read_only_with_link: boolean;
  }) => Promise<void>;
  onImportMasterDesa: (rows: { nama_desa: string; kecamatan: string }[]) => Promise<{
    inserted: number;
    updated: number;
    skippedDuplicate: number;
  }>;
  onDriveSessionChanged: () => void;
}) {
  const [driveEmail, setDriveEmail] = useState(settings?.drive_account_email || '');
  const [folderName, setFolderName] = useState(
    settings?.drive_folder_name || 'Pencairan Desa 2027 - BPKAD Mamuju'
  );
  const [folderId, setFolderId] = useState(settings?.drive_folder_id || '');
  const [shareReadOnly, setShareReadOnly] = useState(
    settings?.share_read_only_with_link !== false
  );

  const [savingSettings, setSavingSettings] = useState(false);
  const [connectingDrive, setConnectingDrive] = useState(false);
  const [verifyingFolder, setVerifyingFolder] = useState(false);
  const [disconnectModalOpen, setDisconnectModalOpen] = useState(false);

  const [driveNotice, setDriveNotice] = useState<{
    tone: 'success' | 'error' | 'info';
    msg: string;
    actionUrl?: string;
    actionLabel?: string;
  } | null>(null);

  // Excel/CSV import state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [previewRows, setPreviewRows] = useState<ParsedVillagePreviewRow[]>([]);
  const [uniqueValid, setUniqueValid] = useState<{ nama_desa: string; kecamatan: string }[]>([]);
  const [duplicateCount, setDuplicateCount] = useState(0);
  const [importFileName, setImportFileName] = useState('');
  const [parsingFile, setParsingFile] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importNotice, setImportNotice] = useState<{ tone: 'success' | 'error'; msg: string } | null>(null);

  useEffect(() => {
    if (settings) {
      setDriveEmail(settings.drive_account_email || '');
      setFolderName(settings.drive_folder_name || 'Pencairan Desa 2027 - BPKAD Mamuju');
      setFolderId(settings.drive_folder_id || '');
      setShareReadOnly(settings.share_read_only_with_link !== false);
    }
  }, [settings]);

  const activeToken = getInMemoryDriveToken();
  const activeEmail = getInMemoryDriveEmail();

  const handleConnectOrSwitchDrive = async () => {
    setConnectingDrive(true);
    setDriveNotice(null);
    try {
      const res = await connectGoogleDriveAccount({ forceSelectAccount: true });
      setDriveEmail(res.email);
      const folder = await ensureDriveFolder(
        res.accessToken,
        folderName.trim() || 'Pencairan Desa 2027 - BPKAD Mamuju',
        folderId || undefined
      );
      setFolderId(folder.id);
      await onSaveSettings({
        drive_account_email: res.email,
        drive_folder_name: folder.name,
        drive_folder_id: folder.id,
        share_read_only_with_link: shareReadOnly,
      });
      onDriveSessionChanged();
      setDriveNotice({
        tone: 'success',
        msg: `Google Drive resmi berhasil dihubungkan dan dikunci ke ${res.email} (folder: "${folder.name}").`,
      });
    } catch (err) {
      if (err instanceof DriveApiError) {
        setDriveNotice({
          tone: 'error',
          msg: err.message,
          actionUrl: err.actionUrl,
          actionLabel: err.code === 'SERVICE_DISABLED' ? 'Aktifkan Google Drive API' : undefined,
        });
      } else {
        setDriveNotice({
          tone: 'error',
          msg: err instanceof Error ? err.message : 'Gagal menghubungkan akun Google Drive.',
        });
      }
    } finally {
      setConnectingDrive(false);
    }
  };

  const handleVerifyOrCreateFolder = async () => {
    if (!activeToken) {
      setDriveNotice({
        tone: 'info',
        msg: 'Hubungkan akun Google Drive resmi terlebih dahulu untuk memverifikasi atau membuat folder arsip.',
      });
      return;
    }
    setVerifyingFolder(true);
    setDriveNotice(null);
    try {
      const folder = await ensureDriveFolder(
        activeToken,
        folderName.trim() || 'Pencairan Desa 2027 - BPKAD Mamuju',
        folderId || undefined
      );
      setFolderId(folder.id);
      setFolderName(folder.name);
      await onSaveSettings({
        drive_account_email: (activeEmail || driveEmail).trim().toLowerCase(),
        drive_folder_name: folder.name,
        drive_folder_id: folder.id,
        share_read_only_with_link: shareReadOnly,
      });
      setDriveNotice({
        tone: 'success',
        msg: `Folder arsip resmi "${folder.name}" siap digunakan di Google Drive.`,
      });
    } catch (err) {
      if (err instanceof DriveApiError) {
        setDriveNotice({
          tone: 'error',
          msg: err.message,
          actionUrl: err.actionUrl,
          actionLabel: err.code === 'SERVICE_DISABLED' ? 'Aktifkan Google Drive API' : undefined,
        });
      } else {
        setDriveNotice({
          tone: 'error',
          msg: err instanceof Error ? err.message : 'Gagal memverifikasi folder Drive.',
        });
      }
    } finally {
      setVerifyingFolder(false);
    }
  };

  const handleSaveManualSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setDriveNotice(null);
    try {
      await onSaveSettings({
        drive_account_email: driveEmail.trim().toLowerCase(),
        drive_folder_name: folderName.trim() || 'Pencairan Desa 2027 - BPKAD Mamuju',
        drive_folder_id: folderId.trim(),
        share_read_only_with_link: shareReadOnly,
      });
      setDriveNotice({
        tone: 'success',
        msg: 'Pengaturan Google Drive penyimpanan PDF berhasil disimpan.',
      });
    } catch (err) {
      setDriveNotice({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleConfirmDisconnect = async () => {
    setDisconnectModalOpen(false);
    clearInMemoryDriveToken();
    setDriveEmail('');
    setFolderId('');
    setSavingSettings(true);
    setDriveNotice(null);
    try {
      await onSaveSettings({
        drive_account_email: '',
        drive_folder_name: folderName.trim() || 'Pencairan Desa 2027 - BPKAD Mamuju',
        drive_folder_id: '',
        share_read_only_with_link: shareReadOnly,
      });
      onDriveSessionChanged();
      setDriveNotice({
        tone: 'info',
        msg: 'Koneksi akun Google Drive resmi telah diputuskan dan kunci email dikosongkan.',
      });
    } catch (err) {
      setDriveNotice({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Gagal memutuskan akun Drive.',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParsingFile(true);
    setImportNotice(null);
    setPreviewRows([]);
    setUniqueValid([]);
    setDuplicateCount(0);
    setImportFileName(file.name);

    try {
      const existingSet = new Set(masterDesa.map((m) => m.nama_desa.toUpperCase()));
      const parsed = await parseVillageImportFile(file, existingSet);
      setPreviewRows(parsed.rows);
      setUniqueValid(parsed.uniqueValid);
      setDuplicateCount(parsed.duplicateCount);
      if (parsed.rows.length === 0) {
        setImportNotice({
          tone: 'error',
          msg: 'Tidak ditemukan baris desa yang valid di dalam berkas tersebut.',
        });
      }
    } catch (err) {
      setImportNotice({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Gagal membaca berkas Excel/CSV.',
      });
      setImportFileName('');
    } finally {
      setParsingFile(false);
      e.target.value = '';
    }
  };

  const handleCommitImport = async () => {
    if (uniqueValid.length === 0) return;
    setImporting(true);
    setImportNotice(null);
    try {
      const res = await onImportMasterDesa(uniqueValid);
      setImportNotice({
        tone: 'success',
        msg: `Impor selesai: ${res.inserted} desa baru ditambahkan, ${res.updated} diperbarui kecamatannya, ${res.skippedDuplicate} duplikat dilewati.`,
      });
      setPreviewRows([]);
      setUniqueValid([]);
      setDuplicateCount(0);
      setImportFileName('');
    } catch (err) {
      setImportNotice({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Gagal mengimpor data master desa.',
      });
    } finally {
      setImporting(false);
    }
  };

  const newCount = previewRows.filter((r) => !r.isDuplicateInFile && !r.alreadyExistsInDb).length;
  const existingDbCount = previewRows.filter((r) => !r.isDuplicateInFile && r.alreadyExistsInDb).length;

  return (
    <div className="space-y-6">
      {/* Section 1: Google Drive Official Storage */}
      <section className="surface-card p-6 space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b border-[#f2e5ea] pb-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-pink-50 to-rose-100/80 text-pink-700 shadow-[inset_0_0_0_1px_rgba(244,114,182,0.22)]">
              <HardDrive className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-[#361f29]">
                1. Pengaturan Google Drive Penyimpanan PDF Resmi
              </h2>
              <p className="text-xs text-[#6f535f] mt-0.5 leading-relaxed">
                Hanya Admin Utama yang dapat menghubungkan, mengganti, atau memutuskan akun Drive resmi.
                Token disimpan sementara di memori browser (tidak di localStorage/sessionStorage).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={connectingDrive}
              onClick={handleConnectOrSwitchDrive}
              className="btn-primary py-2 px-3.5 text-xs whitespace-nowrap"
            >
              {connectingDrive ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : driveEmail ? (
                <RefreshCw className="h-3.5 w-3.5" />
              ) : (
                <Link2 className="h-3.5 w-3.5" />
              )}
              <span>
                {driveEmail ? 'Ganti Akun Drive' : 'Hubungkan Akun Drive'}
              </span>
            </button>

            {(driveEmail || activeToken) && (
              <button
                type="button"
                disabled={savingSettings}
                onClick={() => setDisconnectModalOpen(true)}
                className="btn-danger-outline py-2 px-3 whitespace-nowrap"
              >
                <Unlink className="h-3.5 w-3.5" />
                <span>Putuskan</span>
              </button>
            )}
          </div>
        </div>

        {driveNotice && (
          <div className="space-y-2">
            <NoticeBanner
              tone={driveNotice.tone}
              message={driveNotice.msg}
              onDismiss={() => setDriveNotice(null)}
            />
            {driveNotice.actionUrl && isValidHttpsUrl(driveNotice.actionUrl) && (
              <div className="flex flex-wrap items-center gap-3 pl-1">
                <a
                  href={driveNotice.actionUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-pink-700 bg-white px-3.5 py-2 text-xs font-semibold text-pink-800 hover:bg-pink-50"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>{driveNotice.actionLabel || 'Buka Google Cloud Console'}</span>
                </a>
                <span className="text-xs text-[#785454]">
                  Setelah diaktifkan, tunggu sekitar 1–2 menit lalu tekan tombol <strong>Cek Folder</strong>.
                </span>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#6b4747]">
          <span>
            Status sesi browser:{' '}
            {activeToken ? (
              <strong className="text-emerald-800 inline-flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Aktif ({activeEmail})
              </strong>
            ) : (
              <strong className="text-[#785454]">Belum terhubung di sesi ini</strong>
            )}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Diperbarui terakhir: {settings?.updated_at ? formatDateTime(settings.updated_at) : '-'}
          </span>
        </div>

        <form onSubmit={handleSaveManualSettings} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="cfg-drive-email" className="block text-sm font-medium text-[#4a2c2c]">
                Email Akun Google Drive Resmi (Terkunci)
              </label>
              <input
                id="cfg-drive-email"
                type="email"
                value={driveEmail}
                onChange={(e) => setDriveEmail(e.target.value)}
                placeholder="contoh: arsip.bpkad@gmail.com"
                className="mt-1.5 block w-full rounded-lg border border-[#dcc7c7] bg-white px-3 py-2 text-sm text-[#4a2c2c] focus:border-pink-700 focus:outline-none"
              />
              <p className="mt-1 text-xs text-[#785454]">
                Operator PMD hanya diizinkan mengunggah ke email Drive yang terkunci di sini.
              </p>
            </div>

            <div>
              <label htmlFor="cfg-folder-name" className="block text-sm font-medium text-[#4a2c2c]">
                Nama Folder Arsip Resmi
              </label>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  id="cfg-folder-name"
                  type="text"
                  required
                  value={folderName}
                  onChange={(e) => setFolderName(e.target.value)}
                  className="block w-full rounded-lg border border-[#dcc7c7] bg-white px-3 py-2 text-sm text-[#4a2c2c] focus:border-pink-700 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={verifyingFolder || !activeToken}
                  onClick={handleVerifyOrCreateFolder}
                  className="btn-secondary py-2 px-3 text-xs whitespace-nowrap shrink-0"
                  title="Buat atau periksa folder di Google Drive"
                >
                  {verifyingFolder ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FolderCheck className="h-3.5 w-3.5 text-pink-700" />
                  )}
                  <span>Cek Folder</span>
                </button>
              </div>
              {folderId && (
                <p className="mt-1 text-xs text-[#6f535f] font-mono truncate">
                  ID Folder: {folderId}
                </p>
              )}
            </div>
          </div>

          <label className="flex items-start gap-2.5 text-sm text-[#361f29] cursor-pointer">
            <input
              type="checkbox"
              checked={shareReadOnly}
              onChange={(e) => setShareReadOnly(e.target.checked)}
              className="mt-1 accent-pink-700"
            />
            <span>
              <span className="font-semibold">Aktifkan berbagi tautan hanya-baca (Anyone with the link · Viewer)</span>
              <span className="block text-xs text-[#6f535f]">
                Memudahkan Kepala Badan dan PPTK membuka dokumen PDF langsung dari tombol PDF tanpa perlu meminta akses ulang.
              </span>
            </span>
          </label>

          <div className="flex justify-end border-t border-[#f2e5ea] pt-4">
            <button
              type="submit"
              disabled={savingSettings}
              className="btn-primary"
            >
              <Save className="h-4 w-4" />
              <span>{savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan Drive'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Section 2: Import Master Desa Excel/CSV */}
      <section className="surface-card p-6 space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b border-[#f2e5ea] pb-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-pink-50 to-rose-100/80 text-pink-700 shadow-[inset_0_0_0_1px_rgba(244,114,182,0.22)]">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-[#361f29]">
                2. Impor Daftar Nama Desa dari Excel (.xlsx) atau CSV
              </h2>
              <p className="text-xs text-[#6f535f] mt-0.5 leading-relaxed">
                Otomatis membersihkan awalan &ldquo;Desa&rdquo;/&ldquo;Kec.&rdquo;, mengubah menjadi huruf kapital,
                dan menggabungkan data duplikat sebelum disimpan ke Master Desa.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void downloadMasterDesaTemplate()}
              className="btn-secondary py-2 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Unduh Template Excel</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.csv,.txt"
              onChange={handleFileSelected}
              className="hidden"
            />
            <button
              type="button"
              disabled={parsingFile}
              onClick={() => fileInputRef.current?.click()}
              className="btn-primary py-2 px-3.5 text-xs whitespace-nowrap"
            >
              {parsingFile ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              <span>{parsingFile ? 'Membaca Berkas...' : 'Pilih Berkas .xlsx / .csv'}</span>
            </button>
          </div>
        </div>

        {importNotice && (
          <NoticeBanner
            tone={importNotice.tone}
            message={importNotice.msg}
            onDismiss={() => setImportNotice(null)}
          />
        )}

        {previewRows.length > 0 && (
          <div className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-xs text-[#6f535f] tabular-nums">
                Berkas: <strong className="text-[#361f29]">{importFileName}</strong>
                <span aria-hidden="true" className="mx-1.5 opacity-50">·</span>
                <span className="text-emerald-800 font-semibold">{formatNumber(newCount)} baru</span>
                <span aria-hidden="true" className="mx-1.5 opacity-50">·</span>
                <span>{formatNumber(existingDbCount)} sudah ada di database</span>
                <span aria-hidden="true" className="mx-1.5 opacity-50">·</span>
                <span className="text-amber-800">{formatNumber(duplicateCount)} duplikat digabung</span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPreviewRows([]);
                    setUniqueValid([]);
                    setDuplicateCount(0);
                    setImportFileName('');
                  }}
                  className="btn-secondary py-1.5 px-3 text-xs"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={importing || uniqueValid.length === 0}
                  onClick={handleCommitImport}
                  className="btn-emerald py-1.5 px-3.5 text-xs"
                >
                  {importing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {importing
                      ? 'Mengimpor...'
                      : `Impor ${formatNumber(uniqueValid.length)} Desa Unik`}
                  </span>
                </button>
              </div>
            </div>

            <div className="max-h-80 overflow-auto rounded-lg border border-[#ebd8d8]">
              <table className="min-w-full divide-y divide-[#ebd8d8] text-left text-xs">
                <thead className="sticky top-0 bg-[#fdf2f2] font-semibold text-[#6b4444]">
                  <tr>
                    <th className="px-3 py-2 w-12 text-center">No</th>
                    <th className="px-3 py-2">Hasil Bersih (Nama Desa)</th>
                    <th className="px-3 py-2">Kecamatan</th>
                    <th className="px-3 py-2">Teks Asli</th>
                    <th className="px-3 py-2 whitespace-nowrap">Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f3e7e7]">
                  {previewRows.map((row, idx) => (
                    <tr
                      key={`${row.nama_desa}-${idx}`}
                      className={row.isDuplicateInFile ? 'bg-amber-50/40' : 'hover:bg-[#fff9f9]'}
                    >
                      <td className="px-3 py-2 text-center font-mono tabular-nums text-[#785454]">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-2 font-semibold text-[#4a2c2c]">
                        {row.nama_desa}
                      </td>
                      <td className="px-3 py-2 text-[#6b4747]">
                        {row.kecamatan || '-'}
                      </td>
                      <td className="px-3 py-2 text-[#9a7676]">
                        {row.raw_nama}
                        {row.raw_kecamatan ? `; ${row.raw_kecamatan}` : ''}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {row.isDuplicateInFile ? (
                          <span className="text-amber-800 font-medium">Duplikat (digabung)</span>
                        ) : row.alreadyExistsInDb ? (
                          <span className="text-sky-800 font-medium">Ada di master (diperbarui)</span>
                        ) : (
                          <span className="text-emerald-800 font-medium">Baru</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      <ConfirmModal
        open={disconnectModalOpen}
        title="Putuskan Akun Google Drive Resmi?"
        description="Koneksi Google Drive pada sesi ini akan diakhiri dan kunci email Drive resmi akan dikosongkan. Operator PMD tidak akan bisa mengunggah PDF otomatis sampai Anda menghubungkan akun Drive baru."
        confirmLabel="Ya, Putuskan Drive"
        destructive
        onConfirm={handleConfirmDisconnect}
        onCancel={() => setDisconnectModalOpen(false)}
      />
    </div>
  );
}
