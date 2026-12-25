import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import { NoticeBanner } from './UiPrimitives.tsx';
import { BrandLogoLockup, BrandLogoMark } from './BrandLogo.tsx';

const LOGIN_BANNER_SRC = '/src/assets/images/mamuju_office_animated_banner_1798217751965.jpg';

export function LoginPage({
  onGoogleLogin,
  onLocalLogin,
  isGoogleLoading,
  isLocalLoading,
  errorMessage,
  onClearError,
}: {
  onGoogleLogin: () => Promise<void>;
  onLocalLogin: (username: string, password: string) => Promise<void>;
  isGoogleLoading: boolean;
  isLocalLoading: boolean;
  errorMessage: string | null;
  onClearError: () => void;
}) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const busy = isGoogleLoading || isLocalLoading;

  const handleSubmitLocal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password || busy) return;
    await onLocalLogin(username.trim(), password);
  };

  return (
    <div className="app-canvas-bg min-h-screen flex items-center justify-center p-4 sm:p-6 lg:p-10">
      <div className="w-full max-w-[1040px] overflow-hidden rounded-3xl border border-[#eedee4] bg-white shadow-[0_24px_60px_-28px_rgba(131,24,67,0.28),0_2px_8px_rgba(54,31,41,0.04)] grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* Left animated illustrated Mamuju office banner */}
        <div className="relative lg:col-span-5 min-h-[280px] lg:min-h-[640px] bg-gradient-to-br from-[#831843] via-[#5c1936] to-[#361124] overflow-hidden">
          {!imgFailed && (
            <img
              src={LOGIN_BANNER_SRC}
              alt="Ilustrasi animasi Kompleks Perkantoran Kabupaten Mamuju bernuansa senja merah muda"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="absolute inset-0 h-full w-full object-cover animate-ken-burns"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#2f1020]/92 via-[#4a1430]/38 to-[#2f1020]/32" />
          <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#2f1020]/55 to-transparent" />

          <div className="relative z-10 flex h-full flex-col justify-between p-6 sm:p-8 text-white">
            <div className="flex items-center justify-between gap-3">
              <BrandLogoLockup size={42} theme="light" />
            </div>

            <div className="mt-12 lg:mt-0 space-y-4">
              <div className="space-y-1.5">
                <p className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-pink-200/95">
                  Tahun Anggaran 2027
                </p>
                <h1 className="font-display text-2xl sm:text-[28px] font-extrabold leading-[1.16] tracking-tight text-white [text-wrap:balance]">
                  Pencairan Desa Kab. Mamuju
                </h1>
                <p className="pt-1 text-sm leading-relaxed text-pink-50/90 max-w-sm">
                  Portal terpadu pengajuan, persetujuan Kepala Badan, verifikasi PPTK,
                  dan arsip dokumen PDF pencairan dana desa BPKAD Kabupaten Mamuju.
                </p>
              </div>

              <div className="pt-3 border-t border-white/18 flex flex-wrap items-center justify-between gap-2 text-xs text-pink-100/90">
                <div className="flex items-center gap-x-2 font-medium tracking-wide">
                  <span>ADD</span>
                  <span className="opacity-45" aria-hidden="true">·</span>
                  <span>DD</span>
                  <span className="opacity-45" aria-hidden="true">·</span>
                  <span>SILTAP</span>
                  <span className="opacity-45" aria-hidden="true">·</span>
                  <span>BLT</span>
                  <span className="opacity-45" aria-hidden="true">·</span>
                  <span>BHP</span>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] text-pink-100/85">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Terverifikasi</span>
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right authentication form */}
        <div className="lg:col-span-7 flex flex-col justify-between bg-white p-6 sm:p-10 lg:p-12">
          <div className="max-w-md w-full mx-auto my-auto py-2">
            <div className="flex items-center gap-3 lg:hidden mb-6">
              <BrandLogoMark size={34} />
              <div className="min-w-0 leading-tight">
                <p className="font-display text-sm font-extrabold text-[#361f29] truncate">
                  Pencairan Desa
                </p>
                <p className="text-[11px] font-medium text-[#8c5a70] truncate">
                  BPKAD Kab. Mamuju
                </p>
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-pink-700">
                BPKAD Kabupaten Mamuju
              </p>
              <h2 className="mt-1.5 font-display text-2xl sm:text-[26px] font-bold tracking-tight text-[#361f29]">
                Masuk ke Sistem
              </h2>
              <p className="mt-1.5 text-sm text-[#6f535f] leading-relaxed">
                Silakan masuk menggunakan username dan kata sandi akun Anda untuk mengakses layanan Tahun Anggaran 2027.
              </p>
            </div>

            {errorMessage && (
              <div className="mt-5">
                <NoticeBanner
                  tone="error"
                  message={errorMessage}
                  onDismiss={onClearError}
                />
              </div>
            )}

            {/* Username & Password Form (Primary) */}
            <form onSubmit={handleSubmitLocal} className="mt-7 space-y-4">
              <div>
                <label
                  htmlFor="login-username"
                  className="block text-xs font-semibold text-[#361f29]"
                >
                  Username
                </label>
                <input
                  id="login-username"
                  type="text"
                  required
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Masukkan username akun"
                  disabled={busy}
                  className="mt-1.5 block w-full h-[46px] rounded-xl border border-[#e5d2da] bg-[#fffcfd] px-3.5 text-sm text-[#361f29] placeholder:text-[#a68c97] transition-all focus:border-pink-600 focus:bg-white focus:outline-none focus:ring-4 focus:ring-pink-500/12 disabled:opacity-60"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold text-[#361f29]"
                >
                  Kata Sandi
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan kata sandi"
                    disabled={busy}
                    className="block w-full h-[46px] rounded-xl border border-[#e5d2da] bg-[#fffcfd] px-3.5 pr-11 text-sm text-[#361f29] placeholder:text-[#a68c97] transition-all focus:border-pink-600 focus:bg-white focus:outline-none focus:ring-4 focus:ring-pink-500/12 disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#856774] transition-colors hover:bg-pink-50 hover:text-[#361f29]"
                    aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="btn-primary mt-2 w-full h-[46px] rounded-xl text-sm"
              >
                <KeyRound className="h-4 w-4 shrink-0" />
                <span>{isLocalLoading ? 'Memverifikasi...' : 'Masuk'}</span>
              </button>
            </form>

            {/* Divider */}
            <div className="my-6 flex items-center gap-3.5">
              <div className="h-px flex-1 bg-[#eedee4]" />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9c7d8b]">
                atau
              </span>
              <div className="h-px flex-1 bg-[#eedee4]" />
            </div>

            {/* Unified Google Sign-In */}
            <div className="space-y-3">
              <button
                type="button"
                onClick={onGoogleLogin}
                disabled={busy}
                className="gsi-material-button"
              >
                <div className="gsi-material-button-content-wrapper">
                  <div className="gsi-material-button-icon">
                    <svg
                      version="1.1"
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 48 48"
                      style={{ display: 'block' }}
                    >
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                      <path fill="none" d="M0 0h48v48H0z" />
                    </svg>
                  </div>
                  <span>
                    {isGoogleLoading ? 'Memverifikasi akun Google...' : 'Masuk dengan Google'}
                  </span>
                </div>
              </button>

              <p className="text-center text-xs text-[#6f535f] leading-relaxed">
                Akses cepat dan aman dalam satu klik.
              </p>
            </div>
          </div>

          <div className="mt-8 border-t border-[#f2e5ea] pt-4 text-xs text-[#6f535f] flex items-center justify-between gap-2 max-w-md w-full mx-auto">
            <span className="tabular-nums">Tahun Anggaran 2027</span>
            <span className="font-medium">© lenrong_ganteng</span>
          </div>
        </div>
      </div>
    </div>
  );
}
