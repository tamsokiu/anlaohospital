# Security Specification — AN LAO HOSPITAL Prescription Management System

## 1. Data Invariants
1. **Identity & Privilege Escalation Guard**: No user may self-register as `admin`, `pharmacist`, or `manager` unless verified against an Admin-created `userInvites` record or the bootstrapped Admin email (`nguyenbaolong1205@gmail.com`) with `email_verified == true`. Normal users cannot modify `role` or `isActive` on their own `/users/{userId}` document.
2. **Active Staff Gate**: Locked accounts (`isActive == false`) are denied all read/write access to operational collections (`medicines`, `prescriptions`, `prescriptionItems`, `dispenses`, `auditLogs`).
3. **PII Isolation**: `/users/{userId}` contains staff PII (`email`, `phone`). Only `isOwner(userId)` or `isAdmin()` may read a user document; `list` on `/users` is strictly limited to `isAdmin()`.
4. **Doctor Scope & Pending Edit Lock**: Doctors can only create prescriptions with `doctorId == request.auth.uid` and `status == 'pending'`. Doctors can only list/read their own prescriptions and edit/delete them while `status == 'pending'`.
5. **Atomic Single-Dispense & Stock Integrity**: A prescription in terminal status (`dispensed` or `cancelled`) cannot be updated or dispensed again by Pharmacists. Creating a `dispense` document requires the parent `prescription` to transition atomically to `status == 'dispensed'` in the same transaction (`getAfter`).
6. **Manager Read-Only Enforcement**: Managers can read dashboards and operational collections (`medicines`, `prescriptions`, `prescriptionItems`, `dispenses`) for reporting, and are denied all operational writes.
7. **Immutable Audit & Stock Ledgers**: `auditLogs` and `medicines/{medicineId}/movements` cannot be updated or deleted by any client user; `auditLogs` can only be read by `isAdmin()`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unverified Admin Email Spoof**: User with `email: "nguyenbaolong1205@gmail.com"` and `email_verified: false` attempts to read `/auditLogs`.
2. **Self-Assigned Admin Role**: New user `u2` creates `/users/u2` with `{ role: "admin", isActive: true }`.
3. **Privilege Escalation Update**: Existing doctor `u2` updates `/users/u2` with `{ role: "admin" }`.
4. **Locked Account Read**: User with `isActive: false` attempts to list `/prescriptions`.
5. **PII Cross-Read**: Doctor `u2` attempts `get(/users/u3)` or `list(/users)`.
6. **Shadow Field Injection**: Doctor `u2` creates `/prescriptions/rx1` with extra ghost field `{ isVerified: true }`.
7. **ID Poisoning**: Authenticated user attempts to create `/medicines/invalid$id#with!chars` or >128 char ID.
8. **Manager Operational Write**: Manager attempts to create `/prescriptions/rx2` or update `/medicines/med1`.
9. **Doctor Editing Dispensed Prescription**: Doctor updates `/prescriptions/rx1` when `status == 'dispensed'`.
10. **Double Dispense Attack**: Pharmacist attempts to create a second `/dispenses/disp2` when `prescriptions/rx1` is already `status == 'dispensed'`.
11. **Negative Stock Update**: Pharmacist updates `/medicines/med1` with `{ stockQuantity: -5 }`.
12. **Audit Log Tampering**: Admin or staff attempts to `update` or `delete` `/auditLogs/log1`.
