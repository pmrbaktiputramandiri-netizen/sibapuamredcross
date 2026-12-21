import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { useAuth } from './AuthContext';
import { clampStr, DEFAULT_UNIT_SETTINGS, type MemberTier, type UnitSettings } from '../types';

interface SettingsContextValue {
  settings: UnitSettings;
  loadingSettings: boolean;
  saveSettings: (next: UnitSettings) => Promise<void>;
  refreshSettings: () => Promise<void>;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const { user, authReady, isOfficer, isAdmin } = useAuth();
  const [settings, setSettings] = useState<UnitSettings>(DEFAULT_UNIT_SETTINGS);
  const [loadingSettings, setLoadingSettings] = useState(true);

  const loadSettings = useCallback(async () => {
    if (!authReady || !user || !user.emailVerified) {
      setSettings(DEFAULT_UNIT_SETTINGS);
      setLoadingSettings(false);
      return;
    }

    setLoadingSettings(true);
    try {
      const publicSnap = await getDoc(doc(db, 'settings', 'public'));
      let merged: UnitSettings = { ...DEFAULT_UNIT_SETTINGS };

      if (publicSnap.exists()) {
        const pub = publicSnap.data();
        merged = {
          ...merged,
          unitName: pub.unitName || merged.unitName,
          schoolName: pub.schoolName ?? '',
          tagline: pub.tagline ?? merged.tagline,
          tier: (['Mula', 'Madya', 'Wira'].includes(pub.tier) ? pub.tier : merged.tier) as MemberTier,
          logoUrl: pub.logoUrl ?? '',
          academicYear: pub.academicYear ?? merged.academicYear,
          footerNote: pub.footerNote ?? '',
        };
      }

      if (isOfficer) {
        const unitSnap = await getDoc(doc(db, 'settings', 'unit'));
        if (unitSnap.exists()) {
          const u = unitSnap.data();
          merged = {
            ...merged,
            address: u.address ?? '',
            city: u.city ?? '',
            phone: u.phone ?? '',
            email: u.email ?? merged.email,
            letterCodePrefix: u.letterCodePrefix ?? merged.letterCodePrefix,
            pembinaName: u.pembinaName ?? '',
            pembinaNip: u.pembinaNip ?? '',
            headName: u.headName ?? '',
            viceHeadName: u.viceHeadName ?? '',
            secretaryName: u.secretaryName ?? '',
            treasurerName: u.treasurerName ?? '',
            uksCoordinatorName: u.uksCoordinatorName ?? '',
            trainingCoordinatorName: u.trainingCoordinatorName ?? '',
          };
        }
      }

      setSettings(merged);
    } catch (error) {
      console.warn('Settings load warning:', error);
    } finally {
      setLoadingSettings(false);
    }
  }, [authReady, user, isOfficer]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  // Sync browser tab title with configured unit name
  useEffect(() => {
    if (settings.unitName) {
      document.title = `${settings.unitName} — Sistem Administrasi`;
    }
  }, [settings.unitName]);

  const saveSettings = useCallback(
    async (next: UnitSettings) => {
      if (!user || !isAdmin) {
        throw new Error('Hanya Admin yang dapat mengubah pengaturan aplikasi.');
      }

      const unitName = clampStr(next.unitName, 120);
      if (!unitName) {
        throw new Error('Nama unit PMR wajib diisi.');
      }

      const cleanLogo = next.logoUrl.trim().slice(0, 120000);
      const validLogo =
        !cleanLogo ||
        cleanLogo.startsWith('https://') ||
        cleanLogo.startsWith('http://') ||
        cleanLogo.startsWith('data:image/png;base64,') ||
        cleanLogo.startsWith('data:image/jpeg;base64,') ||
        cleanLogo.startsWith('data:image/webp;base64,');

      if (!validLogo) {
        throw new Error('Format logo tidak didukung. Gunakan file PNG/JPG/WebP atau tautan http(s).');
      }

      const publicPayload = {
        unitName,
        schoolName: clampStr(next.schoolName, 140),
        tagline: clampStr(next.tagline, 200),
        tier: next.tier,
        logoUrl: cleanLogo,
        academicYear: clampStr(next.academicYear, 30),
        footerNote: clampStr(next.footerNote, 200),
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      };

      const privatePayload = {
        address: clampStr(next.address, 300),
        city: clampStr(next.city, 80),
        phone: clampStr(next.phone, 40),
        email: clampStr(next.email, 160),
        letterCodePrefix: clampStr(next.letterCodePrefix, 40),
        pembinaName: clampStr(next.pembinaName, 120),
        pembinaNip: clampStr(next.pembinaNip, 60),
        headName: clampStr(next.headName, 120),
        viceHeadName: clampStr(next.viceHeadName, 120),
        secretaryName: clampStr(next.secretaryName, 120),
        treasurerName: clampStr(next.treasurerName, 120),
        uksCoordinatorName: clampStr(next.uksCoordinatorName, 120),
        trainingCoordinatorName: clampStr(next.trainingCoordinatorName, 120),
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      };

      try {
        await setDoc(doc(db, 'settings', 'public'), publicPayload);
        await setDoc(doc(db, 'settings', 'unit'), privatePayload);
        setSettings({
          ...next,
          unitName,
          logoUrl: cleanLogo,
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'settings');
      }
    },
    [user, isAdmin]
  );

  return (
    <SettingsContext.Provider
      value={{
        settings,
        loadingSettings,
        saveSettings,
        refreshSettings: loadSettings,
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used inside SettingsProvider');
  return ctx;
}
