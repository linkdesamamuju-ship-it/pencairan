import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FileText,
  FileUp,
  Link2,
  Loader2,
  Lock,
  RefreshCw,
} from 'lucide-react';
import type {
  DesaSettings,
  JenisPencairan,
  MasterDesa,
  TahapPencairan,
} from '../types.ts';
import {
  formatBytes,
  formatRupiah,
  isValidHttpsUrl,
  JENIS_OPTIONS,
} from '../lib/formatters.ts';
import {
  compressPdfToLimit,
  MAX_INPUT_PDF_BYTES,
  MAX_OUTPUT_PDF_BYTES,
  type CompressionResult,
} from '../lib/pdfCompressor.ts';
import {
  connectGoogleDriveAccount,
  getInMemoryDriveEmail,
  getInMemoryDriveToken,
} from '../lib/firebase.ts';
import { DriveApiError, uploadPdfToGoogleDrive } from '../lib/drive.ts';
import { apiFetch } from '../lib/api.ts';
import { ModalShell, NoticeBanner } from './UiPrimitives.tsx';

interface ExtractedFieldsResponse {
  extracted: {
    nama_desa: string;
    kecamatan: string;
    jenis_pencairan: JenisPencairan | null;
    tahap_pencairan: TahapPencairan | null;
    nilai_pencairan: number | null;
    catatan: string;
  };
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca data berkas PDF.'));
    reader.readAsDataURL(blob);
  });
}

export function PengajuanFormModal({
  open,
  masterDesa,
  settings,
  onClose,
  onSubmit,
  onDriveTokenUpdated,
}: {
  open: boolean;
  masterDesa: MasterDesa[];
  settings: DesaSettings | null;
  onClose: () => void;
  onSubmit: (payload: {
    nama_desa: string;
    kecamatan: string;
    jenis_pencairan: JenisPencairan;
    tahap_pencairan: TahapPencairan;
    nilai_pencairan: number;
    catatan: string;
    dokumen_pdf: string;
  }) => Promise<void>;
  onDriveTokenUpdated?: () => void;
}) {
  const [pdfMode, setPdfMode] = useState<'upload' | 'manual'>('upload');

  const [namaDesa, setNamaDesa] = useState('');
  const [kecamatan, setKecamatan] = useState('');
  const [jenis, setJenis] = useState<JenisPencairan>('DD');
  const [tahap, setTahap] = useState<TahapPencairan>(1);
  const [nilaiRaw, setNilaiRaw] = useState('');
  const [catatan, setCatatan] = useState('');
  const [manualPdfUrl, setManualPdfUrl] = useState('');
  const [dataGuaranteed, setDataGuaranteed] = useState(false);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [compression, setCompression] = useState<CompressionResult | null>(null);
  const [compressStatus, setCompressStatus] = useState<string>('');
  const [compressPct, setCompressPct] = useState<number>(0);
  const [isCompressing, setIsCompressing] = useState(false);

  const [isExtracting, setIsExtracting] = useState(false);
  const [extractInfo, setExtractInfo] = useState<string | null>(null);
  const [extractedFieldCount, setExtractedFieldCount] = useState(0);

  const [submitStepLabel, setSubmitStepLabel] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorActionUrl, setErrorActionUrl] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const lockedEmail = (settings?.drive_account_email || '').trim().toLowerCase();
  const folderName = settings?.drive_folder_name || 'Pencairan Desa - BPKAD Mamuju';
  const currentDriveToken = getInMemoryDriveToken();
  const currentDriveEmail = (getInMemoryDriveEmail() || '').trim().toLowerCase();
  const isDriveConnected = Boolean(
    currentDriveToken && (!lockedEmail || currentDriveEmail === lockedEmail)
  );

  const villageSuggestions = useMemo(() => {
    return masterDesa.map((m) => m.nama_desa);
  }, [masterDesa]);

  const parsedNilai = useMemo(() => {
    const digits = nilaiRaw.replace(/[^\d]/g, '');
    return digits ? Number(digits) : 0;
  }, [nilaiRaw]);

  const handleDesaChange = (val: string) => {
    setNamaDesa(val);
    const upper = val.trim().toUpperCase();
    const match = masterDesa.find((m) => m.nama_desa.toUpperCase() === upper);
    if (match) {
      setKecamatan(match.kecamatan || '');
    }
  };

  const runPdfExtraction = async (pdfBlob: Blob, fileName: string) => {
    setIsExtracting(true);
    setExtractInfo(null);
    setExtractedFieldCount(0);
    setErrorMsg(null);
    setErrorActionUrl(null);
    setDataGuaranteed(false);

    try {
      const base64 = await blobToBase64(pdfBlob);
      const res = await apiFetch<ExtractedFieldsResponse>('/api/pengajuan/extract-pdf', {
        method: 'POST',
        body: JSON.stringify({
          pdf_base64: base64,
          file_name: fileName,
        }),
      });
      const data = res.extracted;
      let filled = 0;

      if (data.nama_desa) {
        setNamaDesa(data.nama_desa);
        filled += 1;
        const match = masterDesa.find(
          (m) => m.nama_desa.toUpperCase() === data.nama_desa.toUpperCase()
        );
        if (data.kecamatan) {
          setKecamatan(data.kecamatan);
          filled += 1;
        } else if (match?.kecamatan) {
          setKecamatan(match.kecamatan);
          filled += 1;
        }
      } else if (data.kecamatan) {
        setKecamatan(data.kecamatan);
        filled += 1;
      }

      if (data.jenis_pencairan) {
        setJenis(data.jenis_pencairan);
        filled += 1;
      }
      if (data.tahap_pencairan) {
        setTahap(data.tahap_pencairan);
        filled += 1;
      }
      if (data.nilai_pencairan && data.nilai_pencairan > 0) {
        setNilaiRaw(String(Math.round(data.nilai_pencairan)));
        filled += 1;
      }
      if (data.catatan) {
        setCatatan(data.catatan);
        filled += 1;
      }

      setExtractedFieldCount(filled);
      if (filled > 0) {
        setExtractInfo(
          `Sistem berhasil membaca ${filled} informasi dari dokumen PDF. Silakan periksa dan sunting bila perlu sebelum mencentang jaminan kebenaran data.`
        );
      } else {
        setExtractInfo(
          'Dokumen PDF berhasil dimuat, namun belum ada data terstruktur yang terbaca jelas. Silakan lengkapi kolom formulir secara manual.'
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Pembacaan otomatis PDF tidak berhasil. Silakan isi atau periksa kolom secara manual.'
      );
    } finally {
      setIsExtracting(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setErrorActionUrl(null);
    setExtractInfo(null);
    setExtractedFieldCount(0);
    setDataGuaranteed(false);

    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setErrorMsg('Berkas wajib berformat PDF (.pdf).');
      e.target.value = '';
      return;
    }
    if (file.size > MAX_INPUT_PDF_BYTES) {
      setErrorMsg(
        `Ukuran berkas (${formatBytes(file.size)}) melebihi batas input maksimum 20 MB.`
      );
      e.target.value = '';
      return;
    }

    setSelectedFile(file);
    setCompression(null);
    setIsCompressing(true);
    setCompressPct(5);
    setCompressStatus('Menyiapkan kompresi otomatis...');

    let compressedResult: CompressionResult | null = null;
    try {
      compressedResult = await compressPdfToLimit(file, (msg, pct) => {
        setCompressStatus(msg);
        setCompressPct(pct);
      });
      setCompression(compressedResult);
      setCompressStatus(
        `Siap diunggah saat Kirim diklik (${formatBytes(compressedResult.finalSize)} · ${compressedResult.pageCount} halaman)`
      );
      setCompressPct(100);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Kompresi PDF gagal.');
      setSelectedFile(null);
      setCompression(null);
      setCompressStatus('');
      setCompressPct(0);
      setIsCompressing(false);
      return;
    } finally {
      setIsCompressing(false);
    }

    // Automatically read PDF to pre-fill form fields (still editable by PMD)
    if (compressedResult) {
      await runPdfExtraction(compressedResult.blob, file.name);
    }
  };

  const resetAndClose = () => {
    setPdfMode('upload');
    setNamaDesa('');
    setKecamatan('');
    setJenis('DD');
    setTahap(1);
    setNilaiRaw('');
    setCatatan('');
    setManualPdfUrl('');
    setDataGuaranteed(false);
    setSelectedFile(null);
    setCompression(null);
    setCompressStatus('');
    setCompressPct(0);
    setExtractInfo(null);
    setExtractedFieldCount(0);
    setSubmitStepLabel('');
    setErrorMsg(null);
    setErrorActionUrl(null);
    onClose();
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setErrorActionUrl(null);

    if (pdfMode === 'upload') {
      if (!selectedFile || !compression) {
        setErrorMsg('Silakan pilih dan unggah berkas PDF pendukung terlebih dahulu.');
        return;
      }
      if (compression.finalSize > MAX_OUTPUT_PDF_BYTES) {
        setErrorMsg('Ukuran hasil kompresi wajib maksimal 5 MB sebelum dikirim.');
        return;
      }
      if (!lockedEmail) {
        setErrorMsg(
          'Akun Google Drive resmi belum ditetapkan oleh Admin Utama. Gunakan tab "Tautan HTTPS Manual" atau hubungi Admin Utama.'
        );
        return;
      }
    } else {
      if (!isValidHttpsUrl(manualPdfUrl)) {
        setErrorMsg('Tautan dokumen PDF manual wajib diawali https:// yang valid.');
        return;
      }
    }

    if (!namaDesa.trim()) {
      setErrorMsg('Nama desa wajib diisi.');
      return;
    }
    if (!parsedNilai || parsedNilai <= 0) {
      setErrorMsg('Nilai pencairan wajib lebih besar dari Rp 0.');
      return;
    }
    if (!dataGuaranteed) {
      setErrorMsg(
        'Centang pernyataan jaminan kebenaran data sebelum mengirim pengajuan.'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      let finalPdfUrl = manualPdfUrl.trim();

      // Upload PDF to official Google Drive ONLY after PMD clicks Kirim Pengajuan
      if (pdfMode === 'upload' && selectedFile && compression) {
        let token = getInMemoryDriveToken();
        let emailNow = (getInMemoryDriveEmail() || '').trim().toLowerCase();

        if (!token || emailNow !== lockedEmail) {
          setSubmitStepLabel('Menghubungkan Google Drive resmi...');
          const conn = await connectGoogleDriveAccount({
            loginHint: lockedEmail,
            forceSelectAccount: true,
          });
          token = conn.accessToken;
          emailNow = conn.email;
          onDriveTokenUpdated?.();
        }

        setSubmitStepLabel('Mengunggah PDF terkompresi ke Google Drive resmi...');
        const desaSlug = (namaDesa.trim() || 'DESA')
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, '_');
        const targetName = `2027_${desaSlug}_${jenis}_T${tahap}_${selectedFile.name
          .replace(/\.pdf$/i, '')
          .replace(/[^a-zA-Z0-9._-]+/g, '_')}.pdf`;

        const uploaded = await uploadPdfToGoogleDrive({
          accessToken: token,
          fileBlob: compression.blob,
          fileName: targetName,
          folderName,
          folderId: settings?.drive_folder_id || undefined,
          shareReadOnly: settings?.share_read_only_with_link !== false,
        });

        finalPdfUrl = uploaded.webViewLink;
      }

      setSubmitStepLabel('Menyimpan data pengajuan...');
      await onSubmit({
        nama_desa: namaDesa.trim(),
        kecamatan: kecamatan.trim(),
        jenis_pencairan: jenis,
        tahap_pencairan: tahap,
        nilai_pencairan: parsedNilai,
        catatan: catatan.trim(),
        dokumen_pdf: finalPdfUrl,
      });
      resetAndClose();
    } catch (err) {
      if (err instanceof DriveApiError) {
        setErrorMsg(err.message);
        setErrorActionUrl(err.actionUrl || null);
      } else {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Gagal mengirim pengajuan. Data isian Anda tetap tersimpan di formulir.'
        );
      }
    } finally {
      setIsSubmitting(false);
      setSubmitStepLabel('');
    }
  };

  const busy = isCompressing || isExtracting || isSubmitting;

  return (
    <ModalShell
      open={open}
      onClose={busy ? () => undefined : resetAndClose}
      title="Buat Pengajuan Pencairan Desa"
      subtitle="Unggah PDF terlebih dahulu untuk pembacaan otomatis, periksa isian, lalu kirim untuk mengunggah ke Google Drive resmi."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleFormSubmit} className="space-y-5">
        {errorMsg && (
          <div className="space-y-2">
            <NoticeBanner
              tone="error"
              message={errorMsg}
              onDismiss={() => {
                setErrorMsg(null);
                setErrorActionUrl(null);
              }}
            />
            {errorActionUrl && isValidHttpsUrl(errorActionUrl) && (
              <div className="pl-1">
                <a
                  href={errorActionUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-pink-700 bg-white px-3 py-1.5 text-xs font-semibold text-pink-800 hover:bg-pink-50"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Aktifkan Google Drive API</span>
                </a>
              </div>
            )}
          </div>
        )}

        {/* STEP 1: UPLOAD PDF FIRST (top of form) */}
        <section className="rounded-2xl border border-[#eedee4] bg-[#fdf7fa] p-4 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-display text-sm font-bold text-[#361f29] flex items-center gap-1.5">
                <FileText className="h-4 w-4 text-pink-700 shrink-0" />
                <span>1. Dokumen PDF Pendukung</span>
              </p>
              <p className="text-xs text-[#6f535f] mt-0.5 flex items-center gap-1">
                <Lock className="h-3 w-3 shrink-0" />
                <span>
                  {lockedEmail
                    ? 'Drive resmi BPKAD telah dikunci Admin Utama · PDF diunggah saat tombol Kirim diklik'
                    : 'Akun Drive resmi belum dikunci Admin Utama'}
                </span>
              </p>
            </div>

            <div className="inline-flex rounded-xl bg-[#f1e1e8] p-0.5 self-start sm:self-auto shrink-0">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setPdfMode('upload');
                  setErrorMsg(null);
                  setErrorActionUrl(null);
                }}
                className={`rounded-[9px] px-2.5 py-1 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  pdfMode === 'upload'
                    ? 'bg-white text-[#361f29] shadow-sm'
                    : 'text-[#6f535f] hover:text-[#361f29]'
                }`}
              >
                Unggah PDF
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setPdfMode('manual');
                  setErrorMsg(null);
                  setErrorActionUrl(null);
                }}
                className={`rounded-[9px] px-2.5 py-1 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  pdfMode === 'manual'
                    ? 'bg-white text-[#361f29] shadow-sm'
                    : 'text-[#6f535f] hover:text-[#361f29]'
                }`}
              >
                Tautan Manual
              </button>
            </div>
          </div>

          {pdfMode === 'upload' ? (
            <div className="space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,.pdf"
                onChange={handleFileChange}
                className="hidden"
              />

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={busy}
                  className="btn-primary py-2 px-3.5 text-xs whitespace-nowrap"
                >
                  <FileUp className="h-4 w-4" />
                  <span>
                    {selectedFile ? 'Ganti Berkas PDF' : 'Pilih Berkas PDF (Maks. 20 MB)'}
                  </span>
                </button>

                {compression && selectedFile && !isExtracting && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runPdfExtraction(compression.blob, selectedFile.name)}
                    className="btn-secondary py-2 px-3 text-xs whitespace-nowrap"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Baca Ulang Data PDF</span>
                  </button>
                )}

                {lockedEmail && isDriveConnected && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-800 whitespace-nowrap ml-auto">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Sesi Drive Siap</span>
                  </span>
                )}
              </div>

              {(isCompressing || compression) && selectedFile && (
                <div className="space-y-1.5 rounded-xl border border-[#eedee4] bg-white px-3.5 py-2.5">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="font-medium text-[#361f29] truncate">
                      {selectedFile.name}
                    </span>
                    <span className="font-mono tabular-nums text-[#6f535f] shrink-0">
                      {compressPct}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#f5e7ee]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-pink-500 to-rose-700 transition-all duration-200"
                      style={{ width: `${compressPct}%` }}
                    />
                  </div>
                  <p className="text-xs text-[#785454] tabular-nums">
                    {compressStatus}
                    {compression && (
                      <>
                        <span aria-hidden="true" className="mx-1.5">·</span>
                        {formatBytes(compression.originalSize)} →{' '}
                        <strong className="text-emerald-800">
                          {formatBytes(compression.finalSize)}
                        </strong>
                      </>
                    )}
                  </p>
                </div>
              )}

              {isExtracting && (
                <div className="flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs font-medium text-sky-900">
                  <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                  <span>Sistem sedang membaca isi dokumen PDF untuk mengisi formulir otomatis...</span>
                </div>
              )}

              {extractInfo && !isExtracting && (
                <NoticeBanner
                  tone={extractedFieldCount > 0 ? 'success' : 'info'}
                  message={extractInfo}
                />
              )}

              <p className="text-xs text-[#785454]">
                Berkas otomatis dikompres maksimal 5 MB. Unggahan ke folder{' '}
                <strong>{folderName}</strong> dilakukan saat Anda menekan <strong>Kirim Pengajuan</strong>.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <label htmlFor="form-manual-pdf-url" className="block text-xs font-medium text-[#4a2c2c]">
                Tautan Dokumen PDF Google Drive / HTTPS <span className="text-rose-700">*</span>
              </label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Link2 className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9a7676]" />
                  <input
                    id="form-manual-pdf-url"
                    type="url"
                    required={pdfMode === 'manual'}
                    value={manualPdfUrl}
                    onChange={(e) => setManualPdfUrl(e.target.value)}
                    placeholder="https://drive.google.com/file/d/..."
                    className="block w-full rounded-lg border border-[#dcc7c7] bg-white py-2 pl-9 pr-3 text-sm text-[#4a2c2c] placeholder:text-[#a68585] focus:border-pink-700 focus:outline-none focus:ring-2 focus:ring-pink-700/15"
                  />
                </div>
                {isValidHttpsUrl(manualPdfUrl) && (
                  <a
                    href={manualPdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-[#dcc7c7] bg-white px-3 py-2 text-xs font-medium text-pink-800 hover:bg-[#fdf2f2] whitespace-nowrap shrink-0"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Uji</span>
                  </a>
                )}
              </div>
              <p className="text-xs text-[#785454]">
                Mode fallback bila PDF sudah tersimpan sebelumnya. Silakan isi data formulir secara manual di bawah.
              </p>
            </div>
          )}
        </section>

        {/* STEP 2: EDITABLE FORM FIELDS (auto-filled from PDF) */}
        <section className="space-y-4">
          <div className="flex items-baseline justify-between gap-2">
            <h4 className="text-sm font-semibold text-[#4a2c2c]">
              2. Rincian Data Pengajuan
            </h4>
            <span className="text-xs text-[#785454]">
              Semua kolom dapat diedit kembali sebelum dikirim
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="form-nama-desa" className="block text-sm font-medium text-[#4a2c2c]">
                Nama Desa <span className="text-rose-700">*</span>
              </label>
              <input
                id="form-nama-desa"
                type="text"
                required
                list="mamuju-desa-list"
                value={namaDesa}
                onChange={(e) => handleDesaChange(e.target.value)}
                placeholder="Pilih atau ketik nama desa"
                className="mt-1.5 block w-full rounded-lg border border-[#dcc7c7] bg-white px-3 py-2 text-sm text-[#4a2c2c] placeholder:text-[#a68585] focus:border-pink-700 focus:outline-none focus:ring-2 focus:ring-pink-700/15"
              />
              <datalist id="mamuju-desa-list">
                {villageSuggestions.map((v) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="form-kecamatan" className="block text-sm font-medium text-[#4a2c2c]">
                Kecamatan
              </label>
              <input
                id="form-kecamatan"
                type="text"
                value={kecamatan}
                onChange={(e) => setKecamatan(e.target.value)}
                placeholder="Terisi otomatis dari PDF / Master Desa"
                className="mt-1.5 block w-full rounded-lg border border-[#dcc7c7] bg-[#fffafa] px-3 py-2 text-sm text-[#4a2c2c] placeholder:text-[#a68585] focus:border-pink-700 focus:outline-none focus:ring-2 focus:ring-pink-700/15"
              />
            </div>

            <div>
              <label htmlFor="form-jenis" className="block text-sm font-medium text-[#4a2c2c]">
                Jenis Pencairan <span className="text-rose-700">*</span>
              </label>
              <select
                id="form-jenis"
                value={jenis}
                onChange={(e) => setJenis(e.target.value as JenisPencairan)}
                className="mt-1.5 block w-full rounded-lg border border-[#dcc7c7] bg-white px-3 py-2 text-sm text-[#4a2c2c] focus:border-pink-700 focus:outline-none focus:ring-2 focus:ring-pink-700/15"
              >
                {JENIS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="form-tahap" className="block text-sm font-medium text-[#4a2c2c]">
                Tahap Pencairan <span className="text-rose-700">*</span>
              </label>
              <select
                id="form-tahap"
                value={tahap}
                onChange={(e) => setTahap(Number(e.target.value) as TahapPencairan)}
                className="mt-1.5 block w-full rounded-lg border border-[#dcc7c7] bg-white px-3 py-2 text-sm text-[#4a2c2c] focus:border-pink-700 focus:outline-none focus:ring-2 focus:ring-pink-700/15"
              >
                <option value={1}>Tahap 1</option>
                <option value={2}>Tahap 2</option>
                <option value={3}>Tahap 3</option>
                <option value={4}>Tahap 4</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="form-nilai" className="block text-sm font-medium text-[#4a2c2c]">
              Nilai Pencairan (Rp) <span className="text-rose-700">*</span>
            </label>
            <div className="mt-1.5 flex items-center gap-3">
              <input
                id="form-nilai"
                type="text"
                inputMode="numeric"
                required
                value={nilaiRaw}
                onChange={(e) => setNilaiRaw(e.target.value.replace(/[^\d]/g, ''))}
                placeholder="Contoh: 250000000"
                className="block w-full rounded-lg border border-[#dcc7c7] bg-white px-3 py-2 text-sm font-mono tabular-nums text-[#4a2c2c] placeholder:text-[#a68585] focus:border-pink-700 focus:outline-none focus:ring-2 focus:ring-pink-700/15"
              />
              <span className="text-xs font-mono tabular-nums text-[#785454] whitespace-nowrap shrink-0">
                {parsedNilai > 0 ? formatRupiah(parsedNilai) : 'Rp 0'}
              </span>
            </div>
          </div>

          <div>
            <label htmlFor="form-catatan" className="block text-sm font-medium text-[#4a2c2c]">
              Catatan Pengajuan
            </label>
            <textarea
              id="form-catatan"
              rows={3}
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
              placeholder="Nomor surat pengantar, keterangan kelengkapan berkas, atau catatan tambahan (opsional)"
              className="mt-1.5 block w-full rounded-lg border border-[#dcc7c7] bg-white px-3 py-2 text-sm text-[#4a2c2c] placeholder:text-[#a68585] focus:border-pink-700 focus:outline-none focus:ring-2 focus:ring-pink-700/15"
            />
          </div>
        </section>

        {/* STEP 3: MANDATORY DATA ACCURACY CHECKBOX */}
        <label className="flex items-start gap-3 rounded-xl border border-[#e7cfcf] bg-[#fffafa] p-3.5 text-sm text-[#4a2c2c] cursor-pointer hover:border-pink-300 transition-colors">
          <input
            type="checkbox"
            checked={dataGuaranteed}
            onChange={(e) => setDataGuaranteed(e.target.checked)}
            disabled={busy}
            className="mt-0.5 h-4 w-4 accent-pink-800 shrink-0"
          />
          <span className="text-xs sm:text-sm leading-relaxed">
            Saya menyatakan telah memeriksa seluruh data hasil pembacaan PDF maupun isian manual di atas,
            dan <strong>menjamin semua data adalah benar</strong> serta sesuai dengan dokumen resmi.
          </span>
        </label>

        {isSubmitting && submitStepLabel && (
          <div className="flex items-center gap-2 rounded-lg border border-pink-200 bg-pink-50 px-3.5 py-2.5 text-xs font-medium text-pink-900">
            <Loader2 className="h-4 w-4 animate-spin shrink-0" />
            <span>{submitStepLabel}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 border-t border-[#f2e5ea] pt-4">
          <button
            type="button"
            onClick={resetAndClose}
            disabled={busy}
            className="btn-secondary"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={busy || !dataGuaranteed}
            className="btn-primary px-5"
          >
            {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>
              {isSubmitting ? 'Memproses...' : 'Kirim Pengajuan'}
            </span>
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
