import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'member' | 'officer' | 'admin';

export type MemberTier = 'Mula' | 'Madya' | 'Wira';
export type MemberStatus = 'Aktif' | 'Non-Aktif' | 'Alumni';

export type AttendanceSessionType =
  | 'Latihan Rutin'
  | 'Piket UKS'
  | 'Bakti Sosial'
  | 'Rapat'
  | 'Diklat';
export type AttendanceStatus = 'Hadir' | 'Izin' | 'Sakit' | 'Alpha';

export type FinanceType = 'pemasukan' | 'pengeluaran';
export type LetterType = 'masuk' | 'keluar';
export type LetterUrgency = 'Biasa' | 'Penting' | 'Segera';
export type LetterStatus = 'Diterima' | 'Diproses' | 'Diarsipkan' | 'Terkirim';

export type InventoryCategory = string;
export type InventoryCondition = 'Baik' | 'Rusak Ringan' | 'Rusak Berat';

export type MedicineCategory = string;
export type MedicineLogType = 'masuk' | 'keluar';

export type MaterialCategory =
  | 'Gerakan Kepalangmerahan'
  | 'Pertolongan Pertama'
  | 'Perawatan Keluarga'
  | 'Kesehatan Remaja'
  | 'Donor Darah'
  | 'Kesiapsiagaan Bencana'
  | 'Kepemimpinan';
export type MaterialTier = 'Semua' | 'Mula' | 'Madya' | 'Wira';

export interface Member {
  id: string;
  nia: string;
  fullName: string;
  className: string;
  tier: MemberTier;
  role: string;
  generation: string;
  status: MemberStatus;
  notes?: string;
  ownerId: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface MemberContact {
  memberId: string;
  phone?: string;
  address?: string;
  emergencyContact?: string;
  ownerId: string;
  updatedAt?: Timestamp | null;
}

export interface AttendanceSession {
  id: string;
  title: string;
  date: string;
  type: AttendanceSessionType;
  location: string;
  notes?: string;
  officerName: string;
  totalPresent: number;
  totalExcused: number;
  totalSick: number;
  totalAbsent: number;
  ownerId: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface AttendanceRecord {
  memberId: string;
  memberName: string;
  nia: string;
  className: string;
  status: AttendanceStatus;
  note?: string;
  officerName: string;
  ownerId: string;
  updatedAt?: Timestamp | null;
}

export interface FinanceTransaction {
  id: string;
  date: string;
  type: FinanceType;
  category: string;
  amount: number;
  description: string;
  receiptRef?: string;
  officerName: string;
  ownerId: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Letter {
  id: string;
  type: LetterType;
  letterNumber: string;
  date: string;
  counterparty: string;
  subject: string;
  urgency: LetterUrgency;
  summary?: string;
  status: LetterStatus;
  archiveUrl?: string;
  officerName: string;
  ownerId: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface InventoryItem {
  id: string;
  code: string;
  name: string;
  category: InventoryCategory;
  quantity: number;
  unit: string;
  condition: InventoryCondition;
  location: string;
  acquiredDate?: string;
  notes?: string;
  officerName: string;
  ownerId: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Medicine {
  id: string;
  code: string;
  name: string;
  category: MedicineCategory;
  unit: string;
  stock: number;
  minStock: number;
  expiryDate?: string;
  location: string;
  notes?: string;
  ownerId: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface MedicineLog {
  id: string;
  medicineId: string;
  medicineName: string;
  type: MedicineLogType;
  quantity: number;
  unit: string;
  previousStock: number;
  newStock: number;
  date: string;
  reason: string;
  recipient?: string;
  officerName: string;
  officerMemberId?: string;
  notes?: string;
  ownerId: string;
  createdAt?: Timestamp | null;
}

export interface Material {
  id: string;
  title: string;
  category: MaterialCategory;
  tier: MaterialTier;
  summary: string;
  content: string;
  referenceUrl?: string;
  authorName: string;
  isPublished: boolean;
  ownerId: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface AdminDoc {
  uid: string;
  email: string;
  name: string;
  levelId?: string;
  levelName?: string;
  inviteId?: string;
  createdAt?: Timestamp | null;
}

export interface OfficerDoc {
  uid: string;
  email: string;
  name: string;
  division: string;
  levelId?: string;
  levelName?: string;
  inviteId?: string;
  addedBy: string;
  createdAt?: Timestamp | null;
}

export interface AccessLevel {
  id: string;
  name: string;
  baseRole: 'officer' | 'admin';
  description?: string;
  permissions: AppSection[];
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface RoleInvite {
  id: string;
  email: string;
  name: string;
  baseRole: 'officer' | 'admin';
  levelId?: string;
  levelName?: string;
  division: string;
  status: 'pending' | 'claimed';
  claimedBy?: string;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface AccessRequestDoc {
  uid: string;
  displayName: string;
  email: string;
  note?: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface UserProfileDoc {
  uid: string;
  displayName: string;
  photoUrl?: string;
  role: UserRole;
  position?: string;
  nia?: string;
  className?: string;
  tier?: '' | MemberTier;
  bio?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface UserPrivateInfoDoc {
  uid: string;
  email: string;
  phone?: string;
  address?: string;
  emergencyContact?: string;
  updatedAt?: Timestamp | null;
}

export interface PresenceEntry {
  uid: string;
  displayName: string;
  role: UserRole;
  levelName: string;
  photoUrl?: string;
  online: boolean;
  lastSeen?: Timestamp | null;
}

export const SECTION_PERMISSION_OPTIONS: { id: AppSection; label: string; adminOnly?: boolean }[] = [
  { id: 'dashboard', label: 'Ringkasan' },
  { id: 'members', label: 'Data Anggota' },
  { id: 'attendance', label: 'Absensi' },
  { id: 'finance', label: 'Keuangan' },
  { id: 'letters', label: 'Persuratan' },
  { id: 'inventory', label: 'Inventaris Barang' },
  { id: 'medicines', label: 'Stok Obat' },
  { id: 'materials', label: 'Materi PMR' },
  { id: 'reports', label: 'Cetak Laporan' },
  { id: 'settings', label: 'Pengaturan' },
  { id: 'access', label: 'Petugas & Akses', adminOnly: true },
];

export const DEFAULT_OFFICER_PERMISSIONS: AppSection[] = [
  'dashboard',
  'members',
  'attendance',
  'finance',
  'letters',
  'inventory',
  'medicines',
  'materials',
  'reports',
  'settings',
];

export const ALL_APP_SECTIONS: AppSection[] = [
  ...DEFAULT_OFFICER_PERMISSIONS,
  'access',
];

export interface UnitSettings {
  unitName: string;
  schoolName: string;
  tagline: string;
  tier: MemberTier;
  logoUrl: string;
  academicYear: string;
  footerNote: string;
  address: string;
  city: string;
  phone: string;
  email: string;
  letterCodePrefix: string;
  pembinaName: string;
  pembinaNip: string;
  headName: string;
  viceHeadName: string;
  secretaryName: string;
  treasurerName: string;
  uksCoordinatorName: string;
  trainingCoordinatorName: string;
}

export const DEFAULT_UNIT_SETTINGS: UnitSettings = {
  unitName: 'PMR Bakti Putra Mandiri',
  schoolName: '',
  tagline: 'Kemanusiaan · Kesamaan · Kenetralan · Kemandirian · Kesukarelaan · Kesatuan · Kesemestaan',
  tier: 'Wira',
  logoUrl: '',
  academicYear: '2026/2027',
  footerNote: '',
  address: '',
  city: '',
  phone: '',
  email: 'pmrbaktiputramandiri@gmail.com',
  letterCodePrefix: 'PMR-BPM',
  pembinaName: '',
  pembinaNip: '',
  headName: '',
  viceHeadName: '',
  secretaryName: '',
  treasurerName: '',
  uksCoordinatorName: '',
  trainingCoordinatorName: '',
};

export type AppSection =
  | 'dashboard'
  | 'members'
  | 'attendance'
  | 'finance'
  | 'letters'
  | 'inventory'
  | 'medicines'
  | 'materials'
  | 'reports'
  | 'settings'
  | 'access'
  | 'profile';

export const MEMBER_TIERS: MemberTier[] = ['Mula', 'Madya', 'Wira'];
export const MEMBER_STATUSES: MemberStatus[] = ['Aktif', 'Non-Aktif', 'Alumni'];
export const SESSION_TYPES: AttendanceSessionType[] = [
  'Latihan Rutin',
  'Piket UKS',
  'Bakti Sosial',
  'Rapat',
  'Diklat',
];
export const ATTENDANCE_STATUSES: AttendanceStatus[] = ['Hadir', 'Izin', 'Sakit', 'Alpha'];
export const FINANCE_INCOME_CATEGORIES = [
  'Iuran Anggota',
  'Dana Sekolah',
  'Donasi',
  'Usaha Dana',
  'Lainnya',
];
export const FINANCE_EXPENSE_CATEGORIES = [
  'Pembelian Obat',
  'Alat & Inventaris',
  'Kegiatan & Lomba',
  'Konsumsi Latihan',
  'Administrasi & ATK',
  'Lainnya',
];
export const LETTER_URGENCIES: LetterUrgency[] = ['Biasa', 'Penting', 'Segera'];
export const LETTER_STATUSES: LetterStatus[] = ['Diterima', 'Diproses', 'Diarsipkan', 'Terkirim'];
export const INVENTORY_CATEGORIES: InventoryCategory[] = [
  'Tandu & Evakuasi',
  'Alat Medis',
  'Perlengkapan Latihan',
  'Administrasi',
  'Lainnya',
];
export const INVENTORY_CONDITIONS: InventoryCondition[] = ['Baik', 'Rusak Ringan', 'Rusak Berat'];
export const MEDICINE_CATEGORIES: MedicineCategory[] = [
  'Analgesik',
  'Antiseptik',
  'Perban & Kasa',
  'Pencernaan',
  'Pernapasan',
  'Alat Habis Pakai',
  'Lainnya',
];
export const MATERIAL_CATEGORIES: MaterialCategory[] = [
  'Gerakan Kepalangmerahan',
  'Pertolongan Pertama',
  'Perawatan Keluarga',
  'Kesehatan Remaja',
  'Donor Darah',
  'Kesiapsiagaan Bencana',
  'Kepemimpinan',
];

export const HERO_BANNER_SRC = '/src/assets/images/hero_pmr_banner_1797821622862.jpg';
export const PMR_STUDENTS_HERO_SRC = '/src/assets/images/pmr_wira_topi_kuning_1797825554524.jpg';
export const FIRSTAID_KIT_SRC = '/src/assets/images/pmr_firstaid_kit_1797821621282.jpg';
export const TRAINING_GUIDE_SRC = '/src/assets/images/pmr_training_guide_1797821621841.jpg';

export function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDateID(isoDate?: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return '-';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(dt);
}

export function isExpiringSoon(expiryDate?: string, daysThreshold = 30): boolean {
  if (!expiryDate || !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const [y, m, d] = expiryDate.split('-').map(Number);
  const exp = new Date(y, m - 1, d);
  const diffDays = (exp.getTime() - today.getTime()) / (1000 * 60 * 60 * 24);
  return diffDays <= daysThreshold;
}

export function isExpired(expiryDate?: string): boolean {
  if (!expiryDate || !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const [y, m, d] = expiryDate.split('-').map(Number);
  const exp = new Date(y, m - 1, d);
  return exp.getTime() < today.getTime();
}

export function clampStr(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export function isSafeUrl(url: string): boolean {
  if (!url) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function exportToCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escape = (cell: string | number) => {
    const s = String(cell ?? '');
    if (/[",\n\r]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
