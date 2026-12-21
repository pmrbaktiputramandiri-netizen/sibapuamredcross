import React, { useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { Download, ExternalLink, Pencil, Plus, Printer, Search, Trash2 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { Letter, LetterStatus, LetterType, LetterUrgency } from '../types';
import {
  clampStr,
  exportToCsv,
  formatDateID,
  isSafeUrl,
  LETTER_STATUSES,
  LETTER_URGENCIES,
  todayISO,
} from '../types';
import { ConfirmDialog, EmptyState, FieldLabel, inputClass, Modal, TableSkeleton } from './UI';
import { PrintPreviewModal, type PrintDocumentPayload } from './PrintDocument';
import { buildLettersPrint } from '../services/printBuilders';
import { useSettings } from '../context/SettingsContext';

interface LettersViewProps {
  letters: Letter[];
  loading: boolean;
  uid: string;
  defaultOfficerName: string;
  onToast: (type: 'success' | 'error', text: string) => void;
}

export function LettersView({
  letters,
  loading,
  uid,
  defaultOfficerName,
  onToast,
}: LettersViewProps) {
  const { settings } = useSettings();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'semua' | LetterType>('semua');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Letter | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    type: 'masuk' as LetterType,
    letterNumber: '',
    date: todayISO(),
    counterparty: '',
    subject: '',
    urgency: 'Biasa' as LetterUrgency,
    status: 'Diterima' as LetterStatus,
    summary: '',
    archiveUrl: '',
    officerName: defaultOfficerName,
  });

  const [deleteTarget, setDeleteTarget] = useState<Letter | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [printPayload, setPrintPayload] = useState<PrintDocumentPayload | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return letters.filter((l) => {
      if (typeFilter !== 'semua' && l.type !== typeFilter) return false;
      if (!q) return true;
      return (
        l.letterNumber.toLowerCase().includes(q) ||
        l.counterparty.toLowerCase().includes(q) ||
        l.subject.toLowerCase().includes(q) ||
        l.officerName.toLowerCase().includes(q)
      );
    });
  }, [letters, search, typeFilter]);

  const openCreate = (presetType: LetterType = 'masuk') => {
    setEditing(null);
    setForm({
      type: presetType,
      letterNumber: '',
      date: todayISO(),
      counterparty: '',
      subject: '',
      urgency: 'Biasa',
      status: presetType === 'masuk' ? 'Diterima' : 'Terkirim',
      summary: '',
      archiveUrl: '',
      officerName: defaultOfficerName,
    });
    setModalOpen(true);
  };

  const openEdit = (letter: Letter) => {
    setEditing(letter);
    setForm({
      type: letter.type,
      letterNumber: letter.letterNumber,
      date: letter.date,
      counterparty: letter.counterparty,
      subject: letter.subject,
      urgency: letter.urgency,
      status: letter.status,
      summary: letter.summary || '',
      archiveUrl: letter.archiveUrl || '',
      officerName: letter.officerName,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const letterNumber = clampStr(form.letterNumber, 80);
    const counterparty = clampStr(form.counterparty, 160);
    const subject = clampStr(form.subject, 200);
    const officerName = clampStr(form.officerName || defaultOfficerName, 120);
    const archiveUrl = clampStr(form.archiveUrl, 500);

    if (!letterNumber || !counterparty || !subject || !officerName || !/^\d{4}-\d{2}-\d{2}$/.test(form.date)) {
      onToast('error', 'Lengkapi nomor surat, tanggal, pengirim/tujuan, perihal, dan petugas.');
      return;
    }
    if (archiveUrl && !isSafeUrl(archiveUrl)) {
      onToast('error', 'Tautan arsip harus diawali http:// atau https://');
      return;
    }

    setSaving(true);
    try {
      const id = editing ? editing.id : doc(collection(db, 'letters')).id;
      const ref = doc(db, 'letters', id);
      const payload = {
        type: form.type,
        letterNumber,
        date: form.date,
        counterparty,
        subject,
        urgency: form.urgency,
        summary: clampStr(form.summary, 800),
        status: form.status,
        archiveUrl,
        officerName,
        updatedAt: serverTimestamp(),
      };
      if (editing) {
        await updateDoc(ref, payload);
        onToast('success', 'Data surat berhasil diperbarui.');
      } else {
        await setDoc(ref, {
          id,
          ...payload,
          ownerId: uid,
          createdAt: serverTimestamp(),
        });
        onToast('success', 'Surat berhasil diarsipkan.');
      }
      setModalOpen(false);
    } catch (error) {
      onToast('error', 'Gagal menyimpan data surat.');
      handleFirestoreError(error, OperationType.WRITE, 'letters');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteDoc(doc(db, 'letters', deleteTarget.id));
      onToast('success', 'Arsip surat dihapus.');
      setDeleteTarget(null);
    } catch (error) {
      onToast('error', 'Gagal menghapus surat.');
      handleFirestoreError(error, OperationType.DELETE, `letters/${deleteTarget.id}`);
    } finally {
      setDeleting(false);
    }
  };

  const handleExport = () => {
    exportToCsv(
      'arsip-persuratan-pmr.csv',
      ['Jenis', 'Nomor Surat', 'Tanggal', 'Pengirim/Tujuan', 'Perihal', 'Sifat', 'Status', 'Petugas'],
      filtered.map((l) => [
        l.type === 'masuk' ? 'Surat Masuk' : 'Surat Keluar',
        l.letterNumber,
        l.date,
        l.counterparty,
        l.subject,
        l.urgency,
        l.status,
        l.officerName,
      ])
    );
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nomor, perihal, instansi..."
              className={`${inputClass} pl-9`}
            />
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                ['semua', 'Semua'],
                ['masuk', 'Surat Masuk'],
                ['keluar', 'Surat Keluar'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setTypeFilter(val)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  typeFilter === val
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              setPrintPayload(
                buildLettersPrint(
                  filtered,
                  `Filter: ${
                    typeFilter === 'semua'
                      ? 'Semua surat'
                      : typeFilter === 'masuk'
                        ? 'Surat masuk'
                        : 'Surat keluar'
                  } (${filtered.length} surat)`,
                  { officerName: defaultOfficerName }
                )
              )
            }
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            Cetak
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Unduh CSV
          </button>
          <button
            type="button"
            onClick={() => openCreate('masuk')}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Catat Surat
          </button>
        </div>
      </div>

      {/* Table */}
      {loading ? (
        <TableSkeleton rows={5} cols={6} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Belum ada arsip surat"
          description="Catat nomor surat masuk dan keluar beserta pengirim/tujuan, perihal, sifat, dan status tindak lanjut."
          actionLabel="Catat Surat"
          onAction={() => openCreate('masuk')}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs font-medium text-slate-500">
                  <th className="px-5 py-3">Tanggal</th>
                  <th className="px-4 py-3">Jenis</th>
                  <th className="px-4 py-3">No. Surat</th>
                  <th className="px-4 py-3">Pengirim / Tujuan</th>
                  <th className="px-4 py-3">Perihal</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Petugas</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-5 py-3 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {formatDateID(l.date)}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium whitespace-nowrap">
                      <span className={l.type === 'masuk' ? 'text-slate-900' : 'text-[#B91C1C]'}>
                        {l.type === 'masuk' ? 'Masuk' : 'Keluar'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                      {l.letterNumber}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{l.counterparty}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{l.subject}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Sifat: {l.urgency}
                        {l.summary ? ` · ${l.summary}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-700 whitespace-nowrap">
                      {l.status}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                      {l.officerName}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {l.archiveUrl && isSafeUrl(l.archiveUrl) && (
                          <a
                            href={l.archiveUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Buka tautan arsip"
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => openEdit(l)}
                          title="Ubah surat"
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(l)}
                          title="Hapus surat"
                          className="p-1.5 text-slate-500 hover:text-[#B91C1C] hover:bg-red-50 rounded-md cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-5 py-2.5 border-t border-slate-100 text-xs text-slate-500 tabular-nums">
            Menampilkan {filtered.length} arsip surat
          </div>
        </div>
      )}

      {/* Modal */}
      <Modal
        open={modalOpen}
        title={editing ? 'Ubah Arsip Surat' : 'Catat Surat Baru'}
        onClose={() => setModalOpen(false)}
        maxWidth="max-w-xl"
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div className="inline-flex w-full p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setForm({ ...form, type: 'masuk', status: 'Diterima' })}
              className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                form.type === 'masuk'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Surat Masuk
            </button>
            <button
              type="button"
              onClick={() => setForm({ ...form, type: 'keluar', status: 'Terkirim' })}
              className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                form.type === 'keluar'
                  ? 'bg-[#B91C1C] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Surat Keluar
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel label="Nomor Surat" required htmlFor="ltr-num" />
              <input
                id="ltr-num"
                value={form.letterNumber}
                onChange={(e) => setForm({ ...form, letterNumber: e.target.value })}
                placeholder={`001/${settings.letterCodePrefix || 'PMR'}/XII/${new Date().getFullYear()}`}
                maxLength={80}
                required
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel label="Tanggal Surat" required htmlFor="ltr-date" />
              <input
                id="ltr-date"
                type="date"
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                required
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <FieldLabel
              label={form.type === 'masuk' ? 'Pengirim / Instansi Asal' : 'Tujuan Surat'}
              required
              htmlFor="ltr-cp"
            />
            <input
              id="ltr-cp"
              value={form.counterparty}
              onChange={(e) => setForm({ ...form, counterparty: e.target.value })}
              placeholder={form.type === 'masuk' ? 'PMI Kabupaten' : 'Kepala Sekolah'}
              maxLength={160}
              required
              className={inputClass}
            />
          </div>

          <div>
            <FieldLabel label="Perihal" required htmlFor="ltr-sub" />
            <input
              id="ltr-sub"
              value={form.subject}
              onChange={(e) => setForm({ ...form, subject: e.target.value })}
              maxLength={200}
              required
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <FieldLabel label="Sifat Surat" required htmlFor="ltr-urg" />
              <select
                id="ltr-urg"
                value={form.urgency}
                onChange={(e) => setForm({ ...form, urgency: e.target.value as LetterUrgency })}
                className={inputClass}
              >
                {LETTER_URGENCIES.map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel label="Status" required htmlFor="ltr-st" />
              <select
                id="ltr-st"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as LetterStatus })}
                className={inputClass}
              >
                {LETTER_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel label="Petugas Arsip" required htmlFor="ltr-off" />
              <input
                id="ltr-off"
                value={form.officerName}
                onChange={(e) => setForm({ ...form, officerName: e.target.value })}
                maxLength={120}
                required
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <FieldLabel label="Ringkasan Isi" htmlFor="ltr-sum" />
            <textarea
              id="ltr-sum"
              rows={2}
              value={form.summary}
              onChange={(e) => setForm({ ...form, summary: e.target.value })}
              maxLength={800}
              className={inputClass}
            />
          </div>

          <div>
            <FieldLabel label="Tautan Arsip Dokumen (opsional)" htmlFor="ltr-url" />
            <input
              id="ltr-url"
              type="url"
              value={form.archiveUrl}
              onChange={(e) => setForm({ ...form, archiveUrl: e.target.value })}
              placeholder="https://drive.google.com/..."
              maxLength={500}
              className={inputClass}
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {saving ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Simpan Surat'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Arsip Surat?"
        message={`Surat nomor "${deleteTarget?.letterNumber}" akan dihapus permanen.`}
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
      />

      <PrintPreviewModal payload={printPayload} onClose={() => setPrintPayload(null)} />
    </div>
  );
}
