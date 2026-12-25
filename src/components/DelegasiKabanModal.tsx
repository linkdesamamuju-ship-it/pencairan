import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Loader2,
  ShieldAlert,
  Trash2,
  UserCog,
} from 'lucide-react';
import type { KabanDelegationPublic } from '../types.ts';
import { apiFetch } from '../lib/api.ts';
import { formatDateTime } from '../lib/formatters.ts';
import { ConfirmModal, ModalShell, NoticeBanner } from './UiPrimitives.tsx';

export function DelegasiKabanModal({
  open,
  onClose,
  onChanged,
}: {
  open: boolean;
  onClose: () => void;
  onChanged?: () => Promise<void> | void;
}) {
  const [loading, setLoading] = useState(false);
  const [delegation, setDelegation] = useState<KabanDelegationPublic | null>(null);

  const [username, setUsername] = useState('');
  const [googleEmail, setGoogleEmail] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [revokeOpen, setRevokeOpen] = useState(false);
  const [revoking, setRevoking] = useState(false);

  const [generatedPwd, setGeneratedPwd] = useState<{
    username: string;
    password: string;
    google_email?: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; msg: string } | null>(null);

  const loadDelegation = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ delegation: KabanDelegationPublic | null }>(
        '/api/delegasi-kaban'
      );
      setDelegation(res.delegation);
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Gagal memuat status delegasi.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      setFeedback(null);
      setGeneratedPwd(null);
      setCopied(false);
      void loadDelegation();
    }
  }, [open, loadDelegation]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{
        delegation: KabanDelegationPublic;
        generated_password: string;
      }>('/api/delegasi-kaban', {
        method: 'POST',
        body: JSON.stringify({
          username: username.trim().toLowerCase(),
          google_email: googleEmail.trim().toLowerCase(),
          expires_at: expiresAt,
          note: note.trim(),
        }),
      });
      setDelegation(res.delegation);
      setGeneratedPwd({
        username: res.delegation.username,
        password: res.generated_password,
        google_email: res.delegation.google_email,
      });
      setUsername('');
      setGoogleEmail('');
      setExpiresAt('');
      setNote('');
      setFeedback({
        tone: 'success',
        msg: `Delegasi Plh. Kepala Badan untuk "${res.delegation.username}" berhasil diaktifkan.`,
      });
      await onChanged?.();
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Gagal membuat delegasi Kepala Badan.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevoke = async () => {
    setRevoking(true);
    setFeedback(null);
    try {
      await apiFetch('/api/delegasi-kaban', { method: 'DELETE' });
      setDelegation(null);
      setRevokeOpen(false);
      setGeneratedPwd(null);
      setFeedback({
        tone: 'success',
        msg: 'Delegasi wewenang Kepala Badan berhasil dicabut dan semua sesi delegasi telah diakhiri.',
      });
      await onChanged?.();
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Gagal mencabut delegasi.',
      });
    } finally {
      setRevoking(false);
    }
  };

  const handleCopyPwd = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setFeedback({
        tone: 'error',
        msg: 'Tidak dapat menyalin otomatis. Silakan salin kata sandi secara manual.',
      });
    }
  };

  return (
    <>
      <ModalShell
        open={open}
        onClose={onClose}
        title="Delegasi Wewenang Kepala Badan (Plh.)"
        subtitle="Tunjuk maksimal 1 pejabat pengganti (mis. Sekretaris Badan) untuk memproses persetujuan pengajuan. Aktivitas delegasi tercatat permanen atas nama Plh."
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-4">
          {feedback && (
            <NoticeBanner
              tone={feedback.tone}
              message={feedback.msg}
              onDismiss={() => setFeedback(null)}
            />
          )}

          {generatedPwd && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-2.5 text-xs text-emerald-950">
              <p className="font-semibold">
                Kredensial Delegasi (tampil 1 kali):
              </p>
              <div className="flex items-center justify-between gap-2">
                <span>Username:</span>
                <span className="font-mono font-bold">{generatedPwd.username}</span>
              </div>
              {generatedPwd.google_email && (
                <div className="flex items-center justify-between gap-2">
                  <span>Email Google:</span>
                  <span className="font-mono">{generatedPwd.google_email}</span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-white px-3 py-2">
                <span className="font-mono text-sm font-bold text-[#4a2c2c] select-all">
                  {generatedPwd.password}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopyPwd(generatedPwd.password)}
                  className="inline-flex items-center gap-1 rounded-md border border-[#e3d0d0] px-2 py-1 text-xs font-medium text-[#4a2c2c] hover:bg-[#fdf2f2]"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-700" />
                      <span>Disalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Salin</span>
                    </>
                  )}
                </button>
              </div>
              <p className="text-[11px] leading-relaxed text-emerald-900">
                Saat login pertama, pejabat delegasi wajib mengisi identitas diri sendiri (Nama Lengkap, NIP, Jabatan) dan dianjurkan menautkan Akun Google jika belum diisi.
              </p>
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center py-8 text-sm text-[#785454] gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Memuat data delegasi...</span>
            </div>
          ) : delegation ? (
            <div className="rounded-xl border border-[#ebd8d8] bg-[#fffafa] p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-pink-900 flex items-center gap-1.5">
                    <UserCog className="h-3.5 w-3.5" />
                    <span>Delegasi Aktif Saat Ini</span>
                  </p>
                  <p className="mt-1 text-sm font-bold text-[#4a2c2c]">
                    {delegation.display_name}
                  </p>
                  <p className="text-xs font-mono text-[#785454]">
                    Username: {delegation.username}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRevokeOpen(true)}
                  className="btn-danger-outline py-1.5 px-2.5 shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Cabut</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs border-t border-[#f0e2e2] pt-3 text-[#6b4747]">
                <div>
                  <span className="text-[#9a7676] block">Status Profil</span>
                  <span className="font-medium text-[#4a2c2c]">
                    {delegation.profile_completed ? 'Sudah dilengkapi' : 'Menunggu login pertama'}
                  </span>
                </div>
                <div>
                  <span className="text-[#9a7676] block">Akun Google</span>
                  <span className="font-mono break-all">
                    {delegation.google_email || 'Belum ditautkan'}
                  </span>
                </div>
                <div>
                  <span className="text-[#9a7676] block">Berlaku Sampai</span>
                  <span className="font-medium text-[#4a2c2c]">
                    {delegation.expires_at || 'Sampai dicabut manual'}
                  </span>
                </div>
                <div>
                  <span className="text-[#9a7676] block">Dibuat</span>
                  <span>{formatDateTime(delegation.created_at)}</span>
                </div>
                {delegation.note && (
                  <div className="sm:col-span-2">
                    <span className="text-[#9a7676] block">Catatan / Surat Tugas</span>
                    <span className="text-[#4a2c2c]">{delegation.note}</span>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <form onSubmit={handleCreate} className="space-y-4">
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 flex gap-2">
                <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
                <p className="leading-relaxed">
                  Hanya 1 delegasi Kepala Badan yang dapat aktif pada satu waktu. Kata sandi awal dibuat otomatis oleh sistem. Pejabat delegasi tidak dapat mengakses menu Admin atau membuat delegasi lanjutan.
                </p>
              </div>

              <div>
                <label htmlFor="del-username" className="block text-sm font-medium text-[#4a2c2c]">
                  Username Delegasi <span className="text-rose-700">*</span>
                </label>
                <input
                  id="del-username"
                  type="text"
                  required
                  minLength={3}
                  pattern="[a-zA-Z0-9._-]+"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Contoh: plh.kaban"
                  className="mt-1.5 block w-full rounded-lg border border-[#dcc7c7] bg-white px-3 py-2 text-sm text-[#4a2c2c] focus:border-pink-700 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="del-google" className="block text-sm font-medium text-[#4a2c2c]">
                  Email Google (Opsional)
                </label>
                <input
                  id="del-google"
                  type="email"
                  value={googleEmail}
                  onChange={(e) => setGoogleEmail(e.target.value)}
                  placeholder="Contoh: sekban@gmail.com"
                  className="mt-1.5 block w-full rounded-lg border border-[#dcc7c7] bg-white px-3 py-2 text-sm text-[#4a2c2c] focus:border-pink-700 focus:outline-none"
                />
                <p className="mt-1 text-xs text-[#785454]">
                  Boleh dikosongkan; pejabat delegasi dapat menautkan sendiri setelah login pertama.
                </p>
              </div>

              <div>
                <label htmlFor="del-expires" className="block text-sm font-medium text-[#4a2c2c]">
                  Berlaku Sampai Tanggal (Opsional)
                </label>
                <input
                  id="del-expires"
                  type="date"
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                  className="mt-1.5 block w-full rounded-lg border border-[#dcc7c7] bg-white px-3 py-2 text-sm text-[#4a2c2c] focus:border-pink-700 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="del-note" className="block text-sm font-medium text-[#4a2c2c]">
                  Nomor / Catatan Surat Tugas (Opsional)
                </label>
                <input
                  id="del-note"
                  type="text"
                  maxLength={500}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Contoh: ST No. 800/123/BPKAD"
                  className="mt-1.5 block w-full rounded-lg border border-[#dcc7c7] bg-white px-3 py-2 text-sm text-[#4a2c2c] focus:border-pink-700 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="btn-secondary"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="btn-primary"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>{submitting ? 'Membuat...' : 'Aktifkan Delegasi'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </ModalShell>

      <ConfirmModal
        open={revokeOpen}
        title="Cabut Delegasi Kepala Badan?"
        description="Akun delegasi akan segera dinonaktifkan dan seluruh sesi aktifnya diakhiri. Catatan persetujuan sebelumnya tetap tersimpan atas nama Plh."
        confirmLabel="Ya, Cabut Delegasi"
        destructive
        loading={revoking}
        onConfirm={handleRevoke}
        onCancel={() => setRevokeOpen(false)}
      />
    </>
  );
}
