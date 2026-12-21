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
import { formatDateID, formatRupiah, isExpired, isExpiringSoon } from '../types';
import type {
  PrintDocumentPayload,
  PrintSectionBlock,
  PrintSignatory,
  SignatoryRoleKey,
} from '../components/PrintDocument';

export interface SignatoryOptions {
  city?: string;
  dateISO?: string;
  pembinaName?: string;
  pembinaNip?: string;
  officerName?: string;
  officerRole?: string;
}

function makeSignatory(
  defaultRole: string,
  opts?: SignatoryOptions,
  rightRoleKey?: SignatoryRoleKey
): PrintSignatory {
  return {
    leftRole: 'Pembina PMR',
    leftName: opts?.pembinaName || '',
    leftSubtext: opts?.pembinaNip ? `NIP. ${opts.pembinaNip}` : undefined,
    rightRole: opts?.officerRole || defaultRole,
    rightRoleKey,
    rightName: opts?.officerName || '',
    city: opts?.city || '',
    dateISO: opts?.dateISO,
  };
}

export function buildMembersPrint(
  members: Member[],
  opts?: SignatoryOptions & { filterLabel?: string }
): PrintDocumentPayload {
  const activeCount = members.filter((m) => m.status === 'Aktif').length;
  const wiraCount = members.filter((m) => m.tier === 'Wira').length;
  const madyaCount = members.filter((m) => m.tier === 'Madya').length;
  const mulaCount = members.filter((m) => m.tier === 'Mula').length;

  return {
    title: 'DATA ANGGOTA / SISWA PMR',
    subtitle: 'Rekapitulasi Keanggotaan Aktif & Alumni',
    periodLabel: opts?.filterLabel || `Total ${members.length} anggota terdaftar`,
    orientation: 'landscape',
    sections: [
      {
        summary: [
          { label: 'Total Anggota', value: String(members.length) },
          { label: 'Anggota Aktif', value: String(activeCount), tone: 'green' },
          { label: 'Tingkatan', value: `Mula ${mulaCount} · Madya ${madyaCount} · Wira ${wiraCount}` },
          { label: 'Non-Aktif / Alumni', value: String(members.length - activeCount) },
        ],
        columns: [
          { label: 'No', align: 'center', mono: true },
          { label: 'NIA', mono: true },
          { label: 'Nama Lengkap' },
          { label: 'Kelas', align: 'center' },
          { label: 'Tingkatan', align: 'center' },
          { label: 'Jabatan' },
          { label: 'Angkatan', align: 'center', mono: true },
          { label: 'Status', align: 'center' },
          { label: 'Catatan' },
        ],
        rows: members.map((m, i) => [
          i + 1,
          m.nia,
          m.fullName,
          m.className,
          m.tier,
          m.role,
          m.generation,
          m.status,
          m.notes || '-',
        ]),
        emptyMessage: 'Belum ada data anggota yang sesuai.',
      },
    ],
    signatory: makeSignatory('Sekretaris PMR', opts, 'secretary'),
  };
}

export function buildAttendanceSessionPrint(
  session: AttendanceSession,
  rows: {
    nia: string;
    memberName: string;
    className: string;
    status: string;
    note: string;
  }[],
  officerName: string,
  opts?: SignatoryOptions
): PrintDocumentPayload {
  const present = rows.filter((r) => r.status === 'Hadir').length;
  const excused = rows.filter((r) => r.status === 'Izin').length;
  const sick = rows.filter((r) => r.status === 'Sakit').length;
  const absent = rows.filter((r) => r.status === 'Alpha').length;
  const pct = rows.length > 0 ? Math.round((present / rows.length) * 100) : 0;

  return {
    title: 'DAFTAR HADIR KEGIATAN PMR',
    subtitle: session.title,
    periodLabel: `${formatDateID(session.date)} · ${session.type} · Lokasi: ${session.location} · Petugas: ${officerName}`,
    orientation: 'portrait',
    sections: [
      {
        summary: [
          { label: 'Hadir', value: `${present} (${pct}%)`, tone: 'green' },
          { label: 'Izin', value: String(excused) },
          { label: 'Sakit', value: String(sick), tone: 'amber' },
          { label: 'Alpha', value: String(absent), tone: absent > 0 ? 'red' : 'default' },
        ],
        columns: [
          { label: 'No', align: 'center', mono: true },
          { label: 'NIA', mono: true },
          { label: 'Nama Lengkap' },
          { label: 'Kelas', align: 'center' },
          { label: 'Status', align: 'center' },
          { label: 'Keterangan' },
        ],
        rows: rows.map((r, i) => [
          i + 1,
          r.nia,
          r.memberName,
          r.className,
          r.status,
          r.note || '-',
        ]),
        emptyMessage: 'Belum ada catatan kehadiran pada sesi ini.',
      },
    ],
    signatory: makeSignatory(
      'Petugas Pencatat Absensi',
      {
        ...opts,
        officerName: opts?.officerName || officerName,
      },
      'secretary'
    ),
  };
}

export function buildAttendanceReportPrint(
  sessions: AttendanceSession[],
  recordsBySession: Record<string, AttendanceRecord[]>,
  periodLabel: string,
  includeDetails: boolean,
  opts?: SignatoryOptions
): PrintDocumentPayload {
  const sumPresent = sessions.reduce((s, x) => s + x.totalPresent, 0);
  const sumExcused = sessions.reduce((s, x) => s + x.totalExcused, 0);
  const sumSick = sessions.reduce((s, x) => s + x.totalSick, 0);
  const sumAbsent = sessions.reduce((s, x) => s + x.totalAbsent, 0);
  const totalSlots = sumPresent + sumExcused + sumSick + sumAbsent;
  const avgPct = totalSlots > 0 ? Math.round((sumPresent / totalSlots) * 100) : 0;

  const sections: PrintSectionBlock[] = [
    {
      heading: 'Rekapitulasi Sesi Absensi',
      summary: [
        { label: 'Total Sesi', value: String(sessions.length) },
        { label: 'Total Hadir', value: `${sumPresent} (${avgPct}%)`, tone: 'green' },
        { label: 'Izin / Sakit', value: `${sumExcused} / ${sumSick}` },
        { label: 'Alpha', value: String(sumAbsent), tone: sumAbsent > 0 ? 'red' : 'default' },
      ],
      columns: [
        { label: 'No', align: 'center', mono: true },
        { label: 'Tanggal', mono: true },
        { label: 'Nama Kegiatan' },
        { label: 'Jenis' },
        { label: 'Lokasi' },
        { label: 'Petugas' },
        { label: 'H', align: 'center', mono: true },
        { label: 'I', align: 'center', mono: true },
        { label: 'S', align: 'center', mono: true },
        { label: 'A', align: 'center', mono: true },
      ],
      rows: sessions.map((s, i) => [
        i + 1,
        formatDateID(s.date),
        s.title,
        s.type,
        s.location,
        s.officerName,
        s.totalPresent,
        s.totalExcused,
        s.totalSick,
        s.totalAbsent,
      ]),
      emptyMessage: 'Tidak ada sesi absensi pada periode yang dipilih.',
    },
  ];

  if (includeDetails) {
    sessions.forEach((s) => {
      const recs = recordsBySession[s.id] || [];
      if (recs.length === 0) return;
      sections.push({
        heading: `Rincian Hadir: ${s.title} (${formatDateID(s.date)})`,
        columns: [
          { label: 'No', align: 'center', mono: true },
          { label: 'NIA', mono: true },
          { label: 'Nama Anggota' },
          { label: 'Kelas', align: 'center' },
          { label: 'Status', align: 'center' },
          { label: 'Catatan' },
        ],
        rows: recs.map((r, idx) => [
          idx + 1,
          r.nia,
          r.memberName,
          r.className,
          r.status,
          r.note || '-',
        ]),
      });
    });
  }

  return {
    title: 'LAPORAN ABSENSI KEGIATAN PMR',
    subtitle: 'Rekap Kehadiran Latihan Rutin, Piket UKS, & Kegiatan Unit',
    periodLabel,
    orientation: 'landscape',
    sections,
    signatory: makeSignatory('Sekretaris PMR', opts, 'secretary'),
  };
}

export function buildFinancePrint(
  transactions: FinanceTransaction[],
  periodLabel: string,
  opts?: SignatoryOptions
): PrintDocumentPayload {
  const totalIncome = transactions
    .filter((t) => t.type === 'pemasukan')
    .reduce((sum, t) => sum + t.amount, 0);
  const totalExpense = transactions
    .filter((t) => t.type === 'pengeluaran')
    .reduce((sum, t) => sum + t.amount, 0);
  const balance = totalIncome - totalExpense;

  const categoryTotals: Record<string, { type: string; total: number }> = {};
  transactions.forEach((t) => {
    const key = `${t.type}::${t.category}`;
    if (!categoryTotals[key]) categoryTotals[key] = { type: t.type, total: 0 };
    categoryTotals[key].total += t.amount;
  });

  const sections: PrintSectionBlock[] = [
    {
      heading: 'Rincian Transaksi Kas',
      summary: [
        { label: 'Total Pemasukan', value: formatRupiah(totalIncome), tone: 'green' },
        { label: 'Total Pengeluaran', value: formatRupiah(totalExpense), tone: 'red' },
        {
          label: 'Saldo Periode',
          value: formatRupiah(balance),
          tone: balance < 0 ? 'red' : 'default',
        },
        { label: 'Jumlah Transaksi', value: String(transactions.length) },
      ],
      columns: [
        { label: 'No', align: 'center', mono: true },
        { label: 'Tanggal', mono: true },
        { label: 'Jenis', align: 'center' },
        { label: 'Kategori' },
        { label: 'Keterangan & No. Nota' },
        { label: 'Petugas' },
        { label: 'Nominal', align: 'right', mono: true },
      ],
      rows: transactions.map((t, i) => [
        i + 1,
        formatDateID(t.date),
        t.type === 'pemasukan' ? 'Masuk' : 'Keluar',
        t.category,
        t.receiptRef ? `${t.description} (Nota: ${t.receiptRef})` : t.description,
        t.officerName,
        `${t.type === 'pemasukan' ? '+' : '-'}${formatRupiah(t.amount)}`,
      ]),
      emptyMessage: 'Tidak ada transaksi keuangan pada periode yang dipilih.',
    },
  ];

  const catEntries = Object.entries(categoryTotals).sort((a, b) => b[1].total - a[1].total);
  if (catEntries.length > 0) {
    sections.push({
      heading: 'Ringkasan per Kategori',
      columns: [
        { label: 'Kategori' },
        { label: 'Jenis', align: 'center' },
        { label: 'Total Nominal', align: 'right', mono: true },
      ],
      rows: catEntries.map(([key, val]) => [
        key.split('::')[1],
        val.type === 'pemasukan' ? 'Pemasukan' : 'Pengeluaran',
        formatRupiah(val.total),
      ]),
    });
  }

  return {
    title: 'LAPORAN KEUANGAN KAS PMR',
    subtitle: 'Buku Kas Pemasukan dan Pengeluaran Unit',
    periodLabel,
    orientation: 'portrait',
    sections,
    signatory: makeSignatory('Bendahara PMR', opts, 'treasurer'),
  };
}

export function buildLettersPrint(
  letters: Letter[],
  periodLabel: string,
  opts?: SignatoryOptions
): PrintDocumentPayload {
  const incomingCount = letters.filter((l) => l.type === 'masuk').length;
  const outgoingCount = letters.filter((l) => l.type === 'keluar').length;
  const urgentCount = letters.filter((l) => l.urgency !== 'Biasa').length;

  return {
    title: 'LAPORAN AGENDA PERSURATAN PMR',
    subtitle: 'Buku Register Surat Masuk dan Surat Keluar',
    periodLabel,
    orientation: 'landscape',
    sections: [
      {
        summary: [
          { label: 'Total Surat', value: String(letters.length) },
          { label: 'Surat Masuk', value: String(incomingCount) },
          { label: 'Surat Keluar', value: String(outgoingCount), tone: 'red' },
          { label: 'Penting / Segera', value: String(urgentCount), tone: urgentCount > 0 ? 'amber' : 'default' },
        ],
        columns: [
          { label: 'No', align: 'center', mono: true },
          { label: 'Tanggal', mono: true },
          { label: 'Jenis', align: 'center' },
          { label: 'No. Surat', mono: true },
          { label: 'Pengirim / Tujuan' },
          { label: 'Perihal' },
          { label: 'Sifat', align: 'center' },
          { label: 'Status', align: 'center' },
          { label: 'Petugas' },
        ],
        rows: letters.map((l, i) => [
          i + 1,
          formatDateID(l.date),
          l.type === 'masuk' ? 'Masuk' : 'Keluar',
          l.letterNumber,
          l.counterparty,
          l.summary ? `${l.subject} — ${l.summary}` : l.subject,
          l.urgency,
          l.status,
          l.officerName,
        ]),
        emptyMessage: 'Tidak ada arsip surat pada periode yang dipilih.',
      },
    ],
    signatory: makeSignatory('Sekretaris PMR', opts, 'secretary'),
  };
}

export function buildInventoryPrint(
  items: InventoryItem[],
  filterLabel: string,
  opts?: SignatoryOptions
): PrintDocumentPayload {
  const goodCount = items.filter((i) => i.condition === 'Baik').length;
  const minorDmg = items.filter((i) => i.condition === 'Rusak Ringan').length;
  const majorDmg = items.filter((i) => i.condition === 'Rusak Berat').length;
  const totalQty = items.reduce((s, i) => s + i.quantity, 0);

  return {
    title: 'LAPORAN INVENTARIS BARANG PMR',
    subtitle: 'Daftar Sarana, Alat Medis, dan Perlengkapan Unit UKS / PMR',
    periodLabel: filterLabel,
    orientation: 'landscape',
    sections: [
      {
        summary: [
          { label: 'Jenis Barang', value: String(items.length) },
          { label: 'Total Unit', value: String(totalQty) },
          { label: 'Kondisi Baik', value: String(goodCount), tone: 'green' },
          {
            label: 'Rusak Ringan / Berat',
            value: `${minorDmg} / ${majorDmg}`,
            tone: minorDmg + majorDmg > 0 ? 'amber' : 'default',
          },
        ],
        columns: [
          { label: 'No', align: 'center', mono: true },
          { label: 'Kode', mono: true },
          { label: 'Nama Barang' },
          { label: 'Kategori' },
          { label: 'Jumlah', align: 'right', mono: true },
          { label: 'Kondisi', align: 'center' },
          { label: 'Lokasi' },
          { label: 'Tgl Perolehan', mono: true },
          { label: 'Penanggung Jawab' },
        ],
        rows: items.map((item, i) => [
          i + 1,
          item.code,
          item.notes ? `${item.name} (${item.notes})` : item.name,
          item.category,
          `${item.quantity} ${item.unit}`,
          item.condition,
          item.location,
          item.acquiredDate ? formatDateID(item.acquiredDate) : '-',
          item.officerName,
        ]),
        emptyMessage: 'Belum ada data barang inventaris.',
      },
    ],
    signatory: makeSignatory('Koordinator Sarana & UKS', opts, 'uks'),
  };
}

export function buildMedicineStockPrint(
  medicines: Medicine[],
  filterLabel: string,
  opts?: SignatoryOptions
): PrintDocumentPayload {
  const lowCount = medicines.filter((m) => m.stock <= m.minStock).length;
  const expCount = medicines.filter((m) => isExpiringSoon(m.expiryDate, 30)).length;
  const outOfStock = medicines.filter((m) => m.stock === 0).length;

  return {
    title: 'DAFTAR STOK OBAT UKS / PMR',
    subtitle: 'Posisi Persediaan Obat Terkini & Peringatan Kedaluwarsa',
    periodLabel: filterLabel,
    orientation: 'landscape',
    sections: [
      {
        summary: [
          { label: 'Jenis Obat', value: String(medicines.length) },
          { label: 'Stok Menipis', value: String(lowCount), tone: lowCount > 0 ? 'amber' : 'green' },
          { label: 'Stok Habis', value: String(outOfStock), tone: outOfStock > 0 ? 'red' : 'default' },
          { label: 'Hampir / Lewat ED', value: String(expCount), tone: expCount > 0 ? 'red' : 'default' },
        ],
        columns: [
          { label: 'No', align: 'center', mono: true },
          { label: 'Kode', mono: true },
          { label: 'Nama Obat' },
          { label: 'Kategori' },
          { label: 'Stok', align: 'right', mono: true },
          { label: 'Min', align: 'right', mono: true },
          { label: 'Status Stok', align: 'center' },
          { label: 'Kedaluwarsa', mono: true },
          { label: 'Lokasi' },
        ],
        rows: medicines.map((m, i) => {
          const expired = isExpired(m.expiryDate);
          const expiring = !expired && isExpiringSoon(m.expiryDate, 30);
          const status =
            m.stock === 0 ? 'Habis' : m.stock <= m.minStock ? 'Menipis' : 'Aman';
          const expLabel = m.expiryDate
            ? `${formatDateID(m.expiryDate)}${expired ? ' (Lewat ED)' : expiring ? ' (Hampir ED)' : ''}`
            : '-';
          return [
            i + 1,
            m.code,
            m.name,
            m.category,
            `${m.stock} ${m.unit}`,
            `${m.minStock} ${m.unit}`,
            status,
            expLabel,
            m.location,
          ];
        }),
        emptyMessage: 'Belum ada data obat.',
      },
    ],
    signatory: makeSignatory('Koordinator UKS / Obat', opts, 'uks'),
  };
}

export function buildMedicineLogsPrint(
  logs: MedicineLog[],
  medicines: Medicine[] | null,
  periodLabel: string,
  opts?: SignatoryOptions
): PrintDocumentPayload {
  const totalIn = logs.filter((l) => l.type === 'masuk').reduce((s, l) => s + l.quantity, 0);
  const totalOut = logs.filter((l) => l.type === 'keluar').reduce((s, l) => s + l.quantity, 0);

  const sections: PrintSectionBlock[] = [];

  if (medicines) {
    const lowCount = medicines.filter((m) => m.stock <= m.minStock).length;
    sections.push({
      heading: 'A. Posisi Stok Obat Saat Ini',
      summary: [
        { label: 'Jenis Obat', value: String(medicines.length) },
        { label: 'Stok Menipis', value: String(lowCount), tone: lowCount > 0 ? 'red' : 'green' },
        { label: 'Total Masuk (Periode)', value: `+${totalIn}`, tone: 'green' },
        { label: 'Total Keluar (Periode)', value: `-${totalOut}`, tone: 'red' },
      ],
      columns: [
        { label: 'No', align: 'center', mono: true },
        { label: 'Kode', mono: true },
        { label: 'Nama Obat' },
        { label: 'Stok Saat Ini', align: 'right', mono: true },
        { label: 'Min', align: 'right', mono: true },
        { label: 'Kedaluwarsa', mono: true },
        { label: 'Lokasi' },
      ],
      rows: medicines.map((m, i) => [
        i + 1,
        m.code,
        m.name,
        `${m.stock} ${m.unit}`,
        `${m.minStock} ${m.unit}`,
        m.expiryDate ? formatDateID(m.expiryDate) : '-',
        m.location,
      ]),
      emptyMessage: 'Belum ada master data obat.',
    });
  }

  sections.push({
    heading: medicines ? 'B. Riwayat Obat Masuk & Keluar (Tercatat Petugas)' : undefined,
    summary: medicines
      ? undefined
      : [
          { label: 'Total Transaksi', value: String(logs.length) },
          { label: 'Total Masuk', value: `+${totalIn}`, tone: 'green' },
          { label: 'Total Keluar', value: `-${totalOut}`, tone: 'red' },
        ],
    columns: [
      { label: 'No', align: 'center', mono: true },
      { label: 'Tanggal', mono: true },
      { label: 'Nama Obat' },
      { label: 'Jenis', align: 'center' },
      { label: 'Jumlah', align: 'right', mono: true },
      { label: 'Stok Awal → Akhir', align: 'center', mono: true },
      { label: 'Keperluan / Penerima' },
      { label: 'Petugas' },
    ],
    rows: logs.map((l, i) => {
      const detailParts = [l.reason];
      if (l.recipient) detailParts.push(`Penerima: ${l.recipient}`);
      if (l.notes) detailParts.push(l.notes);
      return [
        i + 1,
        formatDateID(l.date),
        l.medicineName,
        l.type === 'masuk' ? 'Masuk' : 'Keluar',
        `${l.type === 'masuk' ? '+' : '-'}${l.quantity} ${l.unit}`,
        `${l.previousStock} → ${l.newStock}`,
        detailParts.join(' · '),
        l.officerName,
      ];
    }),
    emptyMessage: 'Tidak ada mutasi obat pada periode ini.',
  });

  return {
    title: medicines ? 'LAPORAN STOK & MUTASI OBAT UKS' : 'RIWAYAT MUTASI OBAT MASUK & KELUAR',
    subtitle: 'Buku Catatan Penerimaan dan Pengeluaran Obat Beserta Petugas',
    periodLabel,
    orientation: 'landscape',
    sections,
    signatory: makeSignatory('Koordinator UKS / Obat', opts, 'uks'),
  };
}

export function buildSingleMaterialPrint(
  material: Material,
  opts?: SignatoryOptions
): PrintDocumentPayload {
  const paragraphs = material.content
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  return {
    title: material.title,
    subtitle: `${material.category} · Tingkatan ${material.tier}`,
    periodLabel: `Penyusun / Pemateri: ${material.authorName}${material.referenceUrl ? ` · Referensi: ${material.referenceUrl}` : ''}`,
    orientation: 'portrait',
    sections: [
      {
        heading: 'Ringkasan',
        paragraphs: [material.summary],
      },
      {
        heading: 'Isi Materi',
        paragraphs: paragraphs.length > 0 ? paragraphs : [material.content],
      },
    ],
    signatory: opts ? makeSignatory('Pemateri / Penyusun', { ...opts, officerName: opts.officerName || material.authorName }) : undefined,
  };
}

export function buildMaterialsListPrint(
  materials: Material[],
  filterLabel: string,
  opts?: SignatoryOptions
): PrintDocumentPayload {
  return {
    title: 'DAFTAR MATERI PELATIHAN PMR',
    subtitle: 'Katalog Modul Pembelajaran Kepalangmerahan',
    periodLabel: filterLabel,
    orientation: 'portrait',
    sections: [
      {
        columns: [
          { label: 'No', align: 'center', mono: true },
          { label: 'Judul Materi' },
          { label: 'Kategori' },
          { label: 'Tingkatan', align: 'center' },
          { label: 'Penyusun' },
          { label: 'Status', align: 'center' },
        ],
        rows: materials.map((m, i) => [
          i + 1,
          `${m.title}\n${m.summary}`,
          m.category,
          m.tier,
          m.authorName,
          m.isPublished ? 'Terbit' : 'Draf',
        ]),
        emptyMessage: 'Belum ada materi pelatihan.',
      },
    ],
    signatory: makeSignatory('Koordinator Diklat & Materi', opts, 'training'),
  };
}

export function buildCombinedReportPrint(
  data: {
    members: Member[];
    sessions: AttendanceSession[];
    transactions: FinanceTransaction[];
    letters: Letter[];
    inventory: InventoryItem[];
    medicines: Medicine[];
    medicineLogs: MedicineLog[];
  },
  periodLabel: string,
  opts?: SignatoryOptions
): PrintDocumentPayload {
  const activeMembers = data.members.filter((m) => m.status === 'Aktif').length;
  const sumPresent = data.sessions.reduce((s, x) => s + x.totalPresent, 0);
  const totalSlots = data.sessions.reduce(
    (s, x) => s + x.totalPresent + x.totalExcused + x.totalSick + x.totalAbsent,
    0
  );
  const attPct = totalSlots > 0 ? Math.round((sumPresent / totalSlots) * 100) : 0;

  const income = data.transactions
    .filter((t) => t.type === 'pemasukan')
    .reduce((s, t) => s + t.amount, 0);
  const expense = data.transactions
    .filter((t) => t.type === 'pengeluaran')
    .reduce((s, t) => s + t.amount, 0);

  const lettersIn = data.letters.filter((l) => l.type === 'masuk').length;
  const lettersOut = data.letters.filter((l) => l.type === 'keluar').length;

  const dmgInv = data.inventory.filter((i) => i.condition !== 'Baik').length;
  const lowMed = data.medicines.filter((m) => m.stock <= m.minStock).length;

  return {
    title: 'LAPORAN TERPADU UNIT PMR',
    subtitle: 'Ringkasan Administrasi, Keuangan, Sarana, dan Logistik Obat',
    periodLabel,
    orientation: 'portrait',
    sections: [
      {
        heading: '1. Ikhtisar Eksekutif',
        summary: [
          { label: 'Anggota Aktif', value: `${activeMembers} / ${data.members.length}` },
          { label: 'Kehadiran Periode', value: `${attPct}% (${data.sessions.length} sesi)`, tone: 'green' },
          { label: 'Saldo Kas Periode', value: formatRupiah(income - expense), tone: income - expense < 0 ? 'red' : 'default' },
          { label: 'Surat Masuk / Keluar', value: `${lettersIn} / ${lettersOut}` },
        ],
      },
      {
        heading: '2. Absensi Kegiatan',
        columns: [
          { label: 'Tanggal', mono: true },
          { label: 'Kegiatan' },
          { label: 'Petugas' },
          { label: 'H', align: 'center', mono: true },
          { label: 'I/S/A', align: 'center', mono: true },
        ],
        rows: data.sessions.map((s) => [
          formatDateID(s.date),
          s.title,
          s.officerName,
          s.totalPresent,
          `${s.totalExcused}/${s.totalSick}/${s.totalAbsent}`,
        ]),
        emptyMessage: 'Tidak ada sesi absensi pada periode ini.',
      },
      {
        heading: '3. Ringkasan Keuangan',
        summary: [
          { label: 'Pemasukan', value: formatRupiah(income), tone: 'green' },
          { label: 'Pengeluaran', value: formatRupiah(expense), tone: 'red' },
          { label: 'Selisih / Saldo', value: formatRupiah(income - expense) },
        ],
        columns: [
          { label: 'Tanggal', mono: true },
          { label: 'Jenis', align: 'center' },
          { label: 'Keterangan' },
          { label: 'Petugas' },
          { label: 'Nominal', align: 'right', mono: true },
        ],
        rows: data.transactions.map((t) => [
          formatDateID(t.date),
          t.type === 'pemasukan' ? 'Masuk' : 'Keluar',
          t.description,
          t.officerName,
          `${t.type === 'pemasukan' ? '+' : '-'}${formatRupiah(t.amount)}`,
        ]),
        emptyMessage: 'Tidak ada transaksi keuangan pada periode ini.',
      },
      {
        heading: '4. Persuratan & Inventaris',
        summary: [
          { label: 'Surat Masuk', value: String(lettersIn) },
          { label: 'Surat Keluar', value: String(lettersOut) },
          { label: 'Jenis Inventaris', value: String(data.inventory.length) },
          { label: 'Perlu Perbaikan', value: String(dmgInv), tone: dmgInv > 0 ? 'amber' : 'green' },
        ],
      },
      {
        heading: '5. Mutasi Stok Obat & Petugas',
        summary: [
          { label: 'Jenis Obat', value: String(data.medicines.length) },
          { label: 'Stok Menipis', value: String(lowMed), tone: lowMed > 0 ? 'red' : 'green' },
          { label: 'Mutasi Periode', value: String(data.medicineLogs.length) },
        ],
        columns: [
          { label: 'Tanggal', mono: true },
          { label: 'Obat' },
          { label: 'Jenis', align: 'center' },
          { label: 'Jumlah', align: 'right', mono: true },
          { label: 'Keperluan' },
          { label: 'Petugas' },
        ],
        rows: data.medicineLogs.map((l) => [
          formatDateID(l.date),
          l.medicineName,
          l.type === 'masuk' ? 'Masuk' : 'Keluar',
          `${l.type === 'masuk' ? '+' : '-'}${l.quantity} ${l.unit}`,
          l.reason,
          l.officerName,
        ]),
        emptyMessage: 'Tidak ada mutasi obat pada periode ini.',
      },
    ],
    signatory: makeSignatory('Ketua PMR', opts, 'head'),
  };
}
