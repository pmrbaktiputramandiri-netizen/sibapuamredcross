import React, { useMemo, useState } from 'react';
import { collection, getDocs, limit, query } from 'firebase/firestore';
import { Printer } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AttendanceRecord,
  AttendanceSession,
  FinanceTransaction,
  InventoryItem,
  Letter,
  Material,
  Medicine,
  MedicineLog,
  Member,
} from '../types';
import { formatDateID, formatRupiah, todayISO } from '../types';
import { FieldLabel, inputClass } from './UI';
import { PrintPreviewModal, type PrintDocumentPayload } from './PrintDocument';
import { useSettings } from '../context/SettingsContext';
import {
  buildAttendanceReportPrint,
  buildCombinedReportPrint,
  buildFinancePrint,
  buildInventoryPrint,
  buildLettersPrint,
  buildMaterialsListPrint,
  buildMedicineLogsPrint,
  buildMembersPrint,
} from '../services/printBuilders';

interface ReportsViewProps {
  members: Member[];
  sessions: AttendanceSession[];
  transactions: FinanceTransaction[];
  letters: Letter[];
  inventory: InventoryItem[];
  medicines: Medicine[];
  medicineLogs: MedicineLog[];
  materials: Material[];
  defaultOfficerName: string;
  onToast: (type: 'success' | 'error', text: string) => void;
}

type ReportType =
  | 'combined'
  | 'attendance'
  | 'finance'
  | 'letters'
  | 'inventory'
  | 'medicines'
  | 'members'
  | 'materials';

const REPORT_CARDS: { id: ReportType; title: string; description: string; usesDateRange: boolean }[] = [
  {
    id: 'combined',
    title: 'Laporan Terpadu Unit PMR',
    description: 'Gabungan ringkasan anggota, absensi, keuangan, persuratan, inventaris, dan mutasi stok obat.',
    usesDateRange: true,
  },
  {
    id: 'attendance',
    title: 'Laporan Absensi',
    description: 'Rekap jumlah hadir, izin, sakit, alpha per sesi kegiatan (opsi sertakan rincian anggota).',
    usesDateRange: true,
  },
  {
    id: 'finance',
    title: 'Laporan Keuangan',
    description: 'Buku kas pemasukan & pengeluaran, saldo akhir, dan rekap per kategori.',
    usesDateRange: true,
  },
  {
    id: 'letters',
    title: 'Laporan Persuratan',
    description: 'Buku agenda surat masuk dan surat keluar lengkap dengan nomor, sifat, dan status.',
    usesDateRange: true,
  },
  {
    id: 'inventory',
    title: 'Laporan Inventaris Barang',
    description: 'Daftar sarana & alat medis dengan rekap kondisi Baik, Rusak Ringan, dan Rusak Berat.',
    usesDateRange: false,
  },
  {
    id: 'medicines',
    title: 'Laporan Stok & Mutasi Obat',
    description: 'Posisi stok obat terkini beserta seluruh riwayat masuk & keluar tercatat petugasnya.',
    usesDateRange: true,
  },
  {
    id: 'members',
    title: 'Laporan Data Anggota',
    description: 'Daftar keanggotaan lengkap beserta rekap tingkatan Mula/Madya/Wira dan status aktif.',
    usesDateRange: false,
  },
  {
    id: 'materials',
    title: 'Katalog Materi Pelatihan',
    description: 'Daftar seluruh modul pembelajaran PMR beserta penyusun dan status publikasi.',
    usesDateRange: false,
  },
];

function startOfMonthISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}

function startOfYearISO(): string {
  return `${new Date().getFullYear()}-01-01`;
}

export function ReportsView({
  members,
  sessions,
  transactions,
  letters,
  inventory,
  medicines,
  medicineLogs,
  materials,
  defaultOfficerName,
  onToast,
}: ReportsViewProps) {
  const { settings } = useSettings();
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [includeAttDetails, setIncludeAttDetails] = useState(false);
  const [pembinaName, setPembinaName] = useState('');
  const [officerName, setOfficerName] = useState('');
  const [city, setCity] = useState('');
  const [generatingId, setGeneratingId] = useState<ReportType | null>(null);
  const [previewPayload, setPreviewPayload] = useState<PrintDocumentPayload | null>(null);

  const inRange = (isoDate: string) => {
    if (dateFrom && isoDate < dateFrom) return false;
    if (dateTo && isoDate > dateTo) return false;
    return true;
  };

  const filteredSessions = useMemo(() => sessions.filter((s) => inRange(s.date)), [sessions, dateFrom, dateTo]);
  const filteredTransactions = useMemo(
    () => transactions.filter((t) => inRange(t.date)),
    [transactions, dateFrom, dateTo]
  );
  const filteredLetters = useMemo(() => letters.filter((l) => inRange(l.date)), [letters, dateFrom, dateTo]);
  const filteredMedLogs = useMemo(
    () => medicineLogs.filter((l) => inRange(l.date)),
    [medicineLogs, dateFrom, dateTo]
  );

  const periodLabel = useMemo(() => {
    if (!dateFrom && !dateTo) return 'Periode: Semua data tercatat';
    if (dateFrom && dateTo) return `Periode: ${formatDateID(dateFrom)} s/d ${formatDateID(dateTo)}`;
    if (dateFrom) return `Periode: Mulai ${formatDateID(dateFrom)}`;
    return `Periode: Sampai ${formatDateID(dateTo)}`;
  }, [dateFrom, dateTo]);

  const txIncome = filteredTransactions
    .filter((t) => t.type === 'pemasukan')
    .reduce((s, t) => s + t.amount, 0);
  const txExpense = filteredTransactions
    .filter((t) => t.type === 'pengeluaran')
    .reduce((s, t) => s + t.amount, 0);

  const sigBase = {
    city: city.trim() || settings.city.trim(),
    dateISO: todayISO(),
    pembinaName: pembinaName.trim() || settings.pembinaName.trim(),
    pembinaNip:
      !pembinaName.trim() || pembinaName.trim() === settings.pembinaName.trim()
        ? settings.pembinaNip.trim()
        : undefined,
    officerName: officerName.trim(),
  };

  const resolveOfficerFor = (role: ReportType): string => {
    if (officerName.trim()) return officerName.trim();
    switch (role) {
      case 'combined':
        return settings.headName || defaultOfficerName;
      case 'attendance':
      case 'letters':
      case 'members':
        return settings.secretaryName || defaultOfficerName;
      case 'finance':
        return settings.treasurerName || defaultOfficerName;
      case 'inventory':
      case 'medicines':
        return settings.uksCoordinatorName || defaultOfficerName;
      case 'materials':
        return settings.trainingCoordinatorName || defaultOfficerName;
    }
  };

  const getCountHint = (id: ReportType): string => {
    switch (id) {
      case 'combined':
        return `${filteredSessions.length} sesi · ${filteredTransactions.length} kas · ${filteredMedLogs.length} obat`;
      case 'attendance':
        return `${filteredSessions.length} sesi kegiatan`;
      case 'finance':
        return `${filteredTransactions.length} transaksi · Saldo ${formatRupiah(txIncome - txExpense)}`;
      case 'letters':
        return `${filteredLetters.length} surat`;
      case 'inventory':
        return `${inventory.length} jenis barang`;
      case 'medicines':
        return `${medicines.length} obat · ${filteredMedLogs.length} mutasi`;
      case 'members':
        return `${members.length} anggota`;
      case 'materials':
        return `${materials.length} modul`;
    }
  };

  const openReport = async (id: ReportType) => {
    setGeneratingId(id);
    try {
      const sig = { ...sigBase, officerName: resolveOfficerFor(id) };
      if (id === 'combined') {
        setPreviewPayload(
          buildCombinedReportPrint(
            {
              members,
              sessions: filteredSessions,
              transactions: filteredTransactions,
              letters: filteredLetters,
              inventory,
              medicines,
              medicineLogs: filteredMedLogs,
            },
            periodLabel,
            sig
          )
        );
      } else if (id === 'attendance') {
        const recordsBySession: Record<string, AttendanceRecord[]> = {};
        if (includeAttDetails && filteredSessions.length > 0) {
          const targets = filteredSessions.slice(0, 12);
          await Promise.all(
            targets.map(async (ses) => {
              const snap = await getDocs(
                query(collection(db, 'attendance_sessions', ses.id, 'records'), limit(200))
              );
              recordsBySession[ses.id] = snap.docs
                .map((d) => d.data() as AttendanceRecord)
                .sort((a, b) => a.memberName.localeCompare(b.memberName));
            })
          );
        }
        setPreviewPayload(
          buildAttendanceReportPrint(
            filteredSessions,
            recordsBySession,
            periodLabel,
            includeAttDetails,
            sig
          )
        );
      } else if (id === 'finance') {
        setPreviewPayload(buildFinancePrint(filteredTransactions, periodLabel, sig));
      } else if (id === 'letters') {
        setPreviewPayload(buildLettersPrint(filteredLetters, periodLabel, sig));
      } else if (id === 'inventory') {
        setPreviewPayload(
          buildInventoryPrint(inventory, `Total ${inventory.length} jenis barang`, sig)
        );
      } else if (id === 'medicines') {
        setPreviewPayload(
          buildMedicineLogsPrint(filteredMedLogs, medicines, periodLabel, sig)
        );
      } else if (id === 'members') {
        setPreviewPayload(
          buildMembersPrint(members, {
            ...sig,
            filterLabel: `Seluruh data (${members.length} anggota)`,
          })
        );
      } else if (id === 'materials') {
        setPreviewPayload(
          buildMaterialsListPrint(materials, `Total ${materials.length} modul materi`, sig)
        );
      }
    } catch (error) {
      onToast('error', 'Gagal menyiapkan data laporan untuk dicetak.');
      handleFirestoreError(error, OperationType.LIST, 'reports');
    } finally {
      setGeneratingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Filter & Signatory settings */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Pengaturan Periode & Penandatangan Laporan
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Rentang tanggal diterapkan pada laporan terpadu, absensi, keuangan, persuratan, dan mutasi stok obat.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setDateFrom('');
                setDateTo('');
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                !dateFrom && !dateTo
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              Semua Data
            </button>
            <button
              type="button"
              onClick={() => {
                setDateFrom(startOfMonthISO());
                setDateTo(todayISO());
              }}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Bulan Ini
            </button>
            <button
              type="button"
              onClick={() => {
                setDateFrom(startOfYearISO());
                setDateTo(todayISO());
              }}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Tahun Ini
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 pt-4 border-t border-slate-100">
          <div>
            <FieldLabel label="Dari Tanggal" htmlFor="rpt-from" />
            <input
              id="rpt-from"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <FieldLabel label="Sampai Tanggal" htmlFor="rpt-to" />
            <input
              id="rpt-to"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <FieldLabel label="Kota Cetak (opsional)" htmlFor="rpt-city" />
            <input
              id="rpt-city"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder={settings.city || 'Contoh: Bandung'}
              className={inputClass}
            />
          </div>
          <div>
            <FieldLabel label="Nama Pembina PMR" htmlFor="rpt-pembina" />
            <input
              id="rpt-pembina"
              value={pembinaName}
              onChange={(e) => setPembinaName(e.target.value)}
              placeholder={settings.pembinaName || 'Otomatis dari Pengaturan'}
              className={inputClass}
            />
          </div>
          <div>
            <FieldLabel label="Penanggung Jawab" htmlFor="rpt-officer" />
            <input
              id="rpt-officer"
              value={officerName}
              onChange={(e) => setOfficerName(e.target.value)}
              placeholder="Sesuai pengurus di Pengaturan"
              className={inputClass}
            />
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={includeAttDetails}
            onChange={(e) => setIncludeAttDetails(e.target.checked)}
            className="rounded border-slate-300 text-[#B91C1C] focus:ring-[#B91C1C]"
          />
          Sertakan rincian nama anggota di setiap sesi saat mencetak Laporan Absensi (maks. 12 sesi terbaru)
        </label>
      </section>

      {/* Report catalog */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {REPORT_CARDS.map((card) => (
          <article
            key={card.id}
            className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between hover:border-slate-300 transition-colors"
          >
            <div>
              <p className="text-[11px] font-medium text-slate-500 mb-1.5 tabular-nums">
                {getCountHint(card.id)}
              </p>
              <h3 className="font-display text-sm font-semibold text-slate-900 leading-snug">
                {card.title}
              </h3>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                {card.description}
              </p>
            </div>

            <div className="mt-5 pt-3 border-t border-slate-100">
              <button
                type="button"
                disabled={generatingId !== null}
                onClick={() => void openReport(card.id)}
                className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                {generatingId === card.id ? 'Menyiapkan...' : 'Pratinjau & Cetak'}
              </button>
            </div>
          </article>
        ))}
      </div>

      <PrintPreviewModal payload={previewPayload} onClose={() => setPreviewPayload(null)} />
    </div>
  );
}
