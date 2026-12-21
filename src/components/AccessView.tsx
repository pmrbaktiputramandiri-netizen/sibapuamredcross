import React, { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { Check, Layers, LogOut, Pencil, Plus, Trash2, UserCircle, UserPlus, X } from 'lucide-react';
import { BOOTSTRAPPED_ADMIN_EMAIL, db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AccessLevel,
  AccessRequestDoc,
  AdminDoc,
  AppSection,
  Material,
  OfficerDoc,
  RoleInvite,
} from '../types';
import {
  ALL_APP_SECTIONS,
  clampStr,
  DEFAULT_OFFICER_PERMISSIONS,
  SECTION_PERMISSION_OPTIONS,
} from '../types';
import { ConfirmDialog, FieldLabel, inputClass, Modal, TableSkeleton, UnitLogo } from './UI';
import { MaterialsView } from './MaterialsView';
import { useSettings } from '../context/SettingsContext';
import { useAuth } from '../context/AuthContext';
import { getTimeGreetingID } from '../context/PresenceContext';
import { OnlineUsersButton } from './OnlineUsersWidget';
import {
  ProfileAvatar,
  ProfileView,
  UserProfileModal,
  type ProfileModalTarget,
} from './ProfileView';

interface AccessViewProps {
  uid: string;
  onToast: (type: 'success' | 'error', text: string) => void;
}

const STANDARD_LEVEL_TEMPLATES: {
  name: string;
  baseRole: 'officer' | 'admin';
  description: string;
  permissions: AppSection[];
}[] = [
  {
    name: 'Ketua / Pembina (Admin)',
    baseRole: 'admin',
    description: 'Akses penuh seluruh modul, pengaturan unit, dan manajemen level.',
    permissions: [...ALL_APP_SECTIONS],
  },
  {
    name: 'Sekretaris PMR',
    baseRole: 'officer',
    description: 'Kelola data anggota, absensi kegiatan, persuratan, dan laporan.',
    permissions: ['dashboard', 'members', 'attendance', 'letters', 'materials', 'reports'],
  },
  {
    name: 'Bendahara PMR',
    baseRole: 'officer',
    description: 'Kelola buku kas pemasukan, pengeluaran, dan laporan keuangan.',
    permissions: ['dashboard', 'finance', 'reports'],
  },
  {
    name: 'Petugas UKS / Obat',
    baseRole: 'officer',
    description: 'Kelola stok obat masuk & keluar serta inventaris sarana UKS.',
    permissions: ['dashboard', 'inventory', 'medicines', 'reports'],
  },
  {
    name: 'Koordinator Diklat',
    baseRole: 'officer',
    description: 'Kelola materi pelatihan kepalangmerahan dan absensi latihan.',
    permissions: ['dashboard', 'attendance', 'materials', 'reports'],
  },
];

export function AccessView({ uid, onToast }: AccessViewProps) {
  const [activeTab, setActiveTab] = useState<'accounts' | 'levels'>('accounts');
  const [levels, setLevels] = useState<AccessLevel[]>([]);
  const [admins, setAdmins] = useState<AdminDoc[]>([]);
  const [officers, setOfficers] = useState<OfficerDoc[]>([]);
  const [invites, setInvites] = useState<RoleInvite[]>([]);
  const [requests, setRequests] = useState<AccessRequestDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Selected level per pending request
  const [reqLevelMap, setReqLevelMap] = useState<Record<string, string>>({});

  // Level modal state
  const [levelModalOpen, setLevelModalOpen] = useState(false);
  const [editingLevel, setEditingLevel] = useState<AccessLevel | null>(null);
  const [levelForm, setLevelForm] = useState<{
    name: string;
    baseRole: 'officer' | 'admin';
    description: string;
    permissions: AppSection[];
  }>({
    name: '',
    baseRole: 'officer',
    description: '',
    permissions: ['dashboard'],
  });

  // Invite modal state (pre-assign account by email)
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [editingInvite, setEditingInvite] = useState<RoleInvite | null>(null);
  const [inviteForm, setInviteForm] = useState({
    email: '',
    name: '',
    levelId: '',
    baseRole: 'officer' as 'officer' | 'admin',
    division: 'Petugas PMR',
  });

  // Edit existing officer/admin level modal
  const [editMemberTarget, setEditMemberTarget] = useState<
    | { kind: 'officer'; data: OfficerDoc }
    | { kind: 'admin'; data: AdminDoc }
    | null
  >(null);
  const [editMemberLevelId, setEditMemberLevelId] = useState('');
  const [editMemberDivision, setEditMemberDivision] = useState('');

  // Confirm delete dialogs
  const [revokeTarget, setRevokeTarget] = useState<OfficerDoc | null>(null);
  const [revokeAdminTarget, setRevokeAdminTarget] = useState<AdminDoc | null>(null);
  const [deleteLevelTarget, setDeleteLevelTarget] = useState<AccessLevel | null>(null);
  const [deleteInviteTarget, setDeleteInviteTarget] = useState<RoleInvite | null>(null);
  const [profileTarget, setProfileTarget] = useState<ProfileModalTarget | null>(null);

  const safeLog = (error: unknown, op: OperationType, path: string) => {
    try {
      handleFirestoreError(error, op, path);
    } catch {
      // Logged by handleFirestoreError
    }
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const lvlSnap = await getDocs(query(collection(db, 'access_levels'), limit(50)));
      setLevels(
        lvlSnap.docs
          .map((d) => d.data() as AccessLevel)
          .sort((a, b) => a.name.localeCompare(b.name))
      );
    } catch (error) {
      onToast('error', 'Gagal memuat daftar level akses.');
      safeLog(error, OperationType.LIST, 'access_levels');
    }

    try {
      const admSnap = await getDocs(query(collection(db, 'admins'), limit(50)));
      setAdmins(admSnap.docs.map((d) => d.data() as AdminDoc));
    } catch (error) {
      onToast('error', 'Gagal memuat daftar admin.');
      safeLog(error, OperationType.LIST, 'admins');
    }

    try {
      const offSnap = await getDocs(query(collection(db, 'officers'), limit(100)));
      setOfficers(offSnap.docs.map((d) => d.data() as OfficerDoc));
    } catch (error) {
      onToast('error', 'Gagal memuat daftar petugas.');
      safeLog(error, OperationType.LIST, 'officers');
    }

    try {
      const invSnap = await getDocs(query(collection(db, 'role_invites'), limit(100)));
      setInvites(invSnap.docs.map((d) => d.data() as RoleInvite));
    } catch (error) {
      onToast('error', 'Gagal memuat daftar akun terdaftar (email).');
      safeLog(error, OperationType.LIST, 'role_invites');
    }

    try {
      const reqSnap = await getDocs(query(collection(db, 'access_requests'), limit(100)));
      setRequests(reqSnap.docs.map((d) => d.data() as AccessRequestDoc));
    } catch (error) {
      onToast('error', 'Gagal memuat daftar permintaan akses.');
      safeLog(error, OperationType.LIST, 'access_requests');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  // --- Level CRUD ---
  const openCreateLevel = () => {
    setEditingLevel(null);
    setLevelForm({
      name: '',
      baseRole: 'officer',
      description: '',
      permissions: ['dashboard', 'members', 'attendance', 'reports'],
    });
    setLevelModalOpen(true);
  };

  const openEditLevel = (lvl: AccessLevel) => {
    setEditingLevel(lvl);
    setLevelForm({
      name: lvl.name,
      baseRole: lvl.baseRole,
      description: lvl.description || '',
      permissions: lvl.permissions.length > 0 ? [...lvl.permissions] : ['dashboard'],
    });
    setLevelModalOpen(true);
  };

  const togglePermission = (perm: AppSection) => {
    if (perm === 'dashboard') return; // always enabled
    if (levelForm.baseRole === 'admin' && perm === 'access') return; // admin always keeps access
    setLevelForm((prev) => {
      const exists = prev.permissions.includes(perm);
      return {
        ...prev,
        permissions: exists
          ? prev.permissions.filter((p) => p !== perm)
          : [...prev.permissions, perm],
      };
    });
  };

  const handleSaveLevel = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = clampStr(levelForm.name, 80);
    if (!cleanName) {
      onToast('error', 'Nama level wajib diisi.');
      return;
    }

    const permSet = new Set<AppSection>(levelForm.permissions);
    permSet.add('dashboard');
    if (levelForm.baseRole === 'admin') {
      permSet.add('access');
    } else {
      permSet.delete('access');
    }
    const cleanPerms = ALL_APP_SECTIONS.filter((p) => permSet.has(p));

    setBusyId('level-save');
    try {
      if (editingLevel) {
        await updateDoc(doc(db, 'access_levels', editingLevel.id), {
          name: cleanName,
          baseRole: levelForm.baseRole,
          description: clampStr(levelForm.description, 240),
          permissions: cleanPerms,
          updatedAt: serverTimestamp(),
        });
        onToast('success', `Level "${cleanName}" diperbarui.`);
      } else {
        const ref = doc(collection(db, 'access_levels'));
        await setDoc(ref, {
          id: ref.id,
          name: cleanName,
          baseRole: levelForm.baseRole,
          description: clampStr(levelForm.description, 240),
          permissions: cleanPerms,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        onToast('success', `Level "${cleanName}" berhasil dibuat.`);
      }
      setLevelModalOpen(false);
      await loadData();
    } catch (error) {
      onToast('error', 'Gagal menyimpan level akses.');
      safeLog(error, OperationType.WRITE, 'access_levels');
    } finally {
      setBusyId(null);
    }
  };

  const handleSeedStandardLevels = async () => {
    setBusyId('seed-levels');
    try {
      const batch = writeBatch(db);
      for (const tpl of STANDARD_LEVEL_TEMPLATES) {
        const ref = doc(collection(db, 'access_levels'));
        batch.set(ref, {
          id: ref.id,
          name: tpl.name,
          baseRole: tpl.baseRole,
          description: tpl.description,
          permissions: tpl.permissions,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      onToast('success', 'Paket level standar berhasil dibuat.');
      await loadData();
    } catch (error) {
      onToast('error', 'Gagal membuat paket level standar.');
      safeLog(error, OperationType.WRITE, 'access_levels');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteLevel = async () => {
    if (!deleteLevelTarget) return;
    setBusyId(deleteLevelTarget.id);
    try {
      await deleteDoc(doc(db, 'access_levels', deleteLevelTarget.id));
      onToast('success', `Level "${deleteLevelTarget.name}" dihapus.`);
      setDeleteLevelTarget(null);
      await loadData();
    } catch (error) {
      onToast('error', 'Gagal menghapus level akses.');
      safeLog(error, OperationType.DELETE, `access_levels/${deleteLevelTarget.id}`);
    } finally {
      setBusyId(null);
    }
  };

  // --- Invite CRUD (Add account by email + level) ---
  const openCreateInvite = () => {
    const defaultLvl = levels[0];
    setEditingInvite(null);
    setInviteForm({
      email: '',
      name: '',
      levelId: defaultLvl?.id || '',
      baseRole: defaultLvl?.baseRole || 'officer',
      division: defaultLvl?.name || 'Petugas PMR',
    });
    setInviteModalOpen(true);
  };

  const openEditInvite = (inv: RoleInvite) => {
    setEditingInvite(inv);
    setInviteForm({
      email: inv.email,
      name: inv.name,
      levelId: inv.levelId || '',
      baseRole: inv.baseRole,
      division: inv.division,
    });
    setInviteModalOpen(true);
  };

  const handleSaveInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = inviteForm.email.trim().toLowerCase();
    const cleanName = clampStr(inviteForm.name, 120);
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      onToast('error', 'Masukkan alamat email Google yang valid.');
      return;
    }
    if (!cleanName) {
      onToast('error', 'Nama pengguna wajib diisi.');
      return;
    }

    const chosenLevel = levels.find((l) => l.id === inviteForm.levelId);
    const resolvedBaseRole = chosenLevel ? chosenLevel.baseRole : inviteForm.baseRole;
    const resolvedDivision = clampStr(
      inviteForm.division || chosenLevel?.name || (resolvedBaseRole === 'admin' ? 'Admin Unit' : 'Petugas PMR'),
      80
    );

    setBusyId('invite-save');
    try {
      if (editingInvite) {
        await updateDoc(doc(db, 'role_invites', editingInvite.id), {
          name: cleanName,
          baseRole: resolvedBaseRole,
          levelId: chosenLevel?.id || '',
          levelName: chosenLevel?.name || '',
          division: resolvedDivision,
          updatedAt: serverTimestamp(),
        });
        onToast('success', `Penugasan untuk ${cleanEmail} diperbarui.`);
      } else {
        const ref = doc(collection(db, 'role_invites'));
        await setDoc(ref, {
          id: ref.id,
          email: clampStr(cleanEmail, 160),
          name: cleanName,
          baseRole: resolvedBaseRole,
          levelId: chosenLevel?.id || '',
          levelName: chosenLevel?.name || '',
          division: resolvedDivision,
          status: 'pending',
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        onToast('success', `Akun ${cleanEmail} ditambahkan. Aktif otomatis saat pengguna masuk dengan Google.`);
      }
      setInviteModalOpen(false);
      await loadData();
    } catch (error) {
      onToast('error', 'Gagal menyimpan akun berdasarkan email.');
      safeLog(error, OperationType.WRITE, 'role_invites');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteInvite = async () => {
    if (!deleteInviteTarget) return;
    setBusyId(deleteInviteTarget.id);
    try {
      await deleteDoc(doc(db, 'role_invites', deleteInviteTarget.id));
      onToast('success', `Undangan ${deleteInviteTarget.email} dihapus.`);
      setDeleteInviteTarget(null);
      await loadData();
    } catch (error) {
      onToast('error', 'Gagal menghapus undangan.');
      safeLog(error, OperationType.DELETE, `role_invites/${deleteInviteTarget.id}`);
    } finally {
      setBusyId(null);
    }
  };

  // --- Approve / Reject Requests with selected Level ---
  const handleApprove = async (req: AccessRequestDoc) => {
    const selectedLevelId = reqLevelMap[req.uid] || levels[0]?.id || '';
    const chosenLevel = levels.find((l) => l.id === selectedLevelId);
    const targetRole: 'officer' | 'admin' = chosenLevel?.baseRole || 'officer';

    setBusyId(req.uid);
    try {
      const batch = writeBatch(db);
      if (targetRole === 'admin') {
        const payload: Record<string, unknown> = {
          uid: req.uid,
          email: clampStr(req.email.toLowerCase(), 160),
          name: clampStr(req.displayName, 120),
          createdAt: serverTimestamp(),
        };
        if (chosenLevel) {
          payload.levelId = chosenLevel.id;
          payload.levelName = chosenLevel.name;
        }
        batch.set(doc(db, 'admins', req.uid), payload);
      } else {
        const payload: Record<string, unknown> = {
          uid: req.uid,
          email: clampStr(req.email.toLowerCase(), 160),
          name: clampStr(req.displayName, 120),
          division: clampStr(chosenLevel?.name || 'Petugas PMR', 80),
          addedBy: uid,
          createdAt: serverTimestamp(),
        };
        if (chosenLevel) {
          payload.levelId = chosenLevel.id;
          payload.levelName = chosenLevel.name;
        }
        batch.set(doc(db, 'officers', req.uid), payload);
      }

      batch.update(doc(db, 'access_requests', req.uid), {
        status: 'approved',
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', req.uid), {
        role: targetRole,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      onToast(
        'success',
        `${req.displayName} disetujui sebagai ${chosenLevel?.name || (targetRole === 'admin' ? 'Admin' : 'Petugas')}.`
      );
      await loadData();
    } catch (error) {
      onToast('error', 'Gagal menyetujui permintaan akses.');
      safeLog(error, OperationType.WRITE, `${targetRole}s/${req.uid}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (req: AccessRequestDoc) => {
    setBusyId(req.uid);
    try {
      await updateDoc(doc(db, 'access_requests', req.uid), {
        status: 'rejected',
        updatedAt: serverTimestamp(),
      });
      onToast('success', `Permintaan dari ${req.displayName} ditolak.`);
      await loadData();
    } catch (error) {
      onToast('error', 'Gagal menolak permintaan.');
      safeLog(error, OperationType.UPDATE, `access_requests/${req.uid}`);
    } finally {
      setBusyId(null);
    }
  };

  // --- Update existing officer/admin level ---
  const openEditMemberLevel = (
    target: { kind: 'officer'; data: OfficerDoc } | { kind: 'admin'; data: AdminDoc }
  ) => {
    setEditMemberTarget(target);
    setEditMemberLevelId(target.data.levelId || '');
    setEditMemberDivision(target.kind === 'officer' ? target.data.division : 'Admin Unit');
  };

  const handleSaveMemberLevel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editMemberTarget) return;
    const chosenLevel = levels.find((l) => l.id === editMemberLevelId);
    setBusyId(editMemberTarget.data.uid);
    try {
      if (editMemberTarget.kind === 'officer') {
        await updateDoc(doc(db, 'officers', editMemberTarget.data.uid), {
          email: editMemberTarget.data.email,
          name: editMemberTarget.data.name,
          division: clampStr(editMemberDivision || chosenLevel?.name || 'Petugas PMR', 80),
          levelId: chosenLevel?.id || '',
          levelName: chosenLevel?.name || '',
        });
      } else {
        await updateDoc(doc(db, 'admins', editMemberTarget.data.uid), {
          email: editMemberTarget.data.email,
          name: editMemberTarget.data.name,
          levelId: chosenLevel?.id || '',
          levelName: chosenLevel?.name || '',
        });
      }
      onToast('success', `Level untuk ${editMemberTarget.data.name} diperbarui.`);
      setEditMemberTarget(null);
      await loadData();
    } catch (error) {
      onToast('error', 'Gagal memperbarui level pengguna.');
      safeLog(
        error,
        OperationType.UPDATE,
        `${editMemberTarget.kind}s/${editMemberTarget.data.uid}`
      );
    } finally {
      setBusyId(null);
    }
  };

  // --- Revoke access ---
  const handleRevokeOfficer = async () => {
    if (!revokeTarget) return;
    setBusyId(revokeTarget.uid);
    try {
      await deleteDoc(doc(db, 'officers', revokeTarget.uid));
      await updateDoc(doc(db, 'users', revokeTarget.uid), {
        role: 'member',
        updatedAt: serverTimestamp(),
      });
      onToast('success', `Akses petugas ${revokeTarget.name} dicabut.`);
      setRevokeTarget(null);
      await loadData();
    } catch (error) {
      onToast('error', 'Gagal mencabut akses petugas.');
      safeLog(error, OperationType.DELETE, `officers/${revokeTarget.uid}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleRevokeAdmin = async () => {
    if (!revokeAdminTarget) return;
    setBusyId(revokeAdminTarget.uid);
    try {
      await deleteDoc(doc(db, 'admins', revokeAdminTarget.uid));
      await updateDoc(doc(db, 'users', revokeAdminTarget.uid), {
        role: 'member',
        updatedAt: serverTimestamp(),
      });
      onToast('success', `Akses admin ${revokeAdminTarget.name} dicabut.`);
      setRevokeAdminTarget(null);
      await loadData();
    } catch (error) {
      onToast('error', 'Gagal mencabut akses admin.');
      safeLog(error, OperationType.DELETE, `admins/${revokeAdminTarget.uid}`);
    } finally {
      setBusyId(null);
    }
  };

  const pendingRequests = requests.filter((r) => r.status === 'pending');
  const pendingInvites = invites.filter((i) => i.status === 'pending');
  const permLabelMap = Object.fromEntries(SECTION_PERMISSION_OPTIONS.map((p) => [p.id, p.label]));

  return (
    <div className="space-y-6">
      {/* Header summary + action bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Manajemen Level, Admin & Petugas
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 mt-1 max-w-2xl">
            Buat level akses (misalnya Sekretaris, Bendahara, Petugas UKS, atau Admin), lalu tetapkan level tersebut ke akun Google petugas melalui email atau persetujuan permintaan masuk.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openCreateLevel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Layers className="w-3.5 h-3.5" />
            Buat Level
          </button>
          <button
            type="button"
            onClick={openCreateInvite}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg cursor-pointer whitespace-nowrap"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Tambah Akun (Email)
          </button>
        </div>
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex items-center gap-1 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('accounts')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
            activeTab === 'accounts'
              ? 'border-[#B91C1C] text-[#B91C1C]'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          Akun & Permintaan ({admins.length + officers.length + pendingRequests.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('levels')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
            activeTab === 'levels'
              ? 'border-[#B91C1C] text-[#B91C1C]'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          Level Akses ({levels.length})
        </button>
      </div>

      {loading ? (
        <TableSkeleton rows={4} cols={4} />
      ) : activeTab === 'levels' ? (
        <section className="space-y-4">
          {levels.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
              <p className="text-sm font-medium text-slate-900">Belum ada level akses kustom.</p>
              <p className="text-xs text-slate-600 max-w-md mx-auto">
                Anda dapat membuat level sendiri atau memuat paket standar (Ketua/Admin, Sekretaris, Bendahara, Petugas UKS, dan Koordinator Diklat).
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  disabled={busyId === 'seed-levels'}
                  onClick={() => void handleSeedStandardLevels()}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {busyId === 'seed-levels' ? 'Membuat...' : 'Muat Paket Level Standar'}
                </button>
                <button
                  type="button"
                  onClick={openCreateLevel}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  Buat Level Manual
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {levels.map((lvl) => (
                <article
                  key={lvl.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-[11px] font-medium text-slate-500">
                          {lvl.baseRole === 'admin' ? 'Tipe Dasar: Admin' : 'Tipe Dasar: Petugas'}
                        </p>
                        <h3 className="font-display text-base font-semibold text-slate-900 mt-0.5">
                          {lvl.name}
                        </h3>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditLevel(lvl)}
                          aria-label={`Ubah level ${lvl.name}`}
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteLevelTarget(lvl)}
                          aria-label={`Hapus level ${lvl.name}`}
                          className="p-1.5 text-slate-500 hover:text-[#B91C1C] hover:bg-red-50 rounded-md cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    {lvl.description && (
                      <p className="text-xs text-slate-600 mt-1.5">{lvl.description}</p>
                    )}
                    <div className="mt-3 pt-3 border-t border-slate-100">
                      <p className="text-[11px] font-medium text-slate-500 mb-1">Menu Diizinkan:</p>
                      <p className="text-xs text-slate-700 leading-relaxed">
                        {lvl.permissions.map((p) => permLabelMap[p] || p).join(' · ')}
                      </p>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      ) : (
        <div className="space-y-6">
          {/* Pending Access Requests */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Permintaan Akses Masuk ({pendingRequests.length})
              </h3>
            </div>
            {pendingRequests.length === 0 ? (
              <div className="px-5 py-6 text-xs text-slate-500 text-center">
                Tidak ada permintaan akses baru saat ini.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {pendingRequests.map((req) => (
                  <div
                    key={req.uid}
                    className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900">{req.displayName}</p>
                      <p className="text-xs text-slate-500">{req.email}</p>
                      {req.note && (
                        <p className="text-xs text-slate-600 mt-1">Catatan: {req.note}</p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {levels.length > 0 && (
                        <select
                          aria-label={`Pilih level untuk ${req.displayName}`}
                          value={reqLevelMap[req.uid] || levels[0]?.id || ''}
                          onChange={(e) =>
                            setReqLevelMap((prev) => ({ ...prev, [req.uid]: e.target.value }))
                          }
                          className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white text-slate-800"
                        >
                          {levels.map((l) => (
                            <option key={l.id} value={l.id}>
                              {l.name} ({l.baseRole === 'admin' ? 'Admin' : 'Petugas'})
                            </option>
                          ))}
                        </select>
                      )}
                      <button
                        type="button"
                        disabled={busyId === req.uid}
                        onClick={() => void handleApprove(req)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Setujui
                      </button>
                      <button
                        type="button"
                        disabled={busyId === req.uid}
                        onClick={() => void handleReject(req)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        Tolak
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Pending Email Invites */}
          {pendingInvites.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100">
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Akun Terdaftar Menunggu Login Pertama ({pendingInvites.length})
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-left text-xs font-medium text-slate-500">
                      <th className="px-5 py-3">Nama</th>
                      <th className="px-4 py-3">Email Google</th>
                      <th className="px-4 py-3">Level</th>
                      <th className="px-4 py-3">Tipe</th>
                      <th className="px-5 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pendingInvites.map((inv) => (
                      <tr key={inv.id}>
                        <td className="px-5 py-3 font-medium text-slate-900">{inv.name}</td>
                        <td className="px-4 py-3 text-xs text-slate-600">{inv.email}</td>
                        <td className="px-4 py-3 text-xs text-slate-800">
                          {inv.levelName || inv.division}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          {inv.baseRole === 'admin' ? 'Admin' : 'Petugas'}
                        </td>
                        <td className="px-5 py-3 text-right whitespace-nowrap space-x-1">
                          <button
                            type="button"
                            onClick={() => openEditInvite(inv)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            Ubah
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteInviteTarget(inv)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-[#B91C1C] hover:bg-red-50 rounded-md cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            Hapus
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Active Admins */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Daftar Admin Aktif ({admins.length + 1})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-left text-xs font-medium text-slate-500">
                    <th className="px-5 py-3">Nama</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Level</th>
                    <th className="px-5 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="px-5 py-3 font-medium text-slate-900">Admin Utama Unit</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{BOOTSTRAPPED_ADMIN_EMAIL}</td>
                    <td className="px-4 py-3 text-xs text-slate-800">Pemilik / Akses Penuh</td>
                    <td className="px-5 py-3 text-right text-xs text-slate-400">Tetap</td>
                  </tr>
                  {admins.map((adm) => (
                    <tr key={adm.uid}>
                      <td className="px-5 py-3 font-medium text-slate-900">{adm.name}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">{adm.email}</td>
                      <td className="px-4 py-3 text-xs text-slate-800">
                        {adm.levelName || 'Admin'}
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap space-x-1">
                        <button
                          type="button"
                          onClick={() =>
                            setProfileTarget({
                              uid: adm.uid,
                              fallbackName: adm.name,
                              fallbackEmail: adm.email,
                              fallbackRole: 'admin',
                              fallbackLevelName: adm.levelName || 'Admin',
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer"
                        >
                          <UserCircle className="w-3.5 h-3.5" />
                          Profil
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditMemberLevel({ kind: 'admin', data: adm })}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          Level
                        </button>
                        {adm.uid !== uid && (
                          <button
                            type="button"
                            onClick={() => setRevokeAdminTarget(adm)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#B91C1C] hover:bg-red-50 rounded-md cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Cabut
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Active Officers */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Daftar Petugas Aktif ({officers.length})
              </h3>
            </div>
            {officers.length === 0 ? (
              <div className="px-5 py-8 text-xs text-slate-500 text-center">
                Belum ada petugas aktif. Klik &quot;Tambah Akun (Email)&quot; untuk mendaftarkan petugas beserta levelnya.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-left text-xs font-medium text-slate-500">
                      <th className="px-5 py-3">Nama</th>
                      <th className="px-4 py-3">Email</th>
                      <th className="px-4 py-3">Level Akses</th>
                      <th className="px-4 py-3">Divisi</th>
                      <th className="px-5 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {officers.map((off) => (
                      <tr key={off.uid}>
                        <td className="px-5 py-3 font-medium text-slate-900">{off.name}</td>
                        <td className="px-4 py-3 text-xs text-slate-600">{off.email}</td>
                        <td className="px-4 py-3 text-xs font-medium text-slate-800">
                          {off.levelName || 'Semua Menu Petugas'}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">{off.division}</td>
                        <td className="px-5 py-3 text-right whitespace-nowrap space-x-1">
                          <button
                            type="button"
                            onClick={() =>
                              setProfileTarget({
                                uid: off.uid,
                                fallbackName: off.name,
                                fallbackEmail: off.email,
                                fallbackRole: 'officer',
                                fallbackLevelName: off.levelName || off.division,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer"
                          >
                            <UserCircle className="w-3.5 h-3.5" />
                            Profil
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditMemberLevel({ kind: 'officer', data: off })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            Ubah Level
                          </button>
                          <button
                            type="button"
                            onClick={() => setRevokeTarget(off)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#B91C1C] hover:bg-red-50 rounded-md cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Cabut
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Modal: Create/Edit Access Level */}
      <Modal
        open={levelModalOpen}
        title={editingLevel ? 'Ubah Level Akses' : 'Buat Level Akses Baru'}
        onClose={() => setLevelModalOpen(false)}
      >
        <form onSubmit={(e) => void handleSaveLevel(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel label="Nama Level" required htmlFor="lvl-name" />
              <input
                id="lvl-name"
                value={levelForm.name}
                onChange={(e) => setLevelForm({ ...levelForm, name: e.target.value })}
                placeholder="Contoh: Bendahara PMR"
                maxLength={80}
                required
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel label="Tipe Portal Masuk" required htmlFor="lvl-role" />
              <select
                id="lvl-role"
                value={levelForm.baseRole}
                onChange={(e) => {
                  const nextRole = e.target.value as 'officer' | 'admin';
                  setLevelForm((prev) => ({
                    ...prev,
                    baseRole: nextRole,
                    permissions:
                      nextRole === 'admin'
                        ? [...new Set<AppSection>([...prev.permissions, 'access', 'dashboard'])]
                        : prev.permissions.filter((p) => p !== 'access'),
                  }));
                }}
                className={inputClass}
              >
                <option value="officer">Petugas (Portal Petugas)</option>
                <option value="admin">Admin (Portal Admin)</option>
              </select>
            </div>
          </div>

          <div>
            <FieldLabel label="Deskripsi Singkat" htmlFor="lvl-desc" />
            <input
              id="lvl-desc"
              value={levelForm.description}
              onChange={(e) => setLevelForm({ ...levelForm, description: e.target.value })}
              placeholder="Tugas dan tanggung jawab level ini"
              maxLength={240}
              className={inputClass}
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <FieldLabel label="Menu yang Dapat Diakses" />
              <button
                type="button"
                onClick={() =>
                  setLevelForm((prev) => ({
                    ...prev,
                    permissions:
                      prev.baseRole === 'admin'
                        ? [...ALL_APP_SECTIONS]
                        : [...DEFAULT_OFFICER_PERMISSIONS],
                  }))
                }
                className="text-[11px] font-medium text-[#B91C1C] hover:underline cursor-pointer"
              >
                Pilih Semua
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 border border-slate-200 rounded-lg p-3 bg-slate-50/50">
              {SECTION_PERMISSION_OPTIONS.filter(
                (opt) => !opt.adminOnly || levelForm.baseRole === 'admin'
              ).map((opt) => {
                const locked =
                  opt.id === 'dashboard' || (levelForm.baseRole === 'admin' && opt.id === 'access');
                const checked = locked || levelForm.permissions.includes(opt.id);
                return (
                  <label
                    key={opt.id}
                    className={`flex items-center gap-2 text-xs ${
                      locked ? 'text-slate-500' : 'text-slate-800 cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={locked}
                      onChange={() => togglePermission(opt.id)}
                      className="rounded border-slate-300 text-[#B91C1C] focus:ring-[#B91C1C]"
                    />
                    <span>{opt.label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setLevelModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={busyId === 'level-save'}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {busyId === 'level-save' ? 'Menyimpan...' : 'Simpan Level'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Add/Edit Pre-Assigned Account by Email */}
      <Modal
        open={inviteModalOpen}
        title={editingInvite ? 'Ubah Penugasan Akun' : 'Tambah Akun Petugas / Admin'}
        onClose={() => setInviteModalOpen(false)}
      >
        <form onSubmit={(e) => void handleSaveInvite(e)} className="space-y-4">
          <p className="text-xs text-slate-600">
            Saat pemilik email Google ini masuk melalui halaman login <strong>Admin</strong> atau <strong>Petugas</strong>, akunnya langsung aktif sesuai level yang Anda pilih.
          </p>

          <div>
            <FieldLabel label="Email Google" required htmlFor="inv-email" />
            <input
              id="inv-email"
              type="email"
              value={inviteForm.email}
              disabled={Boolean(editingInvite)}
              onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
              placeholder="nama.pengurus@gmail.com"
              maxLength={160}
              required
              className={inputClass}
            />
          </div>

          <div>
            <FieldLabel label="Nama Lengkap" required htmlFor="inv-name" />
            <input
              id="inv-name"
              value={inviteForm.name}
              onChange={(e) => setInviteForm({ ...inviteForm, name: e.target.value })}
              placeholder="Nama pengurus atau pembina"
              maxLength={120}
              required
              className={inputClass}
            />
          </div>

          {levels.length > 0 ? (
            <div>
              <FieldLabel label="Pilih Level Akses" required htmlFor="inv-level" />
              <select
                id="inv-level"
                value={inviteForm.levelId}
                onChange={(e) => {
                  const lvl = levels.find((l) => l.id === e.target.value);
                  setInviteForm((prev) => ({
                    ...prev,
                    levelId: e.target.value,
                    baseRole: lvl?.baseRole || 'officer',
                    division: lvl?.name || prev.division,
                  }));
                }}
                className={inputClass}
              >
                {levels.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name} — Portal {l.baseRole === 'admin' ? 'Admin' : 'Petugas'}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <FieldLabel label="Tipe Portal" required htmlFor="inv-base" />
              <select
                id="inv-base"
                value={inviteForm.baseRole}
                onChange={(e) =>
                  setInviteForm({ ...inviteForm, baseRole: e.target.value as 'officer' | 'admin' })
                }
                className={inputClass}
              >
                <option value="officer">Petugas (Semua Menu Petugas)</option>
                <option value="admin">Admin (Akses Penuh)</option>
              </select>
            </div>
          )}

          <div>
            <FieldLabel label="Divisi / Jabatan" htmlFor="inv-div" />
            <input
              id="inv-div"
              value={inviteForm.division}
              onChange={(e) => setInviteForm({ ...inviteForm, division: e.target.value })}
              placeholder="Contoh: Divisi UKS / Bendahara"
              maxLength={80}
              className={inputClass}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setInviteModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={busyId === 'invite-save'}
              className="px-4 py-2 text-xs font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {busyId === 'invite-save' ? 'Menyimpan...' : 'Simpan Akun'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Edit Existing Officer/Admin Level */}
      <Modal
        open={Boolean(editMemberTarget)}
        title={`Ubah Level — ${editMemberTarget?.data.name || ''}`}
        onClose={() => setEditMemberTarget(null)}
      >
        <form onSubmit={(e) => void handleSaveMemberLevel(e)} className="space-y-4">
          <div>
            <FieldLabel label="Level Akses" htmlFor="edt-level" />
            <select
              id="edt-level"
              value={editMemberLevelId}
              onChange={(e) => setEditMemberLevelId(e.target.value)}
              className={inputClass}
            >
              <option value="">
                {editMemberTarget?.kind === 'admin'
                  ? 'Admin (Akses Penuh Standar)'
                  : 'Petugas (Semua Menu Petugas)'}
              </option>
              {levels
                .filter((l) => l.baseRole === editMemberTarget?.kind)
                .map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
            </select>
          </div>

          {editMemberTarget?.kind === 'officer' && (
            <div>
              <FieldLabel label="Divisi / Jabatan" htmlFor="edt-div" />
              <input
                id="edt-div"
                value={editMemberDivision}
                onChange={(e) => setEditMemberDivision(e.target.value)}
                maxLength={80}
                className={inputClass}
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditMemberTarget(null)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={Boolean(busyId)}
              className="px-4 py-2 text-xs font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 rounded-lg cursor-pointer"
            >
              Simpan Perubahan
            </button>
          </div>
        </form>
      </Modal>

      {/* Confirm dialogs */}
      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title="Cabut Akses Petugas?"
        message={`"${revokeTarget?.name}" tidak lagi dapat mengakses atau mengubah data administrasi PMR.`}
        confirmLabel="Cabut Akses"
        busy={Boolean(busyId)}
        onCancel={() => setRevokeTarget(null)}
        onConfirm={() => void handleRevokeOfficer()}
      />
      <ConfirmDialog
        open={Boolean(revokeAdminTarget)}
        title="Cabut Akses Admin?"
        message={`"${revokeAdminTarget?.name}" tidak lagi memiliki izin Admin.`}
        confirmLabel="Cabut Admin"
        busy={Boolean(busyId)}
        onCancel={() => setRevokeAdminTarget(null)}
        onConfirm={() => void handleRevokeAdmin()}
      />
      <ConfirmDialog
        open={Boolean(deleteLevelTarget)}
        title="Hapus Level Akses?"
        message={`Level "${deleteLevelTarget?.name}" akan dihapus. Petugas yang sebelumnya memakai level ini akan kembali ke akses standar petugas hingga diberi level baru.`}
        confirmLabel="Hapus Level"
        busy={Boolean(busyId)}
        onCancel={() => setDeleteLevelTarget(null)}
        onConfirm={() => void handleDeleteLevel()}
      />
      <ConfirmDialog
        open={Boolean(deleteInviteTarget)}
        title="Hapus Undangan Akun?"
        message={`Email "${deleteInviteTarget?.email}" tidak akan otomatis memperoleh akses saat masuk.`}
        confirmLabel="Hapus"
        busy={Boolean(busyId)}
        onCancel={() => setDeleteInviteTarget(null)}
        onConfirm={() => void handleDeleteInvite()}
      />
      <UserProfileModal target={profileTarget} onClose={() => setProfileTarget(null)} />
    </div>
  );
}

interface PendingPortalProps {
  uid: string;
  displayName: string;
  email: string;
  materials: Material[];
  materialsLoading: boolean;
  onSignOut: () => void;
  onToast: (type: 'success' | 'error', text: string) => void;
}

export function PendingMemberPortal({
  uid,
  displayName,
  email,
  materials,
  materialsLoading,
  onSignOut,
  onToast,
}: PendingPortalProps) {
  const { settings } = useSettings();
  const { photoUrl, role } = useAuth();
  const [reqDoc, setReqDoc] = useState<AccessRequestDoc | null>(null);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const snap = await getDoc(doc(db, 'access_requests', uid));
        if (snap.exists()) setReqDoc(snap.data() as AccessRequestDoc);
      } catch (err) {
        console.warn(err);
      }
    };
    void load();
  }, [uid]);

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await setDoc(doc(db, 'access_requests', uid), {
        uid,
        displayName: clampStr(displayName, 120),
        email: clampStr(email, 160),
        note: clampStr(note, 300),
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setReqDoc({
        uid,
        displayName,
        email,
        note,
        status: 'pending',
      });
      onToast('success', 'Permintaan akses petugas berhasil dikirim.');
    } catch (error) {
      onToast('error', 'Gagal mengirim permintaan akses.');
      handleFirestoreError(error, OperationType.CREATE, `access_requests/${uid}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div id="app-shell-root" className="min-h-screen bg-[#F8F9FA]">
      <header className="no-print bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <UnitLogo logoUrl={settings.logoUrl} unitName={settings.unitName} size={28} />
          <span className="font-display text-base font-bold text-slate-900 truncate">
            {settings.unitName}
          </span>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <OnlineUsersButton currentUid={uid} />
          <button
            type="button"
            onClick={() => setProfileOpen(true)}
            className="inline-flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <ProfileAvatar name={displayName} photoUrl={photoUrl} role={role} size={22} />
            <span className="hidden sm:inline">Profil Saya</span>
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            Keluar
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h1 className="font-display text-xl font-semibold text-slate-900">
            {getTimeGreetingID()}, selamat datang, {displayName}!
          </h1>
          <p className="text-sm text-slate-600 mt-1 max-w-2xl">
            Saat ini akun Anda terdaftar sebagai anggota umum sehingga Anda dapat membaca seluruh materi pelatihan yang dipublikasikan. Untuk masuk sebagai petugas atau admin sesuai level, silakan ajukan akses kepada Admin unit PMR.
          </p>

          <div className="mt-5 pt-5 border-t border-slate-100">
            {reqDoc?.status === 'pending' ? (
              <p className="text-sm font-medium text-amber-800">
                Permintaan akses Anda sedang menunggu penetapan level oleh Admin.
              </p>
            ) : reqDoc?.status === 'rejected' ? (
              <p className="text-sm font-medium text-[#B91C1C]">
                Permintaan akses Anda sebelumnya belum disetujui. Hubungi pembina atau admin PMR.
              </p>
            ) : (
              <form onSubmit={(e) => void handleRequest(e)} className="flex flex-col sm:flex-row gap-3 max-w-xl">
                <div className="flex-1">
                  <FieldLabel label="Alasan / Jabatan di PMR (opsional)" htmlFor="req-note" />
                  <input
                    id="req-note"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Contoh: Sekretaris / Bendahara / Petugas Piket UKS"
                    maxLength={300}
                    className={inputClass}
                  />
                </div>
                <div className="sm:self-end">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full sm:w-auto px-4 py-2 text-sm font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    {submitting ? 'Mengirim...' : 'Ajukan Akses Petugas'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>

        <MaterialsView
          materials={materials}
          loading={materialsLoading}
          uid={uid}
          canManage={false}
          defaultAuthorName={displayName}
          onToast={onToast}
        />
      </main>

      <Modal
        open={profileOpen}
        title="Profil Saya"
        onClose={() => setProfileOpen(false)}
        maxWidth="max-w-2xl"
      >
        <ProfileView onToast={onToast} compact />
      </Modal>
    </div>
  );
}
