import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from './AuthContext';
import type { PresenceEntry } from '../types';
import { clampStr } from '../types';

const HEARTBEAT_MS = 3 * 60 * 1000; // 3 minutes (quota-friendly)
const STALE_MS = 10 * 60 * 1000; // consider offline after 10 min without heartbeat
const VISIBILITY_THROTTLE_MS = 60 * 1000;

interface PresenceContextValue {
  onlineUsers: PresenceEntry[];
  otherOnlineCount: number;
  markOffline: () => Promise<void>;
}

const PresenceContext = createContext<PresenceContextValue | null>(null);

export function getTimeGreetingID(): string {
  const h = new Date().getHours();
  if (h >= 4 && h < 11) return 'Selamat pagi';
  if (h >= 11 && h < 15) return 'Selamat siang';
  if (h >= 15 && h < 18) return 'Selamat sore';
  return 'Selamat malam';
}

export function formatRelativeSeenID(entry: PresenceEntry, nowMs: number): string {
  const ts = entry.lastSeen;
  if (!ts || typeof ts.toMillis !== 'function') return 'Aktif sekarang';
  const diffSec = Math.max(0, Math.floor((nowMs - ts.toMillis()) / 1000));
  if (diffSec < 60) return 'Aktif baru saja';
  const diffMin = Math.floor(diffSec / 60);
  return `Aktif ${diffMin} mnt lalu`;
}

export function PresenceProvider({ children }: { children: React.ReactNode }) {
  const { user, authReady, role, displayName, photoUrl, levelName } = useAuth();
  const [rawEntries, setRawEntries] = useState<PresenceEntry[]>([]);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const lastWriteRef = useRef<number>(0);

  const presencePhoto =
    photoUrl && photoUrl.length <= 500 && /^https?:\/\//i.test(photoUrl) ? photoUrl : '';

  const writePresence = useCallback(
    async (online: boolean, force = false) => {
      if (!user || !user.emailVerified) return;
      const now = Date.now();
      if (!force && online && now - lastWriteRef.current < VISIBILITY_THROTTLE_MS) {
        return;
      }
      lastWriteRef.current = now;
      try {
        await setDoc(doc(db, 'presence', user.uid), {
          uid: user.uid,
          displayName: clampStr(displayName || 'Pengguna PMR', 120),
          role,
          levelName: clampStr(levelName || 'Anggota', 80),
          photoUrl: presencePhoto,
          online,
          lastSeen: serverTimestamp(),
        });
      } catch (err) {
        console.warn('Presence update notice:', err);
      }
    },
    [user, role, displayName, levelName, presencePhoto]
  );

  const markOffline = useCallback(async () => {
    if (!user || !user.emailVerified) return;
    try {
      await updateDoc(doc(db, 'presence', user.uid), {
        online: false,
        lastSeen: serverTimestamp(),
      });
    } catch {
      // ignore if doc wasn't created yet
    }
  }, [user]);

  // Publish own presence, heartbeat, visibility sync, and pagehide cleanup
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) return;

    void writePresence(true, true);

    const heartbeat = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void writePresence(true, true);
      }
    }, HEARTBEAT_MS);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void writePresence(true, false);
      }
    };

    const onPageHide = () => {
      void updateDoc(doc(db, 'presence', user.uid), {
        online: false,
        lastSeen: serverTimestamp(),
      }).catch(() => {});
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      window.clearInterval(heartbeat);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [authReady, user, writePresence]);

  // Subscribe to currently online users (single bounded listener)
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) {
      setRawEntries([]);
      return;
    }

    const q = query(
      collection(db, 'presence'),
      where('online', '==', true),
      limit(30)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        setRawEntries(snap.docs.map((d) => d.data() as PresenceEntry));
      },
      (error) => {
        console.warn('Presence listener notice:', error);
      }
    );
    return unsub;
  }, [authReady, user]);

  // Update relative timestamps & prune stale users locally every 60s
  useEffect(() => {
    const t = window.setInterval(() => setNowTick(Date.now()), 60 * 1000);
    return () => window.clearInterval(t);
  }, []);

  const onlineUsers = useMemo(() => {
    const uid = user?.uid;
    return rawEntries
      .filter((e) => {
        if (!e.online) return false;
        if (e.uid === uid) return true;
        if (!e.lastSeen || typeof e.lastSeen.toMillis !== 'function') return true;
        return nowTick - e.lastSeen.toMillis() <= STALE_MS;
      })
      .sort((a, b) => {
        if (a.uid === uid) return -1;
        if (b.uid === uid) return 1;
        const aMs = a.lastSeen && typeof a.lastSeen.toMillis === 'function' ? a.lastSeen.toMillis() : nowTick;
        const bMs = b.lastSeen && typeof b.lastSeen.toMillis === 'function' ? b.lastSeen.toMillis() : nowTick;
        return bMs - aMs;
      });
  }, [rawEntries, user?.uid, nowTick]);

  const otherOnlineCount = useMemo(
    () => onlineUsers.filter((u) => u.uid !== user?.uid).length,
    [onlineUsers, user?.uid]
  );

  const value: PresenceContextValue = {
    onlineUsers,
    otherOnlineCount,
    markOffline,
  };

  return <PresenceContext.Provider value={value}>{children}</PresenceContext.Provider>;
}

export function usePresence(): PresenceContextValue {
  const ctx = useContext(PresenceContext);
  if (!ctx) throw new Error('usePresence must be used inside PresenceProvider');
  return ctx;
}
