import React, { useCallback, useEffect, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  BookOpen,
  CalendarCheck,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Package,
  Pill,
  Printer,
  Settings,
  ShieldCheck,
  UserCircle,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { db, formatReadableError, handleFirestoreError, OperationType } from './firebase';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SettingsProvider, useSettings } from './context/SettingsContext';
import { PresenceProvider, usePresence } from './context/PresenceContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { BrandMark, ToastStack, UnitLogo, type ToastMessage } from './components/UI';
import { OnlineUsersButton, WelcomeBanner } from './components/OnlineUsersWidget';
import { LoginScreen } from './components/LoginScreen';
import { DashboardView } from './components/DashboardView';
import { MembersView } from './components/MembersView';
import { AttendanceView } from './components/AttendanceView';
import { FinanceView } from './components/FinanceView';
import { LettersView } from './components/LettersView';
import { InventoryView } from './components/InventoryView';
import { MedicineView } from './components/MedicineView';
import { MaterialsView } from './components/MaterialsView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { AccessView, PendingMemberPortal } from './components/AccessView';
import { ProfileAvatar, ProfileView } from './components/ProfileView';
import { isAlreadySeeded, seedInitialPMRData } from './services/seedService';
import type {
  AppSection,
  AttendanceSession,
  FinanceTransaction,
  InventoryItem,
  Letter,
  Material,
  Medicine,
  MedicineLog,
  Member,
} from './types';

interface NavGroup {
  label: string;
  items: { id: AppSection; label: string; icon: React.ComponentType<{ className?: string }>; adminOnly?: boolean }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Utama',
    items: [{ id: 'dashboard', label: 'Ringkasan', icon: LayoutDashboard }],
  },
  {
    label: 'Keanggotaan',
    items: [
      { id: 'members', label: 'Data Anggota', icon: Users },
      { id: 'attendance', label: 'Absensi', icon: CalendarCheck },
    ],
  },
  {
    label: 'Administrasi',
    items: [
      { id: 'finance', label: 'Keuangan', icon: Wallet },
      { id: 'letters', label: 'Persuratan', icon: Mail },
      { id: 'inventory', label: 'Inventaris Barang', icon: Package },
    ],
  },
  {
    label: 'UKS & Edukasi',
    items: [
      { id: 'medicines', label: 'Stok Obat', icon: Pill },
      { id: 'materials', label: 'Materi PMR', icon: BookOpen },
    ],
  },
  {
    label: 'Pelaporan & Akses',
    items: [
      { id: 'reports', label: 'Cetak Laporan', icon: Printer },
      { id: 'profile', label: 'Profil Saya', icon: UserCircle },
      { id: 'settings', label: 'Pengaturan', icon: Settings },
      { id: 'access', label: 'Petugas & Akses', icon: ShieldCheck, adminOnly: true },
    ],
  },
];

const SECTION_TITLES: Record<AppSection, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Ringkasan Unit',
    subtitle: 'Gambaran umum keanggotaan, kas, surat, dan stok obat unit PMR.',
  },
  members: {
    title: 'Data Anggota',
    subtitle: 'Kelola biodata anggota aktif, alumni, dan kontak darurat.',
  },
  attendance: {
    title: 'Absensi Kegiatan',
    subtitle: 'Pencatatan kehadiran latihan rutin, piket UKS, rapat, dan bakti sosial.',
  },
  finance: {
    title: 'Keuangan Kas',
    subtitle: 'Buku kas pemasukan dan pengeluaran operasional unit PMR.',
  },
  letters: {
    title: 'Persuratan',
    subtitle: 'Arsip surat masuk dan surat keluar beserta status tindak lanjut.',
  },
  inventory: {
    title: 'Inventaris Barang',
    subtitle: 'Daftar sarana, alat medis, dan perlengkapan latihan beserta kondisinya.',
  },
  medicines: {
    title: 'Stok Obat',
    subtitle: 'Pemantauan stok obat masuk dan keluar lengkap dengan catatan petugas.',
  },
  materials: {
    title: 'Materi PMR',
    subtitle: 'Perpustakaan modul pelatihan kepalangmerahan.',
  },
  reports: {
    title: 'Cetak Laporan',
    subtitle: 'Susun dan cetak laporan resmi absensi, keuangan, persuratan, inventaris, dan stok obat.',
  },
  settings: {
    title: 'Pengaturan Aplikasi',
    subtitle: 'Atur nama sekolah, unit PMR, logo, alamat, pembina, pengurus, dan kop surat.',
  },
  access: {
    title: 'Petugas & Akses',
    subtitle: 'Kelola daftar petugas yang memiliki izin administrasi.',
  },
  profile: {
    title: 'Profil Saya',
    subtitle: 'Kelola foto, nama tampilan, jabatan PMR, serta kontak pribadi Anda.',
  },
};

function AppWorkspace() {
  const {
    user,
    authReady,
    role,
    isAdmin,
    isOfficer,
    displayName,
    photoUrl,
    levelName,
    canAccess,
    portalMismatch,
    clearPortalMismatch,
    signOut,
  } = useAuth();
  const { settings } = useSettings();
  const { markOffline } = usePresence();
  const [section, setSection] = useState<AppSection>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [welcomeDismissed, setWelcomeDismissed] = useState(false);

  // Reset welcome banner whenever a different user signs in (or after logout)
  useEffect(() => {
    if (!user) {
      setWelcomeDismissed(false);
      return;
    }
    try {
      const seen = window.sessionStorage.getItem(`pmr_welcomed_${user.uid}`);
      setWelcomeDismissed(seen === '1');
    } catch {
      setWelcomeDismissed(false);
    }
  }, [user]);

  const handleDismissWelcome = useCallback(() => {
    setWelcomeDismissed(true);
    if (user) {
      try {
        window.sessionStorage.setItem(`pmr_welcomed_${user.uid}`, '1');
      } catch {
        // ignore storage restrictions
      }
    }
  }, [user]);

  const handleSignOut = useCallback(async () => {
    if (user) {
      try {
        window.sessionStorage.removeItem(`pmr_welcomed_${user.uid}`);
      } catch {
        // ignore
      }
    }
    await markOffline();
    await signOut();
  }, [user, markOffline, signOut]);

  const [members, setMembers] = useState<Member[]>([]);
  const [sessions, setSessions] = useState<AttendanceSession[]>([]);
  const [transactions, setTransactions] = useState<FinanceTransaction[]>([]);
  const [letters, setLetters] = useState<Letter[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [medicineLogs, setMedicineLogs] = useState<MedicineLog[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);

  const [loadingMap, setLoadingMap] = useState({
    members: true,
    sessions: true,
    finance: true,
    letters: true,
    inventory: true,
    medicines: true,
    medicineLogs: true,
    materials: true,
  });

  const [alreadySeeded, setAlreadySeeded] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const pushToast = useCallback((type: 'success' | 'error', text: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, type, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Load seed status sentinel for admins
  useEffect(() => {
    if (!authReady || !user || !isAdmin) return;
    void isAlreadySeeded().then(setAlreadySeeded);
  }, [authReady, user, isAdmin]);

  // Materials listener (for both officers and published-only members)
  useEffect(() => {
    if (!authReady || !user) return;
    const path = 'materials';
    const q = isOfficer
      ? query(collection(db, path), orderBy('updatedAt', 'desc'), limit(100))
      : query(
          collection(db, path),
          where('isPublished', '==', true),
          limit(100)
        );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const docs = snap.docs.map((d) => d.data() as Material);
        setMaterials(docs);
        setLoadingMap((prev) => ({ ...prev, materials: false }));
      },
      (error) => {
        setLoadingMap((prev) => ({ ...prev, materials: false }));
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );
    return unsub;
  }, [authReady, user, isOfficer]);

  // Officer / Admin bounded live listeners
  useEffect(() => {
    if (!authReady || !user || !isOfficer) return;

    const unsubs: (() => void)[] = [];

    unsubs.push(
      onSnapshot(
        query(collection(db, 'members'), orderBy('fullName', 'asc'), limit(200)),
        (snap) => {
          setMembers(snap.docs.map((d) => d.data() as Member));
          setLoadingMap((p) => ({ ...p, members: false }));
        },
        (error) => {
          setLoadingMap((p) => ({ ...p, members: false }));
          handleFirestoreError(error, OperationType.LIST, 'members');
        }
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'attendance_sessions'), orderBy('date', 'desc'), limit(60)),
        (snap) => {
          setSessions(snap.docs.map((d) => d.data() as AttendanceSession));
          setLoadingMap((p) => ({ ...p, sessions: false }));
        },
        (error) => {
          setLoadingMap((p) => ({ ...p, sessions: false }));
          handleFirestoreError(error, OperationType.LIST, 'attendance_sessions');
        }
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'finance_transactions'), orderBy('date', 'desc'), limit(200)),
        (snap) => {
          setTransactions(snap.docs.map((d) => d.data() as FinanceTransaction));
          setLoadingMap((p) => ({ ...p, finance: false }));
        },
        (error) => {
          setLoadingMap((p) => ({ ...p, finance: false }));
          handleFirestoreError(error, OperationType.LIST, 'finance_transactions');
        }
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'letters'), orderBy('date', 'desc'), limit(150)),
        (snap) => {
          setLetters(snap.docs.map((d) => d.data() as Letter));
          setLoadingMap((p) => ({ ...p, letters: false }));
        },
        (error) => {
          setLoadingMap((p) => ({ ...p, letters: false }));
          handleFirestoreError(error, OperationType.LIST, 'letters');
        }
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'inventory_items'), orderBy('code', 'asc'), limit(200)),
        (snap) => {
          setInventory(snap.docs.map((d) => d.data() as InventoryItem));
          setLoadingMap((p) => ({ ...p, inventory: false }));
        },
        (error) => {
          setLoadingMap((p) => ({ ...p, inventory: false }));
          handleFirestoreError(error, OperationType.LIST, 'inventory_items');
        }
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'medicines'), orderBy('name', 'asc'), limit(200)),
        (snap) => {
          setMedicines(snap.docs.map((d) => d.data() as Medicine));
          setLoadingMap((p) => ({ ...p, medicines: false }));
        },
        (error) => {
          setLoadingMap((p) => ({ ...p, medicines: false }));
          handleFirestoreError(error, OperationType.LIST, 'medicines');
        }
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'medicine_logs'), orderBy('createdAt', 'desc'), limit(200)),
        (snap) => {
          setMedicineLogs(snap.docs.map((d) => d.data() as MedicineLog));
          setLoadingMap((p) => ({ ...p, medicineLogs: false }));
        },
        (error) => {
          setLoadingMap((p) => ({ ...p, medicineLogs: false }));
          handleFirestoreError(error, OperationType.LIST, 'medicine_logs');
        }
      )
    );

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, user, isOfficer]);

  // Redirect to dashboard if live level permissions revoke the current section
  useEffect(() => {
    if (!authReady || !user || !isOfficer) return;
    if (!canAccess(section)) {
      setSection('dashboard');
    }
  }, [authReady, user, isOfficer, section, canAccess]);

  const handleSeedDemo = async () => {
    if (!user) return;
    setSeeding(true);
    try {
      await seedInitialPMRData(user.uid, displayName);
      setAlreadySeeded(true);
      pushToast('success', 'Contoh data awal PMR berhasil dimuat.');
    } catch (error) {
      pushToast('error', formatReadableError(error));
    } finally {
      setSeeding(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center">
        <div className="flex items-center gap-3 text-slate-600 text-sm">
          <BrandMark size={28} />
          <span>Memuat ruang kerja PMR...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  if (portalMismatch && !isAdmin) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-7 space-y-5 text-center">
          <div className="flex justify-center">
            <UnitLogo logoUrl={settings.logoUrl} unitName={settings.unitName} size={42} />
          </div>
          <div>
            <h1 className="font-display text-lg font-semibold text-slate-900">
              Akses Portal Admin Ditolak
            </h1>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">
              Akun <strong>{user.email}</strong> saat ini terdaftar dengan level{' '}
              <strong>{levelName}</strong> dan belum memiliki izin Admin.
            </p>
          </div>
          <div className="space-y-2.5 pt-2">
            <button
              type="button"
              onClick={clearPortalMismatch}
              className="w-full px-4 py-2.5 text-sm font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg cursor-pointer"
            >
              {isOfficer ? 'Lanjutkan ke Portal Petugas' : 'Buka Halaman Anggota'}
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="w-full px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              Gunakan Akun Google Lain
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!isOfficer) {
    return (
      <>
        <PendingMemberPortal
          uid={user.uid}
          displayName={displayName}
          email={user.email || ''}
          materials={materials}
          materialsLoading={loadingMap.materials}
          onSignOut={() => void handleSignOut()}
          onToast={pushToast}
        />
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const navigate = (next: AppSection) => {
    if (!canAccess(next)) {
      pushToast('error', 'Level akses Anda belum memiliki izin untuk membuka menu tersebut.');
      return;
    }
    setSection(next);
    setMobileNavOpen(false);
  };

  const roleLabel = levelName;
  const headerInfo = SECTION_TITLES[section];

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      <div className="px-5 py-5 flex items-center justify-between border-b border-slate-100">
        <div className="flex items-center gap-2.5 min-w-0">
          <UnitLogo logoUrl={settings.logoUrl} unitName={settings.unitName} size={28} />
          <div className="min-w-0">
            <span className="block font-display text-sm font-bold text-slate-900 truncate leading-tight">
              {settings.unitName}
            </span>
            {settings.schoolName.trim() && (
              <span className="block text-[11px] text-slate-500 truncate leading-tight">
                {settings.schoolName}
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Tutup menu"
          className="lg:hidden p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Menu utama">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter(
            (i) => (!i.adminOnly || isAdmin) && canAccess(i.id)
          );
          if (visibleItems.length === 0) return null;
          return (
            <div key={group.label}>
              <p className="px-3 mb-1.5 text-[11px] font-medium text-slate-400">
                {group.label}
              </p>
              <ul className="space-y-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active = section === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => navigate(item.id)}
                        className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-red-50 text-[#B91C1C] font-medium'
                            : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      <div className="px-4 py-4 border-t border-slate-100">
        <button
          type="button"
          onClick={() => navigate('profile')}
          className={`w-full mb-3 flex items-center gap-2.5 p-2 -mx-2 rounded-lg text-left transition-colors cursor-pointer min-w-0 ${
            section === 'profile'
              ? 'bg-red-50'
              : 'hover:bg-slate-100/80'
          }`}
          title="Buka Profil Saya"
        >
          <ProfileAvatar name={displayName} photoUrl={photoUrl} role={role} size={34} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-slate-900 truncate">{displayName}</p>
            <p className="text-xs text-slate-500 truncate">{roleLabel}</p>
          </div>
        </button>
        <button
          type="button"
          onClick={() => void handleSignOut()}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Keluar Akun
        </button>
      </div>
    </div>
  );

  return (
    <div id="app-shell-root" className="min-h-screen bg-[#F8F9FA] flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-[248px] shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen no-print">
        {renderSidebarContent()}
      </aside>

      {/* Mobile slide-out drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-[264px] max-w-[85vw] bg-white h-full border-r border-slate-200 z-10">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-lg font-semibold text-slate-900 truncate">
                {headerInfo.title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="text-xs text-slate-500 hidden xl:block whitespace-nowrap">
              {section === 'dashboard'
                ? `Gambaran umum ${settings.unitName}.`
                : headerInfo.subtitle}
            </div>
            <OnlineUsersButton currentUid={user.uid} />
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1360px] w-full mx-auto space-y-6">
          {!welcomeDismissed && (
            <WelcomeBanner
              displayName={displayName}
              levelName={levelName}
              unitName={settings.unitName}
              onDismiss={handleDismissWelcome}
            />
          )}

          {section === 'dashboard' && (
            <DashboardView
              members={members}
              sessions={sessions}
              transactions={transactions}
              letters={letters}
              inventory={inventory}
              medicines={medicines}
              medicineLogs={medicineLogs}
              materials={materials}
              isAdmin={isAdmin}
              currentUid={user.uid}
              alreadySeeded={alreadySeeded}
              seeding={seeding}
              onSeedDemo={() => void handleSeedDemo()}
              onNavigate={navigate}
            />
          )}

          {section === 'members' && (
            <MembersView
              members={members}
              loading={loadingMap.members}
              uid={user.uid}
              onToast={pushToast}
            />
          )}

          {section === 'attendance' && (
            <AttendanceView
              sessions={sessions}
              members={members}
              loading={loadingMap.sessions}
              uid={user.uid}
              defaultOfficerName={displayName}
              onToast={pushToast}
            />
          )}

          {section === 'finance' && (
            <FinanceView
              transactions={transactions}
              loading={loadingMap.finance}
              uid={user.uid}
              defaultOfficerName={displayName}
              onToast={pushToast}
            />
          )}

          {section === 'letters' && (
            <LettersView
              letters={letters}
              loading={loadingMap.letters}
              uid={user.uid}
              defaultOfficerName={displayName}
              onToast={pushToast}
            />
          )}

          {section === 'inventory' && (
            <InventoryView
              items={inventory}
              loading={loadingMap.inventory}
              uid={user.uid}
              defaultOfficerName={displayName}
              onToast={pushToast}
            />
          )}

          {section === 'medicines' && (
            <MedicineView
              medicines={medicines}
              logs={medicineLogs}
              members={members}
              loading={loadingMap.medicines || loadingMap.medicineLogs}
              uid={user.uid}
              isAdmin={isAdmin}
              defaultOfficerName={displayName}
              onToast={pushToast}
            />
          )}

          {section === 'materials' && (
            <MaterialsView
              materials={materials}
              loading={loadingMap.materials}
              uid={user.uid}
              canManage={isOfficer}
              defaultAuthorName={displayName}
              onToast={pushToast}
            />
          )}

          {section === 'reports' && (
            <ReportsView
              members={members}
              sessions={sessions}
              transactions={transactions}
              letters={letters}
              inventory={inventory}
              medicines={medicines}
              medicineLogs={medicineLogs}
              materials={materials}
              defaultOfficerName={displayName}
              onToast={pushToast}
            />
          )}

          {section === 'profile' && (
            <ProfileView onToast={pushToast} />
          )}

          {section === 'settings' && (
            <SettingsView isAdmin={isAdmin} onToast={pushToast} />
          )}

          {section === 'access' && isAdmin && (
            <AccessView uid={user.uid} onToast={pushToast} />
          )}
        </main>
      </div>

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <SettingsProvider>
          <PresenceProvider>
            <AppWorkspace />
          </PresenceProvider>
        </SettingsProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
