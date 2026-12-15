/**
 * Security Rules Red Team Verification Matrix (Dirty Dozen)
 * Synced with security_spec.md and DRAFT_firestore.rules
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  payload: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
  enforcedBy: string;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unverified Admin Email Spoof',
    collection: 'auditLogs',
    operation: 'list',
    payload: { auth: { email: 'nguyenbaolong1205@gmail.com', email_verified: false } },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'isSignedIn() requires request.auth.token.email_verified == true',
  },
  {
    id: 2,
    name: 'Self-Assigned Admin Role',
    collection: 'users/u2',
    operation: 'create',
    payload: { uid: 'u2', role: 'admin', isActive: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'users create restricts non-bootstrap self-registration to role == doctor',
  },
  {
    id: 3,
    name: 'Privilege Escalation Update',
    collection: 'users/u2',
    operation: 'update',
    payload: { role: 'admin' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'owner update affectedKeys().hasOnly excludes role and isActive',
  },
  {
    id: 4,
    name: 'Locked Account Read',
    collection: 'prescriptions',
    operation: 'list',
    payload: { auth: { uid: 'lockedUser', isActive: false } },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'isActiveUser() enforces userDoc().isActive == true',
  },
  {
    id: 5,
    name: 'PII Cross-Read',
    collection: 'users',
    operation: 'list',
    payload: { auth: { uid: 'doctorUid', role: 'doctor' } },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'users list restricted to isAdmin(); get restricted to isOwner || isAdmin',
  },
  {
    id: 6,
    name: 'Shadow Field Injection',
    collection: 'prescriptions/rx1',
    operation: 'create',
    payload: { id: 'rx1', isVerified: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'isValidPrescription enforces data.keys().hasOnly([...])',
  },
  {
    id: 7,
    name: 'ID Poisoning',
    collection: 'medicines/bad$id!',
    operation: 'create',
    payload: { id: 'bad$id!' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'isValidId(medicineId) enforces ^[a-zA-Z0-9_\\-]+$ and <= 128 chars',
  },
  {
    id: 8,
    name: 'Manager Operational Write',
    collection: 'medicines/med1',
    operation: 'update',
    payload: { stockQuantity: 999 },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'medicines update restricted to isAdmin() or isPharmacist()',
  },
  {
    id: 9,
    name: 'Doctor Editing Dispensed Prescription',
    collection: 'prescriptions/rx1',
    operation: 'update',
    payload: { notes: 'Tampered after dispense' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'existing().status != dispensed && existing().status == pending',
  },
  {
    id: 10,
    name: 'Double Dispense Attack',
    collection: 'dispenses/disp2',
    operation: 'create',
    payload: { prescriptionId: 'rx_already_dispensed' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'get(/prescriptions/id).data.status != dispensed && getAfter(...).status == dispensed',
  },
  {
    id: 11,
    name: 'Negative Stock Update',
    collection: 'medicines/med1',
    operation: 'update',
    payload: { stockQuantity: -5 },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'isValidMedicine enforces data.stockQuantity >= 0',
  },
  {
    id: 12,
    name: 'Audit Log Tampering',
    collection: 'auditLogs/log1',
    operation: 'delete',
    payload: {},
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'auditLogs allow update, delete: if false',
  },
];
