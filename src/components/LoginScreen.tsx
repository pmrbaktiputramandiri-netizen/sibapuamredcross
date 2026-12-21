import React from 'react';
import { ArrowRight, ClipboardCheck, HeartPulse, ShieldPlus, ShieldCheck, UserCheck } from 'lucide-react';
import { useAuth, type LoginMode } from '../context/AuthContext';
import { BrandMark, ImageWithFallback } from './UI';
import { PMR_STUDENTS_HERO_SRC } from '../types';

const MODULE_LIST = [
  'Data anggota & kontak darurat terpisah',
  'Absensi latihan, piket UKS, & bakti sosial',
  'Kas keuangan pemasukan & pengeluaran',
  'Arsip persuratan masuk & surat keluar',
  'Inventaris barang & kondisi sarana',
  'Materi pelatihan kepalangmerahan',
  'Stok obat masuk & keluar tercatat petugas',
];

const PORTAL_META: Record<
  LoginMode,
  { label: string; title: string; description: string; cta: string; note: string }
> = {
  officer: {
    label: 'Petugas',
    title: 'Masuk Portal Petugas',
    description:
      'Gunakan akun Google yang telah didaftarkan Admin. Menu yang tersedia menyesuaikan level akses Anda.',
    cta: 'Masuk sebagai Petugas',
    note: 'Belum terdaftar? Masuk terlebih dahulu untuk mengajukan akses petugas kepada Admin.',
  },
  admin: {
    label: 'Admin',
    title: 'Masuk Portal Admin',
    description:
      'Khusus Admin utama dan akun berlevel Admin untuk membuat level, mengatur akun petugas, dan mengelola pengaturan unit.',
    cta: 'Masuk sebagai Admin',
    note: 'Hanya akun Google dengan level Admin yang dapat membuka panel administrasi penuh.',
  },
};

export function LoginScreen() {
  const {
    signInWithGoogle,
    signInWithGoogleRedirect,
    signingIn,
    authError,
    loginMode,
    setLoginMode,
  } = useAuth();
  const activeMeta = PORTAL_META[loginMode];
  const isStandalone = typeof window !== 'undefined' && window.self === window.top;

  return (
    <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-5xl bg-white border border-slate-200 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch animate-pmr-fade-up">
        {/* Left editorial + dual-portal login panel */}
        <div className="lg:col-span-6 p-8 sm:p-11 flex flex-col justify-between gap-8">
          <div>
            <div className="flex items-center gap-3 mb-8">
              <BrandMark size={32} />
              <span className="font-display text-base font-bold tracking-tight text-slate-900">
                PMR Bakti Putra Mandiri
              </span>
            </div>

            <h1 className="font-display text-2xl sm:text-[32px] leading-[1.15] font-semibold text-slate-900 tracking-tight mb-3 [text-wrap:balance]">
              Administrasi PMR rapi dan terkendali sesuai level akses.
            </h1>

            <p className="text-sm text-slate-600 leading-relaxed mb-6 max-w-md">
              Pilih portal masuk sebagai <strong>Petugas</strong> atau <strong>Admin</strong>. Level dan hak akses setiap pengurus dibuat serta ditetapkan langsung oleh Admin.
            </p>

            {/* Portal switcher */}
            <div
              className="grid grid-cols-2 p-1 bg-slate-100 rounded-xl mb-5"
              role="tablist"
              aria-label="Pilih portal masuk"
            >
              <button
                type="button"
                role="tab"
                aria-selected={loginMode === 'officer'}
                onClick={() => setLoginMode('officer')}
                className={`inline-flex items-center justify-center gap-2 py-2.5 px-3 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                  loginMode === 'officer'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <UserCheck className="w-4 h-4 shrink-0" />
                Petugas
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={loginMode === 'admin'}
                onClick={() => setLoginMode('admin')}
                className={`inline-flex items-center justify-center gap-2 py-2.5 px-3 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                  loginMode === 'admin'
                    ? 'bg-white text-[#B91C1C] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                Admin
              </button>
            </div>

            {/* Active portal card */}
            <div className="border border-slate-200 rounded-xl p-5 bg-slate-50/50 space-y-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  {activeMeta.title}
                </h2>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  {activeMeta.description}
                </p>
              </div>

              {authError && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 text-xs text-red-900 bg-red-50 border border-red-200 rounded-lg"
                >
                  {authError}
                </div>
              )}

              <button
                type="button"
                onClick={() => void signInWithGoogle(loginMode)}
                disabled={signingIn}
                className={`w-full inline-flex items-center justify-center gap-3 px-5 py-3 text-sm font-medium text-white disabled:opacity-60 rounded-lg transition-colors cursor-pointer ${
                  loginMode === 'admin'
                    ? 'bg-slate-900 hover:bg-slate-800'
                    : 'bg-[#B91C1C] hover:bg-[#991B1B]'
                }`}
              >
                <span>{signingIn ? 'Membuka Google...' : activeMeta.cta}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              {(isStandalone || Boolean(authError)) && (
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={() => void signInWithGoogleRedirect(loginMode)}
                  className="w-full text-center text-xs font-medium text-slate-600 hover:text-[#B91C1C] underline underline-offset-2 cursor-pointer disabled:opacity-50"
                >
                  Popup tertutup / diblokir? Masuk tanpa popup (alihkan halaman)
                </button>
              )}

              <p className="text-[11px] text-slate-500 leading-snug">{activeMeta.note}</p>
            </div>
          </div>

          <ul className="space-y-1.5 border-t border-slate-100 pt-5">
            {MODULE_LIST.map((item, idx) => (
              <li
                key={item}
                className="flex items-baseline gap-2.5 text-xs text-slate-600"
              >
                <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                  0{idx + 1}
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Right animated PMR students illustration panel */}
        <div className="lg:col-span-6 relative min-h-[380px] sm:min-h-[440px] lg:min-h-full bg-[#F6EFE9] overflow-hidden">
          <div className="absolute inset-0 overflow-hidden">
            <ImageWithFallback
              src={PMR_STUDENTS_HERO_SRC}
              alt="Ilustrasi siswa-siswi PMR Wira berseragam PDL putih, rompi lapangan merah, topi pet PMR, syal kuning, membawa kotak P3K dan papan catatan"
              fallbackTitle="PMR Bakti Putra Mandiri"
              className="w-full h-full object-cover object-top animate-pmr-breathe will-change-transform"
            />
          </div>

          {/* Subtle warm gradient overlay so text stays crisp */}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/10 to-transparent pointer-events-none" />

          {/* Floating gentle PMR activity accents */}
          <div
            aria-hidden="true"
            className="hidden sm:flex absolute top-6 left-6 items-center gap-2 px-3 py-2 bg-white/90 backdrop-blur-sm border border-white/80 rounded-xl shadow-sm animate-pmr-float"
          >
            <span className="w-7 h-7 rounded-lg bg-red-50 text-[#B91C1C] flex items-center justify-center shrink-0">
              <HeartPulse className="w-4 h-4" />
            </span>
            <div className="leading-tight">
              <p className="text-[11px] font-semibold text-slate-900">Siaga P3K & UKS</p>
              <p className="text-[10px] text-slate-500">Stok obat tercatat</p>
            </div>
          </div>

          <div
            aria-hidden="true"
            className="hidden sm:flex absolute top-20 right-6 items-center gap-2 px-3 py-2 bg-white/90 backdrop-blur-sm border border-white/80 rounded-xl shadow-sm animate-pmr-float-alt"
          >
            <span className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-4 h-4" />
            </span>
            <div className="leading-tight">
              <p className="text-[11px] font-semibold text-slate-900">Absensi & Kas</p>
              <p className="text-[10px] text-slate-500">Laporan rapi</p>
            </div>
          </div>

          <div
            aria-hidden="true"
            className="hidden sm:flex absolute bottom-28 right-6 items-center justify-center w-10 h-10 bg-white/90 backdrop-blur-sm border border-white/80 rounded-full text-[#B91C1C] shadow-sm animate-pmr-float"
          >
            <ShieldPlus className="w-5 h-5" />
          </div>

          <div className="absolute bottom-0 left-0 right-0 p-7 sm:p-8 text-white">
            <p className="text-xs font-medium text-white/85 mb-1">
              Palang Merah Remaja
            </p>
            <p className="font-display text-lg font-semibold leading-snug max-w-sm">
              Setiap akun Admin maupun Petugas bekerja sesuai level dan hak akses yang ditentukan unit.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
