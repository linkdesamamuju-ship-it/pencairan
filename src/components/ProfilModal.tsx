import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  Link2,
  Loader2,
  Shield,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import type { AuthUser } from '../types.ts';
import { ROLE_LABELS } from '../lib/formatters.ts';
import { ModalShell, NoticeBanner } from './UiPrimitives.tsx';

export function ProfilModal({
  open,
  user,
  requiredOnboarding = false,
  onClose,
  onSaveProfile,
  onChangePassword,
  onLinkGoogle,
}: {
  open: boolean;
  user: AuthUser;
  requiredOnboarding?: boolean;
  onClose: () => void;
  onSaveProfile: (payload: {
    display_name: string;
    nip: string;
    jabatan: string;
    instansi: string;
    no_hp: string;
  }) => Promise<void>;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  onLinkGoogle: () => Promise<void>;
}) {
  const defaultGenericNames = new Set([
    'operator pmd',
    'kepala badan bpkad',
    'pptk bpkad',
    'plh. kepala badan',
  ]);

  const initialName = () => {
    const raw = (user.displayName || '').trim();
    if (requiredOnboarding && defaultGenericNames.has(raw.toLowerCase())) {
      return '';
    }
    return raw;
  };

  const [displayName, setDisplayName] = useState(initialName);
  const [nip, setNip] = useState(user.nip || '');
  const [jabatan, setJabatan] = useState(user.jabatan || '');
  const [instansi, setInstansi] = useState(user.instansi || '');
  const [noHp, setNoHp] = useState(user.no_hp || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [linkingGoogle, setLinkingGoogle] = useState(false);

  const [showPwdSection, setShowPwdSection] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);

  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; msg: string } | null>(null);

  useEffect(() => {
    if (open) {
      const raw = (user.displayName || '').trim();
      setDisplayName(
        requiredOnboarding && defaultGenericNames.has(raw.toLowerCase()) ? '' : raw
      );
      setNip(user.nip || '');
      setJabatan(user.jabatan || '');
      setInstansi(user.instansi || '');
      setNoHp(user.no_hp || '');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowPwdSection(false);
      setFeedback(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, user.id, requiredOnboarding]);

  const isLocal = user.authProvider === 'local';

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const trimmedName = displayName.trim();
    const trimmedNip = nip.trim();
    const trimmedJabatan = jabatan.trim();

    if (trimmedName.length < 2) {
      setFeedback({ tone: 'error', msg: 'Nama lengkap minimal 2 karakter.' });
      return;
    }
    if (isLocal && !trimmedNip) {
      setFeedback({ tone: 'error', msg: 'NIP wajib diisi oleh pemilik akun.' });
      return;
    }
    if (isLocal && !trimmedJabatan) {
      setFeedback({ tone: 'error', msg: 'Jabatan wajib diisi oleh pemilik akun.' });
      return;
    }

    setSavingProfile(true);
    try {
      await onSaveProfile({
        display_name: trimmedName,
        nip: trimmedNip,
        jabatan: trimmedJabatan,
        instansi: instansi.trim(),
        no_hp: noHp.trim(),
      });
      setFeedback({
        tone: 'success',
        msg: requiredOnboarding
          ? 'Identitas profil berhasil disimpan. Anda kini dapat menggunakan aplikasi.'
          : 'Profil akun Anda berhasil diperbarui.',
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Gagal memperbarui profil.',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleLinkGoogleClick = async () => {
    setFeedback(null);
    setLinkingGoogle(true);
    try {
      await onLinkGoogle();
      setFeedback({
        tone: 'success',
        msg: 'Akun Google berhasil ditautkan. Pada login berikutnya Anda dapat langsung masuk menggunakan tombol "Masuk dengan Google".',
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Gagal menautkan akun Google.',
      });
    } finally {
      setLinkingGoogle(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (newPassword.length < 6) {
      setFeedback({ tone: 'error', msg: 'Kata sandi baru minimal 6 karakter.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({ tone: 'error', msg: 'Konfirmasi kata sandi baru tidak cocok.' });
      return;
    }

    setSavingPwd(true);
    try {
      await onChangePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowPwdSection(false);
      setFeedback({
        tone: 'success',
        msg: 'Kata sandi berhasil diperbarui. Sesi perangkat lain telah diakhiri.',
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Gagal memperbarui kata sandi.',
      });
    } finally {
      setSavingPwd(false);
    }
  };

  const busy = savingProfile || savingPwd || linkingGoogle;

  return (
    <ModalShell
      open={open}
      hideClose={requiredOnboarding}
      onClose={busy || requiredOnboarding ? () => undefined : onClose}
      title={requiredOnboarding ? 'Lengkapi Profil Anda Terlebih Dahulu' : 'Profil Saya'}
      subtitle={
        requiredOnboarding
          ? 'Demi akurasi dokumen pencairan, riwayat audit, dan laporan e-Kinerja, isi identitas asli Anda sebelum melanjutkan.'
          : 'Perbarui identitas pejabat/operator Anda yang tercatat pada dokumen, riwayat audit, dan laporan e-Kinerja.'
      }
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-5">
        {requiredOnboarding && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950 flex gap-2.5">
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
            <p className="leading-relaxed">
              Ini adalah login pertama Anda. Mohon lengkapi <strong>Nama Lengkap, NIP, dan Jabatan</strong>. Catatan aktivitas pejabat sebelumnya tetap tersimpan terpisah dengan identitas lama.
            </p>
          </div>
        )}

        {feedback && (
          <NoticeBanner
            tone={feedback.tone}
            message={feedback.msg}
            onDismiss={() => setFeedback(null)}
          />
        )}

        {/* Read-only identity summary */}
        <div className="rounded-xl border border-[#ebd8d8] bg-[#fffafa] p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <p className="text-[#785454]">Peran / Kewenangan</p>
            <p className="mt-0.5 font-semibold text-pink-900 flex items-center gap-1.5">
              <Shield className="h-3.5 w-3.5 shrink-0" />
              <span>
                {user.is_delegate ? 'Plh. Kepala Badan (Delegasi)' : ROLE_LABELS[user.role]}
              </span>
            </p>
          </div>
          <div>
            <p className="text-[#785454]">Metode Autentikasi</p>
            <p className="mt-0.5 font-medium text-[#4a2c2c]">
              {user.authProvider === 'google'
                ? 'Akun Google (Admin Utama)'
                : user.is_delegate
                  ? 'Akun Delegasi'
                  : 'Akun Peran'}
            </p>
          </div>
          <div className="sm:col-span-2">
            <p className="text-[#785454]">
              {user.authProvider === 'google' ? 'Email Google' : 'Username'}
            </p>
            <p className="mt-0.5 font-mono font-medium text-[#4a2c2c] break-all">
              {user.email || user.username}
            </p>
          </div>
        </div>

        {/* Google Account Linking section (for local & delegate accounts) */}
        {isLocal && !requiredOnboarding && (
          <div className="rounded-xl border border-[#ebd8d8] bg-white p-4 space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#4a2c2c] flex items-center gap-1.5">
                  <Link2 className="h-4 w-4 text-pink-800 shrink-0" />
                  <span>Tautan Akun Google</span>
                </p>
                {user.linked_google_email ? (
                  <p className="mt-1 text-xs text-emerald-800 flex items-center gap-1.5 break-all">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      Terhubung dengan <strong className="font-mono">{user.linked_google_email}</strong>
                    </span>
                  </p>
                ) : (
                  <p className="mt-1 text-xs text-[#785454] leading-relaxed">
                    Dianjurkan menghubungkan Akun Google Anda agar login berikutnya lebih cepat tanpa mengetik kata sandi.
                  </p>
                )}
              </div>
              {!user.linked_google_email && (
                <button
                  type="button"
                  onClick={handleLinkGoogleClick}
                  disabled={busy}
                  className="btn-soft py-1.5 px-3 text-xs whitespace-nowrap shrink-0"
                >
                  {linkingGoogle ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Link2 className="h-3.5 w-3.5" />
                  )}
                  <span>{linkingGoogle ? 'Menautkan...' : 'Hubungkan'}</span>
                </button>
              )}
            </div>
            {user.linked_google_email && (
              <p className="text-[11px] text-[#8a6666]">
                Apabila perlu mengganti email Google atau terjadi pergantian pejabat, hubungi Admin Utama untuk melakukan Reset Akun Google.
              </p>
            )}
          </div>
        )}

        {/* Editable profile form */}
        <form onSubmit={handleProfileSubmit} className="space-y-4">
          <div>
            <label htmlFor="prof-display-name" className="block text-sm font-medium text-[#4a2c2c]">
              Nama Lengkap <span className="text-rose-700">*</span>
            </label>
            <input
              id="prof-display-name"
              type="text"
              required
              minLength={2}
              maxLength={100}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Contoh: Dr. Andi Suryadi, S.STP., M.Si."
              className="mt-1.5 block w-full rounded-lg border border-[#dcc7c7] bg-white px-3 py-2 text-sm text-[#4a2c2c] placeholder:text-[#a68585] focus:border-pink-700 focus:outline-none focus:ring-2 focus:ring-pink-700/15"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prof-nip" className="block text-sm font-medium text-[#4a2c2c]">
                NIP {isLocal && <span className="text-rose-700">*</span>}
              </label>
              <input
                id="prof-nip"
                type="text"
                required={isLocal}
                maxLength={40}
                value={nip}
                onChange={(e) => setNip(e.target.value)}
                placeholder="Contoh: 19800101 200501 1 001"
                className="mt-1.5 block w-full rounded-lg border border-[#dcc7c7] bg-white px-3 py-2 text-sm font-mono text-[#4a2c2c] placeholder:text-[#a68585] focus:border-pink-700 focus:outline-none focus:ring-2 focus:ring-pink-700/15"
              />
            </div>

            <div>
              <label htmlFor="prof-no-hp" className="block text-sm font-medium text-[#4a2c2c]">
                No. HP / WhatsApp
              </label>
              <input
                id="prof-no-hp"
                type="tel"
                maxLength={30}
                value={noHp}
                onChange={(e) => setNoHp(e.target.value)}
                placeholder="Contoh: 0812xxxxxxxx"
                className="mt-1.5 block w-full rounded-lg border border-[#dcc7c7] bg-white px-3 py-2 text-sm font-mono text-[#4a2c2c] placeholder:text-[#a68585] focus:border-pink-700 focus:outline-none focus:ring-2 focus:ring-pink-700/15"
              />
            </div>
          </div>

          <div>
            <label htmlFor="prof-jabatan" className="block text-sm font-medium text-[#4a2c2c]">
              Jabatan {isLocal && <span className="text-rose-700">*</span>}
            </label>
            <input
              id="prof-jabatan"
              type="text"
              required={isLocal}
              maxLength={100}
              value={jabatan}
              onChange={(e) => setJabatan(e.target.value)}
              placeholder="Contoh: Kepala Badan BPKAD / PPTK / Operator PMD"
              className="mt-1.5 block w-full rounded-lg border border-[#dcc7c7] bg-white px-3 py-2 text-sm text-[#4a2c2c] placeholder:text-[#a68585] focus:border-pink-700 focus:outline-none focus:ring-2 focus:ring-pink-700/15"
            />
          </div>

          <div>
            <label htmlFor="prof-instansi" className="block text-sm font-medium text-[#4a2c2c]">
              Unit Kerja / Instansi
            </label>
            <input
              id="prof-instansi"
              type="text"
              maxLength={150}
              value={instansi}
              onChange={(e) => setInstansi(e.target.value)}
              placeholder="Contoh: BPKAD Kabupaten Mamuju / Dinas PMD"
              className="mt-1.5 block w-full rounded-lg border border-[#dcc7c7] bg-white px-3 py-2 text-sm text-[#4a2c2c] placeholder:text-[#a68585] focus:border-pink-700 focus:outline-none focus:ring-2 focus:ring-pink-700/15"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-[#f2e5ea] pt-4">
            {!requiredOnboarding && (
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="btn-secondary"
              >
                Tutup
              </button>
            )}
            <button
              type="submit"
              disabled={busy}
              className="btn-primary"
            >
              {savingProfile ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <UserCheck className="h-4 w-4" />
              )}
              <span>
                {savingProfile
                  ? 'Menyimpan...'
                  : requiredOnboarding
                    ? 'Simpan Profil & Lanjutkan'
                    : 'Simpan Profil'}
              </span>
            </button>
          </div>
        </form>

        {/* Self-service password change for local/delegate accounts */}
        {isLocal && !requiredOnboarding && (
          <div className="border-t border-[#f0e2e2] pt-4 space-y-3">
            <button
              type="button"
              onClick={() => {
                setShowPwdSection((v) => !v);
                setFeedback(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-pink-800 hover:underline"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>{showPwdSection ? 'Tutup Ubah Kata Sandi' : 'Ubah Kata Sandi Akun Saya'}</span>
            </button>

            {showPwdSection && (
              <form
                onSubmit={handlePasswordSubmit}
                className="rounded-xl border border-[#ebd8d8] bg-[#fffafa] p-4 space-y-3"
              >
                <div>
                  <label htmlFor="prof-cur-pwd" className="block text-xs font-medium text-[#4a2c2c]">
                    Kata Sandi Saat Ini
                  </label>
                  <input
                    id="prof-cur-pwd"
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="mt-1 block w-full rounded-lg border border-[#dcc7c7] bg-white px-3 py-2 text-sm text-[#4a2c2c] focus:border-pink-700 focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="prof-new-pwd" className="block text-xs font-medium text-[#4a2c2c]">
                      Kata Sandi Baru
                    </label>
                    <input
                      id="prof-new-pwd"
                      type="password"
                      required
                      minLength={6}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimal 6 karakter"
                      className="mt-1 block w-full rounded-lg border border-[#dcc7c7] bg-white px-3 py-2 text-sm text-[#4a2c2c] focus:border-pink-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="prof-conf-pwd" className="block text-xs font-medium text-[#4a2c2c]">
                      Konfirmasi Sandi Baru
                    </label>
                    <input
                      id="prof-conf-pwd"
                      type="password"
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="mt-1 block w-full rounded-lg border border-[#dcc7c7] bg-white px-3 py-2 text-sm text-[#4a2c2c] focus:border-pink-700 focus:outline-none"
                    />
                  </div>
                </div>
                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={savingPwd}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#4a2c2c] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#3a2020] disabled:opacity-60"
                  >
                    {savingPwd && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>{savingPwd ? 'Memperbarui...' : 'Simpan Kata Sandi Baru'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </ModalShell>
  );
}
