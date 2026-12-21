/**
 * Dirty Dozen Security Test Specification for PMR Bakti Putra Mandiri
 * Run against Firebase Emulator Suite with @firebase/rules-unit-testing if installed locally.
 */

export const DIRTY_DOZEN_CASES = [
  {
    id: 1,
    name: 'Unverified admin email spoof',
    auth: { uid: 'spoof', email: 'pmrbaktiputramandiri@gmail.com', email_verified: false },
    operation: 'GET /members/m1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Self-role escalation to admin on signup',
    auth: { uid: 'u1', email: 'user@example.com', email_verified: true },
    operation: 'CREATE /users/u1 { role: "admin" }',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Shadow field injection on member creation',
    auth: { uid: 'admin', email: 'pmrbaktiputramandiri@gmail.com', email_verified: true },
    operation: 'CREATE /members/m1 { ..., isVerified: true }',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'ID poisoning exceeding 128 characters',
    auth: { uid: 'admin', email: 'pmrbaktiputramandiri@gmail.com', email_verified: true },
    operation: 'CREATE /members/' + 'a'.repeat(150),
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Negative finance transaction amount',
    auth: { uid: 'admin', email: 'pmrbaktiputramandiri@gmail.com', email_verified: true },
    operation: 'CREATE /finance_transactions/t1 { amount: -50000 }',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Client timestamp forgery on letters',
    auth: { uid: 'admin', email: 'pmrbaktiputramandiri@gmail.com', email_verified: true },
    operation: 'CREATE /letters/l1 { createdAt: "2020-01-01T00:00:00Z" }',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Cross-user PII read on member_contacts',
    auth: { uid: 'member1', email: 'member@example.com', email_verified: true },
    operation: 'GET /member_contacts/m1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Blanket list query scraping on finance_transactions',
    auth: { uid: 'member1', email: 'member@example.com', email_verified: true },
    operation: 'LIST /finance_transactions',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Medicine stock math tampering in log',
    auth: { uid: 'admin', email: 'pmrbaktiputramandiri@gmail.com', email_verified: true },
    operation: 'CREATE /medicine_logs/l1 { type: "keluar", previousStock: 10, quantity: 5, newStock: 20 }',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Orphaned medicine log referencing nonexistent medicine',
    auth: { uid: 'admin', email: 'pmrbaktiputramandiri@gmail.com', email_verified: true },
    operation: 'CREATE /medicine_logs/l2 { medicineId: "missing" }',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Value poisoning on inventory update (string quantity)',
    auth: { uid: 'admin', email: 'pmrbaktiputramandiri@gmail.com', email_verified: true },
    operation: 'UPDATE /inventory_items/i1 { quantity: "sepuluh" }',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Mutating immutable medicine audit log',
    auth: { uid: 'admin', email: 'pmrbaktiputramandiri@gmail.com', email_verified: true },
    operation: 'UPDATE /medicine_logs/l1 { quantity: 1 }',
    expected: 'PERMISSION_DENIED',
  },
];
