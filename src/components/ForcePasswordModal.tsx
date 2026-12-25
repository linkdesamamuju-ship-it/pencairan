import React, { useState } from 'react';
import { KeyRound, Loader2, LogOut, ShieldAlert } from 'lucide-react';
import { ModalShell, NoticeBanner } from './UiPrimitives.tsx';

export function ForcePasswordModal({
  open,
  username,
  onSubmit,
  onLogout,
}: {
  open: boolean;
  username: string;
  onSubmit: (currentPassword: string, newPassword: string) => Promise<void>;
  onLogout: () => void;
}) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!currentPassword) {
      setErrorMsg('Masukkan kata sandi sementara hasil reset dari Admin.');
      return;
    }
    if (newPassword.length < 6) {
      setErrorMsg('Kata sandi baru minimal 6 karakter.');
      return;
    }
    if (newPassword === currentPassword) {
      setErrorMsg('Kata sandi baru harus berbeda dari kata sandi sementara.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Konfirmasi kata sandi baru tidak cocok.');
      return;
    }
    setSaving(true);
    try {
      await onSubmit(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal memperbarui kata sandi.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      open={open}
      hideClose
      onClose={() => undefined}
      title="Wajib Perbarui Kata Sandi"
      subtitle={`Akun "${username}" baru saja direset. Buat kata sandi baru untuk mulai menggunakan aplikasi.`}
      maxWidthClass="max-w-md"
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950 flex gap-2.5">
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
          <p className="leading-relaxed">
            Demi keamanan akun, Anda wajib mengganti kata sandi sementara hasil reset dengan kata sandi pribadi sebelum mengakses fitur lainnya.
          </p>
        </div>

        {errorMsg && (
          <NoticeBanner
            tone="error"
            message={errorMsg}
            onDismiss={() => setErrorMsg(null)}
          />
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label
              htmlFor="force-cur-pwd"
              className="block text-sm font-medium text-[#4a2c2c]"
            >
              Kata Sandi Sementara (Hasil Reset) <span className="text-rose-700">*</span>
            </label>
            <input
              id="force-cur-pwd"
              type="password"
              required
              autoFocus
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Masukkan kata sandi dari Admin"
              className="mt-1.5 block w-full rounded-xl border border-[#e5d2da] bg-[#fffcfd] px-3.5 py-2.5 text-sm text-[#361f29] placeholder:text-[#a68c97] focus:border-pink-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-pink-500/15"
            />
          </div>

          <div>
            <label
              htmlFor="force-new-pwd"
              className="block text-sm font-medium text-[#4a2c2c]"
            >
              Kata Sandi Baru <span className="text-rose-700">*</span>
            </label>
            <input
              id="force-new-pwd"
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimal 6 karakter"
              className="mt-1.5 block w-full rounded-xl border border-[#e5d2da] bg-[#fffcfd] px-3.5 py-2.5 text-sm text-[#361f29] placeholder:text-[#a68585] focus:border-pink-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-pink-500/15"
            />
          </div>

          <div>
            <label
              htmlFor="force-conf-pwd"
              className="block text-sm font-medium text-[#4a2c2c]"
            >
              Konfirmasi Kata Sandi Baru <span className="text-rose-700">*</span>
            </label>
            <input
              id="force-conf-pwd"
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Ulangi kata sandi baru"
              className="mt-1.5 block w-full rounded-xl border border-[#e5d2da] bg-[#fffcfd] px-3.5 py-2.5 text-sm text-[#361f29] placeholder:text-[#a68585] focus:border-pink-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-pink-500/15"
            />
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 border-t border-[#f2e5ea] pt-4">
            <button
              type="button"
              onClick={onLogout}
              disabled={saving}
              className="btn-secondary text-xs py-2"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Keluar</span>
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary text-xs py-2.5 px-4"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <KeyRound className="h-4 w-4" />
              )}
              <span>{saving ? 'Memperbarui...' : 'Simpan Kata Sandi Baru'}</span>
            </button>
          </div>
        </form>
      </div>
    </ModalShell>
  );
}
