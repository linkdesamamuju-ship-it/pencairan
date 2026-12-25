import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Plus,
  RefreshCcw,
  ShieldAlert,
  Trash2,
  UserCog,
  Users,
} from 'lucide-react';
import type { LocalAccountPublic } from '../types.ts';
import { formatDateTime, ROLE_LABELS } from '../lib/formatters.ts';
import {
  ConfirmModal,
  EmptyState,
  ModalShell,
  NoticeBanner,
  TableSkeleton,
} from './UiPrimitives.tsx';

const ALL_ROLES: { value: 'pmd' | 'kaban' | 'pptk'; label: string }[] = [
  { value: 'pmd', label: 'Operator PMD (Pengajuan & Unggah PDF)' },
  { value: 'kaban', label: 'Kepala Badan BPKAD (Persetujuan Tahap 1)' },
  { value: 'pptk', label: 'PPTK BPKAD (Verifikasi Siap SPP SIPD)' },
];

export function AkunDesaView({
  accounts,
  loading,
  onCreate,
  onResetPassword,
  onResetGoogle,
  onDelete,
  onOpenDelegation,
}: {
  accounts: LocalAccountPublic[];
  loading: boolean;
  onCreate: (payload: {
    username: string;
    role: 'pmd' | 'kaban' | 'pptk';
  }) => Promise<{ item: LocalAccountPublic; generated_password: string }>;
  onResetPassword: (id: string) => Promise<{ generated_password: string }>;
  onResetGoogle: (
    id: string,
    replaceOfficial: boolean
  ) => Promise<{ item: LocalAccountPublic; generated_password?: string }>;
  onDelete: (id: string) => Promise<void>;
  onOpenDelegation: () => void;
}) {
  const takenRoles = useMemo(
    () => new Set(accounts.map((a) => a.role)),
    [accounts]
  );

  const firstAvailableRole = useMemo(() => {
    const found = ALL_ROLES.find((r) => !takenRoles.has(r.value));
    return found?.value || 'pmd';
  }, [takenRoles]);

  const allRolesFilled = takenRoles.size >= ALL_ROLES.length;

  const [createOpen, setCreateOpen] = useState(false);
  const [username, setUsername] = useState('');
  const [role, setRole] = useState<'pmd' | 'kaban' | 'pptk'>('pmd');
  const [creating, setCreating] = useState(false);

  const [resetPwdTarget, setResetPwdTarget] = useState<LocalAccountPublic | null>(null);
  const [resettingPwd, setResettingPwd] = useState(false);

  const [resetGoogleTarget, setResetGoogleTarget] = useState<LocalAccountPublic | null>(null);
  const [replaceOfficial, setReplaceOfficial] = useState(true);
  const [resettingGoogle, setResettingGoogle] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<LocalAccountPublic | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [credentialModal, setCredentialModal] = useState<{
    title: string;
    subtitle: string;
    username: string;
    roleLabel: string;
    password: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<'pwd' | 'all' | null>(null);

  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; msg: string } | null>(null);

  const openCreateModal = () => {
    setRole(firstAvailableRole);
    setUsername('');
    setFeedback(null);
    setCreateOpen(true);
  };

  const handleCopy = async (text: string, which: 'pwd' | 'all') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(which);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setFeedback({
        tone: 'error',
        msg: 'Tidak dapat menyalin otomatis. Silakan blok dan salin kata sandi secara manual.',
      });
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setFeedback(null);
    try {
      const cleanUser = username.trim().toLowerCase();
      const res = await onCreate({ username: cleanUser, role });
      setCreateOpen(false);
      setUsername('');
      setCredentialModal({
        title: 'Akun Baru Berhasil Dibuat',
        subtitle:
          'Catat dan serahkan kredensial ini kepada pejabat terkait. Kata sandi hanya ditampilkan satu kali. Saat login pertama, pejabat wajib melengkapi profil sendiri dan disarankan menautkan Akun Google.',
        username: res.item.username,
        roleLabel: ROLE_LABELS[res.item.role],
        password: res.generated_password,
      });
      setFeedback({
        tone: 'success',
        msg: `Akun "${res.item.username}" (${ROLE_LABELS[res.item.role]}) berhasil dibuat dengan kata sandi otomatis.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Gagal membuat akun lokal.',
      });
    } finally {
      setCreating(false);
    }
  };

  const handleResetPwdConfirm = async () => {
    if (!resetPwdTarget) return;
    setResettingPwd(true);
    setFeedback(null);
    try {
      const res = await onResetPassword(resetPwdTarget.id);
      const target = resetPwdTarget;
      setResetPwdTarget(null);
      setCredentialModal({
        title: 'Kata Sandi Berhasil Direset',
        subtitle:
          'Semua sesi login lama akun ini telah diakhiri. Kata sandi sementara dibuat otomatis dan hanya ditampilkan satu kali. Saat login pertama, pengguna wajib memperbarui kata sandi ini.',
        username: target.username,
        roleLabel: ROLE_LABELS[target.role],
        password: res.generated_password,
      });
      setFeedback({
        tone: 'success',
        msg: `Kata sandi akun "${target.username}" berhasil direset otomatis.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Gagal mereset kata sandi.',
      });
    } finally {
      setResettingPwd(false);
    }
  };

  const handleResetGoogleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetGoogleTarget) return;
    setResettingGoogle(true);
    setFeedback(null);
    try {
      const res = await onResetGoogle(resetGoogleTarget.id, replaceOfficial);
      const target = resetGoogleTarget;
      setResetGoogleTarget(null);
      if (res.generated_password) {
        setCredentialModal({
          title: 'Siap untuk Pejabat Baru',
          subtitle:
            'Tautan Google lama dilepas, seluruh sesi lama diakhiri, dan identitas pejabat lama tetap tersimpan permanen di riwayat sebelumnya. Berikan kata sandi baru ini kepada pejabat pengganti.',
          username: res.item.username,
          roleLabel: ROLE_LABELS[res.item.role],
          password: res.generated_password,
        });
      }
      setFeedback({
        tone: 'success',
        msg: replaceOfficial
          ? `Pergantian pejabat pada akun "${target.username}" selesai. Riwayat & e-Kinerja pejabat lama tetap utuh.`
          : `Tautan Google akun "${target.username}" berhasil dilepas dan sesi aktif diakhiri.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Gagal mereset akun Google.',
      });
    } finally {
      setResettingGoogle(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setFeedback(null);
    try {
      await onDelete(deleteTarget.id);
      setFeedback({
        tone: 'success',
        msg: `Akun lokal "${deleteTarget.username}" berhasil dihapus. Riwayat aktivitas sebelumnya tetap tersimpan.`,
      });
      setDeleteTarget(null);
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Gagal menghapus akun.',
      });
    } finally {
      setDeleting(false);
    }
  };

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
            Kelola Akun Peran (Khusus Admin Utama)
          </h2>
          <p className="text-xs text-[#6f535f] mt-0.5">
            Setiap peran hanya memiliki 1 akun aktif. Kata sandi dibuat otomatis oleh sistem, dan identitas pejabat diisi sendiri oleh pemilik akun saat login pertama.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenDelegation}
            className="btn-soft py-2 px-3 text-xs whitespace-nowrap"
          >
            <UserCog className="h-3.5 w-3.5" />
            <span>Delegasi Kaban</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            disabled={allRolesFilled}
            title={
              allRolesFilled
                ? 'Semua peran (PMD, Kepala Badan, PPTK) sudah memiliki akun aktif'
                : 'Buat akun peran baru'
            }
            className="btn-primary py-2 px-3.5 text-xs whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Buat Akun Peran</span>
          </button>
        </div>
      </div>

      {allRolesFilled && (
        <NoticeBanner
          tone="info"
          message="Ketiga peran utama (Operator PMD, Kepala Badan, dan PPTK) sudah memiliki masing-masing 1 akun aktif untuk mencegah peran ganda. Apabila terjadi pergantian pejabat, gunakan tombol Reset Google pada baris akun terkait."
        />
      )}

      <div className="surface-card overflow-hidden">
        {loading ? (
          <TableSkeleton rows={3} cols={6} />
        ) : accounts.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Users}
              title="Belum Ada Akun Peran"
              description="Buat akun untuk Operator PMD, Kepala Badan BPKAD, dan PPTK BPKAD. Admin cukup mengisi username dan peran; kata sandi dibuat otomatis oleh sistem."
              actionLabel="Buat Akun Pertama"
              onAction={openCreateModal}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#eedee4] text-left text-sm">
              <thead className="bg-[#fdf4f8] text-xs font-semibold text-[#6f4457]">
                <tr>
                  <th className="px-4 py-3">Username</th>
                  <th className="px-4 py-3">Pejabat / Profil</th>
                  <th className="px-4 py-3">Peran</th>
                  <th className="px-4 py-3">Tautan Google</th>
                  <th className="px-4 py-3 whitespace-nowrap">Diperbarui</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f3e6eb]">
                {accounts.map((acc) => (
                  <tr key={acc.id} className="transition-colors hover:bg-[#fdf8fa]">
                    <td className="px-4 py-3 font-mono font-semibold text-[#361f29]">
                      {acc.username}
                    </td>
                    <td className="px-4 py-3 text-[#361f29]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{acc.display_name}</span>
                        {!acc.profile_completed && (
                          <span className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-1.5 py-0.5">
                            Wajib diisi saat login
                          </span>
                        )}
                      </div>
                      {(acc.jabatan || acc.nip) && (
                        <p className="text-xs text-[#6f535f] mt-0.5">
                          {[acc.jabatan, acc.nip ? `NIP: ${acc.nip}` : '']
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold text-pink-800 whitespace-nowrap">
                      {ROLE_LABELS[acc.role]}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {acc.linked_google_email ? (
                        <span className="font-mono text-emerald-800">
                          {acc.linked_google_email}
                        </span>
                      ) : (
                        <span className="text-[#9b7c89]">Belum ditautkan</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#6f535f] tabular-nums whitespace-nowrap">
                      {formatDateTime(acc.updated_at)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setResetPwdTarget(acc)}
                          className="btn-secondary py-1 px-2.5 text-xs"
                          title="Buat kata sandi baru otomatis"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          <span>Reset Sandi</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setReplaceOfficial(true);
                            setResetGoogleTarget(acc);
                          }}
                          className="inline-flex items-center gap-1 rounded-[10px] border border-amber-200 bg-amber-50/85 px-2.5 py-1 text-xs font-semibold text-amber-900 transition-all hover:bg-amber-100 hover:-translate-y-0.5 cursor-pointer"
                          title="Lepas tautan Google / Pergantian Pejabat"
                        >
                          <RefreshCcw className="h-3.5 w-3.5" />
                          <span>Reset Google</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(acc)}
                          className="btn-danger-outline p-1.5"
                          title="Hapus akun"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Account Modal (username + role ONLY, password auto-generated by server) */}
      <ModalShell
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Buat Akun Peran Baru"
        subtitle="Kata sandi awal dibuat otomatis oleh sistem. Identitas lengkap diisi sendiri oleh pejabat saat login pertama."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label htmlFor="acc-username" className="block text-sm font-medium text-[#4a2c2c]">
              Username
            </label>
            <input
              id="acc-username"
              type="text"
              required
              minLength={3}
              pattern="[a-zA-Z0-9._-]+"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Contoh: operator.pmd"
              className="mt-1.5 block w-full rounded-lg border border-[#dcc7c7] bg-white px-3 py-2 text-sm text-[#4a2c2c] focus:border-pink-700 focus:outline-none"
            />
            <p className="mt-1 text-xs text-[#785454]">
              Hanya huruf, angka, titik, garis bawah, atau tanda hubung.
            </p>
          </div>
          <div>
            <label htmlFor="acc-role" className="block text-sm font-medium text-[#4a2c2c]">
              Peran
            </label>
            <select
              id="acc-role"
              value={role}
              onChange={(e) => setRole(e.target.value as 'pmd' | 'kaban' | 'pptk')}
              className="mt-1.5 block w-full rounded-lg border border-[#dcc7c7] bg-white px-3 py-2 text-sm text-[#4a2c2c] focus:border-pink-700 focus:outline-none"
            >
              {ALL_ROLES.map((r) => (
                <option key={r.value} value={r.value} disabled={takenRoles.has(r.value)}>
                  {r.label}
                  {takenRoles.has(r.value) ? ' — sudah ada akun aktif' : ''}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-[#785454]">
              Setiap peran hanya boleh memiliki 1 akun aktif (tidak dapat ganda).
            </p>
          </div>
          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="btn-secondary"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={creating || takenRoles.has(role)}
              className="btn-primary"
            >
              {creating ? 'Membuat...' : 'Buat Akun & Sandi Otomatis'}
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Reset Password Confirm Modal (auto-generated) */}
      <ConfirmModal
        open={Boolean(resetPwdTarget)}
        title="Reset Kata Sandi Otomatis?"
        description={
          resetPwdTarget
            ? `Sistem akan membuat kata sandi baru secara otomatis untuk "${resetPwdTarget.username}" (${ROLE_LABELS[resetPwdTarget.role]}) dan mengakhiri seluruh sesi login aktif akun tersebut.`
            : ''
        }
        confirmLabel="Buat Sandi Baru"
        loading={resettingPwd}
        onConfirm={handleResetPwdConfirm}
        onCancel={() => setResetPwdTarget(null)}
      />

      {/* Reset Google / Official Handover Modal */}
      <ModalShell
        open={Boolean(resetGoogleTarget)}
        onClose={() => setResetGoogleTarget(null)}
        title={`Reset Akun Google — ${resetGoogleTarget?.username || ''}`}
        subtitle="Lepas tautan Google akun ini untuk keamanan atau saat terjadi pergantian pejabat."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleResetGoogleConfirm} className="space-y-4">
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 flex gap-2.5">
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
            <div className="leading-relaxed">
              <p className="font-semibold">Tautan Google saat ini:</p>
              <p className="font-mono mt-0.5">
                {resetGoogleTarget?.linked_google_email || 'Belum ditautkan'}
              </p>
            </div>
          </div>

          <label className="flex items-start gap-2.5 rounded-lg border border-[#ebd8d8] bg-[#fffafa] p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={replaceOfficial}
              onChange={(e) => setReplaceOfficial(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-[#dcc7c7] text-pink-800 focus:ring-pink-700"
            />
            <span className="text-xs leading-relaxed text-[#4a2c2c]">
              <strong className="block font-semibold">
                Sekaligus siapkan untuk pejabat baru
              </strong>
              Melepas tautan Google, mengosongkan profil lama agar pejabat baru mengisi data sendiri saat login pertama, membuat kata sandi baru otomatis, serta memisahkan rekap e-Kinerja. <strong>Seluruh riwayat aktivitas pejabat lama tetap tercatat dengan identitas lama.</strong>
            </span>
          </label>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setResetGoogleTarget(null)}
              disabled={resettingGoogle}
              className="btn-secondary"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={resettingGoogle}
              className="btn-primary"
            >
              {resettingGoogle
                ? 'Memproses...'
                : replaceOfficial
                  ? 'Reset & Siapkan Pejabat Baru'
                  : 'Lepas Tautan Google'}
            </button>
          </div>
        </form>
      </ModalShell>

      {/* One-time Auto-generated Credential Display Modal */}
      <ModalShell
        open={Boolean(credentialModal)}
        onClose={() => {
          setCredentialModal(null);
          setCopiedKey(null);
        }}
        title={credentialModal?.title || 'Kredensial Akun'}
        subtitle={credentialModal?.subtitle}
        maxWidthClass="max-w-md"
      >
        {credentialModal && (
          <div className="space-y-4">
            <div className="rounded-xl border border-[#ebd8d8] bg-[#fffafa] p-4 space-y-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#785454]">Peran</span>
                <span className="font-semibold text-pink-900">
                  {credentialModal.roleLabel}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#785454]">Username</span>
                <span className="font-mono font-semibold text-[#4a2c2c]">
                  {credentialModal.username}
                </span>
              </div>
              <div className="border-t border-[#f0e2e2] pt-3">
                <span className="text-xs text-[#785454] block">
                  Kata Sandi Sementara (tampil 1 kali)
                </span>
                <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg border border-[#dcc7c7] bg-white px-3 py-2">
                  <span className="font-mono text-base font-bold tracking-wide text-[#4a2c2c] select-all">
                    {credentialModal.password}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(credentialModal.password, 'pwd')}
                    className="inline-flex items-center gap-1 rounded-md border border-[#e3d0d0] px-2 py-1 text-xs font-medium text-[#4a2c2c] hover:bg-[#fdf2f2]"
                  >
                    {copiedKey === 'pwd' ? (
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
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={() =>
                  handleCopy(
                    `Akun Pencairan Desa Kab. Mamuju\nPeran: ${credentialModal.roleLabel}\nUsername: ${credentialModal.username}\nKata Sandi: ${credentialModal.password}`,
                    'all'
                  )
                }
                className="btn-secondary text-xs"
              >
                {copiedKey === 'all' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-700" />
                    <span>Semua Disalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Salin Semua Info</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setCredentialModal(null);
                  setCopiedKey(null);
                }}
                className="btn-primary"
              >
                Selesai
              </button>
            </div>
          </div>
        )}
      </ModalShell>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Hapus Akun Lokal?"
        description={
          deleteTarget
            ? `Akun "${deleteTarget.username}" (${ROLE_LABELS[deleteTarget.role]}) akan dihapus permanen dan tidak dapat masuk lagi ke sistem. Catatan aktivitas sebelumnya tetap tersimpan.`
            : ''
        }
        confirmLabel="Ya, Hapus Akun"
        destructive
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
