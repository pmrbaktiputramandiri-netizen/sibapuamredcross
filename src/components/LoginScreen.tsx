import React from 'react';
import { ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BrandMark, ImageWithFallback } from './UI';
import { HERO_BANNER_SRC } from '../types';

const MODULE_LIST = [
  'Data anggota & kontak darurat terpisah',
  'Absensi latihan, piket UKS, & bakti sosial',
  'Kas keuangan pemasukan & pengeluaran',
  'Arsip persuratan masuk & surat keluar',
  'Inventaris barang & kondisi sarana',
  'Materi pelatihan kepalangmerahan',
  'Stok obat masuk & keluar tercatat petugas',
];

export function LoginScreen() {
  const { signInWithGoogle, signingIn, authError } = useAuth();

  return (
    <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-5xl bg-white border border-slate-200 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* Left editorial panel */}
        <div className="lg:col-span-6 p-8 sm:p-12 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-10">
              <BrandMark size={32} />
              <span className="font-display text-base font-bold tracking-tight text-slate-900">
                PMR Bakti Putra Mandiri
              </span>
            </div>

            <h1 className="font-display text-3xl sm:text-[34px] leading-[1.15] font-semibold text-slate-900 tracking-tight mb-4 [text-wrap:balance]">
              Administrasi PMR yang rapi dan terpusat dalam satu ruang kerja.
            </h1>

            <p className="text-sm sm:text-[15px] text-slate-600 leading-relaxed mb-8 max-w-md">
              Kelola data keanggotaan, kehadiran kegiatan, pembukuan kas, surat-menyurat, inventaris UKS, materi latihan, hingga mutasi stok obat beserta petugas yang bertanggung jawab.
            </p>

            <ul className="space-y-2 mb-9 border-t border-slate-100 pt-6">
              {MODULE_LIST.map((item, idx) => (
                <li
                  key={item}
                  className="flex items-baseline gap-3 text-sm text-slate-700"
                >
                  <span className="font-mono text-xs text-slate-400 tabular-nums shrink-0">
                    0{idx + 1}
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            {authError && (
              <div
                role="alert"
                className="mb-4 px-3.5 py-2.5 text-xs text-red-900 bg-red-50 border border-red-200 rounded-lg"
              >
                {authError}
              </div>
            )}

            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              disabled={signingIn}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-3 px-6 py-3 text-sm font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              <span>{signingIn ? 'Membuka Google...' : 'Masuk dengan Google'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <p className="mt-4 text-xs text-slate-500">
              Akses pengelolaan dikhususkan bagi pengurus dan petugas PMR yang terdaftar.
            </p>
          </div>
        </div>

        {/* Right visual panel */}
        <div className="lg:col-span-6 relative min-h-[280px] lg:min-h-full bg-slate-100 overflow-hidden">
          <ImageWithFallback
            src={HERO_BANNER_SRC}
            alt="Ruang UKS dan kegiatan pencatatan stok obat PMR"
            fallbackTitle="PMR Bakti Putra Mandiri"
            className="w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-transparent" />
          <div className="absolute bottom-0 left-0 right-0 p-8 text-white">
            <p className="text-xs font-medium text-white/80 mb-1">
              Palang Merah Remaja
            </p>
            <p className="font-display text-lg font-semibold leading-snug max-w-sm">
              Setiap pengeluaran obat dan transaksi kas tersimpan rapi bersama nama petugasnya.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
