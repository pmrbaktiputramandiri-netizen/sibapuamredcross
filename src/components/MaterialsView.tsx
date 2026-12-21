import React, { useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { BookOpen, ExternalLink, Pencil, Plus, Printer, Search, Trash2 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { Material, MaterialCategory, MaterialTier } from '../types';
import {
  clampStr,
  isSafeUrl,
  MATERIAL_CATEGORIES,
  TRAINING_GUIDE_SRC,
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
import { buildMaterialsListPrint, buildSingleMaterialPrint } from '../services/printBuilders';

interface MaterialsViewProps {
  materials: Material[];
  loading: boolean;
  uid: string;
  canManage: boolean;
  defaultAuthorName: string;
  onToast: (type: 'success' | 'error', text: string) => void;
}

const MATERIAL_TIERS: MaterialTier[] = ['Semua', 'Mula', 'Madya', 'Wira'];

export function MaterialsView({
  materials,
  loading,
  uid,
  canManage,
  defaultAuthorName,
  onToast,
}: MaterialsViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'Semua' | MaterialCategory>('Semua');
  const [tierFilter, setTierFilter] = useState<MaterialTier>('Semua');

  const [reading, setReading] = useState<Material | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Material | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Material | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [printPayload, setPrintPayload] = useState<PrintDocumentPayload | null>(null);

  const [form, setForm] = useState({
    title: '',
    category: 'Pertolongan Pertama' as MaterialCategory,
    tier: 'Semua' as MaterialTier,
    summary: '',
    content: '',
    referenceUrl: '',
    authorName: defaultAuthorName,
    isPublished: true,
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materials.filter((m) => {
      if (categoryFilter !== 'Semua' && m.category !== categoryFilter) return false;
      if (tierFilter !== 'Semua' && m.tier !== tierFilter && m.tier !== 'Semua') return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.summary.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q)
      );
    });
  }, [materials, search, categoryFilter, tierFilter]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      title: '',
      category: 'Pertolongan Pertama',
      tier: 'Semua',
      summary: '',
      content: '',
      referenceUrl: '',
      authorName: defaultAuthorName,
      isPublished: true,
    });
    setModalOpen(true);
  };

  const openEdit = (mat: Material) => {
    setEditing(mat);
    setForm({
      title: mat.title,
      category: mat.category,
      tier: mat.tier,
      summary: mat.summary,
      content: mat.content,
      referenceUrl: mat.referenceUrl || '',
      authorName: mat.authorName,
      isPublished: mat.isPublished,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = clampStr(form.title, 160);
    const summary = clampStr(form.summary, 400);
    const content = form.content.trim().slice(0, 12000);
    const authorName = clampStr(form.authorName || defaultAuthorName, 120);
    const referenceUrl = clampStr(form.referenceUrl, 500);

    if (!title || !summary || !content || !authorName) {
      onToast('error', 'Lengkapi judul, ringkasan, isi materi, dan penyusun.');
      return;
    }
    if (referenceUrl && !isSafeUrl(referenceUrl)) {
      onToast('error', 'Tautan referensi harus diawali http:// atau https://');
      return;
    }

    setSaving(true);
    try {
      const id = editing ? editing.id : doc(collection(db, 'materials')).id;
      const ref = doc(db, 'materials', id);
      const payload = {
        title,
        category: form.category,
        tier: form.tier,
        summary,
        content,
        referenceUrl,
        authorName,
        isPublished: form.isPublished,
        updatedAt: serverTimestamp(),
      };
      if (editing) {
        await updateDoc(ref, payload);
        onToast('success', 'Materi pelatihan diperbarui.');
      } else {
        await setDoc(ref, {
          id,
          ...payload,
          ownerId: uid,
          createdAt: serverTimestamp(),
        });
        onToast('success', 'Materi pelatihan berhasil ditambahkan.');
      }
      setModalOpen(false);
    } catch (error) {
      onToast('error', 'Gagal menyimpan materi.');
      handleFirestoreError(error, OperationType.WRITE, 'materials');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteDoc(doc(db, 'materials', deleteTarget.id));
      onToast('success', 'Materi dihapus.');
      setDeleteTarget(null);
      if (reading?.id === deleteTarget.id) setReading(null);
    } catch (error) {
      onToast('error', 'Gagal menghapus materi.');
      handleFirestoreError(error, OperationType.DELETE, `materials/${deleteTarget.id}`);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Editorial header banner */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-12 items-stretch">
        <div className="md:col-span-8 p-5 sm:p-6 flex flex-col justify-center">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Pustaka Materi Pelatihan PMR
          </h2>
          <p className="text-sm text-slate-600 mt-1 max-w-xl leading-relaxed">
            Kumpulan modul kepalangmerahan, pertolongan pertama, perawatan keluarga, donor darah, dan kesiapsiagaan bencana yang mudah diakses anggota.
          </p>
        </div>
        <div className="md:col-span-4 relative min-h-[140px] bg-slate-100">
          <ImageWithFallback
            src={TRAINING_GUIDE_SRC}
            alt="Buku catatan dan panduan pertolongan pertama PMR"
            fallbackTitle="Materi Pelatihan PMR"
            className="w-full h-full object-cover"
          />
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
              placeholder="Cari judul atau topik materi..."
              className={`${inputClass} pl-9`}
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'Semua' | MaterialCategory)}
            className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#B91C1C]"
            aria-label="Filter kategori materi"
          >
            <option value="Semua">Semua Kategori</option>
            {MATERIAL_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <select
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value as MaterialTier)}
            className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#B91C1C]"
            aria-label="Filter tingkatan materi"
          >
            {MATERIAL_TIERS.map((t) => (
              <option key={t} value={t}>
                {t === 'Semua' ? 'Semua Tingkatan' : t}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() =>
              setPrintPayload(
                buildMaterialsListPrint(
                  filtered,
                  `Kategori: ${categoryFilter} · Tingkatan: ${tierFilter} (${filtered.length} modul)`,
                  { officerName: defaultAuthorName }
                )
              )
            }
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            Cetak Daftar
          </button>
          {canManage && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Tambah Materi
            </button>
          )}
        </div>
      </div>

      {/* Material cards */}
      {loading ? (
        <TableSkeleton rows={3} cols={3} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Belum ada materi pelatihan"
          description="Tambahkan panduan latihan agar anggota PMR dapat mempelajari materi kapan saja."
          actionLabel={canManage ? 'Tambah Materi' : undefined}
          onAction={canManage ? openCreate : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((mat) => (
            <article
              key={mat.id}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between hover:border-slate-300 transition-colors"
            >
              <div>
                <p className="text-xs text-slate-500 mb-2">
                  {mat.category} · Tingkatan {mat.tier}
                  {!mat.isPublished && (
                    <span className="text-amber-700 font-medium"> · Draf</span>
                  )}
                </p>
                <h3 className="font-display text-base font-semibold text-slate-900 leading-snug">
                  {mat.title}
                </h3>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                  {mat.summary}
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 mt-5 pt-3.5 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setReading(mat)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B91C1C] hover:text-[#991B1B] cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  Baca Materi
                </button>
                <div className="flex items-center gap-1">
                  <span className="text-xs text-slate-500 mr-2 hidden sm:inline">
                    {mat.authorName}
                  </span>
                  {canManage && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEdit(mat)}
                        title="Ubah materi"
                        className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(mat)}
                        title="Hapus materi"
                        className="p-1.5 text-slate-500 hover:text-[#B91C1C] hover:bg-red-50 rounded-md cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Reading modal */}
      <Modal
        open={Boolean(reading)}
        title={reading?.title || ''}
        subtitle={
          reading
            ? `${reading.category} · Tingkatan ${reading.tier} · Penyusun: ${reading.authorName}`
            : ''
        }
        onClose={() => setReading(null)}
        maxWidth="max-w-2xl"
      >
        {reading && (
          <div className="space-y-4">
            <p className="text-sm font-medium text-slate-700 pb-3 border-b border-slate-100">
              {reading.summary}
            </p>
            <div className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
              {reading.content}
            </div>
            <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div>
                {reading.referenceUrl && isSafeUrl(reading.referenceUrl) && (
                  <a
                    href={reading.referenceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B91C1C] hover:underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Buka Dokumen Referensi
                  </a>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  const mat = reading;
                  setReading(null);
                  setPrintPayload(buildSingleMaterialPrint(mat));
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                Cetak Materi Ini
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Create / Edit modal */}
      <Modal
        open={modalOpen}
        title={editing ? 'Ubah Materi Pelatihan' : 'Tambah Materi Baru'}
        onClose={() => setModalOpen(false)}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div>
            <FieldLabel label="Judul Materi" required htmlFor="mat-title" />
            <input
              id="mat-title"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              maxLength={160}
              required
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel label="Kategori" required htmlFor="mat-cat" />
              <select
                id="mat-cat"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value as MaterialCategory })}
                className={inputClass}
              >
                {MATERIAL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel label="Tingkatan" required htmlFor="mat-tier" />
              <select
                id="mat-tier"
                value={form.tier}
                onChange={(e) => setForm({ ...form, tier: e.target.value as MaterialTier })}
                className={inputClass}
              >
                {MATERIAL_TIERS.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <FieldLabel label="Ringkasan Singkat" required htmlFor="mat-sum" />
            <input
              id="mat-sum"
              value={form.summary}
              onChange={(e) => setForm({ ...form, summary: e.target.value })}
              maxLength={400}
              required
              className={inputClass}
            />
          </div>

          <div>
            <FieldLabel label="Isi Materi Lengkap" required htmlFor="mat-body" />
            <textarea
              id="mat-body"
              rows={8}
              value={form.content}
              onChange={(e) => setForm({ ...form, content: e.target.value })}
              maxLength={12000}
              required
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel label="Penyusun / Pemateri" required htmlFor="mat-auth" />
              <input
                id="mat-auth"
                value={form.authorName}
                onChange={(e) => setForm({ ...form, authorName: e.target.value })}
                maxLength={120}
                required
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel label="Tautan Referensi (opsional)" htmlFor="mat-url" />
              <input
                id="mat-url"
                type="url"
                value={form.referenceUrl}
                onChange={(e) => setForm({ ...form, referenceUrl: e.target.value })}
                placeholder="https://..."
                maxLength={500}
                className={inputClass}
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={form.isPublished}
              onChange={(e) => setForm({ ...form, isPublished: e.target.checked })}
              className="rounded border-slate-300 text-[#B91C1C] focus:ring-[#B91C1C]"
            />
            Publikasikan agar dapat dibaca seluruh anggota
          </label>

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
              {saving ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Simpan Materi'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Materi?"
        message={`Materi "${deleteTarget?.title}" akan dihapus permanen.`}
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
      />

      <PrintPreviewModal payload={printPayload} onClose={() => setPrintPayload(null)} />
    </div>
  );
}
