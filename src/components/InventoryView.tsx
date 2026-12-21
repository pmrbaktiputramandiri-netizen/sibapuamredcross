import React, { useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { Download, Pencil, Plus, Printer, Search, Trash2 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { InventoryCategory, InventoryCondition, InventoryItem } from '../types';
import {
  clampStr,
  exportToCsv,
  formatDateID,
  INVENTORY_CATEGORIES,
  INVENTORY_CONDITIONS,
  todayISO,
} from '../types';
import { ConfirmDialog, EmptyState, FieldLabel, inputClass, Modal, TableSkeleton } from './UI';
import { PrintPreviewModal, type PrintDocumentPayload } from './PrintDocument';
import { buildInventoryPrint } from '../services/printBuilders';

interface InventoryViewProps {
  items: InventoryItem[];
  loading: boolean;
  uid: string;
  defaultOfficerName: string;
  onToast: (type: 'success' | 'error', text: string) => void;
}

export function InventoryView({
  items,
  loading,
  uid,
  defaultOfficerName,
  onToast,
}: InventoryViewProps) {
  const [search, setSearch] = useState('');
  const [condFilter, setCondFilter] = useState<'Semua' | InventoryCondition>('Semua');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<InventoryItem | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    code: '',
    name: '',
    category: 'Alat Medis' as InventoryCategory,
    quantity: '1',
    unit: 'Unit',
    condition: 'Baik' as InventoryCondition,
    location: 'Ruang UKS',
    acquiredDate: todayISO(),
    officerName: defaultOfficerName,
    notes: '',
  });
  const [customCategory, setCustomCategory] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<InventoryItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [printPayload, setPrintPayload] = useState<PrintDocumentPayload | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (condFilter !== 'Semua' && item.condition !== condFilter) return false;
      if (!q) return true;
      return (
        item.code.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.location.toLowerCase().includes(q)
      );
    });
  }, [items, search, condFilter]);

  const openCreate = () => {
    setEditing(null);
    setCustomCategory('');
    setForm({
      code: '',
      name: '',
      category: 'Alat Medis',
      quantity: '1',
      unit: 'Unit',
      condition: 'Baik',
      location: 'Ruang UKS',
      acquiredDate: todayISO(),
      officerName: defaultOfficerName,
      notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (item: InventoryItem) => {
    const isPreset = INVENTORY_CATEGORIES.includes(item.category) && item.category !== 'Lainnya';
    setEditing(item);
    setCustomCategory(isPreset || item.category === 'Lainnya' ? '' : item.category);
    setForm({
      code: item.code,
      name: item.name,
      category: isPreset ? item.category : 'Lainnya',
      quantity: String(item.quantity),
      unit: item.unit,
      condition: item.condition,
      location: item.location,
      acquiredDate: item.acquiredDate || '',
      officerName: item.officerName,
      notes: item.notes || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = clampStr(form.code, 40);
    const name = clampStr(form.name, 140);
    const category =
      form.category === 'Lainnya'
        ? clampStr(customCategory, 60)
        : clampStr(form.category, 60);
    const unit = clampStr(form.unit, 30);
    const location = clampStr(form.location, 120);
    const officerName = clampStr(form.officerName || defaultOfficerName, 120);
    const quantity = Math.max(0, Math.round(Number(form.quantity)));

    if (form.category === 'Lainnya' && !category) {
      onToast('error', 'Sebutkan nama kategori lainnya terlebih dahulu.');
      return;
    }

    if (!code || !name || !category || !unit || !location || !officerName || !Number.isFinite(quantity)) {
      onToast('error', 'Lengkapi seluruh kolom wajib inventaris barang.');
      return;
    }

    setSaving(true);
    try {
      const id = editing ? editing.id : doc(collection(db, 'inventory_items')).id;
      const ref = doc(db, 'inventory_items', id);
      const payload = {
        code,
        name,
        category,
        quantity,
        unit,
        condition: form.condition,
        location,
        acquiredDate: form.acquiredDate && /^\d{4}-\d{2}-\d{2}$/.test(form.acquiredDate) ? form.acquiredDate : '',
        notes: clampStr(form.notes, 400),
        officerName,
        updatedAt: serverTimestamp(),
      };
      if (editing) {
        await updateDoc(ref, payload);
        onToast('success', 'Data inventaris diperbarui.');
      } else {
        await setDoc(ref, {
          id,
          ...payload,
          ownerId: uid,
          createdAt: serverTimestamp(),
        });
        onToast('success', 'Barang inventaris berhasil ditambahkan.');
      }
      setModalOpen(false);
    } catch (error) {
      onToast('error', 'Gagal menyimpan inventaris.');
      handleFirestoreError(error, OperationType.WRITE, 'inventory_items');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteDoc(doc(db, 'inventory_items', deleteTarget.id));
      onToast('success', 'Barang dihapus dari inventaris.');
      setDeleteTarget(null);
    } catch (error) {
      onToast('error', 'Gagal menghapus barang.');
      handleFirestoreError(error, OperationType.DELETE, `inventory_items/${deleteTarget.id}`);
    } finally {
      setDeleting(false);
    }
  };

  const handleExport = () => {
    exportToCsv(
      'inventaris-barang-pmr.csv',
      ['Kode', 'Nama Barang', 'Kategori', 'Jumlah', 'Satuan', 'Kondisi', 'Lokasi', 'Tgl Perolehan', 'Petugas'],
      filtered.map((i) => [
        i.code,
        i.name,
        i.category,
        i.quantity,
        i.unit,
        i.condition,
        i.location,
        i.acquiredDate || '',
        i.officerName,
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
              placeholder="Cari kode, nama barang, lokasi..."
              className={`${inputClass} pl-9`}
            />
          </div>

          <select
            value={condFilter}
            onChange={(e) => setCondFilter(e.target.value as 'Semua' | InventoryCondition)}
            className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#B91C1C]"
            aria-label="Filter kondisi barang"
          >
            <option value="Semua">Semua Kondisi</option>
            {INVENTORY_CONDITIONS.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              setPrintPayload(
                buildInventoryPrint(
                  filtered,
                  `Kondisi: ${condFilter} (${filtered.length} jenis barang)`,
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
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Tambah Barang
          </button>
        </div>
      </div>

      {/* Table */}
      {loading ? (
        <TableSkeleton rows={5} cols={6} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Belum ada inventaris barang"
          description="Catat tandu, tensimeter, mitela latihan, dan perlengkapan UKS lengkap dengan kondisi dan lokasi penyimpanan."
          actionLabel="Tambah Barang"
          onAction={openCreate}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs font-medium text-slate-500">
                  <th className="px-5 py-3">Kode</th>
                  <th className="px-4 py-3">Nama Barang</th>
                  <th className="px-4 py-3">Kategori</th>
                  <th className="px-4 py-3 text-right">Jumlah</th>
                  <th className="px-4 py-3">Kondisi</th>
                  <th className="px-4 py-3">Lokasi</th>
                  <th className="px-4 py-3">Penanggung Jawab</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-5 py-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                      {item.code}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{item.name}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {item.acquiredDate ? `Perolehan ${formatDateID(item.acquiredDate)}` : ''}
                        {item.acquiredDate && item.notes ? ' · ' : ''}
                        {item.notes || ''}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      {item.category}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-900 tabular-nums whitespace-nowrap">
                      {item.quantity} {item.unit}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`text-xs font-medium ${
                          item.condition === 'Baik'
                            ? 'text-emerald-700'
                            : item.condition === 'Rusak Ringan'
                              ? 'text-amber-700'
                              : 'text-[#B91C1C]'
                        }`}
                      >
                        {item.condition}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">{item.location}</td>
                    <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                      {item.officerName}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(item)}
                          title="Ubah barang"
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          title="Hapus barang"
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
            Menampilkan {filtered.length} jenis barang
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? 'Ubah Barang Inventaris' : 'Tambah Barang Inventaris'}
        onClose={() => setModalOpen(false)}
        maxWidth="max-w-xl"
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel label="Kode Barang" required htmlFor="inv-code" />
              <input
                id="inv-code"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                placeholder="INV-TND-01"
                maxLength={40}
                required
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel label="Nama Barang" required htmlFor="inv-name" />
              <input
                id="inv-name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Tandu Lipat Aluminium"
                maxLength={140}
                required
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <FieldLabel label="Kategori" required htmlFor="inv-cat" />
              <select
                id="inv-cat"
                value={form.category}
                onChange={(e) => {
                  const val = e.target.value as InventoryCategory;
                  setForm({ ...form, category: val });
                  if (val !== 'Lainnya') setCustomCategory('');
                }}
                className={inputClass}
              >
                {INVENTORY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel label="Jumlah" required htmlFor="inv-qty" />
              <input
                id="inv-qty"
                type="number"
                min={0}
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                required
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <FieldLabel label="Satuan" required htmlFor="inv-unit" />
              <input
                id="inv-unit"
                value={form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value })}
                placeholder="Unit, Buah, Set"
                maxLength={30}
                required
                className={inputClass}
              />
            </div>
          </div>

          {form.category === 'Lainnya' && (
            <div>
              <FieldLabel label="Sebutkan Kategori Lainnya" required htmlFor="inv-cat-custom" />
              <input
                id="inv-cat-custom"
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
                placeholder="Contoh: Tenda & Terpal, Peralatan Dapur"
                maxLength={60}
                required
                autoFocus
                className={inputClass}
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel label="Kondisi" required htmlFor="inv-cond" />
              <select
                id="inv-cond"
                value={form.condition}
                onChange={(e) => setForm({ ...form, condition: e.target.value as InventoryCondition })}
                className={inputClass}
              >
                {INVENTORY_CONDITIONS.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel label="Lokasi Simpan" required htmlFor="inv-loc" />
              <input
                id="inv-loc"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                maxLength={120}
                required
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel label="Tanggal Perolehan" htmlFor="inv-acq" />
              <input
                id="inv-acq"
                type="date"
                value={form.acquiredDate}
                onChange={(e) => setForm({ ...form, acquiredDate: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel label="Petugas Penanggung Jawab" required htmlFor="inv-off" />
              <input
                id="inv-off"
                value={form.officerName}
                onChange={(e) => setForm({ ...form, officerName: e.target.value })}
                maxLength={120}
                required
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <FieldLabel label="Catatan" htmlFor="inv-notes" />
            <textarea
              id="inv-notes"
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              maxLength={400}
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
              {saving ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Simpan Barang'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Barang Inventaris?"
        message={`Barang "${deleteTarget?.name}" (${deleteTarget?.code}) akan dihapus permanen.`}
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
      />

      <PrintPreviewModal payload={printPayload} onClose={() => setPrintPayload(null)} />
    </div>
  );
}
