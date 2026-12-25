import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileSearch,
  X,
  XCircle,
} from 'lucide-react';
import type { StatusPengajuan } from '../types.ts';
import { STATUS_SHORT_LABELS } from '../lib/formatters.ts';

export function StatusText({ status, full = false }: { status: StatusPengajuan; full?: boolean }) {
  const label = full
    ? status === 'MENUNGGU_KABAN'
      ? 'Menunggu Persetujuan Kepala Badan'
      : status === 'MENUNGGU_PPTK'
      ? 'Menunggu Verifikasi PPTK'
      : status === 'DISETUJUI'
      ? 'Disetujui (Siap SPP SIPD)'
      : 'Ditolak'
    : STATUS_SHORT_LABELS[status];

  if (status === 'DISETUJUI') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 whitespace-nowrap">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        {label}
      </span>
    );
  }
  if (status === 'MENUNGGU_PPTK') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-800 whitespace-nowrap">
        <FileSearch className="h-3.5 w-3.5 shrink-0" />
        {label}
      </span>
    );
  }
  if (status === 'DITOLAK') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-800 whitespace-nowrap">
        <XCircle className="h-3.5 w-3.5 shrink-0" />
        {label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 whitespace-nowrap">
      <Clock className="h-3.5 w-3.5 shrink-0" />
      {label}
    </span>
  );
}

export function NoticeBanner({
  tone,
  message,
  onDismiss,
}: {
  tone: 'error' | 'success' | 'info' | 'warning';
  message: string;
  onDismiss?: () => void;
}) {
  const styles = {
    error: 'bg-rose-50 border-rose-200 text-rose-900',
    success: 'bg-emerald-50 border-emerald-200 text-emerald-900',
    info: 'bg-sky-50 border-sky-200 text-sky-900',
    warning: 'bg-amber-50 border-amber-200 text-amber-900',
  }[tone];

  const Icon =
    tone === 'success' ? CheckCircle2 : AlertCircle;

  return (
    <div
      role="alert"
      className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${styles}`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <Icon className="h-4 w-4 mt-0.5 shrink-0" />
        <p className="leading-relaxed break-words">{message}</p>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="p-0.5 rounded hover:bg-black/5 shrink-0"
          aria-label="Tutup pemberitahuan"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Ya, Lanjutkan',
  cancelLabel = 'Batal',
  destructive = false,
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#361f29]/45 p-4 backdrop-blur-[3px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#eedee4] bg-white p-6 shadow-[0_24px_60px_-20px_rgba(54,31,41,0.3)]">
        <h3
          id="confirm-modal-title"
          className="font-display text-lg font-bold text-[#361f29]"
        >
          {title}
        </h3>
        <p className="mt-2 text-sm leading-relaxed text-[#6f535f]">
          {description}
        </p>
        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="btn-secondary whitespace-nowrap shrink-0"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`whitespace-nowrap shrink-0 ${
              destructive
                ? 'inline-flex items-center justify-center rounded-[10px] bg-gradient-to-br from-rose-600 to-rose-800 px-4 py-2 text-[13px] font-semibold text-white shadow-sm transition-all hover:brightness-105 disabled:opacity-55 cursor-pointer'
                : 'btn-primary'
            }`}
          >
            {loading ? 'Memproses...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ModalShell({
  open,
  title,
  subtitle,
  maxWidthClass = 'max-w-2xl',
  hideClose = false,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  hideClose?: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#361f29]/45 p-4 backdrop-blur-[3px] overflow-y-auto"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full ${maxWidthClass} max-h-[90vh] flex flex-col rounded-2xl border border-[#eedee4] bg-white shadow-[0_24px_60px_-20px_rgba(54,31,41,0.3)] my-auto`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#f2e5ea] px-6 py-4">
          <div className="min-w-0">
            <h3 className="font-display text-lg font-bold text-[#361f29] leading-snug">
              {title}
            </h3>
            {subtitle && (
              <p className="mt-0.5 text-xs text-[#6f535f]">{subtitle}</p>
            )}
          </div>
          {!hideClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-1.5 text-[#6f535f] transition-colors hover:bg-pink-50 hover:text-[#361f29] shrink-0"
              aria-label="Tutup dialog"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>
        <div className="overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#e2ccd5] bg-[#fffcfd] px-6 py-12 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-pink-50 to-rose-100/80 text-pink-700 shadow-[inset_0_0_0_1px_rgba(244,114,182,0.25)]">
        <Icon className="h-6 w-6" />
      </div>
      <h4 className="mt-4 font-display text-base font-bold text-[#361f29]">{title}</h4>
      <p className="mt-1.5 max-w-md text-sm text-[#6f535f] leading-relaxed">
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="btn-primary mt-5 whitespace-nowrap"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function TableSkeleton({ rows = 5, cols = 6 }: { rows?: number; cols?: number }) {
  return (
    <div className="divide-y divide-[#f3e6eb]">
      {Array.from({ length: rows }).map((_, rIdx) => (
        <div key={rIdx} className="flex items-center gap-4 px-5 py-3.5 animate-pulse">
          {Array.from({ length: cols }).map((__, cIdx) => (
            <div
              key={cIdx}
              className="h-4 rounded-md bg-[#f5e9ee]"
              style={{ width: `${cIdx === 0 ? 18 : 12}%`, flexGrow: cIdx === 1 ? 1 : 0 }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
