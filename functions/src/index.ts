import * as crypto from 'crypto';
import * as admin from 'firebase-admin';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();
const REGION = 'asia-southeast1';
const ALLOWED_ROLES = new Set(['admin', 'doctor', 'pharmacist', 'manager']);

function safeEquals(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

/**
 * Server-side Custom Claims synchronization when Admin updates user roles/status.
 */
export const syncUserClaims = onCall({ region: REGION }, async (request) => {
  if (!request.auth || request.auth.token.email_verified !== true) {
    throw new HttpsError('unauthenticated', 'Yêu cầu đăng nhập và xác minh email.');
  }

  const callerSnap = await db.collection('users').doc(request.auth.uid).get();
  if (!callerSnap.exists) {
    throw new HttpsError('permission-denied', 'Không tìm thấy hồ sơ quản trị.');
  }
  const caller = callerSnap.data()!;
  if (caller.role !== 'admin' || caller.isActive !== true) {
    throw new HttpsError('permission-denied', 'Chỉ Admin đang hoạt động mới được phân quyền.');
  }

  const targetUid = typeof request.data?.uid === 'string' ? request.data.uid.trim() : '';
  const role = typeof request.data?.role === 'string' ? request.data.role.trim() : '';
  const isActive = request.data?.isActive === true;

  if (!targetUid || targetUid.length > 128 || !ALLOWED_ROLES.has(role)) {
    throw new HttpsError('invalid-argument', 'Thông tin phân quyền không hợp lệ.');
  }

  await admin.auth().setCustomUserClaims(targetUid, { role, isActive });
  return { ok: true, uid: targetUid, role, isActive };
});

/**
 * Automatically mirror Firestore user role & active status to Firebase Auth Custom Claims.
 */
export const onUserProfileChanged = onDocumentWritten(
  { document: 'users/{userId}', region: REGION },
  async (event) => {
    const after = event.data?.after;
    if (!after || !after.exists) return;

    const data = after.data();
    if (!data || data.isDemo === true) return;

    const uid = event.params.userId;
    const role = typeof data.role === 'string' && ALLOWED_ROLES.has(data.role) ? data.role : 'pending';
    const isBlocked = data.isBlocked === true || data.status === 'blocked';
    const isPending = role === 'pending' || data.status === 'pending';
    const isActive = !isBlocked && !isPending && data.isActive === true;

    try {
      await admin.auth().setCustomUserClaims(uid, { role, isActive });
    } catch {
      // User may not exist in Firebase Auth yet if pre-created
    }
  }
);

/**
 * Patient Prescription Lookup via Cloud Function (Unauthenticated users NEVER read Firestore directly).
 * Requires exact prescriptionCode + patientCode + secret lookupCode printed on the prescription.
 */
export const lookupPrescriptionByPatientCode = onCall(
  { region: REGION, cors: true },
  async (request) => {
    const prescriptionCode =
      typeof request.data?.prescriptionCode === 'string'
        ? request.data.prescriptionCode.trim().toUpperCase()
        : '';
    const patientCode =
      typeof request.data?.patientCode === 'string'
        ? request.data.patientCode.trim().toUpperCase()
        : '';
    const lookupCode =
      typeof request.data?.lookupCode === 'string'
        ? request.data.lookupCode.trim().toUpperCase()
        : '';

    if (
      !prescriptionCode ||
      prescriptionCode.length > 40 ||
      !patientCode ||
      patientCode.length > 40 ||
      !lookupCode ||
      lookupCode.length < 6 ||
      lookupCode.length > 32
    ) {
      throw new HttpsError(
        'invalid-argument',
        'Vui lòng nhập đầy đủ Mã đơn thuốc, Mã bệnh nhân và Mã tra cứu hợp lệ.'
      );
    }

    const rxQuery = await db
      .collection('prescriptions')
      .where('code', '==', prescriptionCode)
      .where('patientCode', '==', patientCode)
      .limit(1)
      .get();

    if (rxQuery.empty) {
      throw new HttpsError('not-found', 'Không tìm thấy đơn thuốc khớp với thông tin đã nhập.');
    }

    const rxDoc = rxQuery.docs[0];
    const rx = rxDoc.data();

    if (typeof rx.lookupCode !== 'string' || !safeEquals(rx.lookupCode.toUpperCase(), lookupCode)) {
      throw new HttpsError('permission-denied', 'Mã tra cứu bảo mật không chính xác.');
    }

    const itemsSnap = await db
      .collection('prescriptionItems')
      .where('prescriptionId', '==', rxDoc.id)
      .limit(50)
      .get();

    const items = itemsSnap.docs.map((d) => {
      const it = d.data();
      return {
        medicineName: String(it.medicineName ?? ''),
        concentration: String(it.concentration ?? ''),
        unit: String(it.unit ?? ''),
        dosage: String(it.dosage ?? ''),
        frequency: String(it.frequency ?? ''),
        quantity: Number(it.quantity ?? 0),
        dispensedQuantity: Number(it.dispensedQuantity ?? 0),
        note: String(it.note ?? ''),
      };
    });

    return {
      prescription: {
        code: String(rx.code ?? ''),
        patientCode: String(rx.patientCode ?? ''),
        patientName: String(rx.patientName ?? ''),
        department: String(rx.department ?? ''),
        doctorName: String(rx.doctorName ?? ''),
        diagnosis: String(rx.diagnosis ?? ''),
        status: String(rx.status ?? 'pending'),
        prescribedAtIso: rx.prescribedAt?.toDate ? rx.prescribedAt.toDate().toISOString() : null,
        dispensedAtIso: rx.dispensedAt?.toDate ? rx.dispensedAt.toDate().toISOString() : null,
        notes: String(rx.notes ?? ''),
        pharmacistNote: String(rx.pharmacistNote ?? ''),
      },
      items,
    };
  }
);

interface DemoAccountInput {
  role: string;
  email: string;
  displayName: string;
  staffCode: string;
  department: string;
}

/**
 * Admin-only Cloud Function to provision 4 verified Firebase Auth demo accounts
 * (Admin, Doctor, Pharmacist, Manager) with server-side Custom Claims and Firestore user docs.
 */
export const provisionDemoAccounts = onCall({ region: REGION, cors: true }, async (request) => {
  if (!request.auth || request.auth.token.email_verified !== true) {
    throw new HttpsError('unauthenticated', 'Yêu cầu đăng nhập bằng tài khoản đã xác minh email.');
  }

  const callerSnap = await db.collection('users').doc(request.auth.uid).get();
  const caller = callerSnap.data();
  if (
    !callerSnap.exists ||
    caller?.role !== 'admin' ||
    caller?.isActive !== true ||
    caller?.isBlocked === true ||
    caller?.status === 'pending' ||
    caller?.status === 'blocked'
  ) {
    throw new HttpsError('permission-denied', 'Chỉ Admin đang hoạt động mới được tạo tài khoản demo.');
  }

  const password = typeof request.data?.password === 'string' ? request.data.password : '';
  if (password.length < 8 || password.length > 64) {
    throw new HttpsError('invalid-argument', 'Mật khẩu tạm cho tài khoản demo phải từ 8 đến 64 ký tự.');
  }

  const rawAccounts: DemoAccountInput[] = Array.isArray(request.data?.accounts)
    ? request.data.accounts
    : [];

  if (rawAccounts.length === 0 || rawAccounts.length > 6) {
    throw new HttpsError('invalid-argument', 'Danh sách tài khoản demo không hợp lệ.');
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const results: Array<{
    uid: string;
    email: string;
    role: string;
    displayName: string;
    staffCode: string;
    department: string;
    status: 'created' | 'updated';
  }> = [];

  for (const item of rawAccounts) {
    const role = typeof item?.role === 'string' ? item.role.trim() : '';
    const email = typeof item?.email === 'string' ? item.email.trim().toLowerCase() : '';
    const displayName =
      typeof item?.displayName === 'string' ? item.displayName.trim().slice(0, 100) : '';
    const staffCode =
      typeof item?.staffCode === 'string' ? item.staffCode.trim().slice(0, 32) : '';
    const department =
      typeof item?.department === 'string' ? item.department.trim().slice(0, 100) : '';

    if (!ALLOWED_ROLES.has(role) || !emailRegex.test(email) || email.length > 160 || !displayName) {
      throw new HttpsError('invalid-argument', `Thông tin tài khoản demo không hợp lệ (${email || role}).`);
    }

    let uid = '';
    let status: 'created' | 'updated' = 'created';

    try {
      const existingAuth = await admin.auth().getUserByEmail(email);
      uid = existingAuth.uid;
      await admin.auth().updateUser(uid, {
        password,
        displayName,
        emailVerified: true,
        disabled: false,
      });
      status = 'updated';
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code ?? '';
      if (code !== 'auth/user-not-found') {
        throw new HttpsError('internal', `Không thể xử lý tài khoản ${email}.`);
      }
      const createdAuth = await admin.auth().createUser({
        email,
        password,
        displayName,
        emailVerified: true,
        disabled: false,
      });
      uid = createdAuth.uid;
      status = 'created';
    }

    await admin.auth().setCustomUserClaims(uid, { role, isActive: true });

    const userRef = db.collection('users').doc(uid);
    const existingDoc = await userRef.get();
    const now = admin.firestore.FieldValue.serverTimestamp();

    await userRef.set(
      {
        uid,
        email,
        displayName,
        role,
        staffCode: staffCode || `DEMO-${role.toUpperCase()}`,
        department: department || 'Khoa Khám bệnh',
        phone: existingDoc.exists ? String(existingDoc.data()?.phone ?? '') : '',
        avatarUrl: existingDoc.exists ? String(existingDoc.data()?.avatarUrl ?? '') : '',
        isActive: true,
        status: 'active',
        isBlocked: false,
        isDemo: true,
        notificationsEnabled: true,
        createdAt: existingDoc.exists ? existingDoc.data()?.createdAt ?? now : now,
        updatedAt: now,
      },
      { merge: true }
    );

    results.push({
      uid,
      email,
      role,
      displayName,
      staffCode: staffCode || `DEMO-${role.toUpperCase()}`,
      department: department || 'Khoa Khám bệnh',
      status,
    });
  }

  return { results };
});

