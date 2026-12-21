import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testConnection,
} from '../firebase';
import type {
  AccessLevel,
  AdminDoc,
  AppSection,
  MemberTier,
  OfficerDoc,
  RoleInvite,
  UserPrivateInfoDoc,
  UserProfileDoc,
  UserRole,
} from '../types';
import {
  ALL_APP_SECTIONS,
  clampStr,
  DEFAULT_OFFICER_PERMISSIONS,
} from '../types';

export type LoginMode = 'admin' | 'officer';

const LOGIN_MODE_KEY = 'pmr_login_mode';

function readStoredLoginMode(): LoginMode {
  try {
    const val = window.sessionStorage.getItem(LOGIN_MODE_KEY);
    return val === 'admin' ? 'admin' : 'officer';
  } catch {
    return 'officer';
  }
}

function storeLoginMode(mode: LoginMode) {
  try {
    window.sessionStorage.setItem(LOGIN_MODE_KEY, mode);
  } catch {
    // ignore storage restriction
  }
}

function formatAuthErrorMessage(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  switch (code) {
    case 'auth/unauthorized-domain':
      return `Domain "${host}" belum diizinkan di Firebase Authentication. Tambahkan "${host}" di Firebase Console → Authentication → Settings → Authorized domains.`;
    case 'auth/popup-blocked':
      return 'Popup login diblokir oleh browser. Izinkan popup untuk situs ini atau gunakan opsi masuk lewat pengalihan halaman.';
    case 'auth/popup-closed-by-user':
      return `Jendela login Google tertutup sebelum selesai. Jika popup langsung hilang, pastikan domain "${host}" sudah ditambahkan di Authorized domains Firebase atau coba masuk tanpa popup.`;
    case 'auth/cancelled-popup-request':
      return '';
    case 'auth/operation-not-supported-in-this-environment':
      return 'Browser ini tidak mendukung popup login. Silakan gunakan opsi masuk lewat pengalihan halaman.';
    case 'auth/network-request-failed':
      return 'Koneksi jaringan ke layanan login Google gagal. Periksa koneksi internet Anda lalu coba kembali.';
    default:
      return code
        ? `Gagal masuk dengan akun Google (${code}). Silakan coba kembali.`
        : 'Gagal masuk dengan akun Google. Silakan coba kembali.';
  }
}

interface SaveProfilePublicInput {
  displayName: string;
  photoUrl: string;
  position: string;
  nia: string;
  className: string;
  tier: '' | MemberTier;
  bio: string;
}

interface SaveProfilePrivateInput {
  phone: string;
  address: string;
  emergencyContact: string;
}

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  role: UserRole;
  isAdmin: boolean;
  isOfficer: boolean;
  displayName: string;
  photoUrl: string;
  userProfile: UserProfileDoc | null;
  userPrivateInfo: UserPrivateInfoDoc | null;
  levelId: string | null;
  levelName: string;
  assignedLevel: AccessLevel | null;
  allowedSections: AppSection[];
  canAccess: (section: AppSection) => boolean;
  loginMode: LoginMode;
  setLoginMode: (mode: LoginMode) => void;
  portalMismatch: boolean;
  clearPortalMismatch: () => void;
  signingIn: boolean;
  authError: string | null;
  signInWithGoogle: (mode?: LoginMode) => Promise<void>;
  signInWithGoogleRedirect: (mode?: LoginMode) => Promise<void>;
  signOut: () => Promise<void>;
  refreshRole: () => Promise<void>;
  saveUserProfile: (
    pub: SaveProfilePublicInput,
    priv: SaveProfilePrivateInput
  ) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [role, setRole] = useState<UserRole>('member');
  const [userProfile, setUserProfile] = useState<UserProfileDoc | null>(null);
  const [userPrivateInfo, setUserPrivateInfo] = useState<UserPrivateInfoDoc | null>(null);
  const [levelId, setLevelId] = useState<string | null>(null);
  const [fallbackLevelName, setFallbackLevelName] = useState<string>('');
  const [assignedLevel, setAssignedLevel] = useState<AccessLevel | null>(null);
  const [loginMode, setLoginModeState] = useState<LoginMode>(readStoredLoginMode);
  const [portalMismatch, setPortalMismatch] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const setLoginMode = useCallback((mode: LoginMode) => {
    setLoginModeState(mode);
    storeLoginMode(mode);
  }, []);

  const clearPortalMismatch = useCallback(() => {
    setPortalMismatch(false);
    setLoginMode('officer');
  }, [setLoginMode]);

  const syncUserAndRole = useCallback(async (u: User) => {
    const emailLower = (u.email || '').trim().toLowerCase();
    const isBootstrapped =
      u.emailVerified && emailLower === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

    const cleanName = clampStr(u.displayName || u.email?.split('@')[0] || 'Pengguna PMR', 120);
    const cleanPhoto = clampStr(u.photoURL || '', 500);
    const userRef = doc(db, 'users', u.uid);

    let resolvedRole: UserRole = isBootstrapped ? 'admin' : 'member';
    let resolvedLevelId: string | null = null;
    let resolvedLevelName = isBootstrapped ? 'Admin Utama' : '';
    let claimedInviteInBatch = false;

    if (!isBootstrapped && u.emailVerified) {
      try {
        const adminSnap = await getDoc(doc(db, 'admins', u.uid));
        if (adminSnap.exists()) {
          const data = adminSnap.data() as AdminDoc;
          resolvedRole = 'admin';
          resolvedLevelId = data.levelId || null;
          resolvedLevelName = data.levelName || 'Admin';
        } else {
          const officerSnap = await getDoc(doc(db, 'officers', u.uid));
          if (officerSnap.exists()) {
            const data = officerSnap.data() as OfficerDoc;
            resolvedRole = 'officer';
            resolvedLevelId = data.levelId || null;
            resolvedLevelName = data.levelName || data.division || 'Petugas PMR';
          } else if (emailLower) {
            // Check if Admin pre-assigned this email to a role/level
            const invSnap = await getDocs(
              query(
                collection(db, 'role_invites'),
                where('email', '==', emailLower),
                limit(5)
              )
            );
            const pendingDoc = invSnap.docs.find(
              (d) => (d.data() as RoleInvite).status === 'pending'
            );
            if (pendingDoc) {
              const inv = pendingDoc.data() as RoleInvite;
              const existingUserSnap = await getDoc(userRef);
              const batch = writeBatch(db);

              if (inv.baseRole === 'admin') {
                const adminPayload: Record<string, unknown> = {
                  uid: u.uid,
                  email: emailLower,
                  name: clampStr(inv.name || cleanName, 120),
                  inviteId: inv.id,
                  createdAt: serverTimestamp(),
                };
                if (inv.levelId) adminPayload.levelId = inv.levelId;
                if (inv.levelName) adminPayload.levelName = inv.levelName;
                batch.set(doc(db, 'admins', u.uid), adminPayload);
              } else {
                const officerPayload: Record<string, unknown> = {
                  uid: u.uid,
                  email: emailLower,
                  name: clampStr(inv.name || cleanName, 120),
                  division: clampStr(inv.division || inv.levelName || 'Petugas PMR', 80),
                  inviteId: inv.id,
                  addedBy: inv.createdBy,
                  createdAt: serverTimestamp(),
                };
                if (inv.levelId) officerPayload.levelId = inv.levelId;
                if (inv.levelName) officerPayload.levelName = inv.levelName;
                batch.set(doc(db, 'officers', u.uid), officerPayload);
              }

              batch.update(doc(db, 'role_invites', inv.id), {
                status: 'claimed',
                claimedBy: u.uid,
                updatedAt: serverTimestamp(),
              });

              if (!existingUserSnap.exists()) {
                batch.set(userRef, {
                  uid: u.uid,
                  displayName: cleanName,
                  photoUrl: cleanPhoto,
                  role: inv.baseRole,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
              } else {
                const cur = existingUserSnap.data() as UserProfileDoc;
                batch.update(userRef, {
                  displayName: cur.displayName || cleanName,
                  photoUrl: cur.photoUrl ?? cleanPhoto,
                  role: inv.baseRole,
                  updatedAt: serverTimestamp(),
                });
              }

              await batch.commit();
              claimedInviteInBatch = true;
              resolvedRole = inv.baseRole;
              resolvedLevelId = inv.levelId || null;
              resolvedLevelName =
                inv.levelName || (inv.baseRole === 'admin' ? 'Admin' : inv.division || 'Petugas PMR');
            }
          }
        }
      } catch (error) {
        console.warn('Role check notice:', error);
      }
    }

    setRole(resolvedRole);
    setLevelId(resolvedLevelId);
    setFallbackLevelName(resolvedLevelName);

    const activeMode = readStoredLoginMode();
    if (activeMode === 'admin' && resolvedRole !== 'admin') {
      setPortalMismatch(true);
    } else {
      setPortalMismatch(false);
    }

    if (!u.emailVerified) return;

    try {
      const existing = await getDoc(userRef);
      if (!claimedInviteInBatch && !existing.exists()) {
        const newProfile: UserProfileDoc = {
          uid: u.uid,
          displayName: cleanName,
          photoUrl: cleanPhoto,
          role: isBootstrapped ? 'admin' : 'member',
        };
        await setDoc(userRef, {
          ...newProfile,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setUserProfile(newProfile);
      } else if (existing.exists()) {
        const cur = existing.data() as UserProfileDoc;
        setUserProfile(cur);
      }

      const privRef = doc(db, 'users', u.uid, 'private', 'info');
      const privSnap = await getDoc(privRef);
      const emailStr = clampStr(u.email || '', 160);
      if (!privSnap.exists() && emailStr) {
        const newPriv: UserPrivateInfoDoc = {
          uid: u.uid,
          email: emailStr,
        };
        await setDoc(privRef, {
          ...newPriv,
          updatedAt: serverTimestamp(),
        });
        setUserPrivateInfo(newPriv);
      } else if (privSnap.exists()) {
        const curPriv = privSnap.data() as UserPrivateInfoDoc;
        if (emailStr && curPriv.email !== emailStr) {
          await updateDoc(privRef, {
            email: emailStr,
            updatedAt: serverTimestamp(),
          });
          setUserPrivateInfo({ ...curPriv, email: emailStr });
        } else {
          setUserPrivateInfo(curPriv);
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${u.uid}`);
    }
  }, []);

  // Listen live to assigned AccessLevel doc so permission edits apply immediately
  useEffect(() => {
    if (!authReady || !user || !levelId || !user.emailVerified) {
      setAssignedLevel(null);
      return;
    }
    const unsub = onSnapshot(
      doc(db, 'access_levels', levelId),
      (snap) => {
        if (snap.exists()) {
          setAssignedLevel(snap.data() as AccessLevel);
        } else {
          setAssignedLevel(null);
        }
      },
      (error) => {
        console.warn('Assigned level listener notice:', error);
        setAssignedLevel(null);
      }
    );
    return unsub;
  }, [authReady, user, levelId]);

  useEffect(() => {
    void testConnection();
    void getRedirectResult(auth).catch((err) => {
      const msg = formatAuthErrorMessage(err);
      if (msg) setAuthError(msg);
    });
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthError(null);
      if (nextUser) {
        try {
          await syncUserAndRole(nextUser);
        } catch (err) {
          setAuthError(err instanceof Error ? err.message : 'Gagal memuat profil pengguna.');
        }
      } else {
        setRole('member');
        setUserProfile(null);
        setUserPrivateInfo(null);
        setLevelId(null);
        setFallbackLevelName('');
        setAssignedLevel(null);
        setPortalMismatch(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [syncUserAndRole]);

  const signInWithGoogle = useCallback(
    async (mode?: LoginMode) => {
      const targetMode = mode || loginMode;
      setLoginMode(targetMode);
      setSigningIn(true);
      setAuthError(null);
      try {
        await signInWithPopup(auth, googleProvider);
      } catch (err) {
        const msg = formatAuthErrorMessage(err);
        setAuthError(msg || null);
      } finally {
        setSigningIn(false);
      }
    },
    [loginMode, setLoginMode]
  );

  const signInWithGoogleRedirect = useCallback(
    async (mode?: LoginMode) => {
      const targetMode = mode || loginMode;
      setLoginMode(targetMode);
      setSigningIn(true);
      setAuthError(null);
      try {
        await signInWithRedirect(auth, googleProvider);
      } catch (err) {
        const msg = formatAuthErrorMessage(err);
        setAuthError(msg || 'Gagal mengalihkan ke halaman login Google.');
        setSigningIn(false);
      }
    },
    [loginMode, setLoginMode]
  );

  const signOut = useCallback(async () => {
    setPortalMismatch(false);
    await firebaseSignOut(auth);
  }, []);

  const refreshRole = useCallback(async () => {
    if (auth.currentUser) {
      await syncUserAndRole(auth.currentUser);
    }
  }, [syncUserAndRole]);

  const saveUserProfile = useCallback(
    async (pub: SaveProfilePublicInput, priv: SaveProfilePrivateInput) => {
      if (!user || !user.emailVerified) {
        throw new Error('Anda harus masuk dengan akun Google terverifikasi.');
      }
      const cleanDisplayName = clampStr(pub.displayName, 120);
      if (!cleanDisplayName) {
        throw new Error('Nama tampilan wajib diisi.');
      }
      const cleanPhotoUrl =
        pub.photoUrl.length <= 120000 ? pub.photoUrl : '';
      const cleanPosition = clampStr(pub.position, 80);
      const cleanNia = clampStr(pub.nia, 40);
      const cleanClassName = clampStr(pub.className, 40);
      const cleanTier: '' | MemberTier =
        pub.tier === 'Mula' || pub.tier === 'Madya' || pub.tier === 'Wira'
          ? pub.tier
          : '';
      const cleanBio = clampStr(pub.bio, 300);

      const cleanEmail = clampStr(user.email || userPrivateInfo?.email || '', 160);
      const cleanPhone = clampStr(priv.phone, 30);
      const cleanAddress = clampStr(priv.address, 300);
      const cleanEmergency = clampStr(priv.emergencyContact, 120);

      const userRef = doc(db, 'users', user.uid);
      const privRef = doc(db, 'users', user.uid, 'private', 'info');

      try {
        await updateDoc(userRef, {
          displayName: cleanDisplayName,
          photoUrl: cleanPhotoUrl,
          position: cleanPosition,
          nia: cleanNia,
          className: cleanClassName,
          tier: cleanTier,
          bio: cleanBio,
          updatedAt: serverTimestamp(),
        });

        const existingPriv = await getDoc(privRef);
        if (existingPriv.exists()) {
          await updateDoc(privRef, {
            email: cleanEmail,
            phone: cleanPhone,
            address: cleanAddress,
            emergencyContact: cleanEmergency,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(privRef, {
            uid: user.uid,
            email: cleanEmail,
            phone: cleanPhone,
            address: cleanAddress,
            emergencyContact: cleanEmergency,
            updatedAt: serverTimestamp(),
          });
        }

        setUserProfile((prev) => ({
          uid: user.uid,
          role: prev?.role || role,
          createdAt: prev?.createdAt ?? null,
          displayName: cleanDisplayName,
          photoUrl: cleanPhotoUrl,
          position: cleanPosition,
          nia: cleanNia,
          className: cleanClassName,
          tier: cleanTier,
          bio: cleanBio,
        }));
        setUserPrivateInfo({
          uid: user.uid,
          email: cleanEmail,
          phone: cleanPhone,
          address: cleanAddress,
          emergencyContact: cleanEmergency,
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
      }
    },
    [user, userPrivateInfo?.email, role]
  );

  const allowedSections = useMemo<AppSection[]>(() => {
    if (role === 'admin') {
      if (assignedLevel && assignedLevel.permissions?.length > 0) {
        const set = new Set<AppSection>([...assignedLevel.permissions, 'dashboard', 'access']);
        return [...ALL_APP_SECTIONS.filter((s) => set.has(s)), 'profile'];
      }
      return [...ALL_APP_SECTIONS, 'profile'];
    }
    if (role === 'officer') {
      if (assignedLevel && assignedLevel.permissions?.length > 0) {
        const set = new Set<AppSection>(assignedLevel.permissions.filter((p) => p !== 'access'));
        set.add('dashboard');
        return [...DEFAULT_OFFICER_PERMISSIONS.filter((s) => set.has(s)), 'profile'];
      }
      return [...DEFAULT_OFFICER_PERMISSIONS, 'profile'];
    }
    return ['materials', 'profile'];
  }, [role, assignedLevel]);

  const canAccess = useCallback(
    (section: AppSection) => section === 'profile' || allowedSections.includes(section),
    [allowedSections]
  );

  const levelName =
    assignedLevel?.name ||
    fallbackLevelName ||
    (role === 'admin' ? 'Admin Unit' : role === 'officer' ? 'Petugas PMR' : 'Anggota');

  const resolvedDisplayName =
    userProfile?.displayName ||
    user?.displayName ||
    user?.email?.split('@')[0] ||
    'Petugas PMR';

  const resolvedPhotoUrl =
    userProfile !== null && userProfile.photoUrl !== undefined
      ? userProfile.photoUrl
      : user?.photoURL || '';

  const value: AuthContextValue = {
    user,
    authReady,
    role,
    isAdmin: role === 'admin',
    isOfficer: role === 'admin' || role === 'officer',
    displayName: resolvedDisplayName,
    photoUrl: resolvedPhotoUrl,
    userProfile,
    userPrivateInfo,
    levelId,
    levelName,
    assignedLevel,
    allowedSections,
    canAccess,
    loginMode,
    setLoginMode,
    portalMismatch,
    clearPortalMismatch,
    signingIn,
    authError,
    signInWithGoogle,
    signInWithGoogleRedirect,
    signOut,
    refreshRole,
    saveUserProfile,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
