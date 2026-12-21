import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw, Save, Trash2, Upload } from 'lucide-react';
import { useSettings } from '../context/SettingsContext';
import { formatReadableError } from '../firebase';
import { DEFAULT_UNIT_SETTINGS, MEMBER_TIERS, type MemberTier, type UnitSettings } from '../types';
import { FieldLabel, inputClass, UnitLogo } from './UI';

interface SettingsViewProps {
  isAdmin: boolean;
  onToast: (type: 'success' | 'error', text: string) => void;
}

async function compressLogoFile(file: File): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('Gunakan file gambar berformat PNG, JPG, atau WebP.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Ukuran file terlalu besar. Maksimal 5 MB.');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Gambar tidak dapat dimuat.'));
    el.src = dataUrl;
  });

  const maxSide = 220;
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Gagal memproses gambar logo.');
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const webp = canvas.toDataURL('image/webp', 0.85);
  const output = webp.length < 110000 ? webp : canvas.toDataURL('image/png');
  if (output.length > 118000) {
    throw new Error('Hasil kompresi logo masih terlalu besar. Pilih gambar yang lebih sederhana.');
  }
  return output;
}

export function SettingsView({ isAdmin, onToast }: SettingsViewProps) {
  const { settings, loadingSettings, saveSettings } = useSettings();
  const [form, setForm] = useState<UnitSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [processingLogo, setProcessingLogo] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setProcessingLogo(true);
    try {
      const compressed = await compressLogoFile(file);
      setForm((prev) => ({ ...prev, logoUrl: compressed }));
      onToast('success', 'Logo siap digunakan. Jangan lupa klik Simpan Pengaturan.');
    } catch (err) {
      onToast('error', formatReadableError(err));
    } finally {
      setProcessingLogo(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setSaving(true);
    try {
      await saveSettings(form);
      onToast('success', 'Pengaturan aplikasi berhasil disimpan.');
    } catch (err) {
      onToast('error', formatReadableError(err));
    } finally {
      setSaving(false);
    }
  };

  if (loadingSettings) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
        Memuat pengaturan unit...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Live Letterhead Preview */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <p className="text-xs font-medium text-slate-500 mb-3">
          Pratinjau Kop Surat & Identitas Cetak
        </p>
        <div className="border border-slate-200 rounded-lg p-5 bg-white">
          <div className="pb-3.5 border-b-2 border-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <UnitLogo logoUrl={form.logoUrl} unitName={form.unitName} size={48} />
              <div>
                <p className="font-display text-base sm:text-lg font-bold text-slate-900 leading-tight">
                  PALANG MERAH REMAJA{form.tier ? ` (${form.tier.toUpperCase()})` : ''}
                </p>
                <p className="text-sm font-semibold text-[#B91C1C] leading-tight mt-0.5">
                  {form.unitName || 'Nama Unit PMR'}
                  {form.schoolName ? ` — ${form.schoolName}` : ''}
                </p>
                {(form.address || form.phone || form.email) && (
                  <p className="text-[11px] text-slate-600 mt-1">
                    {[
                      form.address,
                      form.phone ? `Telp. ${form.phone}` : '',
                      form.email,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
                {form.tagline && (
                  <p className="text-[11px] text-slate-500 mt-0.5">{form.tagline}</p>
                )}
              </div>
            </div>
            {form.academicYear && (
              <div className="text-left sm:text-right text-[11px] text-slate-500 shrink-0 tabular-nums">
                <p>Periode</p>
                <p className="font-medium text-slate-800">{form.academicYear}</p>
              </div>
            )}
          </div>
        </div>
      </section>

      {!isAdmin && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-5 py-3.5 text-sm text-amber-900">
          Anda dapat melihat pengaturan unit ini. Perubahan pengaturan hanya dapat disimpan oleh akun Admin.
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6">
        {/* Identitas Sekolah & Unit */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Identitas Sekolah & Unit PMR
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Nama unit, logo, dan sekolah akan tampil di sidebar aplikasi serta kop seluruh dokumen cetak.
            </p>
          </div>

          {/* Logo upload / URL */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="w-16 h-16 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 overflow-hidden p-1">
              <UnitLogo logoUrl={form.logoUrl} unitName={form.unitName} size={48} />
            </div>
            <div className="flex-1 min-w-0 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void handleFileChange(e)}
                  className="hidden"
                  disabled={!isAdmin}
                />
                <button
                  type="button"
                  disabled={!isAdmin || processingLogo}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {processingLogo ? 'Memproses...' : 'Unggah Logo'}
                </button>
                {form.logoUrl && isAdmin && (
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, logoUrl: '' })}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#B91C1C] bg-white border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus Logo
                  </button>
                )}
              </div>
              <input
                type="url"
                disabled={!isAdmin}
                value={form.logoUrl.startsWith('data:') ? '' : form.logoUrl}
                onChange={(e) => setForm({ ...form, logoUrl: e.target.value })}
                placeholder={
                  form.logoUrl.startsWith('data:')
                    ? 'Logo kustom diunggah dari perangkat (klik Hapus Logo untuk mengganti dengan URL)'
                    : 'Atau tempel tautan URL logo (https://...)'
                }
                className={inputClass}
              />
              <p className="text-[11px] text-slate-500">
                Format PNG, JPG, atau WebP. Gambar dari perangkat akan dikompres otomatis agar cepat dimuat.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel label="Nama Unit PMR" required htmlFor="set-unit" />
              <input
                id="set-unit"
                disabled={!isAdmin}
                value={form.unitName}
                onChange={(e) => setForm({ ...form, unitName: e.target.value })}
                placeholder="PMR Bakti Putra Mandiri"
                maxLength={120}
                required
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel label="Nama Sekolah / Instansi" htmlFor="set-school" />
              <input
                id="set-school"
                disabled={!isAdmin}
                value={form.schoolName}
                onChange={(e) => setForm({ ...form, schoolName: e.target.value })}
                placeholder="Contoh: SMA Negeri 1 ..."
                maxLength={140}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <FieldLabel label="Tingkatan Unit PMR" required htmlFor="set-tier" />
              <select
                id="set-tier"
                disabled={!isAdmin}
                value={form.tier}
                onChange={(e) => setForm({ ...form, tier: e.target.value as MemberTier })}
                className={inputClass}
              >
                {MEMBER_TIERS.map((t) => (
                  <option key={t} value={t}>
                    PMR {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel label="Tahun Ajaran / Periode" htmlFor="set-year" />
              <input
                id="set-year"
                disabled={!isAdmin}
                value={form.academicYear}
                onChange={(e) => setForm({ ...form, academicYear: e.target.value })}
                placeholder="2026/2027"
                maxLength={30}
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel label="Kode Awalan Nomor Surat" htmlFor="set-prefix" />
              <input
                id="set-prefix"
                disabled={!isAdmin}
                value={form.letterCodePrefix}
                onChange={(e) => setForm({ ...form, letterCodePrefix: e.target.value })}
                placeholder="PMR-BPM"
                maxLength={40}
                className={`${inputClass} font-mono`}
              />
            </div>
          </div>

          <div>
            <FieldLabel label="Moto / Subjudul Kop Surat" htmlFor="set-tag" />
            <input
              id="set-tag"
              disabled={!isAdmin}
              value={form.tagline}
              onChange={(e) => setForm({ ...form, tagline: e.target.value })}
              maxLength={200}
              className={inputClass}
            />
          </div>
        </section>

        {/* Alamat & Kontak */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Alamat & Kontak Resmi
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Ditampilkan pada kop surat dan bagian tanggal tanda tangan laporan.
            </p>
          </div>

          <div>
            <FieldLabel label="Alamat Sekolah / Markas UKS" htmlFor="set-addr" />
            <textarea
              id="set-addr"
              rows={2}
              disabled={!isAdmin}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              placeholder="Jl. Pendidikan No. 1, Kecamatan ..."
              maxLength={300}
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <FieldLabel label="Kota / Kabupaten (untuk TTD)" htmlFor="set-city" />
              <input
                id="set-city"
                disabled={!isAdmin}
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                placeholder="Contoh: Bandung"
                maxLength={80}
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel label="Telepon / WhatsApp Unit" htmlFor="set-phone" />
              <input
                id="set-phone"
                disabled={!isAdmin}
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="(022) 1234567"
                maxLength={40}
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel label="Email Resmi Unit" htmlFor="set-email" />
              <input
                id="set-email"
                type="email"
                disabled={!isAdmin}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="pmr@sekolah.sch.id"
                maxLength={160}
                className={inputClass}
              />
            </div>
          </div>
        </section>

        {/* Pembina & Pengurus */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Pembina & Susunan Pengurus Inti
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Nama-nama di bawah ini otomatis mengisi kolom tanda tangan di setiap dokumen cetak dan laporan resmi.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel label="Nama Pembina PMR" htmlFor="set-pembina" />
              <input
                id="set-pembina"
                disabled={!isAdmin}
                value={form.pembinaName}
                onChange={(e) => setForm({ ...form, pembinaName: e.target.value })}
                placeholder="Nama lengkap & gelar pembina"
                maxLength={120}
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel label="NIP / ID Pembina (opsional)" htmlFor="set-nip" />
              <input
                id="set-nip"
                disabled={!isAdmin}
                value={form.pembinaNip}
                onChange={(e) => setForm({ ...form, pembinaNip: e.target.value })}
                placeholder="19850101 201001 1 001"
                maxLength={60}
                className={`${inputClass} font-mono`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
            <div>
              <FieldLabel label="Ketua PMR" htmlFor="set-head" />
              <input
                id="set-head"
                disabled={!isAdmin}
                value={form.headName}
                onChange={(e) => setForm({ ...form, headName: e.target.value })}
                maxLength={120}
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel label="Wakil Ketua PMR" htmlFor="set-vhead" />
              <input
                id="set-vhead"
                disabled={!isAdmin}
                value={form.viceHeadName}
                onChange={(e) => setForm({ ...form, viceHeadName: e.target.value })}
                maxLength={120}
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel label="Sekretaris PMR" htmlFor="set-sec" />
              <input
                id="set-sec"
                disabled={!isAdmin}
                value={form.secretaryName}
                onChange={(e) => setForm({ ...form, secretaryName: e.target.value })}
                maxLength={120}
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel label="Bendahara PMR" htmlFor="set-tres" />
              <input
                id="set-tres"
                disabled={!isAdmin}
                value={form.treasurerName}
                onChange={(e) => setForm({ ...form, treasurerName: e.target.value })}
                maxLength={120}
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel label="Koordinator UKS / Obat" htmlFor="set-uks" />
              <input
                id="set-uks"
                disabled={!isAdmin}
                value={form.uksCoordinatorName}
                onChange={(e) => setForm({ ...form, uksCoordinatorName: e.target.value })}
                maxLength={120}
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel label="Koordinator Diklat & Materi" htmlFor="set-trn" />
              <input
                id="set-trn"
                disabled={!isAdmin}
                value={form.trainingCoordinatorName}
                onChange={(e) => setForm({ ...form, trainingCoordinatorName: e.target.value })}
                maxLength={120}
                className={inputClass}
              />
            </div>
          </div>
        </section>

        {/* Catatan Tambahan Cetak */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Catatan Kaki Dokumen Cetak
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Teks kecil opsional yang muncul di bagian bawah setiap halaman laporan cetak.
            </p>
          </div>
          <input
            disabled={!isAdmin}
            value={form.footerNote}
            onChange={(e) => setForm({ ...form, footerNote: e.target.value })}
            placeholder="Contoh: Dokumen resmi administrasi Unit PMR Bakti Putra Mandiri"
            maxLength={200}
            className={inputClass}
          />
        </section>

        {isAdmin && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => setForm(DEFAULT_UNIT_SETTINGS)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Kembalikan Bawaan
            </button>
            <button
              type="submit"
              disabled={saving || processingLogo}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 rounded-lg cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
