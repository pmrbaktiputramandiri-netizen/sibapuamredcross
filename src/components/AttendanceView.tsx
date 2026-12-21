import React, { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { CheckCheck, Download, Plus, Printer, Trash2 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AttendanceRecord,
  AttendanceSession,
  AttendanceSessionType,
  AttendanceStatus,
  Member,
} from '../types';
import {
  ATTENDANCE_STATUSES,
  clampStr,
  exportToCsv,
  formatDateID,
  SESSION_TYPES,
  todayISO,
} from '../types';
import { ConfirmDialog, EmptyState, FieldLabel, inputClass, Modal, TableSkeleton } from './UI';
import { PrintPreviewModal, type PrintDocumentPayload } from './PrintDocument';
import { buildAttendanceSessionPrint } from '../services/printBuilders';

interface AttendanceViewProps {
  sessions: AttendanceSession[];
  members: Member[];
  loading: boolean;
  uid: string;
  defaultOfficerName: string;
  onToast: (type: 'success' | 'error', text: string) => void;
}

export function AttendanceView({
  sessions,
  members,
  loading,
  uid,
  defaultOfficerName,
  onToast,
}: AttendanceViewProps) {
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [recordsMap, setRecordsMap] = useState<
    Record<string, { status: AttendanceStatus; note: string }>
  >({});
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [savingRecords, setSavingRecords] = useState(false);
  const [recordOfficer, setRecordOfficer] = useState(defaultOfficerName);

  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [sessionForm, setSessionForm] = useState({
    title: '',
    date: todayISO(),
    type: 'Latihan Rutin' as AttendanceSessionType,
    location: 'Ruang UKS / Aula',
    officerName: defaultOfficerName,
    notes: '',
  });

  const [deleteTarget, setDeleteTarget] = useState<AttendanceSession | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [printPayload, setPrintPayload] = useState<PrintDocumentPayload | null>(null);

  const activeMembers = members.filter((m) => m.status === 'Aktif');
  const selectedSession =
    sessions.find((s) => s.id === selectedSessionId) || sessions[0] || null;

  useEffect(() => {
    if (!selectedSession) {
      setRecordsMap({});
      return;
    }
    setRecordOfficer(selectedSession.officerName || defaultOfficerName);
    let cancelled = false;
    const loadRecords = async () => {
      setLoadingRecords(true);
      try {
        const q = query(
          collection(db, 'attendance_sessions', selectedSession.id, 'records'),
          limit(200)
        );
        const snap = await getDocs(q);
        if (cancelled) return;
        const next: Record<string, { status: AttendanceStatus; note: string }> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as AttendanceRecord;
          next[data.memberId] = { status: data.status, note: data.note || '' };
        });
        setRecordsMap(next);
      } catch (error) {
        handleFirestoreError(
          error,
          OperationType.LIST,
          `attendance_sessions/${selectedSession.id}/records`
        );
      } finally {
        if (!cancelled) setLoadingRecords(false);
      }
    };
    void loadRecords();
    return () => {
      cancelled = true;
    };
  }, [selectedSession?.id, defaultOfficerName]);

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = clampStr(sessionForm.title, 160);
    const location = clampStr(sessionForm.location, 120);
    const officerName = clampStr(sessionForm.officerName || defaultOfficerName, 120);

    if (!title || !location || !officerName || !/^\d{4}-\d{2}-\d{2}$/.test(sessionForm.date)) {
      onToast('error', 'Lengkapi judul, tanggal, lokasi, dan petugas absensi.');
      return;
    }

    setCreating(true);
    try {
      const id = doc(collection(db, 'attendance_sessions')).id;
      await setDoc(doc(db, 'attendance_sessions', id), {
        id,
        title,
        date: sessionForm.date,
        type: sessionForm.type,
        location,
        notes: clampStr(sessionForm.notes, 500),
        officerName,
        totalPresent: 0,
        totalExcused: 0,
        totalSick: 0,
        totalAbsent: 0,
        ownerId: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setSelectedSessionId(id);
      setCreateOpen(false);
      setSessionForm({
        title: '',
        date: todayISO(),
        type: 'Latihan Rutin',
        location: 'Ruang UKS / Aula',
        officerName: defaultOfficerName,
        notes: '',
      });
      onToast('success', 'Sesi absensi baru berhasil dibuat.');
    } catch (error) {
      onToast('error', 'Gagal membuat sesi absensi.');
      handleFirestoreError(error, OperationType.CREATE, 'attendance_sessions');
    } finally {
      setCreating(false);
    }
  };

  const setMemberStatus = (memberId: string, status: AttendanceStatus) => {
    setRecordsMap((prev) => ({
      ...prev,
      [memberId]: { status, note: prev[memberId]?.note || '' },
    }));
  };

  const setMemberNote = (memberId: string, note: string) => {
    setRecordsMap((prev) => ({
      ...prev,
      [memberId]: { status: prev[memberId]?.status || 'Hadir', note },
    }));
  };

  const markAllPresent = () => {
    const next: Record<string, { status: AttendanceStatus; note: string }> = {};
    activeMembers.forEach((m) => {
      next[m.id] = { status: 'Hadir', note: recordsMap[m.id]?.note || '' };
    });
    setRecordsMap(next);
  };

  const handleSaveAttendance = async () => {
    if (!selectedSession) return;
    const officerName = clampStr(recordOfficer || defaultOfficerName, 120);
    if (!officerName) {
      onToast('error', 'Nama petugas pencatat wajib diisi.');
      return;
    }

    setSavingRecords(true);
    try {
      let totalPresent = 0;
      let totalExcused = 0;
      let totalSick = 0;
      let totalAbsent = 0;

      const batch = writeBatch(db);
      for (const m of activeMembers) {
        const entry = recordsMap[m.id] || { status: 'Alpha' as AttendanceStatus, note: '' };
        if (entry.status === 'Hadir') totalPresent++;
        else if (entry.status === 'Izin') totalExcused++;
        else if (entry.status === 'Sakit') totalSick++;
        else totalAbsent++;

        const recRef = doc(db, 'attendance_sessions', selectedSession.id, 'records', m.id);
        batch.set(recRef, {
          memberId: m.id,
          memberName: clampStr(m.fullName, 120),
          nia: clampStr(m.nia, 40),
          className: clampStr(m.className, 40),
          status: entry.status,
          note: clampStr(entry.note, 200),
          officerName,
          ownerId: uid,
          updatedAt: serverTimestamp(),
        });
      }

      batch.update(doc(db, 'attendance_sessions', selectedSession.id), {
        totalPresent,
        totalExcused,
        totalSick,
        totalAbsent,
        officerName,
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
      onToast('success', 'Absensi berhasil disimpan dan direkap.');
    } catch (error) {
      onToast('error', 'Gagal menyimpan data absensi.');
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `attendance_sessions/${selectedSession.id}`
      );
    } finally {
      setSavingRecords(false);
    }
  };

  const handleDeleteSession = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const recSnap = await getDocs(
        query(collection(db, 'attendance_sessions', deleteTarget.id, 'records'), limit(200))
      );
      const batch = writeBatch(db);
      recSnap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
      await deleteDoc(doc(db, 'attendance_sessions', deleteTarget.id));
      if (selectedSessionId === deleteTarget.id) setSelectedSessionId(null);
      setDeleteTarget(null);
      onToast('success', 'Sesi absensi dihapus.');
    } catch (error) {
      onToast('error', 'Gagal menghapus sesi absensi.');
      handleFirestoreError(
        error,
        OperationType.DELETE,
        `attendance_sessions/${deleteTarget.id}`
      );
    } finally {
      setDeleting(false);
    }
  };

  const handleExport = () => {
    if (!selectedSession) return;
    exportToCsv(
      `absensi-${selectedSession.date}.csv`,
      ['Tanggal', 'Kegiatan', 'Petugas', 'NIA', 'Nama', 'Kelas', 'Status', 'Catatan'],
      activeMembers.map((m) => [
        selectedSession.date,
        selectedSession.title,
        recordOfficer,
        m.nia,
        m.fullName,
        m.className,
        recordsMap[m.id]?.status || 'Alpha',
        recordsMap[m.id]?.note || '',
      ])
    );
  };

  const liveCounts = activeMembers.reduce(
    (acc, m) => {
      const st = recordsMap[m.id]?.status;
      if (st === 'Hadir') acc.Hadir++;
      else if (st === 'Izin') acc.Izin++;
      else if (st === 'Sakit') acc.Sakit++;
      else if (st === 'Alpha') acc.Alpha++;
      return acc;
    },
    { Hadir: 0, Izin: 0, Sakit: 0, Alpha: 0 }
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          Catat kehadiran setiap sesi latihan rutin, piket UKS, rapat, atau bakti sosial.
        </p>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Buat Sesi Absensi
        </button>
      </div>

      {loading ? (
        <TableSkeleton rows={4} cols={4} />
      ) : sessions.length === 0 ? (
        <EmptyState
          title="Belum ada sesi absensi"
          description="Buat sesi kegiatan pertama untuk mulai mencatat kehadiran anggota aktif PMR."
          actionLabel="Buat Sesi Absensi"
          onAction={() => setCreateOpen(true)}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Session list */}
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100">
              <h3 className="text-xs font-semibold text-slate-700">Daftar Sesi Kegiatan</h3>
            </div>
            <ul className="divide-y divide-slate-100 max-h-[560px] overflow-y-auto">
              {sessions.map((s) => {
                const isSelected = selectedSession?.id === s.id;
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedSessionId(s.id)}
                      className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                        isSelected ? 'bg-red-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className={`text-sm font-medium leading-snug ${
                            isSelected ? 'text-[#B91C1C]' : 'text-slate-900'
                          }`}
                        >
                          {s.title}
                        </p>
                      </div>
                      <p className="text-xs text-slate-500 mt-1 tabular-nums">
                        {formatDateID(s.date)} · {s.type}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        H {s.totalPresent} · I {s.totalExcused} · S {s.totalSick} · A {s.totalAbsent}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Attendance sheet */}
          {selectedSession && (
            <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900">
                    {selectedSession.title}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {formatDateID(selectedSession.date)} · {selectedSession.type} ·{' '}
                    {selectedSession.location}
                  </p>
                  {selectedSession.notes && (
                    <p className="text-xs text-slate-600 mt-1">{selectedSession.notes}</p>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0 no-print">
                  <button
                    type="button"
                    onClick={handleExport}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    CSV
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPrintPayload(
                        buildAttendanceSessionPrint(
                          selectedSession,
                          activeMembers.map((m) => ({
                            nia: m.nia,
                            memberName: m.fullName,
                            className: m.className,
                            status: recordsMap[m.id]?.status || 'Alpha',
                            note: recordsMap[m.id]?.note || '',
                          })),
                          recordOfficer || defaultOfficerName
                        )
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Cetak
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(selectedSession)}
                    title="Hapus sesi"
                    className="p-1.5 text-slate-500 hover:text-[#B91C1C] hover:bg-red-50 rounded-lg cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Officer & summary strip */}
              <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs">
                  <label htmlFor="att-officer" className="text-slate-600 font-medium whitespace-nowrap">
                    Petugas Pencatat:
                  </label>
                  <input
                    id="att-officer"
                    value={recordOfficer}
                    onChange={(e) => setRecordOfficer(e.target.value)}
                    maxLength={120}
                    className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-[#B91C1C]"
                  />
                </div>
                <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-slate-700">
                  <span>Hadir: {liveCounts.Hadir}</span>
                  <span>Izin: {liveCounts.Izin}</span>
                  <span>Sakit: {liveCounts.Sakit}</span>
                  <span>Alpha: {liveCounts.Alpha}</span>
                </div>
              </div>

              {loadingRecords ? (
                <div className="p-6 text-sm text-slate-500">Memuat daftar kehadiran...</div>
              ) : activeMembers.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  Belum ada anggota berstatus Aktif. Tambahkan data anggota terlebih dahulu.
                </div>
              ) : (
                <>
                  <div className="px-5 py-2.5 border-b border-slate-100 flex items-center justify-between no-print">
                    <span className="text-xs text-slate-500 tabular-nums">
                      {activeMembers.length} anggota aktif
                    </span>
                    <button
                      type="button"
                      onClick={markAllPresent}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 hover:text-emerald-800 cursor-pointer"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      Tandai Semua Hadir
                    </button>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-100 text-left text-xs font-medium text-slate-500">
                          <th className="px-5 py-2.5">Anggota</th>
                          <th className="px-4 py-2.5">Kelas</th>
                          <th className="px-4 py-2.5">Kehadiran</th>
                          <th className="px-5 py-2.5">Catatan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {activeMembers.map((m) => {
                          const current = recordsMap[m.id]?.status || 'Alpha';
                          return (
                            <tr key={m.id} className="hover:bg-slate-50/50">
                              <td className="px-5 py-3">
                                <p className="font-medium text-slate-900">{m.fullName}</p>
                                <p className="text-xs font-mono text-slate-500">{m.nia}</p>
                              </td>
                              <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                                {m.className}
                              </td>
                              <td className="px-4 py-3">
                                <div className="inline-flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
                                  {ATTENDANCE_STATUSES.map((st) => {
                                    const active = current === st;
                                    return (
                                      <button
                                        key={st}
                                        type="button"
                                        onClick={() => setMemberStatus(m.id, st)}
                                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                                          active
                                            ? st === 'Hadir'
                                              ? 'bg-emerald-700 text-white'
                                              : st === 'Alpha'
                                                ? 'bg-[#B91C1C] text-white'
                                                : 'bg-slate-900 text-white'
                                            : 'text-slate-600 hover:text-slate-900'
                                        }`}
                                      >
                                        {st}
                                      </button>
                                    );
                                  })}
                                </div>
                              </td>
                              <td className="px-5 py-3">
                                <input
                                  type="text"
                                  value={recordsMap[m.id]?.note || ''}
                                  onChange={(e) => setMemberNote(m.id, e.target.value)}
                                  maxLength={200}
                                  placeholder="Keterangan"
                                  className="w-full min-w-[120px] px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-[#B91C1C]"
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-end gap-3 no-print">
                    <button
                      type="button"
                      onClick={() => void handleSaveAttendance()}
                      disabled={savingRecords}
                      className="px-5 py-2 text-sm font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 rounded-lg cursor-pointer"
                    >
                      {savingRecords ? 'Menyimpan...' : 'Simpan Absensi'}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* Create session modal */}
      <Modal
        open={createOpen}
        title="Buat Sesi Absensi Baru"
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={(e) => void handleCreateSession(e)} className="space-y-4">
          <div>
            <FieldLabel label="Judul Kegiatan" required htmlFor="ses-title" />
            <input
              id="ses-title"
              value={sessionForm.title}
              onChange={(e) => setSessionForm({ ...sessionForm, title: e.target.value })}
              placeholder="Contoh: Latihan Rutin Pertolongan Pertama"
              maxLength={160}
              required
              className={inputClass}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel label="Tanggal" required htmlFor="ses-date" />
              <input
                id="ses-date"
                type="date"
                value={sessionForm.date}
                onChange={(e) => setSessionForm({ ...sessionForm, date: e.target.value })}
                required
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel label="Jenis Kegiatan" required htmlFor="ses-type" />
              <select
                id="ses-type"
                value={sessionForm.type}
                onChange={(e) =>
                  setSessionForm({ ...sessionForm, type: e.target.value as AttendanceSessionType })
                }
                className={inputClass}
              >
                {SESSION_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel label="Lokasi" required htmlFor="ses-loc" />
              <input
                id="ses-loc"
                value={sessionForm.location}
                onChange={(e) => setSessionForm({ ...sessionForm, location: e.target.value })}
                maxLength={120}
                required
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel label="Petugas Pencatat" required htmlFor="ses-off" />
              <input
                id="ses-off"
                value={sessionForm.officerName}
                onChange={(e) => setSessionForm({ ...sessionForm, officerName: e.target.value })}
                maxLength={120}
                required
                className={inputClass}
              />
            </div>
          </div>
          <div>
            <FieldLabel label="Catatan Sesi" htmlFor="ses-notes" />
            <textarea
              id="ses-notes"
              rows={2}
              value={sessionForm.notes}
              onChange={(e) => setSessionForm({ ...sessionForm, notes: e.target.value })}
              maxLength={500}
              className={inputClass}
            />
          </div>
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={creating}
              className="px-4 py-2 text-sm font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {creating ? 'Membuat...' : 'Buat Sesi'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Sesi Absensi?"
        message={`Sesi "${deleteTarget?.title}" dan seluruh catatan kehadirannya akan dihapus.`}
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDeleteSession()}
      />

      <PrintPreviewModal payload={printPayload} onClose={() => setPrintPayload(null)} />
    </div>
  );
}
