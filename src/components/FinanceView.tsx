import React, { useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { ArrowDownLeft, ArrowUpRight, Download, Pencil, Plus, Printer, Search, Trash2 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { FinanceTransaction, FinanceType } from '../types';
import {
  clampStr,
  exportToCsv,
  FINANCE_EXPENSE_CATEGORIES,
  FINANCE_INCOME_CATEGORIES,
  formatDateID,
  formatRupiah,
  todayISO,
} from '../types';
import { ConfirmDialog, EmptyState, FieldLabel, inputClass, Modal, TableSkeleton } from './UI';
import { PrintPreviewModal, type PrintDocumentPayload } from './PrintDocument';
import { buildFinancePrint } from '../services/printBuilders';

interface FinanceViewProps {
  transactions: FinanceTransaction[];
  loading: boolean;
  uid: string;
  defaultOfficerName: string;
  onToast: (type: 'success' | 'error', text: string) => void;
}

export function FinanceView({
  transactions,
  loading,
  uid,
  defaultOfficerName,
  onToast,
}: FinanceViewProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'semua' | FinanceType>('semua');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<FinanceTransaction | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    date: todayISO(),
    type: 'pemasukan' as FinanceType,
    category: FINANCE_INCOME_CATEGORIES[0],
    amount: '',
    description: '',
    receiptRef: '',
    officerName: defaultOfficerName,
  });
  const [customCategory, setCustomCategory] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<FinanceTransaction | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [printPayload, setPrintPayload] = useState<PrintDocumentPayload | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((t) => {
      if (typeFilter !== 'semua' && t.type !== typeFilter) return false;
      if (!q) return true;
      return (
        t.description.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.officerName.toLowerCase().includes(q) ||
        (t.receiptRef || '').toLowerCase().includes(q)
      );
    });
  }, [transactions, search, typeFilter]);

  const totalIncome = useMemo(
    () => transactions.filter((t) => t.type === 'pemasukan').reduce((s, t) => s + t.amount, 0),
    [transactions]
  );
  const totalExpense = useMemo(
    () => transactions.filter((t) => t.type === 'pengeluaran').reduce((s, t) => s + t.amount, 0),
    [transactions]
  );
  const balance = totalIncome - totalExpense;

  const openCreate = (presetType: FinanceType = 'pemasukan') => {
    setEditing(null);
    setCustomCategory('');
    setForm({
      date: todayISO(),
      type: presetType,
      category:
        presetType === 'pemasukan'
          ? FINANCE_INCOME_CATEGORIES[0]
          : FINANCE_EXPENSE_CATEGORIES[0],
      amount: '',
      description: '',
      receiptRef: '',
      officerName: defaultOfficerName,
    });
    setModalOpen(true);
  };

  const openEdit = (tx: FinanceTransaction) => {
    const cats =
      tx.type === 'pemasukan' ? FINANCE_INCOME_CATEGORIES : FINANCE_EXPENSE_CATEGORIES;
    const isPreset = cats.includes(tx.category) && tx.category !== 'Lainnya';
    setEditing(tx);
    setCustomCategory(isPreset || tx.category === 'Lainnya' ? '' : tx.category);
    setForm({
      date: tx.date,
      type: tx.type,
      category: isPreset ? tx.category : 'Lainnya',
      amount: String(tx.amount),
      description: tx.description,
      receiptRef: tx.receiptRef || '',
      officerName: tx.officerName,
    });
    setModalOpen(true);
  };

  const handleTypeChange = (nextType: FinanceType) => {
    const cats =
      nextType === 'pemasukan' ? FINANCE_INCOME_CATEGORIES : FINANCE_EXPENSE_CATEGORIES;
    const keep = form.category === 'Lainnya' || cats.includes(form.category);
    if (!keep) {
      setCustomCategory('');
    }
    setForm((prev) => ({
      ...prev,
      type: nextType,
      category:
        prev.category === 'Lainnya' || cats.includes(prev.category) ? prev.category : cats[0],
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = Math.round(Number(form.amount));
    const description = clampStr(form.description, 300);
    const category =
      form.category === 'Lainnya'
        ? clampStr(customCategory, 60)
        : clampStr(form.category, 60);
    const officerName = clampStr(form.officerName || defaultOfficerName, 120);

    if (form.category === 'Lainnya' && !category) {
      onToast('error', 'Sebutkan nama kategori lainnya terlebih dahulu.');
      return;
    }

    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(form.date) ||
      !Number.isFinite(amountNum) ||
      amountNum <= 0 ||
      !description ||
      !category ||
      !officerName
    ) {
      onToast('error', 'Pastikan tanggal, nominal (> 0), kategori, keterangan, dan petugas terisi valid.');
      return;
    }

    setSaving(true);
    try {
      const id = editing ? editing.id : doc(collection(db, 'finance_transactions')).id;
      const ref = doc(db, 'finance_transactions', id);
      if (editing) {
        await updateDoc(ref, {
          date: form.date,
          type: form.type,
          category,
          amount: amountNum,
          description,
          receiptRef: clampStr(form.receiptRef, 80),
          officerName,
          updatedAt: serverTimestamp(),
        });
        onToast('success', 'Transaksi kas berhasil diperbarui.');
      } else {
        await setDoc(ref, {
          id,
          date: form.date,
          type: form.type,
          category,
          amount: amountNum,
          description,
          receiptRef: clampStr(form.receiptRef, 80),
          officerName,
          ownerId: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        onToast('success', 'Transaksi kas berhasil dicatat.');
      }
      setModalOpen(false);
    } catch (error) {
      onToast('error', 'Gagal menyimpan transaksi keuangan.');
      handleFirestoreError(error, OperationType.WRITE, 'finance_transactions');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteDoc(doc(db, 'finance_transactions', deleteTarget.id));
      onToast('success', 'Transaksi kas dihapus.');
      setDeleteTarget(null);
    } catch (error) {
      onToast('error', 'Gagal menghapus transaksi.');
      handleFirestoreError(
        error,
        OperationType.DELETE,
        `finance_transactions/${deleteTarget.id}`
      );
    } finally {
      setDeleting(false);
    }
  };

  const handleExport = () => {
    exportToCsv(
      'laporan-keuangan-pmr.csv',
      ['Tanggal', 'Jenis', 'Kategori', 'Nominal', 'Keterangan', 'No. Nota', 'Petugas'],
      filtered.map((t) => [
        t.date,
        t.type === 'pemasukan' ? 'Pemasukan' : 'Pengeluaran',
        t.category,
        t.amount,
        t.description,
        t.receiptRef || '',
        t.officerName,
      ])
    );
  };

  const categories =
    form.type === 'pemasukan' ? FINANCE_INCOME_CATEGORIES : FINANCE_EXPENSE_CATEGORIES;

  return (
    <div className="space-y-5">
      {/* KPI summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Pemasukan</p>
          <p className="font-display text-2xl font-semibold text-emerald-700 tabular-nums mt-1.5">
            {formatRupiah(totalIncome)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Pengeluaran</p>
          <p className="font-display text-2xl font-semibold text-[#B91C1C] tabular-nums mt-1.5">
            {formatRupiah(totalExpense)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Saldo Akhir Kas</p>
          <p
            className={`font-display text-2xl font-semibold tabular-nums mt-1.5 ${
              balance < 0 ? 'text-[#B91C1C]' : 'text-slate-900'
            }`}
          >
            {formatRupiah(balance)}
          </p>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari keterangan, nota, petugas..."
              className={`${inputClass} pl-9`}
            />
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                ['semua', 'Semua'],
                ['pemasukan', 'Pemasukan'],
                ['pengeluaran', 'Pengeluaran'],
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
                buildFinancePrint(
                  filtered,
                  `Filter: ${
                    typeFilter === 'semua'
                      ? 'Semua transaksi'
                      : typeFilter === 'pemasukan'
                        ? 'Pemasukan'
                        : 'Pengeluaran'
                  } (${filtered.length} transaksi)`,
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
            onClick={() => openCreate('pemasukan')}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Catat Transaksi
          </button>
        </div>
      </div>

      {/* Table */}
      {loading ? (
        <TableSkeleton rows={5} cols={6} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Belum ada catatan keuangan"
          description="Catat setiap pemasukan iuran, dana sekolah, donasi, serta pengeluaran pembelian obat atau kegiatan."
          actionLabel="Catat Transaksi"
          onAction={() => openCreate('pemasukan')}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs font-medium text-slate-500">
                  <th className="px-5 py-3">Tanggal</th>
                  <th className="px-4 py-3">Jenis</th>
                  <th className="px-4 py-3">Kategori</th>
                  <th className="px-4 py-3">Keterangan & Nota</th>
                  <th className="px-4 py-3">Petugas</th>
                  <th className="px-4 py-3 text-right">Nominal</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-5 py-3 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {formatDateID(tx.date)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-medium ${
                          tx.type === 'pemasukan' ? 'text-emerald-700' : 'text-[#B91C1C]'
                        }`}
                      >
                        {tx.type === 'pemasukan' ? (
                          <ArrowDownLeft className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        )}
                        {tx.type === 'pemasukan' ? 'Masuk' : 'Keluar'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {tx.category}
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-slate-900">{tx.description}</p>
                      {tx.receiptRef && (
                        <p className="text-xs font-mono text-slate-500 mt-0.5">
                          Nota: {tx.receiptRef}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                      {tx.officerName}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                        tx.type === 'pemasukan' ? 'text-emerald-700' : 'text-[#B91C1C]'
                      }`}
                    >
                      {tx.type === 'pemasukan' ? '+' : '-'}
                      {formatRupiah(tx.amount)}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(tx)}
                          title="Ubah transaksi"
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(tx)}
                          title="Hapus transaksi"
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
            Menampilkan {filtered.length} transaksi
          </div>
        </div>
      )}

      {/* Modal */}
      <Modal
        open={modalOpen}
        title={editing ? 'Ubah Transaksi Kas' : 'Catat Transaksi Kas'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div className="inline-flex w-full p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => handleTypeChange('pemasukan')}
              className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                form.type === 'pemasukan'
                  ? 'bg-emerald-700 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Pemasukan
            </button>
            <button
              type="button"
              onClick={() => handleTypeChange('pengeluaran')}
              className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                form.type === 'pengeluaran'
                  ? 'bg-[#B91C1C] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Pengeluaran
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel label="Tanggal" required htmlFor="fin-date" />
              <input
                id="fin-date"
                type="date"
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                required
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel label="Kategori" required htmlFor="fin-cat" />
              <select
                id="fin-cat"
                value={form.category}
                onChange={(e) => {
                  const val = e.target.value;
                  setForm({ ...form, category: val });
                  if (val !== 'Lainnya') setCustomCategory('');
                }}
                className={inputClass}
              >
                {categories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          {form.category === 'Lainnya' && (
            <div>
              <FieldLabel label="Sebutkan Kategori Lainnya" required htmlFor="fin-cat-custom" />
              <input
                id="fin-cat-custom"
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
                placeholder={
                  form.type === 'pemasukan'
                    ? 'Contoh: Bantuan Alumni, Sponsor Kegiatan'
                    : 'Contoh: Sewa Tenda, Transportasi Lomba'
                }
                maxLength={60}
                required
                autoFocus
                className={inputClass}
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel label="Nominal (Rp)" required htmlFor="fin-amount" />
              <input
                id="fin-amount"
                type="number"
                min={1}
                step={1}
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                placeholder="100000"
                required
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <FieldLabel label="No. Nota / Bukti" htmlFor="fin-ref" />
              <input
                id="fin-ref"
                value={form.receiptRef}
                onChange={(e) => setForm({ ...form, receiptRef: e.target.value })}
                placeholder="Opsional"
                maxLength={80}
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <FieldLabel label="Keterangan" required htmlFor="fin-desc" />
            <input
              id="fin-desc"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Contoh: Pembelian kasa steril dan alkohol 70%"
              maxLength={300}
              required
              className={inputClass}
            />
          </div>

          <div>
            <FieldLabel label="Petugas Pencatat" required htmlFor="fin-off" />
            <input
              id="fin-off"
              value={form.officerName}
              onChange={(e) => setForm({ ...form, officerName: e.target.value })}
              maxLength={120}
              required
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
              {saving ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Simpan Transaksi'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Transaksi Kas?"
        message={`Transaksi "${deleteTarget?.description}" (${formatRupiah(deleteTarget?.amount || 0)}) akan dihapus dari buku kas.`}
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
      />

      <PrintPreviewModal payload={printPayload} onClose={() => setPrintPayload(null)} />
    </div>
  );
}
