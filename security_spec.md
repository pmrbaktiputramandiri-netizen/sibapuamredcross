# Security Specification — PMR Bakti Putra Mandiri

## 1. Data Invariants
1. **Default Deny**: No collection is readable or writable unless explicitly matched.
2. **Verified Identity**: All writes and admin checks require `request.auth != null && request.auth.token.email_verified == true`.
3. **RBAC Hierarchy**:
   - Bootstrapped Admin: `request.auth.token.email == 'pmrbaktiputramandiri@gmail.com'` with `email_verified == true`.
   - Admin: Bootstrapped Admin OR exists in `/admins/{uid}`.
   - Officer (Petugas): Admin OR exists in `/officers/{uid}`.
   - Member: Any verified signed-in Google user.
4. **PII Isolation**:
   - User emails live in `/users/{uid}/private/info` readable only by owner or Admin.
   - Member phone/address/emergency contact live in `/member_contacts/{memberId}` readable only by Officer/Admin.
5. **Immutable Audit & Medicine Logs**:
   - `medicine_logs` cannot be updated after creation by non-admins, and `newStock` must equal `previousStock + quantity` (for `masuk`) or `previousStock - quantity` (for `keluar`) with `newStock >= 0`.
   - `medicine_logs` creation requires the referenced `medicines/{medicineId}` document to exist and its post-write stock (`getAfter`) to match `newStock` atomically.
6. **Subcollection Master Gate**:
   - `/attendance_sessions/{sessionId}/records/{memberId}` verifies parent session exists (`exists(/databases/.../attendance_sessions/{sessionId})`).
7. **Strict Keys & Types**:
   - Every `create` verifies `keys().hasAll(...)` and `keys().hasOnly(...)`.
   - Every `update` invokes `isValid[Entity](incoming())` and checks `affectedKeys().hasOnly(...)`.
   - Every string enforces `.size()` limits aligned with `firebase-blueprint.json`.
   - Every `createdAt` / `updatedAt` enforces `request.time`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unverified Admin Email Spoof**: JWT with `email: "pmrbaktiputramandiri@gmail.com"`, `email_verified: false` reading `/members` -> `PERMISSION_DENIED`.
2. **Self-Role Escalation**: Regular user creating `/users/{uid}` with `role: "admin"` -> `PERMISSION_DENIED`.
3. **Shadow Field Injection on Member**: Officer creating `/members/m1` with extra key `isVerified: true` -> `PERMISSION_DENIED`.
4. **ID Poisoning**: Officer creating `/members/` with 150-char doc ID or spaces -> `PERMISSION_DENIED`.
5. **Negative Finance Amount**: Officer creating `/finance_transactions/t1` with `amount: -50000` -> `PERMISSION_DENIED`.
6. **Client Timestamp Forgery**: Officer creating `/letters/l1` with client-provided historical `createdAt` instead of `serverTimestamp()` -> `PERMISSION_DENIED`.
7. **Cross-User PII Read**: Regular member reading `/users/{otherUid}/private/info` or `/member_contacts/m1` -> `PERMISSION_DENIED`.
8. **Blanket List Query Scraping**: Regular member querying all `/finance_transactions` -> `PERMISSION_DENIED`.
9. **Medicine Stock Math Tampering**: Officer writing `/medicine_logs/log1` with `type: "keluar"`, `previousStock: 10`, `quantity: 5`, `newStock: 20` -> `PERMISSION_DENIED`.
10. **Orphaned Medicine Log**: Officer writing `/medicine_logs/log2` referencing nonexistent `medicineId` -> `PERMISSION_DENIED`.
11. **Value Poisoning on Update**: Officer updating `/inventory_items/i1` with `quantity: "sepuluh"` (string instead of int) -> `PERMISSION_DENIED`.
12. **Mutating Medicine Audit Log**: Officer attempting `update` on existing `/medicine_logs/log1` -> `PERMISSION_DENIED`.
