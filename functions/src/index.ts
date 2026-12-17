import * as crypto from 'crypto';
import * as admin from 'firebase-admin';
import { getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';

if (!admin.apps.length) {
  admin.initializeApp();
}

const FIRESTORE_DATABASE_ID =
  process.env.FIRESTORE_DATABASE_ID || 'ai-studio-e16ab317-00ef-40a9-af85-3f833c54d7a9';
const db =
  FIRESTORE_DATABASE_ID && FIRESTORE_DATABASE_ID !== '(default)'
    ? getFirestore(admin.app(), FIRESTORE_DATABASE_ID)
    : getFirestore(admin.app());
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
  { document: 'users/{userId}', database: FIRESTORE_DATABASE_ID, region: REGION },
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

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function hmacSha256Hex(secret: string, value: string): string {
  return crypto.createHmac('sha256', secret).update(value).digest('hex');
}

function normalizePhoneVN(raw: string): string {
  const digits = raw.replace(/[\s().-]/g, '');
  if (digits.startsWith('+84')) {
    return `0${digits.slice(3)}`;
  }
  if (digits.startsWith('84') && digits.length >= 10) {
    return `0${digits.slice(2)}`;
  }
  return digits;
}

function isValidVNPhone(normalized: string): boolean {
  return /^0\d{9,10}$/.test(normalized);
}

function getClientIpHash(rawRequest: {
  ip?: string;
  headers?: Record<string, string | string[] | undefined>;
}): string {
  const fwdHeader = rawRequest?.headers?.['x-forwarded-for'];
  const fwd = Array.isArray(fwdHeader) ? fwdHeader[0] : fwdHeader;
  const rawIp =
    (typeof fwd === 'string' ? fwd.split(',')[0]?.trim() : '') ||
    (typeof rawRequest?.ip === 'string' ? rawRequest.ip : '') ||
    'unknown';
  return sha256Hex(`ip:${rawIp}`).slice(0, 32);
}

async function consumeRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowMs: number
): Promise<boolean> {
  const ref = db.collection('patientLookupRateLimits').doc(bucketKey);
  const now = Date.now();

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) {
      tx.set(ref, {
        count: 1,
        resetAt: admin.firestore.Timestamp.fromMillis(now + windowMs),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      return true;
    }

    const data = snap.data()!;
    const resetAtMs = data.resetAt?.toMillis ? data.resetAt.toMillis() : 0;
    if (now > resetAtMs) {
      tx.set(ref, {
        count: 1,
        resetAt: admin.firestore.Timestamp.fromMillis(now + windowMs),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      return true;
    }

    const currentCount = Number(data.count ?? 0);
    if (currentCount >= maxRequests) {
      return false;
    }

    tx.update(ref, {
      count: currentCount + 1,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    return true;
  });
}

async function findPrescriptionByLookupOrCode(lookupInput: string) {
  const clean = lookupInput.trim().toUpperCase();
  const byLookup = await db
    .collection('prescriptions')
    .where('lookupCode', '==', clean)
    .limit(1)
    .get();
  if (!byLookup.empty) {
    return byLookup.docs[0];
  }

  const byCode = await db
    .collection('prescriptions')
    .where('code', '==', clean)
    .limit(1)
    .get();
  if (!byCode.empty) {
    return byCode.docs[0];
  }

  return null;
}

function buildVerifiedPrescriptionPayload(
  rxDoc: admin.firestore.DocumentSnapshot,
  itemsSnap: admin.firestore.QuerySnapshot
) {
  const rx = rxDoc.data()!;
  const items = itemsSnap.docs.map((d) => {
    const it = d.data();
    return {
      id: String(it.id ?? d.id),
      medicineId: String(it.medicineId ?? ''),
      medicineCode: String(it.medicineCode ?? ''),
      medicineName: String(it.medicineName ?? ''),
      concentration: String(it.concentration ?? ''),
      unit: String(it.unit ?? ''),
      dosage: String(it.dosage ?? ''),
      frequency: String(it.frequency ?? ''),
      route: String(it.route ?? ''),
      timing: String(it.timing ?? ''),
      durationDays: String(it.durationDays ?? ''),
      quantity: Number(it.quantity ?? 0),
      dispensedQuantity: Number(it.dispensedQuantity ?? 0),
      note: String(it.note ?? ''),
    };
  });

  return {
    prescription: {
      id: rxDoc.id,
      code: String(rx.code ?? ''),
      prescriptionType: String(rx.prescriptionType ?? 'C'),
      facilityCode: String(rx.facilityCode ?? ''),
      facilityName: String(rx.facilityName ?? 'Bệnh viện Đa khoa Quốc tế An Lão'),
      facilityAddress:
        !rx.facilityAddress || String(rx.facilityAddress).includes('189 Hoàng Thiết Tâm')
          ? 'Thôn Câu Hạ A, xã An Quang, TP. Hải Phòng'
          : String(rx.facilityAddress),
      facilityPhone: String(rx.facilityPhone || '0225.3922.666'),
      patientCode: String(rx.patientCode ?? ''),
      patientName: String(rx.patientName ?? ''),
      patientIdNumber: String(rx.patientIdNumber ?? ''),
      patientDob: String(rx.patientDob ?? ''),
      patientWeight: String(rx.patientWeight ?? ''),
      patientGender: String(rx.patientGender ?? ''),
      patientInsuranceCode: String(rx.patientInsuranceCode ?? ''),
      patientAddress: String(rx.patientAddress ?? ''),
      guardianName: String(rx.guardianName ?? ''),
      department: String(rx.department ?? ''),
      doctorCode: String(rx.doctorCode ?? ''),
      doctorName: String(rx.doctorName ?? ''),
      diagnosis: String(rx.diagnosis ?? ''),
      status: String(rx.status ?? 'pending'),
      prescribedAtIso: rx.prescribedAt?.toDate ? rx.prescribedAt.toDate().toISOString() : null,
      dispensedAtIso: rx.dispensedAt?.toDate ? rx.dispensedAt.toDate().toISOString() : null,
      acceptedByName: String(rx.acceptedByName ?? ''),
      dispensedByName: String(rx.dispensedByName ?? ''),
      notes: String(rx.notes ?? ''),
      dietAdvice: String(rx.dietAdvice ?? ''),
      lifestyleAdvice: String(rx.lifestyleAdvice ?? ''),
      followUpAdvice: String(rx.followUpAdvice ?? ''),
      purchaseDeadline: String(rx.purchaseDeadline ?? ''),
      contactPhone: String(rx.contactPhone ?? rx.facilityPhone ?? ''),
      pharmacistNote: String(rx.pharmacistNote ?? ''),
    },
    items,
  };
}

const LOOKUP_WINDOW_MS = 15 * 60 * 1000;
const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const SESSION_TTL_MS = 15 * 60 * 1000;
const GENERIC_LOOKUP_AUTH_ERROR =
  'Xác thực không thành công. Vui lòng kiểm tra lại mã tra cứu, số điện thoại hoặc mã OTP.';

/**
 * Step 1: Initiate a rate-limited, anti-enumeration lookup challenge for a patient lookup code.
 * Does NOT reveal whether the prescription exists.
 */
export const initiatePatientLookup = onCall(
  { region: REGION, cors: true },
  async (request) => {
    const ipHash = getClientIpHash(request.rawRequest);
    const ipAllowed = await consumeRateLimit(`init_ip_${ipHash}`, 15, LOOKUP_WINDOW_MS);
    if (!ipAllowed) {
      throw new HttpsError(
        'resource-exhausted',
        'Bạn đã thực hiện quá nhiều yêu cầu tra cứu. Vui lòng thử lại sau 15 phút.'
      );
    }

    const rawCode =
      typeof request.data?.lookupCode === 'string'
        ? request.data.lookupCode.trim().toUpperCase()
        : '';

    if (!rawCode || rawCode.length < 6 || rawCode.length > 40 || !/^[A-Z0-9-]+$/.test(rawCode)) {
      throw new HttpsError(
        'invalid-argument',
        'Mã tra cứu đơn thuốc không đúng định dạng (6–40 ký tự chữ/số).'
      );
    }

    const codeAllowed = await consumeRateLimit(
      `init_code_${sha256Hex(rawCode).slice(0, 24)}`,
      12,
      LOOKUP_WINDOW_MS
    );
    if (!codeAllowed) {
      throw new HttpsError(
        'resource-exhausted',
        'Mã tra cứu này tạm thời bị giới hạn yêu cầu. Vui lòng thử lại sau 15 phút.'
      );
    }

    const challengeId = crypto.randomBytes(16).toString('hex');
    const deliveryMode = process.env.SMS_OTP_WEBHOOK_URL ? 'sms_webhook' : 'firebase_phone';
    const expiresAtMs = Date.now() + CHALLENGE_TTL_MS;

    await db.collection('patientLookupChallenges').doc(challengeId).set({
      challengeId,
      lookupCodeUpper: rawCode,
      deliveryMode,
      phoneHash: '',
      otpHash: '',
      otpSalt: '',
      prescriptionId: '',
      sendCount: 0,
      attempts: 0,
      maxAttempts: 5,
      consumed: false,
      expiresAt: admin.firestore.Timestamp.fromMillis(expiresAtMs),
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    return {
      challengeId,
      deliveryMode,
      expiresAtIso: new Date(expiresAtMs).toISOString(),
    };
  }
);

/**
 * Step 2: Register phone verification or dispatch OTP via server-side SMS webhook.
 * Never logs OTP or confirms prescription existence prior to OTP verification.
 */
export const sendPatientLookupOtp = onCall(
  { region: REGION, cors: true },
  async (request) => {
    const ipHash = getClientIpHash(request.rawRequest);
    const ipAllowed = await consumeRateLimit(`otp_send_ip_${ipHash}`, 10, LOOKUP_WINDOW_MS);
    if (!ipAllowed) {
      throw new HttpsError(
        'resource-exhausted',
        'Quá nhiều yêu cầu gửi OTP. Vui lòng thử lại sau 15 phút.'
      );
    }

    const challengeId =
      typeof request.data?.challengeId === 'string' ? request.data.challengeId.trim() : '';
    const rawPhone =
      typeof request.data?.phoneNumber === 'string' ? request.data.phoneNumber.trim() : '';
    const normalizedPhone = normalizePhoneVN(rawPhone);

    if (!/^[a-f0-9]{32}$/.test(challengeId)) {
      throw new HttpsError('invalid-argument', 'Phiên yêu cầu OTP không hợp lệ hoặc đã hết hạn.');
    }
    if (!isValidVNPhone(normalizedPhone)) {
      throw new HttpsError(
        'invalid-argument',
        'Số điện thoại không hợp lệ. Vui lòng nhập số điện thoại Việt Nam gồm 10–11 chữ số.'
      );
    }

    const challengeRef = db.collection('patientLookupChallenges').doc(challengeId);
    const challengeSnap = await challengeRef.get();
    if (!challengeSnap.exists) {
      throw new HttpsError('failed-precondition', 'Phiên xác thực đã hết hạn. Vui lòng tra cứu lại.');
    }

    const challenge = challengeSnap.data()!;
    const now = Date.now();
    const expiresAtMs = challenge.expiresAt?.toMillis ? challenge.expiresAt.toMillis() : 0;
    if (challenge.consumed === true || now > expiresAtMs) {
      throw new HttpsError('failed-precondition', 'Phiên xác thực đã hết hạn. Vui lòng tra cứu lại.');
    }
    if (Number(challenge.sendCount ?? 0) >= 3) {
      throw new HttpsError(
        'resource-exhausted',
        'Đã vượt quá số lần gửi lại OTP cho phiên này. Vui lòng tạo phiên tra cứu mới.'
      );
    }

    const phoneHash = sha256Hex(`phone:${normalizedPhone}`);
    const e164Phone = `+84${normalizedPhone.slice(1)}`;
    const webhookUrl = process.env.SMS_OTP_WEBHOOK_URL?.trim();

    if (!webhookUrl) {
      await challengeRef.update({
        phoneHash,
        sendCount: Number(challenge.sendCount ?? 0) + 1,
      });
      return {
        ok: true,
        deliveryMode: 'firebase_phone' as const,
        e164Phone,
      };
    }

    // Server-side SMS Gateway OTP mode (only sends when lookupCode AND phone match a real prescription)
    const rxDoc = await findPrescriptionByLookupOrCode(String(challenge.lookupCodeUpper ?? ''));
    const rx = rxDoc?.data();
    const registeredPhone = normalizePhoneVN(String(rx?.patientPhone ?? rx?.contactPhone ?? ''));

    if (rxDoc && registeredPhone && safeEquals(registeredPhone, normalizedPhone)) {
      const otpCode = String(crypto.randomInt(100000, 1000000));
      const otpSalt = crypto.randomBytes(16).toString('hex');
      const otpHash = hmacSha256Hex(otpSalt, otpCode);

      await challengeRef.update({
        phoneHash,
        otpHash,
        otpSalt,
        prescriptionId: rxDoc.id,
        sendCount: Number(challenge.sendCount ?? 0) + 1,
      });

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (process.env.SMS_OTP_WEBHOOK_TOKEN) {
        headers.Authorization = `Bearer ${process.env.SMS_OTP_WEBHOOK_TOKEN}`;
      }

      const smsRes = await fetch(webhookUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          to: e164Phone,
          message: `AN LAO HOSPITAL: Ma xac thuc tra cuu don thuoc cua ban la ${otpCode}. Co hieu luc trong 5 phut. Khong chia se ma nay.`,
        }),
      });
      if (!smsRes.ok) {
        throw new HttpsError(
          'unavailable',
          'Không thể gửi mã OTP qua cổng SMS lúc này. Vui lòng thử lại sau.'
        );
      }
    } else {
      // Anti-enumeration: increment sendCount and return identical neutral response
      await challengeRef.update({
        phoneHash,
        sendCount: Number(challenge.sendCount ?? 0) + 1,
      });
    }

    return {
      ok: true,
      deliveryMode: 'sms_webhook' as const,
    };
  }
);

/**
 * Step 3: Verify OTP (Firebase Phone Auth ID token or server SMS OTP) and issue short-lived lookup session.
 */
export const verifyPatientLookupOtp = onCall(
  { region: REGION, cors: true },
  async (request) => {
    const ipHash = getClientIpHash(request.rawRequest);
    const verifyAllowed = await consumeRateLimit(`otp_verify_ip_${ipHash}`, 10, LOOKUP_WINDOW_MS);
    if (!verifyAllowed) {
      throw new HttpsError(
        'resource-exhausted',
        'Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.'
      );
    }

    const challengeId =
      typeof request.data?.challengeId === 'string' ? request.data.challengeId.trim() : '';
    const otpInput = typeof request.data?.otp === 'string' ? request.data.otp.trim() : '';
    const firebasePhoneIdToken =
      typeof request.data?.firebasePhoneIdToken === 'string'
        ? request.data.firebasePhoneIdToken.trim()
        : '';

    if (!/^[a-f0-9]{32}$/.test(challengeId)) {
      throw new HttpsError('invalid-argument', 'Phiên xác thực không hợp lệ.');
    }

    const challengeRef = db.collection('patientLookupChallenges').doc(challengeId);
    const challengeSnap = await challengeRef.get();
    if (!challengeSnap.exists) {
      throw new HttpsError('permission-denied', GENERIC_LOOKUP_AUTH_ERROR);
    }

    const challenge = challengeSnap.data()!;
    const now = Date.now();
    const expiresAtMs = challenge.expiresAt?.toMillis ? challenge.expiresAt.toMillis() : 0;
    const attempts = Number(challenge.attempts ?? 0);
    const maxAttempts = Number(challenge.maxAttempts ?? 5);

    if (challenge.consumed === true || now > expiresAtMs || attempts >= maxAttempts) {
      throw new HttpsError(
        'permission-denied',
        'Phiên xác thực đã hết hạn hoặc vượt quá số lần thử sai. Vui lòng tra cứu lại.'
      );
    }

    // Increment attempt counter upfront
    await challengeRef.update({
      attempts: attempts + 1,
      consumed: attempts + 1 >= maxAttempts,
    });

    let verifiedRxDoc: admin.firestore.DocumentSnapshot | null = null;

    if (challenge.deliveryMode === 'firebase_phone') {
      if (!firebasePhoneIdToken) {
        throw new HttpsError('invalid-argument', 'Thiếu mã xác thực OTP điện thoại.');
      }
      let decoded: admin.auth.DecodedIdToken;
      try {
        decoded = await admin.auth().verifyIdToken(firebasePhoneIdToken);
      } catch {
        throw new HttpsError('permission-denied', GENERIC_LOOKUP_AUTH_ERROR);
      }

      const authTimeSec = Number(decoded.auth_time ?? 0);
      if (
        decoded.firebase?.sign_in_provider !== 'phone' ||
        typeof decoded.phone_number !== 'string' ||
        !authTimeSec ||
        Date.now() / 1000 - authTimeSec > 900
      ) {
        throw new HttpsError('permission-denied', GENERIC_LOOKUP_AUTH_ERROR);
      }

      const verifiedPhone = normalizePhoneVN(decoded.phone_number);
      const rxDoc = await findPrescriptionByLookupOrCode(String(challenge.lookupCodeUpper ?? ''));
      const rx = rxDoc?.data();
      const registeredPhone = normalizePhoneVN(String(rx?.patientPhone ?? rx?.contactPhone ?? ''));

      if (
        !rxDoc ||
        !registeredPhone ||
        !isValidVNPhone(verifiedPhone) ||
        !safeEquals(registeredPhone, verifiedPhone)
      ) {
        throw new HttpsError('permission-denied', GENERIC_LOOKUP_AUTH_ERROR);
      }
      verifiedRxDoc = rxDoc;
    } else {
      if (!/^\d{6}$/.test(otpInput)) {
        throw new HttpsError('invalid-argument', 'Mã OTP phải gồm đúng 6 chữ số.');
      }
      const expectedHash = String(challenge.otpHash ?? '');
      const salt = String(challenge.otpSalt ?? '');
      const rxId = String(challenge.prescriptionId ?? '');
      if (!expectedHash || !salt || !rxId) {
        throw new HttpsError('permission-denied', GENERIC_LOOKUP_AUTH_ERROR);
      }
      const candidateHash = hmacSha256Hex(salt, otpInput);
      if (!safeEquals(candidateHash, expectedHash)) {
        throw new HttpsError('permission-denied', GENERIC_LOOKUP_AUTH_ERROR);
      }

      const rxSnap = await db.collection('prescriptions').doc(rxId).get();
      if (!rxSnap.exists) {
        throw new HttpsError('permission-denied', GENERIC_LOOKUP_AUTH_ERROR);
      }
      verifiedRxDoc = rxSnap;
    }

    // Verification succeeded: mark challenge consumed and create expiring lookup session
    const sessionId = crypto.randomBytes(16).toString('hex');
    const sessionSecret = crypto.randomBytes(32).toString('hex');
    const sessionExpiresMs = Date.now() + SESSION_TTL_MS;

    await Promise.all([
      challengeRef.update({ consumed: true }),
      db.collection('patientLookupSessions').doc(sessionId).set({
        sessionId,
        tokenHash: sha256Hex(sessionSecret),
        prescriptionId: verifiedRxDoc.id,
        revoked: false,
        expiresAt: admin.firestore.Timestamp.fromMillis(sessionExpiresMs),
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      }),
    ]);

    const itemsSnap = await db
      .collection('prescriptionItems')
      .where('prescriptionId', '==', verifiedRxDoc.id)
      .limit(50)
      .get();

    return {
      sessionToken: `${sessionId}.${sessionSecret}`,
      expiresAtIso: new Date(sessionExpiresMs).toISOString(),
      ...buildVerifiedPrescriptionPayload(verifiedRxDoc, itemsSnap),
    };
  }
);

/**
 * Fetch prescription details strictly for an active, verified lookup session.
 */
export const getPatientPrescriptionBySession = onCall(
  { region: REGION, cors: true },
  async (request) => {
    const token = typeof request.data?.sessionToken === 'string' ? request.data.sessionToken.trim() : '';
    const [sessionId, sessionSecret] = token.split('.');
    if (!sessionId || !sessionSecret || !/^[a-f0-9]{32}$/.test(sessionId) || !/^[a-f0-9]{64}$/.test(sessionSecret)) {
      throw new HttpsError('unauthenticated', 'Phiên tra cứu không hợp lệ hoặc đã hết hạn.');
    }

    const sessionSnap = await db.collection('patientLookupSessions').doc(sessionId).get();
    if (!sessionSnap.exists) {
      throw new HttpsError('unauthenticated', 'Phiên tra cứu đã hết hạn. Vui lòng xác thực lại.');
    }

    const session = sessionSnap.data()!;
    const expiresAtMs = session.expiresAt?.toMillis ? session.expiresAt.toMillis() : 0;
    if (
      session.revoked === true ||
      Date.now() > expiresAtMs ||
      !safeEquals(sha256Hex(sessionSecret), String(session.tokenHash ?? ''))
    ) {
      throw new HttpsError('unauthenticated', 'Phiên tra cứu đã hết hạn. Vui lòng xác thực lại.');
    }

    const rxDoc = await db.collection('prescriptions').doc(String(session.prescriptionId)).get();
    if (!rxDoc.exists) {
      throw new HttpsError('not-found', 'Không tìm thấy đơn thuốc.');
    }

    const itemsSnap = await db
      .collection('prescriptionItems')
      .where('prescriptionId', '==', rxDoc.id)
      .limit(50)
      .get();

    return {
      expiresAtIso: new Date(expiresAtMs).toISOString(),
      ...buildVerifiedPrescriptionPayload(rxDoc, itemsSnap),
    };
  }
);

/**
 * Explicitly revoke an active patient lookup session.
 */
export const revokePatientLookupSession = onCall(
  { region: REGION, cors: true },
  async (request) => {
    const token = typeof request.data?.sessionToken === 'string' ? request.data.sessionToken.trim() : '';
    const [sessionId, sessionSecret] = token.split('.');
    if (!sessionId || !sessionSecret || !/^[a-f0-9]{32}$/.test(sessionId) || !/^[a-f0-9]{64}$/.test(sessionSecret)) {
      return { ok: true };
    }

    const sessionRef = db.collection('patientLookupSessions').doc(sessionId);
    const snap = await sessionRef.get();
    if (snap.exists && safeEquals(sha256Hex(sessionSecret), String(snap.data()?.tokenHash ?? ''))) {
      await sessionRef.update({ revoked: true });
    }
    return { ok: true };
  }
);

/**
 * Legacy 3-factor lookup (prescriptionCode + patientCode + lookupCode) preserved with rate limiting
 * and non-enumerating generic error message.
 */
export const lookupPrescriptionByPatientCode = onCall(
  { region: REGION, cors: true },
  async (request) => {
    const ipHash = getClientIpHash(request.rawRequest);
    const allowed = await consumeRateLimit(`legacy_lookup_${ipHash}`, 10, LOOKUP_WINDOW_MS);
    if (!allowed) {
      throw new HttpsError(
        'resource-exhausted',
        'Bạn đã thực hiện quá nhiều lần tra cứu. Vui lòng thử lại sau 15 phút.'
      );
    }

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
      throw new HttpsError('permission-denied', GENERIC_LOOKUP_AUTH_ERROR);
    }

    const rxDoc = rxQuery.docs[0];
    const rx = rxDoc.data();

    if (typeof rx.lookupCode !== 'string' || !safeEquals(rx.lookupCode.toUpperCase(), lookupCode)) {
      throw new HttpsError('permission-denied', GENERIC_LOOKUP_AUTH_ERROR);
    }

    const itemsSnap = await db
      .collection('prescriptionItems')
      .where('prescriptionId', '==', rxDoc.id)
      .limit(50)
      .get();

    return buildVerifiedPrescriptionPayload(rxDoc, itemsSnap);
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

