import React, { useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { Download, Pencil, Plus, Printer, Search, Trash2, Phone } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { Member, MemberContact, MemberStatus, MemberTier } from '../types';
import {
  clampStr,
  exportToCsv,
  MEMBER_STATUSES,
  MEMBER_TIERS,
} from '../types';
import { ConfirmDialog, EmptyState, FieldLabel, inputClass, Modal, TableSkeleton } from './UI';
import { PrintPreviewModal, type PrintDocumentPayload } from './PrintDocument';
import { buildMembersPrint } from '../services/printBuilders';

interface MembersViewProps {
  members: Member[];
  loading: boolean;
  uid: string;
  onToast: (type: 'success' | 'error', text: string) => void;
}

interface MemberFormState {
  nia: string;
  fullName: string;
  className: string;
  tier: MemberTier;
  role: string;
  generation: string;
  status: MemberStatus;
  notes: string;
  phone: string;
  address: string;
  emergencyContact: string;
}

const emptyForm = (): MemberFormState => ({
  nia: '',
  fullName: '',
  className: '',
  tier: 'Wira',
  role: 'Anggota',
  generation: String(new Date().getFullYear()),
  status: 'Aktif',
  notes: '',
  phone: '',
  address: '',
  emergencyContact: '',
});

export function MembersView({ members, loading, uid, onToast }: MembersViewProps) {
  const [search, setSearch] = useState('');
  const [tierFilter, setTierFilter] = useState<'Semua' | MemberTier>('Semua');
  const [statusFilter, setStatusFilter] = useState<'Semua' | MemberStatus>('Semua');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [form, setForm] = useState<MemberFormState>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [loadingContact, setLoadingContact] = useState(false);
  const [hasContactDoc, setHasContactDoc] = useState(false);

  const [contactDetail, setContactDetail] = useState<{
    member: Member;
    contact: MemberContact | null;
  } | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Member | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [printPayload, setPrintPayload] = useState<PrintDocumentPayload | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      if (tierFilter !== 'Semua' && m.tier !== tierFilter) return false;
      if (statusFilter !== 'Semua' && m.status !== statusFilter) return false;
      if (!q) return true;
      return (
        m.fullName.toLowerCase().includes(q) ||
        m.nia.toLowerCase().includes(q) ||
        m.className.toLowerCase().includes(q) ||
        m.role.toLowerCase().includes(q)
      );
    });
  }, [members, search, tierFilter, statusFilter]);

  const openCreate = () => {
    setEditing(null);
    setHasContactDoc(false);
    setForm(emptyForm());
    setModalOpen(true);
  };

  const openEdit = async (member: Member) => {
    setEditing(member);
    setForm({
      nia: member.nia,
      fullName: member.fullName,
      className: member.className,
      tier: member.tier,
      role: member.role,
      generation: member.generation,
      status: member.status,
      notes: member.notes || '',
      phone: '',
      address: '',
      emergencyContact: '',
    });
    setModalOpen(true);
    setLoadingContact(true);
    try {
      const snap = await getDoc(doc(db, 'member_contacts', member.id));
      if (snap.exists()) {
        const c = snap.data() as MemberContact;
        setHasContactDoc(true);
        setForm((prev) => ({
          ...prev,
          phone: c.phone || '',
          address: c.address || '',
          emergencyContact: c.emergencyContact || '',
        }));
      } else {
        setHasContactDoc(false);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `member_contacts/${member.id}`);
    } finally {
      setLoadingContact(false);
    }
  };

  const openContact = async (member: Member) => {
    setContactDetail({ member, contact: null });
    try {
      const snap = await getDoc(doc(db, 'member_contacts', member.id));
      setContactDetail({
        member,
        contact: snap.exists() ? (snap.data() as MemberContact) : null,
      });
    } catch (error) {
      onToast('error', 'Gagal memuat kontak anggota.');
      handleFirestoreError(error, OperationType.GET, `member_contacts/${member.id}`);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const nia = clampStr(form.nia, 40);
    const fullName = clampStr(form.fullName, 120);
    const className = clampStr(form.className, 40);
    const role = clampStr(form.role, 80);
    const generation = clampStr(form.generation, 20);

    if (!nia || !fullName || !className || !role || !generation) {
      onToast('error', 'Lengkapi seluruh kolom wajib anggota.');
      return;
    }

    setSaving(true);
    try {
      const id = editing ? editing.id : doc(collection(db, 'members')).id;
      const batch = writeBatch(db);
      const memberRef = doc(db, 'members', id);
      const contactRef = doc(db, 'member_contacts', id);

      if (editing) {
        batch.update(memberRef, {
          nia,
          fullName,
          className,
          tier: form.tier,
          role,
          generation,
          status: form.status,
          notes: clampStr(form.notes, 500),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(memberRef, {
          id,
          nia,
          fullName,
          className,
          tier: form.tier,
          role,
          generation,
          status: form.status,
          notes: clampStr(form.notes, 500),
          ownerId: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const contactPayload = {
        phone: clampStr(form.phone, 30),
        address: clampStr(form.address, 300),
        emergencyContact: clampStr(form.emergencyContact, 120),
        updatedAt: serverTimestamp(),
      };

      if (editing && hasContactDoc) {
        batch.update(contactRef, contactPayload);
      } else {
        batch.set(contactRef, {
          memberId: id,
          ...contactPayload,
          ownerId: uid,
        });
      }

      await batch.commit();
      onToast('success', editing ? 'Data anggota diperbarui.' : 'Anggota baru berhasil ditambahkan.');
      setModalOpen(false);
    } catch (error) {
      onToast('error', 'Gagal menyimpan data anggota.');
      handleFirestoreError(error, OperationType.WRITE, 'members');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteDoc(doc(db, 'member_contacts', deleteTarget.id));
      await deleteDoc(doc(db, 'members', deleteTarget.id));
      onToast('success', `${deleteTarget.fullName} dihapus dari data anggota.`);
      setDeleteTarget(null);
    } catch (error) {
      onToast('error', 'Gagal menghapus data anggota.');
      handleFirestoreError(error, OperationType.DELETE, `members/${deleteTarget.id}`);
    } finally {
      setDeleting(false);
    }
  };

  const handleExport = () => {
    exportToCsv(
      'data-anggota-pmr.csv',
      ['NIA', 'Nama Lengkap', 'Kelas', 'Tingkatan', 'Jabatan', 'Angkatan', 'Status', 'Catatan'],
      filtered.map((m) => [
        m.nia,
        m.fullName,
        m.className,
        m.tier,
        m.role,
        m.generation,
        m.status,
        m.notes || '',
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
              placeholder="Cari nama, NIA, kelas..."
              className={`${inputClass} pl-9`}
            />
          </div>

          <select
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value as 'Semua' | MemberTier)}
            className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#B91C1C]"
            aria-label="Filter tingkatan"
          >
            <option value="Semua">Semua Tingkatan</option>
            {MEMBER_TIERS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'Semua' | MemberStatus)}
            className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#B91C1C]"
            aria-label="Filter status"
          >
            <option value="Semua">Semua Status</option>
            {MEMBER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              setPrintPayload(
                buildMembersPrint(filtered, {
                  filterLabel: `Tingkatan: ${tierFilter} · Status: ${statusFilter} (${filtered.length} anggota)`,
                })
              )
            }
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            Cetak
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Unduh CSV
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Tambah Anggota
          </button>
        </div>
      </div>

      {/* Table */}
      {loading ? (
        <TableSkeleton rows={5} cols={6} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Belum ada data anggota yang sesuai"
          description="Tambahkan data anggota PMR lengkap dengan NIA, kelas, tingkatan, jabatan, serta kontak darurat."
          actionLabel="Tambah Anggota"
          onAction={openCreate}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs font-medium text-slate-500">
                  <th className="px-5 py-3">NIA</th>
                  <th className="px-4 py-3">Nama Lengkap</th>
                  <th className="px-4 py-3">Kelas</th>
                  <th className="px-4 py-3">Tingkatan</th>
                  <th className="px-4 py-3">Jabatan</th>
                  <th className="px-4 py-3">Angkatan</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-5 py-3 font-mono text-xs text-slate-700 whitespace-nowrap tabular-nums">
                      {m.nia}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {m.fullName}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      {m.className}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      {m.tier}
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {m.role}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {m.generation}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`text-xs font-medium ${
                          m.status === 'Aktif'
                            ? 'text-emerald-700'
                            : m.status === 'Alumni'
                              ? 'text-slate-500'
                              : 'text-amber-700'
                        }`}
                      >
                        {m.status}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void openContact(m)}
                          title="Lihat kontak & darurat"
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                        >
                          <Phone className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void openEdit(m)}
                          title="Ubah anggota"
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(m)}
                          title="Hapus anggota"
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
            Menampilkan {filtered.length} dari {members.length} anggota
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        title={editing ? 'Ubah Data Anggota' : 'Tambah Anggota Baru'}
        subtitle="Informasi kontak pribadi disimpan terpisah dan hanya dapat diakses oleh pengurus."
        onClose={() => setModalOpen(false)}
        maxWidth="max-w-xl"
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel label="NIA (Nomor Induk Anggota)" required htmlFor="mbr-nia" />
              <input
                id="mbr-nia"
                value={form.nia}
                onChange={(e) => setForm({ ...form, nia: e.target.value })}
                placeholder="PMR-BPM-2601"
                maxLength={40}
                required
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel label="Nama Lengkap" required htmlFor="mbr-name" />
              <input
                id="mbr-name"
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                placeholder="Nama lengkap anggota"
                maxLength={120}
                required
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <FieldLabel label="Kelas" required htmlFor="mbr-class" />
              <input
                id="mbr-class"
                value={form.className}
                onChange={(e) => setForm({ ...form, className: e.target.value })}
                placeholder="XI IPA 1"
                maxLength={40}
                required
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel label="Tingkatan" required htmlFor="mbr-tier" />
              <select
                id="mbr-tier"
                value={form.tier}
                onChange={(e) => setForm({ ...form, tier: e.target.value as MemberTier })}
                className={inputClass}
              >
                {MEMBER_TIERS.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel label="Angkatan" required htmlFor="mbr-gen" />
              <input
                id="mbr-gen"
                value={form.generation}
                onChange={(e) => setForm({ ...form, generation: e.target.value })}
                placeholder="2026"
                maxLength={20}
                required
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel label="Jabatan / Divisi" required htmlFor="mbr-role" />
              <input
                id="mbr-role"
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
                placeholder="Ketua, Sekretaris, Koordinator UKS, Anggota"
                maxLength={80}
                required
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel label="Status Keanggotaan" required htmlFor="mbr-status" />
              <select
                id="mbr-status"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as MemberStatus })}
                className={inputClass}
              >
                {MEMBER_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100">
            <p className="text-xs font-semibold text-slate-800 mb-3">
              Kontak Pribadi & Darurat {loadingContact ? '(memuat...)' : ''}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <FieldLabel label="Nomor HP / WhatsApp" htmlFor="mbr-phone" />
                <input
                  id="mbr-phone"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="0812xxxxxxxx"
                  maxLength={30}
                  className={inputClass}
                />
              </div>
              <div>
                <FieldLabel label="Kontak Darurat (Orang Tua / Wali)" htmlFor="mbr-emerg" />
                <input
                  id="mbr-emerg"
                  value={form.emergencyContact}
                  onChange={(e) => setForm({ ...form, emergencyContact: e.target.value })}
                  placeholder="Nama & nomor wali"
                  maxLength={120}
                  className={inputClass}
                />
              </div>
            </div>
            <div className="mt-4">
              <FieldLabel label="Alamat" htmlFor="mbr-addr" />
              <input
                id="mbr-addr"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="Alamat tempat tinggal"
                maxLength={300}
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <FieldLabel label="Catatan" htmlFor="mbr-notes" />
            <textarea
              id="mbr-notes"
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              maxLength={500}
              placeholder="Catatan keahlian, pelatihan, atau keterangan lain"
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
              {saving ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Simpan Anggota'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Protected Contact Detail Modal */}
      <Modal
        open={Boolean(contactDetail)}
        title={contactDetail?.member.fullName || 'Kontak Anggota'}
        subtitle={
          contactDetail
            ? `${contactDetail.member.nia} · ${contactDetail.member.className} · ${contactDetail.member.role}`
            : ''
        }
        onClose={() => setContactDetail(null)}
        maxWidth="max-w-md"
      >
        {contactDetail && (
          <dl className="divide-y divide-slate-100 text-sm">
            <div className="py-2.5">
              <dt className="text-xs text-slate-500">Nomor HP / WhatsApp</dt>
              <dd className="text-slate-900 font-mono mt-0.5">
                {contactDetail.contact?.phone || '-'}
              </dd>
            </div>
            <div className="py-2.5">
              <dt className="text-xs text-slate-500">Kontak Darurat</dt>
              <dd className="text-slate-900 mt-0.5">
                {contactDetail.contact?.emergencyContact || '-'}
              </dd>
            </div>
            <div className="py-2.5">
              <dt className="text-xs text-slate-500">Alamat</dt>
              <dd className="text-slate-900 mt-0.5">
                {contactDetail.contact?.address || '-'}
              </dd>
            </div>
            <div className="py-2.5">
              <dt className="text-xs text-slate-500">Catatan</dt>
              <dd className="text-slate-700 mt-0.5">
                {contactDetail.member.notes || '-'}
              </dd>
            </div>
          </dl>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Data Anggota?"
        message={`Anggota "${deleteTarget?.fullName}" beserta data kontaknya akan dihapus permanen.`}
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
      />

      <PrintPreviewModal payload={printPayload} onClose={() => setPrintPayload(null)} />
    </div>
  );
}
