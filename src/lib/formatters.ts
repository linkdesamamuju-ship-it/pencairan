import type { JenisPencairan, StatusPengajuan, UserRole } from '../types.ts';

export function formatRupiah(value: number): string {
  const num = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(num);
}

export function formatNumber(value: number): string {
  const num = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('id-ID').format(num);
}

export function formatDateTime(iso: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatDateOnly(iso: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(d);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const STATUS_LABELS: Record<StatusPengajuan, string> = {
  MENUNGGU_KABAN: 'Menunggu Kaban',
  MENUNGGU_PPTK: 'Menunggu PPTK',
  DISETUJUI: 'Disetujui (Siap SPP SIPD)',
  DITOLAK: 'Ditolak',
};

export const STATUS_SHORT_LABELS: Record<StatusPengajuan, string> = {
  MENUNGGU_KABAN: 'Menunggu Kaban',
  MENUNGGU_PPTK: 'Menunggu PPTK',
  DISETUJUI: 'Siap SPP SIPD',
  DITOLAK: 'Ditolak',
};

export const STATUS_TEXT_CLASS: Record<StatusPengajuan, string> = {
  MENUNGGU_KABAN: 'text-amber-800',
  MENUNGGU_PPTK: 'text-sky-800',
  DISETUJUI: 'text-emerald-800',
  DITOLAK: 'text-rose-800',
};

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Super Admin',
  pmd: 'Operator PMD',
  kaban: 'Kepala Badan BPKAD',
  pptk: 'PPTK BPKAD',
};

export const JENIS_OPTIONS: { value: JenisPencairan; label: string }[] = [
  { value: 'ADD', label: 'ADD — Alokasi Dana Desa' },
  { value: 'DD', label: 'DD — Dana Desa' },
  { value: 'SILTAP', label: 'SILTAP — Penghasilan Tetap' },
  { value: 'BLT', label: 'BLT — Bantuan Langsung Tunai' },
  { value: 'BHP', label: 'BHP — Bagi Hasil Pajak' },
];

export const JENIS_LIST: JenisPencairan[] = ['ADD', 'DD', 'SILTAP', 'BLT', 'BHP'];

export function cleanVillageName(raw: string): string {
  return raw
    .trim()
    .replace(/^(desa|kelurahan|kel\.?)\s+/i, '')
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

export function cleanKecamatanName(raw: string): string {
  return raw
    .trim()
    .replace(/^(kecamatan|kec\.?)\s+/i, '')
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

export function isValidHttpsUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr.trim());
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function sanitizeExcelCell(raw: string | undefined | null): string {
  const str = String(raw ?? '');
  if (!str || str === '-') return str;
  const trimmedStart = str.trimStart();
  if (/^[=+@\t\r]/.test(trimmedStart) || (trimmedStart.startsWith('-') && trimmedStart.length > 1)) {
    return `'${str}`;
  }
  return str;
}
