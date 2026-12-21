import React from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  Database,
} from 'lucide-react';
import type {
  AppSection,
  AttendanceSession,
  FinanceTransaction,
  InventoryItem,
  Letter,
  Material,
  Medicine,
  MedicineLog,
  Member,
} from '../types';
import { formatDateID, formatRupiah, isExpiringSoon } from '../types';
import { OnlineUsersStrip } from './OnlineUsersWidget';

interface DashboardViewProps {
  members: Member[];
  sessions: AttendanceSession[];
  transactions: FinanceTransaction[];
  letters: Letter[];
  inventory: InventoryItem[];
  medicines: Medicine[];
  medicineLogs: MedicineLog[];
  materials: Material[];
  isAdmin: boolean;
  currentUid?: string;
  alreadySeeded: boolean;
  seeding: boolean;
  onSeedDemo: () => void;
  onNavigate: (section: AppSection) => void;
}

export function DashboardView({
  members,
  sessions,
  transactions,
  letters,
  inventory,
  medicines,
  medicineLogs,
  materials,
  isAdmin,
  currentUid,
  alreadySeeded,
  seeding,
  onSeedDemo,
  onNavigate,
}: DashboardViewProps) {
  const activeMembers = members.filter((m) => m.status === 'Aktif').length;
  const totalIncome = transactions
    .filter((t) => t.type === 'pemasukan')
    .reduce((sum, t) => sum + t.amount, 0);
  const totalExpense = transactions
    .filter((t) => t.type === 'pengeluaran')
    .reduce((sum, t) => sum + t.amount, 0);
  const balance = totalIncome - totalExpense;

  const lowStockMedicines = medicines.filter((m) => m.stock <= m.minStock);
  const expiringMedicines = medicines.filter((m) => isExpiringSoon(m.expiryDate, 30));
  const damagedInventory = inventory.filter((i) => i.condition !== 'Baik').length;

  const recentLogs = medicineLogs.slice(0, 6);
  const recentSessions = sessions.slice(0, 4);
  const isEmptyAll =
    members.length === 0 &&
    transactions.length === 0 &&
    medicines.length === 0 &&
    letters.length === 0;

  return (
    <div className="space-y-6">
      {/* Optional first-run seed banner for admin only */}
      {isAdmin && isEmptyAll && !alreadySeeded && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Mulai Cepat dengan Contoh Data PMR
            </h2>
            <p className="text-sm text-slate-600 mt-0.5 max-w-2xl">
              Basis data masih kosong. Anda dapat langsung mengisi data sendiri di tiap menu, atau memuat contoh data awal (anggota, absensi, kas, surat, inventaris, obat beserta petugas, dan materi).
            </p>
          </div>
          <button
            type="button"
            onClick={onSeedDemo}
            disabled={seeding}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Database className="w-4 h-4" />
            {seeding ? 'Memuat Data...' : 'Muat Contoh Data Awal'}
          </button>
        </div>
      )}

      {currentUid && <OnlineUsersStrip currentUid={currentUid} />}

      {/* 4-column KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('members')}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-500">Anggota Aktif</p>
          <p className="font-display text-2xl font-semibold text-slate-900 tabular-nums mt-2">
            {activeMembers}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Total terdaftar {members.length} anggota
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('finance')}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-500">Saldo Kas PMR</p>
          <p
            className={`font-display text-2xl font-semibold tabular-nums mt-2 ${
              balance < 0 ? 'text-[#B91C1C]' : 'text-slate-900'
            }`}
          >
            {formatRupiah(balance)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Masuk {formatRupiah(totalIncome)} · Keluar {formatRupiah(totalExpense)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('letters')}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-500">Arsip Persuratan</p>
          <p className="font-display text-2xl font-semibold text-slate-900 tabular-nums mt-2">
            {letters.length}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {letters.filter((l) => l.type === 'masuk').length} masuk ·{' '}
            {letters.filter((l) => l.type === 'keluar').length} keluar
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('medicines')}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-500">Obat Perlu Perhatian</p>
          <p
            className={`font-display text-2xl font-semibold tabular-nums mt-2 ${
              lowStockMedicines.length > 0 ? 'text-[#B91C1C]' : 'text-slate-900'
            }`}
          >
            {lowStockMedicines.length}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Dari {medicines.length} jenis · {expiringMedicines.length} hampir ED
          </p>
        </button>
      </div>

      {/* Main 2-column grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Recent medicine log with officer */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-100">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Mutasi Stok Obat Terbaru
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Catatan obat masuk dan keluar lengkap dengan petugas pencatat
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('medicines')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#B91C1C] hover:text-[#991B1B] whitespace-nowrap cursor-pointer"
            >
              Lihat semua
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {recentLogs.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-slate-500">
              Belum ada mutasi obat masuk atau keluar yang tercatat.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-left text-xs font-medium text-slate-500">
                    <th className="px-5 py-2.5">Tanggal</th>
                    <th className="px-4 py-2.5">Obat</th>
                    <th className="px-4 py-2.5">Jenis</th>
                    <th className="px-4 py-2.5 text-right">Jumlah</th>
                    <th className="px-5 py-2.5">Petugas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-5 py-3 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {formatDateID(log.date)}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {log.medicineName}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-medium ${
                            log.type === 'masuk' ? 'text-emerald-700' : 'text-[#B91C1C]'
                          }`}
                        >
                          {log.type === 'masuk' ? (
                            <ArrowDownLeft className="w-3.5 h-3.5" />
                          ) : (
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          )}
                          {log.type === 'masuk' ? 'Masuk' : 'Keluar'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-800 tabular-nums whitespace-nowrap">
                        {log.type === 'masuk' ? '+' : '-'}
                        {log.quantity} {log.unit}
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-700 whitespace-nowrap">
                        {log.officerName}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Right column: Low stock + Recent sessions + Quick stats */}
        <div className="lg:col-span-5 space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-100">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Peringatan Stok Obat
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('medicines')}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap cursor-pointer"
              >
                Kelola
              </button>
            </div>
            {lowStockMedicines.length === 0 ? (
              <div className="px-5 py-6 text-sm text-slate-500">
                Seluruh stok obat berada di atas batas minimum.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {lowStockMedicines.slice(0, 5).map((m) => (
                  <li key={m.id} className="px-5 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{m.name}</p>
                      <p className="text-xs text-slate-500">
                        {m.location} · Min {m.minStock} {m.unit}
                      </p>
                    </div>
                    <span className="font-mono text-xs font-semibold text-[#B91C1C] tabular-nums whitespace-nowrap">
                      Sisa {m.stock} {m.unit}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-100">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Sesi Absensi Terakhir
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap cursor-pointer"
              >
                Buka absensi
              </button>
            </div>
            {recentSessions.length === 0 ? (
              <div className="px-5 py-6 text-sm text-slate-500">
                Belum ada sesi absensi tercatat.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {recentSessions.map((s) => (
                  <li key={s.id} className="px-5 py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{s.title}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {formatDateID(s.date)} · {s.type} · Petugas: {s.officerName}
                      </p>
                    </div>
                    <span className="text-xs font-mono text-slate-700 tabular-nums whitespace-nowrap shrink-0">
                      {s.totalPresent} hadir
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="font-display text-sm font-semibold text-slate-900 mb-3">
              Ringkasan Unit Lainnya
            </h2>
            <dl className="divide-y divide-slate-100 text-sm">
              <div className="py-2 flex items-center justify-between">
                <dt className="text-slate-600">Inventaris barang</dt>
                <dd className="font-mono text-xs text-slate-900 tabular-nums">
                  {inventory.length} jenis ({damagedInventory} perlu cek)
                </dd>
              </div>
              <div className="py-2 flex items-center justify-between">
                <dt className="text-slate-600">Materi pelatihan</dt>
                <dd className="font-mono text-xs text-slate-900 tabular-nums">
                  {materials.length} modul
                </dd>
              </div>
              <div className="py-2 flex items-center justify-between">
                <dt className="text-slate-600">Total catatan obat</dt>
                <dd className="font-mono text-xs text-slate-900 tabular-nums">
                  {medicineLogs.length} transaksi
                </dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}
