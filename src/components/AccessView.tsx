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
import { Check, LogOut, Trash2, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { AccessRequestDoc, Material, OfficerDoc } from '../types';
import { clampStr } from '../types';
import { ConfirmDialog, FieldLabel, inputClass, TableSkeleton, UnitLogo } from './UI';
import { MaterialsView } from './MaterialsView';
import { useSettings } from '../context/SettingsContext';

interface AccessViewProps {
  uid: string;
  onToast: (type: 'success' | 'error', text: string) => void;
}

export function AccessView({ uid, onToast }: AccessViewProps) {
  const [officers, setOfficers] = useState<OfficerDoc[]>([]);
  const [requests, setRequests] = useState<AccessRequestDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<OfficerDoc | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const offSnap = await getDocs(query(collection(db, 'officers'), limit(100)));
      setOfficers(offSnap.docs.map((d) => d.data() as OfficerDoc));
    } catch (error) {
      onToast('error', 'Gagal memuat daftar petugas.');
      try {
        handleFirestoreError(error, OperationType.LIST, 'officers');
      } catch {
        // Logged by handleFirestoreError
      }
    }
    try {
      const reqSnap = await getDocs(query(collection(db, 'access_requests'), limit(100)));
      setRequests(reqSnap.docs.map((d) => d.data() as AccessRequestDoc));
    } catch (error) {
      onToast('error', 'Gagal memuat daftar permintaan akses.');
      try {
        handleFirestoreError(error, OperationType.LIST, 'access_requests');
      } catch {
        // Logged by handleFirestoreError
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleApprove = async (req: AccessRequestDoc) => {
    setBusyId(req.uid);
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'officers', req.uid), {
        uid: req.uid,
        email: clampStr(req.email, 160),
        name: clampStr(req.displayName, 120),
        division: 'Petugas PMR',
        addedBy: uid,
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'access_requests', req.uid), {
        status: 'approved',
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', req.uid), {
        role: 'officer',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      onToast('success', `${req.displayName} disetujui sebagai petugas.`);
      await loadData();
    } catch (error) {
      onToast('error', 'Gagal menyetujui permintaan akses.');
      handleFirestoreError(error, OperationType.WRITE, `officers/${req.uid}`);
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
      handleFirestoreError(error, OperationType.UPDATE, `access_requests/${req.uid}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleRevoke = async () => {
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
      handleFirestoreError(error, OperationType.DELETE, `officers/${revokeTarget.uid}`);
    } finally {
      setBusyId(null);
    }
  };

  const pendingRequests = requests.filter((r) => r.status === 'pending');

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="font-display text-base font-semibold text-slate-900">
          Manajemen Petugas & Hak Akses
        </h2>
        <p className="text-sm text-slate-600 mt-1 max-w-2xl">
          Hanya admin dan petugas yang disetujui yang dapat mengelola data anggota, absensi, kas, persuratan, inventaris, dan stok obat. Anggota baru dapat masuk dengan Google dan mengajukan akses petugas dari halaman mereka.
        </p>
      </div>

      {loading ? (
        <TableSkeleton rows={3} cols={4} />
      ) : (
        <>
          {/* Pending Requests */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Permintaan Akses Menunggu Persetujuan ({pendingRequests.length})
              </h3>
            </div>
            {pendingRequests.length === 0 ? (
              <div className="px-5 py-8 text-sm text-slate-500 text-center">
                Tidak ada permintaan akses baru saat ini.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {pendingRequests.map((req) => (
                  <div
                    key={req.uid}
                    className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-slate-900">{req.displayName}</p>
                      <p className="text-xs text-slate-500">{req.email}</p>
                      {req.note && (
                        <p className="text-xs text-slate-600 mt-1">Catatan: {req.note}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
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

          {/* Active Officers */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Daftar Petugas Aktif ({officers.length})
              </h3>
            </div>
            {officers.length === 0 ? (
              <div className="px-5 py-8 text-sm text-slate-500 text-center">
                Belum ada petugas tambahan selain akun Admin utama.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-left text-xs font-medium text-slate-500">
                      <th className="px-5 py-3">Nama</th>
                      <th className="px-4 py-3">Email</th>
                      <th className="px-4 py-3">Divisi</th>
                      <th className="px-5 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {officers.map((off) => (
                      <tr key={off.uid}>
                        <td className="px-5 py-3 font-medium text-slate-900">{off.name}</td>
                        <td className="px-4 py-3 text-xs text-slate-600">{off.email}</td>
                        <td className="px-4 py-3 text-xs text-slate-700">{off.division}</td>
                        <td className="px-5 py-3 text-right">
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
        </>
      )}

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title="Cabut Akses Petugas?"
        message={`"${revokeTarget?.name}" tidak lagi dapat mengakses atau mengubah data administrasi PMR.`}
        confirmLabel="Cabut Akses"
        busy={Boolean(busyId)}
        onCancel={() => setRevokeTarget(null)}
        onConfirm={() => void handleRevoke()}
      />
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
  const [reqDoc, setReqDoc] = useState<AccessRequestDoc | null>(null);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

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
        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5" />
          Keluar
        </button>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h1 className="font-display text-xl font-semibold text-slate-900">
            Halo, {displayName}
          </h1>
          <p className="text-sm text-slate-600 mt-1 max-w-2xl">
            Saat ini akun Anda terdaftar sebagai anggota umum sehingga Anda dapat membaca seluruh materi pelatihan yang dipublikasikan. Untuk mengelola data anggota, absensi, keuangan, surat, inventaris, dan stok obat, silakan ajukan akses petugas kepada admin.
          </p>

          <div className="mt-5 pt-5 border-t border-slate-100">
            {reqDoc?.status === 'pending' ? (
              <p className="text-sm font-medium text-amber-800">
                Permintaan akses petugas Anda sedang menunggu persetujuan admin.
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
                    placeholder="Contoh: Sekretaris / Petugas Piket UKS"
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
    </div>
  );
}
