import {
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { todayISO } from '../types';

function daysFromToday(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export async function isAlreadySeeded(): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'meta', 'seed_status'));
    return snap.exists() && snap.data().seeded === true;
  } catch {
    return false;
  }
}

export async function seedInitialPMRData(uid: string, officerName: string): Promise<void> {
  const metaRef = doc(db, 'meta', 'seed_status');
  const existingMeta = await getDoc(metaRef);
  if (existingMeta.exists() && existingMeta.data().seeded === true) {
    throw new Error('Contoh data awal sudah pernah dimuat sebelumnya.');
  }

  const today = todayISO();

  try {
    // Batch 1: Core entities (members, contacts, finance, letters, inventory, medicines, materials, meta)
    const batch1 = writeBatch(db);

    const sampleMembers = [
      {
        id: 'seed_mbr_01',
        nia: 'PMR-BPM-2401',
        fullName: 'Nadia Rahmawati',
        className: 'XI IPA 1',
        tier: 'Wira',
        role: 'Ketua',
        generation: '2024',
        status: 'Aktif',
        notes: 'Penanggung jawab koordinasi kegiatan dan pelatihan rutin.',
        phone: '081234560101',
        address: 'Jl. Melati No. 14',
        emergencyContact: 'Bapak Rahmat (081234560199)',
      },
      {
        id: 'seed_mbr_02',
        nia: 'PMR-BPM-2402',
        fullName: 'Bagas Pratama',
        className: 'XI IPS 2',
        tier: 'Wira',
        role: 'Koordinator UKS',
        generation: '2024',
        status: 'Aktif',
        notes: 'Bertanggung jawab atas logistik dan stok obat UKS.',
        phone: '081234560102',
        address: 'Jl. Kenanga No. 8',
        emergencyContact: 'Ibu Sari (081234560198)',
      },
      {
        id: 'seed_mbr_03',
        nia: 'PMR-BPM-2501',
        fullName: 'Aulia Putri Maharani',
        className: 'X-2',
        tier: 'Wira',
        role: 'Sekretaris',
        generation: '2025',
        status: 'Aktif',
        notes: 'Arsip surat masuk, surat keluar, dan absensi.',
        phone: '081234560103',
        address: 'Jl. Flamboyan No. 22',
        emergencyContact: 'Bapak Hendra (081234560197)',
      },
      {
        id: 'seed_mbr_04',
        nia: 'PMR-BPM-2502',
        fullName: 'Rizky Saputra',
        className: 'X-4',
        tier: 'Wira',
        role: 'Bendahara',
        generation: '2025',
        status: 'Aktif',
        notes: 'Pencatatan kas masuk dan keluar unit.',
        phone: '081234560104',
        address: 'Jl. Dahlia No. 5',
        emergencyContact: 'Ibu Wati (081234560196)',
      },
    ];

    for (const m of sampleMembers) {
      batch1.set(doc(db, 'members', m.id), {
        id: m.id,
        nia: m.nia,
        fullName: m.fullName,
        className: m.className,
        tier: m.tier,
        role: m.role,
        generation: m.generation,
        status: m.status,
        notes: m.notes,
        ownerId: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch1.set(doc(db, 'member_contacts', m.id), {
        memberId: m.id,
        phone: m.phone,
        address: m.address,
        emergencyContact: m.emergencyContact,
        ownerId: uid,
        updatedAt: serverTimestamp(),
      });
    }

    // Attendance session (records written in batch 2 so parent exists!)
    batch1.set(doc(db, 'attendance_sessions', 'seed_ses_01'), {
      id: 'seed_ses_01',
      title: 'Latihan Rutin Pertolongan Pertama & Pembidaian',
      date: daysFromToday(-3),
      type: 'Latihan Rutin',
      location: 'Aula & Ruang UKS',
      notes: 'Simulasi balut bidai lengan dan evaluasi kotak P3K.',
      officerName: 'Aulia Putri Maharani',
      totalPresent: 3,
      totalExcused: 1,
      totalSick: 0,
      totalAbsent: 0,
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Finance transactions
    const sampleFinance = [
      {
        id: 'seed_fin_01',
        date: daysFromToday(-14),
        type: 'pemasukan',
        category: 'Dana Sekolah',
        amount: 1500000,
        description: 'Bantuan operasional triwulan PMR & UKS dari sekolah',
        receiptRef: 'BOS-2026-014',
        officerName: 'Rizky Saputra',
      },
      {
        id: 'seed_fin_02',
        date: daysFromToday(-10),
        type: 'pemasukan',
        category: 'Iuran Anggota',
        amount: 240000,
        description: 'Iuran kas anggota aktif bulan ini',
        receiptRef: 'KAS-010',
        officerName: 'Rizky Saputra',
      },
      {
        id: 'seed_fin_03',
        date: daysFromToday(-6),
        type: 'pengeluaran',
        category: 'Pembelian Obat',
        amount: 325000,
        description: 'Restock paracetamol, antiseptik povidone, dan kasa steril',
        receiptRef: 'NOTA-AP-221',
        officerName: 'Bagas Pratama',
      },
    ];
    for (const tx of sampleFinance) {
      batch1.set(doc(db, 'finance_transactions', tx.id), {
        ...tx,
        ownerId: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // Correspondence
    const sampleLetters = [
      {
        id: 'seed_ltr_01',
        type: 'masuk',
        letterNumber: '042/PMI-KAB/XI/2026',
        date: daysFromToday(-8),
        counterparty: 'PMI Kabupaten',
        subject: 'Undangan Pelatihan Pertolongan Pertama Tingkat Wira',
        urgency: 'Penting',
        summary: 'Mengirimkan 4 perwakilan anggota untuk pelatihan sehari penuh di Markas PMI.',
        status: 'Diproses',
        officerName: 'Aulia Putri Maharani',
      },
      {
        id: 'seed_ltr_02',
        type: 'keluar',
        letterNumber: '015/PMR-BPM/XI/2026',
        date: daysFromToday(-4),
        counterparty: 'Kepala Sekolah',
        subject: 'Permohonan Izin Kegiatan Bakti Sosial & Cek Kesehatan',
        urgency: 'Biasa',
        summary: 'Pengajuan izin penggunaan lapangan dan dukungan logistik kegiatan.',
        status: 'Terkirim',
        officerName: 'Aulia Putri Maharani',
      },
    ];
    for (const ltr of sampleLetters) {
      batch1.set(doc(db, 'letters', ltr.id), {
        ...ltr,
        ownerId: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // Inventory items
    const sampleInventory = [
      {
        id: 'seed_inv_01',
        code: 'INV-TND-01',
        name: 'Tandu Lipat Aluminium',
        category: 'Tandu & Evakuasi',
        quantity: 3,
        unit: 'Unit',
        condition: 'Baik',
        location: 'Gudang UKS Sisi Barat',
        acquiredDate: '2025-07-15',
        notes: 'Lengkap dengan sabuk pengaman pasien.',
        officerName: 'Bagas Pratama',
      },
      {
        id: 'seed_inv_02',
        code: 'INV-MED-04',
        name: 'Tensimeter Digital Lengan',
        category: 'Alat Medis',
        quantity: 2,
        unit: 'Unit',
        condition: 'Baik',
        location: 'Lemari Medis A',
        acquiredDate: '2025-09-10',
        notes: 'Baterai cadangan tersedia di laci 2.',
        officerName: 'Bagas Pratama',
      },
      {
        id: 'seed_inv_03',
        code: 'INV-LAT-02',
        name: 'Mitela Kain Segitiga Latihan',
        category: 'Perlengkapan Latihan',
        quantity: 24,
        unit: 'Lembar',
        condition: 'Rusak Ringan',
        location: 'Rak Latihan B',
        acquiredDate: '2024-08-20',
        notes: '2 lembar perlu dijahit ulang bagian tepi.',
        officerName: 'Nadia Rahmawati',
      },
    ];
    for (const item of sampleInventory) {
      batch1.set(doc(db, 'inventory_items', item.id), {
        ...item,
        ownerId: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // Medicines (initial stock before transactions in step 2)
    const sampleMedicines = [
      {
        id: 'seed_med_01',
        code: 'OBT-001',
        name: 'Paracetamol 500 mg',
        category: 'Analgesik',
        unit: 'Strip',
        stock: 0,
        minStock: 5,
        expiryDate: daysFromToday(240),
        location: 'Lemari Obat Rak 1',
        notes: 'Untuk demam atau nyeri ringan sesuai dosis.',
      },
      {
        id: 'seed_med_02',
        code: 'OBT-002',
        name: 'Povidone Iodine 30 ml',
        category: 'Antiseptik',
        unit: 'Botol',
        stock: 0,
        minStock: 4,
        expiryDate: daysFromToday(180),
        location: 'Lemari Obat Rak 2',
        notes: 'Pembersih luka luar.',
      },
      {
        id: 'seed_med_03',
        code: 'OBT-003',
        name: 'Kasa Steril 16x16 cm',
        category: 'Perban & Kasa',
        unit: 'Box',
        stock: 0,
        minStock: 3,
        expiryDate: daysFromToday(365),
        location: 'Kotak P3K Utama',
        notes: 'Tutup luka steril.',
      },
    ];
    for (const med of sampleMedicines) {
      batch1.set(doc(db, 'medicines', med.id), {
        ...med,
        ownerId: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // Learning Materials
    const sampleMaterials = [
      {
        id: 'seed_mat_01',
        title: 'Tujuh Prinsip Dasar Gerakan Palang Merah',
        category: 'Gerakan Kepalangmerahan',
        tier: 'Semua',
        summary: 'Landasan nilai kemanusiaan yang wajib dipahami dan diterapkan oleh setiap anggota PMR.',
        content:
          'Gerakan Palang Merah dan Bulan Sabit Merah Internasional berdiri di atas Tujuh Prinsip Dasar:\n\n1. Kemanusiaan (Humanity): Melindungi jiwa dan kesehatan serta menjamin penghormatan terhadap sesama manusia.\n2. Kesamaan (Impartiality): Tidak membedakan berdasarkan kebangsaan, ras, agama, tingkat sosial, atau pandangan politik.\n3. Kenetralan (Neutrality): Tidak memihak dalam pertikaian demi menjaga kepercayaan semua pihak.\n4. Kemandirian (Independence): Bersifat otonom dalam menjalankan tugas kemanusiaan sesuai prinsip gerakan.\n5. Kesukarelaan (Voluntary Service): Gerakan bantuan sukarela yang tidak mencari keuntungan.\n6. Kesatuan (Unity): Di dalam satu negara hanya ada satu perhimpunan nasional yang terbuka bagi semua.\n7. Kesemestaan (Universality): Gerakan bersifat internasional dengan hak dan tanggung jawab yang sama.',
        authorName: officerName,
        isPublished: true,
      },
      {
        id: 'seed_mat_02',
        title: 'Langkah Dasar Pertolongan Pertama (DRCAB)',
        category: 'Pertolongan Pertama',
        tier: 'Wira',
        summary: 'Panduan cepat penilaian awal korban cedera atau pingsan di lingkungan sekolah.',
        content:
          'Saat menghadapi kondisi darurat di sekolah, tetap tenang dan lakukan tahapan berikut:\n\n1. D (Danger / Bahaya): Pastikan lokasi aman bagi penolong, korban, dan orang di sekitar.\n2. R (Response / Respon): Cek kesadaran korban dengan memanggil nama dan menepuk bahu perlahan.\n3. C (Call for Help / Minta Bantuan): Segera hubungi guru UKS, pembina PMR, atau tenaga medis terdekat.\n4. A (Airway & Breathing): Periksa jalan napas korban dan pastikan korban bernapas normal.\n5. B (Bleeding / Perdarahan & Luka): Hentikan perdarahan aktif dengan tekanan langsung menggunakan kasa steril.\n\nSetelah penanganan awal, catat waktu kejadian, tindakan yang diberikan, obat yang digunakan, dan nama petugas yang menangani.',
        authorName: officerName,
        isPublished: true,
      },
    ];
    for (const mat of sampleMaterials) {
      batch1.set(doc(db, 'materials', mat.id), {
        ...mat,
        ownerId: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch1.set(metaRef, {
      seeded: true,
      seededBy: uid,
      updatedAt: serverTimestamp(),
    });

    await batch1.commit();

    // Batch 2: Attendance subcollection records (parent session now exists!)
    const batch2 = writeBatch(db);
    const records = [
      { memberId: 'seed_mbr_01', memberName: 'Nadia Rahmawati', nia: 'PMR-BPM-2401', className: 'XI IPA 1', status: 'Hadir', note: '' },
      { memberId: 'seed_mbr_02', memberName: 'Bagas Pratama', nia: 'PMR-BPM-2402', className: 'XI IPS 2', status: 'Hadir', note: '' },
      { memberId: 'seed_mbr_03', memberName: 'Aulia Putri Maharani', nia: 'PMR-BPM-2501', className: 'X-2', status: 'Hadir', note: 'Pencatat absensi' },
      { memberId: 'seed_mbr_04', memberName: 'Rizky Saputra', nia: 'PMR-BPM-2502', className: 'X-4', status: 'Izin', note: 'Rapat OSIS' },
    ];
    for (const rec of records) {
      batch2.set(doc(db, 'attendance_sessions', 'seed_ses_01', 'records', rec.memberId), {
        ...rec,
        officerName: 'Aulia Putri Maharani',
        ownerId: uid,
        updatedAt: serverTimestamp(),
      });
    }
    await batch2.commit();

    // Step 3: Atomic medicine IN/OUT logs with officer recorded
    const stockOps = [
      { logId: 'seed_mlog_01', medId: 'seed_med_01', medName: 'Paracetamol 500 mg', unit: 'Strip', type: 'masuk' as const, qty: 15, date: daysFromToday(-6), reason: 'Pembelian Rutin', recipient: 'UKS', officer: 'Bagas Pratama', notes: 'Nota AP-221' },
      { logId: 'seed_mlog_02', medId: 'seed_med_01', medName: 'Paracetamol 500 mg', unit: 'Strip', type: 'keluar' as const, qty: 3, date: daysFromToday(-2), reason: 'Layanan UKS', recipient: 'Siswa Kelas XI IPA', officer: 'Nadia Rahmawati', notes: 'Diberikan setelah cek suhu' },
      { logId: 'seed_mlog_03', medId: 'seed_med_02', medName: 'Povidone Iodine 30 ml', unit: 'Botol', type: 'masuk' as const, qty: 6, date: daysFromToday(-6), reason: 'Pembelian Rutin', recipient: 'UKS', officer: 'Bagas Pratama', notes: 'Stok lemari rak 2' },
      { logId: 'seed_mlog_04', medId: 'seed_med_03', medName: 'Kasa Steril 16x16 cm', unit: 'Box', type: 'masuk' as const, qty: 2, date: today, reason: 'Hibah Sekolah', recipient: 'Kotak P3K Utama', officer: officerName, notes: 'Stok masih di bawah batas minimum' },
    ];

    for (const op of stockOps) {
      await runTransaction(db, async (tx) => {
        const medRef = doc(db, 'medicines', op.medId);
        const medSnap = await tx.get(medRef);
        if (!medSnap.exists()) return;
        const prev = Number(medSnap.data().stock || 0);
        const next = op.type === 'masuk' ? prev + op.qty : prev - op.qty;
        if (next < 0) return;

        tx.update(medRef, {
          stock: next,
          updatedAt: serverTimestamp(),
        });
        tx.set(doc(db, 'medicine_logs', op.logId), {
          id: op.logId,
          medicineId: op.medId,
          medicineName: op.medName,
          type: op.type,
          quantity: op.qty,
          unit: op.unit,
          previousStock: prev,
          newStock: next,
          date: op.date,
          reason: op.reason,
          recipient: op.recipient,
          officerName: op.officer,
          officerMemberId: '',
          notes: op.notes,
          ownerId: uid,
          createdAt: serverTimestamp(),
        });
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seed_initial_data');
  }
}
