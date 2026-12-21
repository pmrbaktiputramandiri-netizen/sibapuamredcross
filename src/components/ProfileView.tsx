import React, { useEffect, useRef, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import {
  Mail,
  MapPin,
  Phone,
  RotateCcw,
  Save,
  Shield,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react';
import { db, formatReadableError } from '../firebase';
import { useAuth } from '../context/AuthContext';
import {
  MEMBER_TIERS,
  SECTION_PERMISSION_OPTIONS,
  type MemberTier,
  type UserPrivateInfoDoc,
  type UserProfileDoc,
  type UserRole,
} from '../types';
import { FieldLabel, inputClass, Modal } from './UI';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'PM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function ProfileAvatar({
  name,
  photoUrl,
  role,
  size = 40,
}: {
  name: string;
  photoUrl?: string;
  role?: UserRole;
  size?: number;
}) {
  const [imgErr, setImgErr] = useState(false);

  useEffect(() => {
    setImgErr(false);
  }, [photoUrl]);

  const bgClass =
    role === 'admin'
      ? 'bg-slate-900 text-white'
      : role === 'officer'
        ? 'bg-red-50 text-[#B91C1C]'
        : 'bg-slate-100 text-slate-700';

  if (photoUrl && !imgErr) {
    return (
      <img
        src={photoUrl}
        alt={name}
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        onError={() => setImgErr(true)}
        className="rounded-full object-cover shrink-0 border border-slate-200 bg-white"
        style={{ width: size, height: size }}
      />
    );
  }

  return (
    <span
      className={`rounded-full font-display font-semibold inline-flex items-center justify-center shrink-0 border border-slate-200/80 ${bgClass}`}
      style={{ width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.34)) }}
    >
      {getInitials(name)}
    </span>
  );
}

async function compressAvatarFile(file: File): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('Gunakan file foto berformat PNG, JPG, atau WebP.');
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

  // Center-crop square avatar at 180x180
  const side = Math.min(img.width, img.height);
  const sx = Math.max(0, (img.width - side) / 2);
  const sy = Math.max(0, (img.height - side) / 2);
  const target = 180;

  const canvas = document.createElement('canvas');
  canvas.width = target;
  canvas.height = target;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Gagal memproses foto profil.');
  ctx.drawImage(img, sx, sy, side, side, 0, 0, target, target);

  const webp = canvas.toDataURL('image/webp', 0.82);
  const output = webp.length < 90000 ? webp : canvas.toDataURL('image/jpeg', 0.82);
  if (output.length > 115000) {
    throw new Error('Hasil kompresi foto masih terlalu besar. Pilih gambar lain.');
  }
  return output;
}

interface ProfileViewProps {
  onToast: (type: 'success' | 'error', text: string) => void;
  compact?: boolean;
}

export function ProfileView({ onToast, compact = false }: ProfileViewProps) {
  const {
    user,
    role,
    displayName,
    photoUrl,
    userProfile,
    userPrivateInfo,
    levelName,
    allowedSections,
    saveUserProfile,
  } = useAuth();

  const [form, setForm] = useState({
    displayName: displayName,
    photoUrl: photoUrl,
    position: userProfile?.position || '',
    nia: userProfile?.nia || '',
    className: userProfile?.className || '',
    tier: (userProfile?.tier || '') as '' | MemberTier,
    bio: userProfile?.bio || '',
    phone: userPrivateInfo?.phone || '',
    address: userPrivateInfo?.address || '',
    emergencyContact: userPrivateInfo?.emergencyContact || '',
  });
  const [saving, setSaving] = useState(false);
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setForm({
      displayName: userProfile?.displayName || user?.displayName || user?.email?.split('@')[0] || '',
      photoUrl: userProfile !== null && userProfile.photoUrl !== undefined
        ? userProfile.photoUrl
        : user?.photoURL || '',
      position: userProfile?.position || '',
      nia: userProfile?.nia || '',
      className: userProfile?.className || '',
      tier: (userProfile?.tier || '') as '' | MemberTier,
      bio: userProfile?.bio || '',
      phone: userPrivateInfo?.phone || '',
      address: userPrivateInfo?.address || '',
      emergencyContact: userPrivateInfo?.emergencyContact || '',
    });
  }, [user, userProfile, userPrivateInfo]);

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProcessingPhoto(true);
    try {
      const compressed = await compressAvatarFile(file);
      setForm((prev) => ({ ...prev, photoUrl: compressed }));
      onToast('success', 'Foto siap digunakan. Klik Simpan Profil untuk menerapkan.');
    } catch (err) {
      onToast('error', formatReadableError(err));
    } finally {
      setProcessingPhoto(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.displayName.trim()) {
      onToast('error', 'Nama tampilan wajib diisi.');
      return;
    }
    setSaving(true);
    try {
      await saveUserProfile(
        {
          displayName: form.displayName,
          photoUrl: form.photoUrl,
          position: form.position,
          nia: form.nia,
          className: form.className,
          tier: form.tier,
          bio: form.bio,
        },
        {
          phone: form.phone,
          address: form.address,
          emergencyContact: form.emergencyContact,
        }
      );
      onToast('success', 'Profil Anda berhasil disimpan.');
    } catch (err) {
      onToast('error', formatReadableError(err));
    } finally {
      setSaving(false);
    }
  };

  const roleLabel =
    role === 'admin' ? 'Admin' : role === 'officer' ? 'Petugas' : 'Anggota';
  const permLabels = SECTION_PERMISSION_OPTIONS.filter((opt) =>
    allowedSections.includes(opt.id)
  ).map((opt) => opt.label);

  return (
    <div className={compact ? 'space-y-5' : 'space-y-6'}>
      {/* Summary Header Card */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="flex items-center gap-4 min-w-0">
          <ProfileAvatar
            name={form.displayName || displayName}
            photoUrl={form.photoUrl}
            role={role}
            size={68}
          />
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold text-slate-900 truncate">
              {form.displayName || displayName}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5 truncate">
              {form.position ? `${form.position} · ` : ''}
              {levelName} ({roleLabel})
            </p>
            <p className="text-xs text-slate-500 mt-1 truncate">
              {user?.email || userPrivateInfo?.email || '-'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => void handlePhotoChange(e)}
            className="hidden"
          />
          <button
            type="button"
            disabled={processingPhoto}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-lg cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            {processingPhoto ? 'Memproses...' : 'Ganti Foto'}
          </button>
          {user?.photoURL && form.photoUrl !== user.photoURL && (
            <button
              type="button"
              onClick={() => setForm((prev) => ({ ...prev, photoUrl: user.photoURL || '' }))}
              title="Gunakan foto akun Google"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Foto Google
            </button>
          )}
          {form.photoUrl && (
            <button
              type="button"
              onClick={() => setForm((prev) => ({ ...prev, photoUrl: '' }))}
              title="Hapus foto profil"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#B91C1C] bg-white border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Hapus
            </button>
          )}
        </div>
      </section>

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6">
        {/* Identitas & Peran PMR (Non-PII) */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Identitas & Peran di PMR
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Nama tampilan dan jabatan akan digunakan pada daftar pengguna aktif, sapaan, serta kartu profil tim.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel label="Nama Lengkap / Tampilan" required htmlFor="prof-name" />
              <input
                id="prof-name"
                value={form.displayName}
                onChange={(e) => setForm({ ...form, displayName: e.target.value })}
                placeholder="Nama lengkap Anda"
                maxLength={120}
                required
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel label="Jabatan / Tugas di PMR" htmlFor="prof-position" />
              <input
                id="prof-position"
                value={form.position}
                onChange={(e) => setForm({ ...form, position: e.target.value })}
                placeholder="Contoh: Ketua PMR, Piket UKS, Pembina"
                maxLength={80}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <FieldLabel label="NIA (Nomor Induk Anggota)" htmlFor="prof-nia" />
              <input
                id="prof-nia"
                value={form.nia}
                onChange={(e) => setForm({ ...form, nia: e.target.value })}
                placeholder="Opsional"
                maxLength={40}
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel label="Kelas / Unit Kerja" htmlFor="prof-class" />
              <input
                id="prof-class"
                value={form.className}
                onChange={(e) => setForm({ ...form, className: e.target.value })}
                placeholder="Contoh: XI IPA 2 / Guru"
                maxLength={40}
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel label="Tingkatan PMR" htmlFor="prof-tier" />
              <select
                id="prof-tier"
                value={form.tier}
                onChange={(e) => setForm({ ...form, tier: e.target.value as '' | MemberTier })}
                className={inputClass}
              >
                <option value="">-- Tidak ditentukan --</option>
                {MEMBER_TIERS.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <FieldLabel label="Tentang Saya / Catatan Singkat" htmlFor="prof-bio" />
            <textarea
              id="prof-bio"
              rows={2}
              value={form.bio}
              onChange={(e) => setForm({ ...form, bio: e.target.value })}
              placeholder="Contoh: Bertugas di bidang pertolongan pertama dan logistik UKS."
              maxLength={300}
              className={inputClass}
            />
          </div>
        </section>

        {/* Kontak Pribadi (PII isolated) */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Kontak Pribadi
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Informasi kontak disimpan terpisah dan hanya dapat dilihat oleh Anda sendiri serta Admin unit.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel label="Email Akun Google" htmlFor="prof-email" />
              <input
                id="prof-email"
                type="email"
                value={user?.email || userPrivateInfo?.email || ''}
                readOnly
                disabled
                className={`${inputClass} bg-slate-50 text-slate-500`}
              />
            </div>
            <div>
              <FieldLabel label="Nomor HP / WhatsApp" htmlFor="prof-phone" />
              <input
                id="prof-phone"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="08xxxxxxxxxx"
                maxLength={30}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel label="Alamat" htmlFor="prof-address" />
              <input
                id="prof-address"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="Alamat tempat tinggal"
                maxLength={300}
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel label="Kontak Darurat" htmlFor="prof-emergency" />
              <input
                id="prof-emergency"
                value={form.emergencyContact}
                onChange={(e) => setForm({ ...form, emergencyContact: e.target.value })}
                placeholder="Nama & nomor wali/keluarga"
                maxLength={120}
                className={inputClass}
              />
            </div>
          </div>
        </section>

        {/* Access Summary (read-only) */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-3">
          <div className="flex items-center gap-2 text-slate-900">
            <Shield className="w-4 h-4 text-[#B91C1C]" />
            <h3 className="font-display text-sm font-semibold">Hak Akses & Level Akun</h3>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Peran dasar: <strong>{roleLabel}</strong> · Level akses: <strong>{levelName}</strong>.
          </p>
          {role !== 'member' && (
            <p className="text-xs text-slate-500 leading-relaxed">
              Menu yang dapat diakses:{' '}
              <span className="text-slate-700">{permLabels.join(' · ')}</span>
            </p>
          )}
        </section>

        <div className="flex items-center justify-end gap-3">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 rounded-lg cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Menyimpan...' : 'Simpan Profil'}
          </button>
        </div>
      </form>
    </div>
  );
}

export interface ProfileModalTarget {
  uid: string;
  fallbackName: string;
  fallbackEmail?: string;
  fallbackRole?: UserRole;
  fallbackLevelName?: string;
  fallbackPhotoUrl?: string;
}

export function UserProfileModal({
  target,
  onClose,
}: {
  target: ProfileModalTarget | null;
  onClose: () => void;
}) {
  const { user, isAdmin, isOfficer } = useAuth();
  const [loading, setLoading] = useState(false);
  const [profile, setProfile] = useState<UserProfileDoc | null>(null);
  const [priv, setPriv] = useState<UserPrivateInfoDoc | null>(null);

  useEffect(() => {
    if (!target) {
      setProfile(null);
      setPriv(null);
      return;
    }

    let cancelled = false;
    const load = async () => {
      setLoading(true);
      try {
        const canReadPublic = target.uid === user?.uid || isOfficer;
        if (canReadPublic) {
          const snap = await getDoc(doc(db, 'users', target.uid));
          if (!cancelled) {
            setProfile(snap.exists() ? (snap.data() as UserProfileDoc) : null);
          }
        }
        const canReadPrivate = target.uid === user?.uid || isAdmin;
        if (canReadPrivate) {
          const pSnap = await getDoc(doc(db, 'users', target.uid, 'private', 'info'));
          if (!cancelled) {
            setPriv(pSnap.exists() ? (pSnap.data() as UserPrivateInfoDoc) : null);
          }
        }
      } catch (err) {
        console.warn('Profile read notice:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [target, user?.uid, isAdmin, isOfficer]);

  if (!target) return null;

  const shownName = profile?.displayName || target.fallbackName;
  const shownPhoto =
    profile !== null && profile.photoUrl !== undefined
      ? profile.photoUrl
      : target.fallbackPhotoUrl || '';
  const shownRole = profile?.role || target.fallbackRole || 'member';
  const shownEmail = priv?.email || target.fallbackEmail || '';
  const roleLabel =
    shownRole === 'admin' ? 'Admin' : shownRole === 'officer' ? 'Petugas' : 'Anggota';

  return (
    <Modal open={Boolean(target)} title="Profil Pengguna" onClose={onClose} maxWidth="max-w-lg">
      {loading ? (
        <div className="py-8 text-center text-sm text-slate-500">Memuat profil pengguna...</div>
      ) : (
        <div className="space-y-5">
          <div className="flex items-center gap-4">
            <ProfileAvatar name={shownName} photoUrl={shownPhoto} role={shownRole} size={64} />
            <div className="min-w-0">
              <h3 className="font-display text-lg font-semibold text-slate-900 truncate">
                {shownName}
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                {profile?.position ? `${profile.position} · ` : ''}
                {target.fallbackLevelName ? `${target.fallbackLevelName} · ` : ''}
                {roleLabel}
              </p>
              {profile?.nia && (
                <p className="text-xs font-mono text-slate-500 mt-0.5">NIA: {profile.nia}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 text-xs">
            <div>
              <p className="text-slate-500">Kelas / Unit</p>
              <p className="text-slate-900 font-medium mt-0.5">{profile?.className || '-'}</p>
            </div>
            <div>
              <p className="text-slate-500">Tingkatan PMR</p>
              <p className="text-slate-900 font-medium mt-0.5">{profile?.tier || '-'}</p>
            </div>
          </div>

          {profile?.bio && (
            <div className="border-t border-slate-100 pt-4">
              <p className="text-xs text-slate-500 mb-1">Tentang</p>
              <p className="text-xs text-slate-700 leading-relaxed">{profile.bio}</p>
            </div>
          )}

          {(isAdmin || target.uid === user?.uid) &&
            (shownEmail || priv?.phone || priv?.address || priv?.emergencyContact) && (
              <div className="border-t border-slate-100 pt-4 space-y-2.5 text-xs">
                <p className="font-medium text-slate-900">Kontak Pribadi</p>
                {shownEmail && (
                  <p className="flex items-center gap-2 text-slate-700">
                    <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="break-all">{shownEmail}</span>
                  </p>
                )}
                {priv?.phone && (
                  <p className="flex items-center gap-2 text-slate-700">
                    <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>{priv.phone}</span>
                  </p>
                )}
                {priv?.address && (
                  <p className="flex items-start gap-2 text-slate-700">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                    <span>{priv.address}</span>
                  </p>
                )}
                {priv?.emergencyContact && (
                  <p className="flex items-center gap-2 text-slate-700">
                    <UserCheck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>Darurat: {priv.emergencyContact}</span>
                  </p>
                )}
              </div>
            )}

          <div className="flex justify-end pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
