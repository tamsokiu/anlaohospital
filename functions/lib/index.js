"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.provisionDemoAccounts = exports.lookupPrescriptionByPatientCode = exports.onUserProfileChanged = exports.syncUserClaims = void 0;
const crypto = __importStar(require("crypto"));
const admin = __importStar(require("firebase-admin"));
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const firestore_2 = require("firebase-functions/v2/firestore");
if (!admin.apps.length) {
    admin.initializeApp();
}
const FIRESTORE_DATABASE_ID = process.env.FIRESTORE_DATABASE_ID || 'ai-studio-e16ab317-00ef-40a9-af85-3f833c54d7a9';
const db = FIRESTORE_DATABASE_ID && FIRESTORE_DATABASE_ID !== '(default)'
    ? (0, firestore_1.getFirestore)(admin.app(), FIRESTORE_DATABASE_ID)
    : (0, firestore_1.getFirestore)(admin.app());
const REGION = 'asia-southeast1';
const ALLOWED_ROLES = new Set(['admin', 'doctor', 'pharmacist', 'manager']);
function safeEquals(a, b) {
    const hashA = crypto.createHash('sha256').update(a).digest();
    const hashB = crypto.createHash('sha256').update(b).digest();
    return crypto.timingSafeEqual(hashA, hashB);
}
/**
 * Server-side Custom Claims synchronization when Admin updates user roles/status.
 */
exports.syncUserClaims = (0, https_1.onCall)({ region: REGION }, async (request) => {
    if (!request.auth || request.auth.token.email_verified !== true) {
        throw new https_1.HttpsError('unauthenticated', 'Yêu cầu đăng nhập và xác minh email.');
    }
    const callerSnap = await db.collection('users').doc(request.auth.uid).get();
    if (!callerSnap.exists) {
        throw new https_1.HttpsError('permission-denied', 'Không tìm thấy hồ sơ quản trị.');
    }
    const caller = callerSnap.data();
    if (caller.role !== 'admin' || caller.isActive !== true) {
        throw new https_1.HttpsError('permission-denied', 'Chỉ Admin đang hoạt động mới được phân quyền.');
    }
    const targetUid = typeof request.data?.uid === 'string' ? request.data.uid.trim() : '';
    const role = typeof request.data?.role === 'string' ? request.data.role.trim() : '';
    const isActive = request.data?.isActive === true;
    if (!targetUid || targetUid.length > 128 || !ALLOWED_ROLES.has(role)) {
        throw new https_1.HttpsError('invalid-argument', 'Thông tin phân quyền không hợp lệ.');
    }
    await admin.auth().setCustomUserClaims(targetUid, { role, isActive });
    return { ok: true, uid: targetUid, role, isActive };
});
/**
 * Automatically mirror Firestore user role & active status to Firebase Auth Custom Claims.
 */
exports.onUserProfileChanged = (0, firestore_2.onDocumentWritten)({ document: 'users/{userId}', database: FIRESTORE_DATABASE_ID, region: REGION }, async (event) => {
    const after = event.data?.after;
    if (!after || !after.exists)
        return;
    const data = after.data();
    if (!data || data.isDemo === true)
        return;
    const uid = event.params.userId;
    const role = typeof data.role === 'string' && ALLOWED_ROLES.has(data.role) ? data.role : 'pending';
    const isBlocked = data.isBlocked === true || data.status === 'blocked';
    const isPending = role === 'pending' || data.status === 'pending';
    const isActive = !isBlocked && !isPending && data.isActive === true;
    try {
        await admin.auth().setCustomUserClaims(uid, { role, isActive });
    }
    catch {
        // User may not exist in Firebase Auth yet if pre-created
    }
});
/**
 * Patient Prescription Lookup via Cloud Function (Unauthenticated users NEVER read Firestore directly).
 * Requires exact prescriptionCode + patientCode + secret lookupCode printed on the prescription.
 * Clinical diagnosis and medicine details are NEVER returned without verifying lookupCode via safeEquals.
 */
exports.lookupPrescriptionByPatientCode = (0, https_1.onCall)({ region: REGION, cors: true }, async (request) => {
    const prescriptionCode = typeof request.data?.prescriptionCode === 'string'
        ? request.data.prescriptionCode.trim().toUpperCase()
        : '';
    const patientCode = typeof request.data?.patientCode === 'string'
        ? request.data.patientCode.trim().toUpperCase()
        : '';
    const lookupCode = typeof request.data?.lookupCode === 'string'
        ? request.data.lookupCode.trim().toUpperCase()
        : '';
    if (!prescriptionCode ||
        prescriptionCode.length > 40 ||
        !patientCode ||
        patientCode.length > 40 ||
        !lookupCode ||
        lookupCode.length < 6 ||
        lookupCode.length > 32) {
        throw new https_1.HttpsError('invalid-argument', 'Vui lòng nhập đầy đủ Mã đơn thuốc, Mã bệnh nhân và Mã tra cứu hợp lệ.');
    }
    const rxQuery = await db
        .collection('prescriptions')
        .where('code', '==', prescriptionCode)
        .where('patientCode', '==', patientCode)
        .limit(1)
        .get();
    if (rxQuery.empty) {
        throw new https_1.HttpsError('not-found', 'Không tìm thấy đơn thuốc khớp với thông tin đã nhập.');
    }
    const rxDoc = rxQuery.docs[0];
    const rx = rxDoc.data();
    if (typeof rx.lookupCode !== 'string' || !safeEquals(rx.lookupCode.toUpperCase(), lookupCode)) {
        throw new https_1.HttpsError('permission-denied', 'Mã tra cứu bảo mật không chính xác.');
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
            code: String(rx.code ?? ''),
            prescriptionType: String(rx.prescriptionType ?? 'C'),
            facilityName: String(rx.facilityName ?? 'Bệnh viện Đa khoa Quốc tế An Lão'),
            patientCode: String(rx.patientCode ?? ''),
            patientName: String(rx.patientName ?? ''),
            department: String(rx.department ?? ''),
            doctorName: String(rx.doctorName ?? ''),
            diagnosis: String(rx.diagnosis ?? ''),
            status: String(rx.status ?? 'pending'),
            prescribedAtIso: rx.prescribedAt?.toDate ? rx.prescribedAt.toDate().toISOString() : null,
            dispensedAtIso: rx.dispensedAt?.toDate ? rx.dispensedAt.toDate().toISOString() : null,
            notes: String(rx.notes ?? ''),
            dietAdvice: String(rx.dietAdvice ?? ''),
            lifestyleAdvice: String(rx.lifestyleAdvice ?? ''),
            followUpAdvice: String(rx.followUpAdvice ?? ''),
            purchaseDeadline: String(rx.purchaseDeadline ?? ''),
            pharmacistNote: String(rx.pharmacistNote ?? ''),
        },
        items,
    };
});
/**
 * Admin-only Cloud Function to provision 4 verified Firebase Auth demo accounts
 * (Admin, Doctor, Pharmacist, Manager) with server-side Custom Claims and Firestore user docs.
 */
exports.provisionDemoAccounts = (0, https_1.onCall)({ region: REGION, cors: true }, async (request) => {
    if (!request.auth || request.auth.token.email_verified !== true) {
        throw new https_1.HttpsError('unauthenticated', 'Yêu cầu đăng nhập bằng tài khoản đã xác minh email.');
    }
    const callerSnap = await db.collection('users').doc(request.auth.uid).get();
    const caller = callerSnap.data();
    if (!callerSnap.exists ||
        caller?.role !== 'admin' ||
        caller?.isActive !== true ||
        caller?.isBlocked === true ||
        caller?.status === 'pending' ||
        caller?.status === 'blocked') {
        throw new https_1.HttpsError('permission-denied', 'Chỉ Admin đang hoạt động mới được tạo tài khoản demo.');
    }
    const password = typeof request.data?.password === 'string' ? request.data.password : '';
    if (password.length < 8 || password.length > 64) {
        throw new https_1.HttpsError('invalid-argument', 'Mật khẩu tạm cho tài khoản demo phải từ 8 đến 64 ký tự.');
    }
    const rawAccounts = Array.isArray(request.data?.accounts)
        ? request.data.accounts
        : [];
    if (rawAccounts.length === 0 || rawAccounts.length > 6) {
        throw new https_1.HttpsError('invalid-argument', 'Danh sách tài khoản demo không hợp lệ.');
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const results = [];
    for (const item of rawAccounts) {
        const role = typeof item?.role === 'string' ? item.role.trim() : '';
        const email = typeof item?.email === 'string' ? item.email.trim().toLowerCase() : '';
        const displayName = typeof item?.displayName === 'string' ? item.displayName.trim().slice(0, 100) : '';
        const staffCode = typeof item?.staffCode === 'string' ? item.staffCode.trim().slice(0, 32) : '';
        const department = typeof item?.department === 'string' ? item.department.trim().slice(0, 100) : '';
        if (!ALLOWED_ROLES.has(role) || !emailRegex.test(email) || email.length > 160 || !displayName) {
            throw new https_1.HttpsError('invalid-argument', `Thông tin tài khoản demo không hợp lệ (${email || role}).`);
        }
        let uid = '';
        let status = 'created';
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
        }
        catch (err) {
            const code = err?.code ?? '';
            if (code !== 'auth/user-not-found') {
                throw new https_1.HttpsError('internal', `Không thể xử lý tài khoản ${email}.`);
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
        await userRef.set({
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
        }, { merge: true });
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
//# sourceMappingURL=index.js.map