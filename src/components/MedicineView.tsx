import React, { useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
} from 'lucide-react';
import { db, formatReadableError, handleFirestoreError, OperationType } from '../firebase';
import type {
  Medicine,
  MedicineCategory,
  MedicineLog,
  MedicineLogType,
  Member,
} from '../types';
import {
  clampStr,
  exportToCsv,
  FIRSTAID_KIT_SRC,
  formatDateID,
  isExpired,
  isExpiringSoon,
  MEDICINE_CATEGORIES,
  todayISO,
} from '../types';
import {
  ConfirmDialog,
  EmptyState,
  FieldLabel,
  ImageWithFallback,
  inputClass,
  Modal,
  TableSkeleton,
} from './UI';
import { PrintPreviewModal, type PrintDocumentPayload } from './PrintDocument';
import { buildMedicineLogsPrint, buildMedicineStockPrint } from '../services/printBuilders';

interface MedicineViewProps {
  medicines: Medicine[];
  logs: MedicineLog[];
  members: Member[];
  loading: boolean;
  uid: string;
  isAdmin: boolean;
  defaultOfficerName: string;
  onToast: (type: 'success' | 'error', text: string) => void;
}

export function MedicineView({
  medicines,
  logs,
  members,
  loading,
  uid,
  isAdmin,
  defaultOfficerName,
  onToast,
}: MedicineViewProps) {
  const [tab, setTab] = useState<'stok' | 'riwayat'>('stok');
  const [search, setSearch] = useState('');
  const [logTypeFilter, setLogTypeFilter] = useState<'semua' | MedicineLogType>('semua');

  // Master medicine modal
  const [medModalOpen, setMedModalOpen] = useState(false);
  const [editingMed, setEditingMed] = useState<Medicine | null>(null);
  const [savingMed, setSavingMed] = useState(false);
  const [medForm, setMedForm] = useState({
    code: '',
    name: '',
    category: 'Analgesik' as MedicineCategory,
    unit: 'Strip',
    stock: '0',
    minStock: '5',
    expiryDate: '',
    location: 'Lemari Obat UKS',
    notes: '',
  });
  const [customCategory, setCustomCategory] = useState('');

  // Stock IN / OUT transaction modal (with officer recorded!)
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txMedicineId, setTxMedicineId] = useState<string>('');
  const [txSaving, setTxSaving] = useState(false);
  const [txForm, setTxForm] = useState({
    type: 'keluar' as MedicineLogType,
    quantity: '1',
    date: todayISO(),
    reason: 'Layanan UKS',
    recipient: '',
    officerMemberId: '',
    officerName: defaultOfficerName,
    notes: '',
  });

  const [deleteMedTarget, setDeleteMedTarget] = useState<Medicine | null>(null);
  const [deleteLogTarget, setDeleteLogTarget] = useState<MedicineLog | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [printPayload, setPrintPayload] = useState<PrintDocumentPayload | null>(null);

  const activeMembers = useMemo(
    () => members.filter((m) => m.status === 'Aktif'),
    [members]
  );

  const filteredMedicines = useMemo(() => {
    const q = search.trim().toLowerCase();
    return medicines.filter((m) => {
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.code.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        m.location.toLowerCase().includes(q)
      );
    });
  }, [medicines, search]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (logTypeFilter !== 'semua' && l.type !== logTypeFilter) return false;
      if (!q) return true;
      return (
        l.medicineName.toLowerCase().includes(q) ||
        l.officerName.toLowerCase().includes(q) ||
        l.reason.toLowerCase().includes(q) ||
        (l.recipient || '').toLowerCase().includes(q)
      );
    });
  }, [logs, search, logTypeFilter]);

  const lowStockCount = medicines.filter((m) => m.stock <= m.minStock).length;
  const totalIn = logs
    .filter((l) => l.type === 'masuk')
    .reduce((sum, l) => sum + l.quantity, 0);
  const totalOut = logs
    .filter((l) => l.type === 'keluar')
    .reduce((sum, l) => sum + l.quantity, 0);

  const selectedTxMedicine = medicines.find((m) => m.id === txMedicineId) || null;
  const txQtyNum = Math.max(0, Math.round(Number(txForm.quantity) || 0));
  const projectedStock = selectedTxMedicine
    ? txForm.type === 'masuk'
      ? selectedTxMedicine.stock + txQtyNum
      : selectedTxMedicine.stock - txQtyNum
    : 0;

  const openCreateMed = () => {
    setEditingMed(null);
    setCustomCategory('');
    setMedForm({
      code: '',
      name: '',
      category: 'Analgesik',
      unit: 'Strip',
      stock: '0',
      minStock: '5',
      expiryDate: '',
      location: 'Lemari Obat UKS',
      notes: '',
    });
    setMedModalOpen(true);
  };

  const openEditMed = (med: Medicine) => {
    const isPreset = MEDICINE_CATEGORIES.includes(med.category) && med.category !== 'Lainnya';
    setEditingMed(med);
    setCustomCategory(isPreset || med.category === 'Lainnya' ? '' : med.category);
    setMedForm({
      code: med.code,
      name: med.name,
      category: isPreset ? med.category : 'Lainnya',
      unit: med.unit,
      stock: String(med.stock),
      minStock: String(med.minStock),
      expiryDate: med.expiryDate || '',
      location: med.location,
      notes: med.notes || '',
    });
    setMedModalOpen(true);
  };

  const openStockTx = (med: Medicine | null, type: MedicineLogType) => {
    const target = med || medicines[0] || null;
    if (!target) {
      onToast('error', 'Tambahkan data obat terlebih dahulu sebelum mencatat masuk/keluar.');
      return;
    }
    setTxMedicineId(target.id);
    setTxForm({
      type,
      quantity: '1',
      date: todayISO(),
      reason: type === 'masuk' ? 'Pembelian Rutin' : 'Layanan UKS',
      recipient: '',
      officerMemberId: '',
      officerName: defaultOfficerName,
      notes: '',
    });
    setTxModalOpen(true);
  };

  const handleSaveMed = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = clampStr(medForm.code, 40);
    const name = clampStr(medForm.name, 140);
    const category =
      medForm.category === 'Lainnya'
        ? clampStr(customCategory, 60)
        : clampStr(medForm.category, 60);
    const unit = clampStr(medForm.unit, 30);
    const location = clampStr(medForm.location, 120);
    const minStock = Math.max(0, Math.round(Number(medForm.minStock)));
    const initialStock = Math.max(0, Math.round(Number(medForm.stock)));

    if (medForm.category === 'Lainnya' && !category) {
      onToast('error', 'Sebutkan nama kategori lainnya terlebih dahulu.');
      return;
    }

    if (!code || !name || !category || !unit || !location || !Number.isFinite(minStock)) {
      onToast('error', 'Lengkapi kode, nama obat, kategori, satuan, stok minimum, dan lokasi simpan.');
      return;
    }

    setSavingMed(true);
    try {
      const id = editingMed ? editingMed.id : doc(collection(db, 'medicines')).id;
      const ref = doc(db, 'medicines', id);
      const expiryDate =
        medForm.expiryDate && /^\d{4}-\d{2}-\d{2}$/.test(medForm.expiryDate)
          ? medForm.expiryDate
          : '';
      if (editingMed) {
        await updateDoc(ref, {
          code,
          name,
          category,
          unit,
          minStock,
          expiryDate,
          location,
          notes: clampStr(medForm.notes, 400),
          updatedAt: serverTimestamp(),
        });
        onToast('success', 'Data obat berhasil diperbarui.');
      } else {
        await setDoc(ref, {
          id,
          code,
          name,
          category,
          unit,
          stock: initialStock,
          minStock,
          expiryDate,
          location,
          notes: clampStr(medForm.notes, 400),
          ownerId: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        onToast('success', 'Obat baru berhasil ditambahkan.');
      }
      setMedModalOpen(false);
    } catch (error) {
      onToast('error', 'Gagal menyimpan data obat.');
      handleFirestoreError(error, OperationType.WRITE, 'medicines');
    } finally {
      setSavingMed(false);
    }
  };

  const handleSaveStockTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTxMedicine) return;
    const qty = Math.round(Number(txForm.quantity));
    const reason = clampStr(txForm.reason, 120);
    const officerName = clampStr(txForm.officerName, 120);

    if (!Number.isFinite(qty) || qty <= 0) {
      onToast('error', 'Jumlah mutasi obat harus lebih dari 0.');
      return;
    }
    if (!reason || !officerName || !/^\d{4}-\d{2}-\d{2}$/.test(txForm.date)) {
      onToast('error', 'Tanggal, keperluan, dan nama petugas wajib diisi.');
      return;
    }

    setTxSaving(true);
    try {
      const logId = doc(collection(db, 'medicine_logs')).id;
      await runTransaction(db, async (tx) => {
        const medRef = doc(db, 'medicines', selectedTxMedicine.id);
        const medSnap = await tx.get(medRef);
        if (!medSnap.exists()) {
          throw new Error('Data obat tidak ditemukan.');
        }
        const curMed = medSnap.data() as Medicine;
        const previousStock = Number(curMed.stock || 0);
        const newStock =
          txForm.type === 'masuk' ? previousStock + qty : previousStock - qty;

        if (newStock < 0) {
          throw new Error('Stok obat tidak mencukupi untuk pengeluaran tersebut.');
        }

        tx.update(medRef, {
          stock: newStock,
          updatedAt: serverTimestamp(),
        });

        tx.set(doc(db, 'medicine_logs', logId), {
          id: logId,
          medicineId: selectedTxMedicine.id,
          medicineName: clampStr(curMed.name, 140),
          type: txForm.type,
          quantity: qty,
          unit: clampStr(curMed.unit, 30),
          previousStock,
          newStock,
          date: txForm.date,
          reason,
          recipient: clampStr(txForm.recipient, 120),
          officerName,
          officerMemberId: clampStr(txForm.officerMemberId, 128),
          notes: clampStr(txForm.notes, 400),
          ownerId: uid,
          createdAt: serverTimestamp(),
        });
      });

      onToast(
        'success',
        `Obat ${txForm.type === 'masuk' ? 'masuk' : 'keluar'} tercatat oleh ${officerName}.`
      );
      setTxModalOpen(false);
    } catch (error) {
      const msg = formatReadableError(error);
      onToast('error', msg);
      if (!msg.includes('Stok obat tidak mencukupi')) {
        handleFirestoreError(error, OperationType.WRITE, 'medicine_logs');
      }
    } finally {
      setTxSaving(false);
    }
  };

  const handleDeleteMed = async () => {
    if (!deleteMedTarget) return;
    setDeleting(true);
    try {
      await deleteDoc(doc(db, 'medicines', deleteMedTarget.id));
      onToast('success', `${deleteMedTarget.name} dihapus.`);
      setDeleteMedTarget(null);
    } catch (error) {
      onToast('error', 'Gagal menghapus obat.');
      handleFirestoreError(error, OperationType.DELETE, `medicines/${deleteMedTarget.id}`);
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteLog = async () => {
    if (!deleteLogTarget) return;
    setDeleting(true);
    try {
      await deleteDoc(doc(db, 'medicine_logs', deleteLogTarget.id));
      onToast('success', 'Riwayat mutasi dihapus.');
      setDeleteLogTarget(null);
    } catch (error) {
      onToast('error', 'Gagal menghapus riwayat mutasi.');
      handleFirestoreError(error, OperationType.DELETE, `medicine_logs/${deleteLogTarget.id}`);
    } finally {
      setDeleting(false);
    }
  };

  const handleExportLogs = () => {
    exportToCsv(
      'riwayat-mutasi-obat-pmr.csv',
      [
        'Tanggal',
        'Nama Obat',
        'Jenis',
        'Jumlah',
        'Satuan',
        'Stok Awal',
        'Stok Akhir',
        'Keperluan',
        'Penerima',
        'Petugas',
        'Catatan',
      ],
      filteredLogs.map((l) => [
        l.date,
        l.medicineName,
        l.type === 'masuk' ? 'Masuk' : 'Keluar',
        l.quantity,
        l.unit,
        l.previousStock,
        l.newStock,
        l.reason,
        l.recipient || '',
        l.officerName,
        l.notes || '',
      ])
    );
  };

  const handleExportStock = () => {
    exportToCsv(
      'stok-obat-pmr.csv',
      ['Kode', 'Nama Obat', 'Kategori', 'Stok', 'Stok Min', 'Satuan', 'Kedaluwarsa', 'Lokasi'],
      filteredMedicines.map((m) => [
        m.code,
        m.name,
        m.category,
        m.stock,
        m.minStock,
        m.unit,
        m.expiryDate || '',
        m.location,
      ])
    );
  };

  return (
    <div className="space-y-5">
      {/* Compact editorial header with first aid kit visual */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-12 items-stretch">
        <div className="md:col-span-8 p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Stok Obat & Log Petugas UKS
            </h2>
            <p className="text-sm text-slate-600 mt-1 max-w-xl leading-relaxed">
              Setiap pencatatan obat masuk maupun obat keluar otomatis memperbarui jumlah stok dan menyimpan nama petugas yang melayani secara permanen.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-5 pt-4 border-t border-slate-100">
            <div>
              <p className="text-xs text-slate-500">Jenis Obat</p>
              <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums mt-0.5">
                {medicines.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Stok Menipis</p>
              <p
                className={`font-mono text-lg font-semibold tabular-nums mt-0.5 ${
                  lowStockCount > 0 ? 'text-[#B91C1C]' : 'text-slate-900'
                }`}
              >
                {lowStockCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Total Masuk</p>
              <p className="font-mono text-lg font-semibold text-emerald-700 tabular-nums mt-0.5">
                +{totalIn}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Total Keluar</p>
              <p className="font-mono text-lg font-semibold text-[#B91C1C] tabular-nums mt-0.5">
                -{totalOut}
              </p>
            </div>
          </div>
        </div>
        <div className="md:col-span-4 relative min-h-[160px] bg-slate-100">
          <ImageWithFallback
            src={FIRSTAID_KIT_SRC}
            alt="Perlengkapan kotak P3K dan perban steril PMR"
            fallbackTitle="Logistik Obat UKS"
            className="w-full h-full object-cover"
          />
        </div>
      </div>

      {/* Tabs + Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('stok')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                tab === 'stok'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Daftar Stok Obat
            </button>
            <button
              type="button"
              onClick={() => setTab('riwayat')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                tab === 'riwayat'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Riwayat Masuk / Keluar ({logs.length})
            </button>
          </div>

          <div className="relative min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                tab === 'stok' ? 'Cari nama, kode obat...' : 'Cari obat, petugas, alasan...'
              }
              className={`${inputClass} pl-9`}
            />
          </div>

          {tab === 'riwayat' && (
            <select
              value={logTypeFilter}
              onChange={(e) => setLogTypeFilter(e.target.value as 'semua' | MedicineLogType)}
              className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#B91C1C]"
              aria-label="Filter jenis mutasi"
            >
              <option value="semua">Semua Mutasi</option>
              <option value="masuk">Obat Masuk</option>
              <option value="keluar">Obat Keluar</option>
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (tab === 'stok') {
                setPrintPayload(
                  buildMedicineStockPrint(
                    filteredMedicines,
                    `Total ${filteredMedicines.length} jenis obat`,
                    { officerName: defaultOfficerName }
                  )
                );
              } else {
                setPrintPayload(
                  buildMedicineLogsPrint(
                    filteredLogs,
                    null,
                    `Filter: ${
                      logTypeFilter === 'semua'
                        ? 'Semua mutasi'
                        : logTypeFilter === 'masuk'
                          ? 'Obat masuk'
                          : 'Obat keluar'
                    } (${filteredLogs.length} catatan)`,
                    { officerName: defaultOfficerName }
                  )
                );
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            {tab === 'stok' ? 'Cetak Stok' : 'Cetak Riwayat'}
          </button>
          <button
            type="button"
            onClick={tab === 'stok' ? handleExportStock : handleExportLogs}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => openStockTx(null, 'masuk')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <ArrowDownLeft className="w-3.5 h-3.5" />
            Catat Masuk
          </button>
          <button
            type="button"
            onClick={() => openStockTx(null, 'keluar')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#991B1B] bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <ArrowUpRight className="w-3.5 h-3.5" />
            Catat Keluar
          </button>
          <button
            type="button"
            onClick={openCreateMed}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Obat Baru
          </button>
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <TableSkeleton rows={5} cols={6} />
      ) : tab === 'stok' ? (
        filteredMedicines.length === 0 ? (
          <EmptyState
            title="Belum ada master data obat"
            description="Tambahkan daftar obat UKS beserta batas stok minimum dan lokasi simpan."
            actionLabel="Tambah Obat Baru"
            onAction={openCreateMed}
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-left text-xs font-medium text-slate-500">
                    <th className="px-5 py-3">Kode</th>
                    <th className="px-4 py-3">Nama Obat</th>
                    <th className="px-4 py-3">Kategori</th>
                    <th className="px-4 py-3 text-right">Stok</th>
                    <th className="px-4 py-3">Kedaluwarsa</th>
                    <th className="px-4 py-3">Lokasi</th>
                    <th className="px-5 py-3 text-right">Mutasi & Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredMedicines.map((m) => {
                    const isLow = m.stock <= m.minStock;
                    const expired = isExpired(m.expiryDate);
                    const expiring = !expired && isExpiringSoon(m.expiryDate, 30);

                    return (
                      <tr key={m.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-5 py-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                          {m.code}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">{m.name}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Min {m.minStock} {m.unit}
                            {m.stock === 0 ? (
                              <span className="text-[#B91C1C] font-medium"> · Habis</span>
                            ) : isLow ? (
                              <span className="text-amber-700 font-medium"> · Stok Menipis</span>
                            ) : null}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                          {m.category}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                            isLow ? 'text-[#B91C1C]' : 'text-slate-900'
                          }`}
                        >
                          {m.stock} {m.unit}
                        </td>
                        <td className="px-4 py-3 text-xs tabular-nums whitespace-nowrap">
                          <span
                            className={
                              expired
                                ? 'text-[#B91C1C] font-medium'
                                : expiring
                                  ? 'text-amber-700 font-medium'
                                  : 'text-slate-600'
                            }
                          >
                            {m.expiryDate ? formatDateID(m.expiryDate) : '-'}
                            {expired ? ' (Lewat ED)' : expiring ? ' (Hampir ED)' : ''}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">{m.location}</td>
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openStockTx(m, 'masuk')}
                              className="px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50 border border-emerald-200 rounded-md cursor-pointer"
                            >
                              Masuk
                            </button>
                            <button
                              type="button"
                              onClick={() => openStockTx(m, 'keluar')}
                              className="px-2.5 py-1 text-xs font-medium text-[#B91C1C] hover:bg-red-50 border border-red-200 rounded-md cursor-pointer"
                            >
                              Keluar
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditMed(m)}
                              title="Ubah master obat"
                              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteMedTarget(m)}
                              title="Hapus obat"
                              className="p-1.5 text-slate-500 hover:text-[#B91C1C] hover:bg-red-50 rounded-md cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : filteredLogs.length === 0 ? (
        <EmptyState
          title="Belum ada riwayat obat masuk atau keluar"
          description="Catat setiap obat masuk atau obat keluar agar riwayat stok dan nama petugasnya terdokumentasi rapi."
          actionLabel="Catat Obat Keluar"
          onAction={() => openStockTx(null, 'keluar')}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs font-medium text-slate-500">
                  <th className="px-5 py-3">Tanggal</th>
                  <th className="px-4 py-3">Nama Obat</th>
                  <th className="px-4 py-3">Jenis</th>
                  <th className="px-4 py-3 text-right">Jumlah</th>
                  <th className="px-4 py-3 text-right">Stok</th>
                  <th className="px-4 py-3">Keperluan / Penerima</th>
                  <th className="px-4 py-3">Petugas</th>
                  {isAdmin && <th className="px-5 py-3 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLogs.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-5 py-3 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {formatDateID(l.date)}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {l.medicineName}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-medium ${
                          l.type === 'masuk' ? 'text-emerald-700' : 'text-[#B91C1C]'
                        }`}
                      >
                        {l.type === 'masuk' ? (
                          <ArrowDownLeft className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        )}
                        {l.type === 'masuk' ? 'Masuk' : 'Keluar'}
                      </span>
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                        l.type === 'masuk' ? 'text-emerald-700' : 'text-[#B91C1C]'
                      }`}
                    >
                      {l.type === 'masuk' ? '+' : '-'}
                      {l.quantity} {l.unit}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {l.previousStock} → {l.newStock}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      <p>{l.reason}</p>
                      {(l.recipient || l.notes) && (
                        <p className="text-slate-500 mt-0.5">
                          {l.recipient ? `Penerima: ${l.recipient}` : ''}
                          {l.recipient && l.notes ? ' · ' : ''}
                          {l.notes || ''}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-900 whitespace-nowrap">
                      {l.officerName}
                    </td>
                    {isAdmin && (
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setDeleteLogTarget(l)}
                          title="Hapus log (Admin)"
                          className="p-1.5 text-slate-400 hover:text-[#B91C1C] hover:bg-red-50 rounded-md cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-5 py-2.5 border-t border-slate-100 text-xs text-slate-500 tabular-nums">
            Riwayat bersifat terkunci (audit) agar setiap obat masuk/keluar dan nama petugas tetap akurat.
          </div>
        </div>
      )}

      {/* Master Medicine Modal */}
      <Modal
        open={medModalOpen}
        title={editingMed ? 'Ubah Data Obat' : 'Tambah Obat Baru'}
        subtitle={
          editingMed
            ? 'Untuk mengubah jumlah stok, gunakan tombol Masuk / Keluar agar petugasnya tercatat.'
            : 'Anda dapat langsung mengisi stok awal atau mencatatnya lewat menu Masuk.'
        }
        onClose={() => setMedModalOpen(false)}
        maxWidth="max-w-xl"
      >
        <form onSubmit={(e) => void handleSaveMed(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel label="Kode Obat" required htmlFor="med-code" />
              <input
                id="med-code"
                value={medForm.code}
                onChange={(e) => setMedForm({ ...medForm, code: e.target.value })}
                placeholder="OBT-001"
                maxLength={40}
                required
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel label="Nama Obat" required htmlFor="med-name" />
              <input
                id="med-name"
                value={medForm.name}
                onChange={(e) => setMedForm({ ...medForm, name: e.target.value })}
                placeholder="Paracetamol 500 mg"
                maxLength={140}
                required
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <FieldLabel label="Kategori" required htmlFor="med-cat" />
              <select
                id="med-cat"
                value={medForm.category}
                onChange={(e) => {
                  const val = e.target.value as MedicineCategory;
                  setMedForm({ ...medForm, category: val });
                  if (val !== 'Lainnya') setCustomCategory('');
                }}
                className={inputClass}
              >
                {MEDICINE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel label="Satuan" required htmlFor="med-unit" />
              <input
                id="med-unit"
                value={medForm.unit}
                onChange={(e) => setMedForm({ ...medForm, unit: e.target.value })}
                placeholder="Strip, Botol, Box"
                maxLength={30}
                required
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel label="Batas Stok Min." required htmlFor="med-min" />
              <input
                id="med-min"
                type="number"
                min={0}
                value={medForm.minStock}
                onChange={(e) => setMedForm({ ...medForm, minStock: e.target.value })}
                required
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
          </div>

          {medForm.category === 'Lainnya' && (
            <div>
              <FieldLabel label="Sebutkan Kategori Lainnya" required htmlFor="med-cat-custom" />
              <input
                id="med-cat-custom"
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
                placeholder="Contoh: Vitamin & Suplemen, Obat Luar"
                maxLength={60}
                required
                autoFocus
                className={inputClass}
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {!editingMed && (
              <div>
                <FieldLabel label="Stok Awal" htmlFor="med-stock" />
                <input
                  id="med-stock"
                  type="number"
                  min={0}
                  value={medForm.stock}
                  onChange={(e) => setMedForm({ ...medForm, stock: e.target.value })}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
            )}
            <div>
              <FieldLabel label="Tgl Kedaluwarsa" htmlFor="med-exp" />
              <input
                id="med-exp"
                type="date"
                value={medForm.expiryDate}
                onChange={(e) => setMedForm({ ...medForm, expiryDate: e.target.value })}
                className={inputClass}
              />
            </div>
            <div className={editingMed ? 'sm:col-span-2' : ''}>
              <FieldLabel label="Lokasi Simpan" required htmlFor="med-loc" />
              <input
                id="med-loc"
                value={medForm.location}
                onChange={(e) => setMedForm({ ...medForm, location: e.target.value })}
                maxLength={120}
                required
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <FieldLabel label="Catatan / Aturan Pakai" htmlFor="med-notes" />
            <textarea
              id="med-notes"
              rows={2}
              value={medForm.notes}
              onChange={(e) => setMedForm({ ...medForm, notes: e.target.value })}
              maxLength={400}
              className={inputClass}
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setMedModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={savingMed}
              className="px-4 py-2 text-sm font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {savingMed ? 'Menyimpan...' : editingMed ? 'Simpan Perubahan' : 'Simpan Obat'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Atomic Stock IN / OUT Modal with Officer Recorded */}
      <Modal
        open={txModalOpen}
        title={txForm.type === 'masuk' ? 'Catat Obat Masuk' : 'Catat Obat Keluar'}
        subtitle="Stok obat diperbarui otomatis dan nama petugas akan tersimpan pada riwayat audit."
        onClose={() => setTxModalOpen(false)}
        maxWidth="max-w-lg"
      >
        <form onSubmit={(e) => void handleSaveStockTx(e)} className="space-y-4">
          <div className="inline-flex w-full p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() =>
                setTxForm((prev) => ({
                  ...prev,
                  type: 'masuk',
                  reason: prev.reason === 'Layanan UKS' ? 'Pembelian Rutin' : prev.reason,
                }))
              }
              className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                txForm.type === 'masuk'
                  ? 'bg-emerald-700 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Obat Masuk (+)
            </button>
            <button
              type="button"
              onClick={() =>
                setTxForm((prev) => ({
                  ...prev,
                  type: 'keluar',
                  reason: prev.reason === 'Pembelian Rutin' ? 'Layanan UKS' : prev.reason,
                }))
              }
              className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                txForm.type === 'keluar'
                  ? 'bg-[#B91C1C] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Obat Keluar (-)
            </button>
          </div>

          <div>
            <FieldLabel label="Pilih Obat" required htmlFor="tx-med" />
            <select
              id="tx-med"
              value={txMedicineId}
              onChange={(e) => setTxMedicineId(e.target.value)}
              className={inputClass}
            >
              {medicines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} (Stok: {m.stock} {m.unit})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel
                label={`Jumlah (${selectedTxMedicine?.unit || 'Unit'})`}
                required
                htmlFor="tx-qty"
              />
              <input
                id="tx-qty"
                type="number"
                min={1}
                step={1}
                value={txForm.quantity}
                onChange={(e) => setTxForm({ ...txForm, quantity: e.target.value })}
                required
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <FieldLabel label="Tanggal" required htmlFor="tx-date" />
              <input
                id="tx-date"
                type="date"
                value={txForm.date}
                onChange={(e) => setTxForm({ ...txForm, date: e.target.value })}
                required
                className={inputClass}
              />
            </div>
          </div>

          {selectedTxMedicine && (
            <div
              className={`px-3.5 py-2.5 rounded-lg border text-xs flex items-center justify-between ${
                projectedStock < 0
                  ? 'bg-red-50 border-red-200 text-red-900'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              <span>Perubahan stok:</span>
              <span className="font-mono font-semibold tabular-nums">
                {selectedTxMedicine.stock} → {projectedStock} {selectedTxMedicine.unit}
              </span>
            </div>
          )}

          {/* Officer selection & name */}
          <div className="pt-2 border-t border-slate-100 space-y-3">
            {activeMembers.length > 0 && (
              <div>
                <FieldLabel label="Pilih dari Anggota Aktif (opsional)" htmlFor="tx-mbr" />
                <select
                  id="tx-mbr"
                  value={txForm.officerMemberId}
                  onChange={(e) => {
                    const selected = activeMembers.find((m) => m.id === e.target.value);
                    setTxForm((prev) => ({
                      ...prev,
                      officerMemberId: e.target.value,
                      officerName: selected ? selected.fullName : prev.officerName,
                    }));
                  }}
                  className={inputClass}
                >
                  <option value="">-- Ketik nama petugas manual --</option>
                  {activeMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.fullName} ({m.role})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <FieldLabel label="Nama Petugas yang Mencatat / Melayani" required htmlFor="tx-off" />
              <input
                id="tx-off"
                value={txForm.officerName}
                onChange={(e) => setTxForm({ ...txForm, officerName: e.target.value })}
                placeholder="Nama lengkap petugas jaga UKS"
                maxLength={120}
                required
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel label="Keperluan / Alasan" required htmlFor="tx-reason" />
              <input
                id="tx-reason"
                value={txForm.reason}
                onChange={(e) => setTxForm({ ...txForm, reason: e.target.value })}
                placeholder={
                  txForm.type === 'masuk' ? 'Pembelian / Hibah' : 'Layanan UKS / Kegiatan'
                }
                maxLength={120}
                required
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel
                label={txForm.type === 'masuk' ? 'Sumber / Pemasok' : 'Penerima / Pasien'}
                htmlFor="tx-rec"
              />
              <input
                id="tx-rec"
                value={txForm.recipient}
                onChange={(e) => setTxForm({ ...txForm, recipient: e.target.value })}
                placeholder="Opsional"
                maxLength={120}
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <FieldLabel label="Catatan Tambahan" htmlFor="tx-notes" />
            <textarea
              id="tx-notes"
              rows={2}
              value={txForm.notes}
              onChange={(e) => setTxForm({ ...txForm, notes: e.target.value })}
              maxLength={400}
              className={inputClass}
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setTxModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={txSaving || projectedStock < 0}
              className={`px-4 py-2 text-sm font-medium text-white disabled:opacity-50 rounded-lg cursor-pointer ${
                txForm.type === 'masuk'
                  ? 'bg-emerald-700 hover:bg-emerald-800'
                  : 'bg-[#B91C1C] hover:bg-[#991B1B]'
              }`}
            >
              {txSaving
                ? 'Menyimpan...'
                : txForm.type === 'masuk'
                  ? 'Simpan Obat Masuk'
                  : 'Simpan Obat Keluar'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteMedTarget)}
        title="Hapus Data Obat?"
        message={`Master obat "${deleteMedTarget?.name}" akan dihapus. Riwayat mutasi lama tetap tersimpan.`}
        busy={deleting}
        onCancel={() => setDeleteMedTarget(null)}
        onConfirm={() => void handleDeleteMed()}
      />

      <ConfirmDialog
        open={Boolean(deleteLogTarget)}
        title="Hapus Riwayat Mutasi?"
        message={`Catatan mutasi "${deleteLogTarget?.medicineName}" (${deleteLogTarget?.type}) akan dihapus. Tindakan ini tidak otomatis mengubah jumlah stok obat saat ini.`}
        busy={deleting}
        onCancel={() => setDeleteLogTarget(null)}
        onConfirm={() => void handleDeleteLog()}
      />

      <PrintPreviewModal payload={printPayload} onClose={() => setPrintPayload(null)} />
    </div>
  );
}
