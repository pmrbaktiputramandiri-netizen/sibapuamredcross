import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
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
import type { UserRole } from '../types';
import { clampStr } from '../types';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  role: UserRole;
  isAdmin: boolean;
  isOfficer: boolean;
  displayName: string;
  signingIn: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshRole: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [role, setRole] = useState<UserRole>('member');
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const syncUserAndRole = useCallback(async (u: User) => {
    const isBootstrapped =
      u.emailVerified && u.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

    let resolvedRole: UserRole = isBootstrapped ? 'admin' : 'member';

    if (!isBootstrapped && u.emailVerified) {
      try {
        const adminSnap = await getDoc(doc(db, 'admins', u.uid));
        if (adminSnap.exists()) {
          resolvedRole = 'admin';
        } else {
          const officerSnap = await getDoc(doc(db, 'officers', u.uid));
          if (officerSnap.exists()) {
            resolvedRole = 'officer';
          }
        }
      } catch (error) {
        console.warn('Role check notice:', error);
      }
    }

    setRole(resolvedRole);

    if (!u.emailVerified) return;

    const cleanName = clampStr(u.displayName || u.email?.split('@')[0] || 'Pengguna PMR', 120);
    const cleanPhoto = clampStr(u.photoURL || '', 500);
    const userRef = doc(db, 'users', u.uid);

    try {
      const existing = await getDoc(userRef);
      if (!existing.exists()) {
        await setDoc(userRef, {
          uid: u.uid,
          displayName: cleanName,
          photoUrl: cleanPhoto,
          role: isBootstrapped ? 'admin' : 'member',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const cur = existing.data();
        if (cur.displayName !== cleanName || (cur.photoUrl || '') !== cleanPhoto) {
          await updateDoc(userRef, {
            displayName: cleanName,
            photoUrl: cleanPhoto,
            updatedAt: serverTimestamp(),
          });
        }
      }

      if (u.email) {
        await setDoc(doc(db, 'users', u.uid, 'private', 'info'), {
          uid: u.uid,
          email: clampStr(u.email, 160),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${u.uid}`);
    }
  }, []);

  useEffect(() => {
    void testConnection();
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
      }
      setAuthReady(true);
    });
    return unsub;
  }, [syncUserAndRole]);

  const signInWithGoogle = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError(null);
      } else {
        setAuthError('Gagal masuk dengan akun Google. Silakan coba kembali.');
      }
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth);
  }, []);

  const refreshRole = useCallback(async () => {
    if (auth.currentUser) {
      await syncUserAndRole(auth.currentUser);
    }
  }, [syncUserAndRole]);

  const value: AuthContextValue = {
    user,
    authReady,
    role,
    isAdmin: role === 'admin',
    isOfficer: role === 'admin' || role === 'officer',
    displayName: user?.displayName || user?.email?.split('@')[0] || 'Petugas PMR',
    signingIn,
    authError,
    signInWithGoogle,
    signOut,
    refreshRole,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
