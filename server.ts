import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response } from 'express';
import dotenv from 'dotenv';

dotenv.config();

interface FirebaseAppletConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId?: string;
}

interface LookupSession {
  sessionId: string;
  tokenHash: string;
  matchedHash: string;
  revoked: boolean;
  expiresAtMs: number;
}

interface RateBucket {
  count: number;
  resetAtMs: number;
}

interface FailureLockBucket {
  failures: number;
  windowResetAtMs: number;
  lockedUntilMs: number;
}

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf8')) as FirebaseAppletConfig;

const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
const FIREBASE_API_KEY = firebaseConfig.apiKey;
const FIRESTORE_DATABASE_ID = firebaseConfig.firestoreDatabaseId || '(default)';

const RATE_WINDOW_MS = 15 * 60 * 1000;
const IP_LOCKOUT_MS = 10 * 60 * 1000;
const CODE_LOCKOUT_MS = 15 * 60 * 1000;
const MAX_IP_REQUESTS_PER_WINDOW = 15;
const MAX_FAILED_ATTEMPTS_BEFORE_LOCK = 5;
const BURST_MIN_INTERVAL_MS = 700;
const SESSION_TTL_MS = 15 * 60 * 1000;

const GENERIC_LOOKUP_ERROR =
  'Thông tin tra cứu không chính xác hoặc đơn thuốc không khả dụng. Vui lòng kiểm tra lại mã tra cứu đơn thuốc và số điện thoại đã đăng ký.';

const rateBuckets = new Map<string, RateBucket>();
const ipFailureLocks = new Map<string, FailureLockBucket>();
const codeFailureLocks = new Map<string, FailureLockBucket>();
const lastRequestByIp = new Map<string, number>();
const sessions = new Map<string, LookupSession>();

// Periodic cleanup of expired in-memory tracking tables
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of rateBuckets.entries()) {
    if (now > v.resetAtMs) rateBuckets.delete(k);
  }
  for (const [k, v] of ipFailureLocks.entries()) {
    if (now > v.windowResetAtMs && now > v.lockedUntilMs) ipFailureLocks.delete(k);
  }
  for (const [k, v] of codeFailureLocks.entries()) {
    if (now > v.windowResetAtMs && now > v.lockedUntilMs) codeFailureLocks.delete(k);
  }
  for (const [k, ts] of lastRequestByIp.entries()) {
    if (now - ts > RATE_WINDOW_MS) lastRequestByIp.delete(k);
  }
  for (const [k, v] of sessions.entries()) {
    if (now > v.expiresAtMs || v.revoked) sessions.delete(k);
  }
}, 5 * 60 * 1000).unref();

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function safeEquals(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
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

function maskPhone(normalized: string): string {
  if (normalized.length < 7) return '***';
  return `${normalized.slice(0, 3)}****${normalized.slice(-3)}`;
}

function maskLookupCode(codeUpper: string): string {
  if (codeUpper.length <= 4) return '****';
  return `${codeUpper.slice(0, 2)}***${codeUpper.slice(-2)}`;
}

function getClientIpHash(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  const firstFwd = Array.isArray(fwd) ? fwd[0] : typeof fwd === 'string' ? fwd.split(',')[0] : '';
  const rawIp = (firstFwd || req.ip || 'unknown').trim();
  return sha256Hex(`ip:${rawIp}`).slice(0, 32);
}

function logLookupEvent(entry: {
  ipHash: string;
  maskedCode: string;
  maskedPhone: string;
  outcome: 'SUCCESS' | 'FAILED' | 'LOCKED' | 'RATE_LIMITED' | 'BLOCKED_BOT' | 'INVALID_INPUT';
}) {
  // Never log full phone numbers, full lookup codes, or patient PII
  console.info(
    `[PATIENT_LOOKUP] ts=${new Date().toISOString()} ip=${entry.ipHash.slice(0, 10)} code=${entry.maskedCode} phone=${entry.maskedPhone} outcome=${entry.outcome}`
  );
}

function consumeRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const existing = rateBuckets.get(key);
  if (!existing || now > existing.resetAtMs) {
    rateBuckets.set(key, { count: 1, resetAtMs: now + windowMs });
    return true;
  }
  if (existing.count >= maxRequests) {
    return false;
  }
  existing.count += 1;
  return true;
}

function getRemainingLockMinutes(map: Map<string, FailureLockBucket>, key: string): number {
  const bucket = map.get(key);
  if (!bucket) return 0;
  const remainingMs = bucket.lockedUntilMs - Date.now();
  if (remainingMs <= 0) return 0;
  return Math.max(1, Math.ceil(remainingMs / 60000));
}

function recordFailedAttempt(
  map: Map<string, FailureLockBucket>,
  key: string,
  lockDurationMs: number
): number {
  const now = Date.now();
  const existing = map.get(key);
  if (!existing || now > existing.windowResetAtMs) {
    map.set(key, {
      failures: 1,
      windowResetAtMs: now + RATE_WINDOW_MS,
      lockedUntilMs: 0,
    });
    return 0;
  }

  existing.failures += 1;
  if (existing.failures >= MAX_FAILED_ATTEMPTS_BEFORE_LOCK) {
    existing.lockedUntilMs = now + lockDurationMs;
    return Math.max(1, Math.ceil(lockDurationMs / 60000));
  }
  return 0;
}

async function applyMinDelay(startedAtMs: number, minMs = 180): Promise<void> {
  const elapsed = Date.now() - startedAtMs;
  if (elapsed < minMs) {
    await new Promise((resolve) => setTimeout(resolve, minMs - elapsed));
  }
}

function computeCandidateHashes(codeOrLookupUpper: string, normalizedPhone: string): string[] {
  const cleanCode = codeOrLookupUpper.trim().toUpperCase();
  return [
    sha256Hex(`ALH_LOOKUP_V2|${cleanCode}|${normalizedPhone}`),
    sha256Hex(`ALH_CODE_V2|${cleanCode}|${normalizedPhone}`),
  ];
}

interface FirestoreRestValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  timestampValue?: string;
  nullValue?: null;
  arrayValue?: { values?: FirestoreRestValue[] };
  mapValue?: { fields?: Record<string, FirestoreRestValue> };
}

function decodeFirestoreValue(val: FirestoreRestValue | undefined): unknown {
  if (!val) return null;
  if ('stringValue' in val) return val.stringValue ?? '';
  if ('integerValue' in val) return Number(val.integerValue ?? 0);
  if ('doubleValue' in val) return Number(val.doubleValue ?? 0);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('timestampValue' in val) return val.timestampValue ?? null;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    return (val.arrayValue?.values ?? []).map((item) => decodeFirestoreValue(item));
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    const fields = val.mapValue?.fields ?? {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return null;
}

function decodeFirestoreDocument(fields: Record<string, FirestoreRestValue>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeFirestoreValue(v);
  }
  return out;
}

async function fetchLookupIndexDoc(lookupHash: string): Promise<Record<string, unknown> | null> {
  if (!/^[a-f0-9]{64}$/.test(lookupHash)) return null;
  const dbSegment = encodeURIComponent(FIRESTORE_DATABASE_ID);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_PROJECT_ID)}/databases/${dbSegment}/documents/patientLookupIndex/${lookupHash}?key=${encodeURIComponent(FIREBASE_API_KEY)}`;

  const res = await fetch(url, { method: 'GET' });
  if (res.status === 404 || res.status === 403) {
    return null;
  }
  if (!res.ok) {
    throw new Error(`Firestore REST error: ${res.status}`);
  }
  const json = (await res.json()) as { fields?: Record<string, FirestoreRestValue> };
  if (!json.fields) return null;
  return decodeFirestoreDocument(json.fields);
}

async function findLookupIndexByCodeAndPhone(
  codeOrLookupUpper: string,
  normalizedPhone: string
): Promise<{ hash: string; data: Record<string, unknown> } | null> {
  const candidates = computeCandidateHashes(codeOrLookupUpper, normalizedPhone);
  for (const hash of candidates) {
    const docData = await fetchLookupIndexDoc(hash);
    if (docData) {
      return { hash, data: docData };
    }
  }
  return null;
}

function formatMinimizedPayload(docData: Record<string, unknown>) {
  const rawItems = Array.isArray(docData.items) ? docData.items : [];
  const items = rawItems.map((entry) => {
    const it = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
    return {
      id: String(it.id ?? ''),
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

  // Data minimization: omit high-sensitivity ID numbers, BHYT numbers, full home address, and mask phone
  const rawContact = normalizePhoneVN(String(docData.contactPhone ?? ''));
  const maskedContact = isValidVNPhone(rawContact)
    ? maskPhone(rawContact)
    : String(docData.facilityPhone ?? '');

  return {
    prescription: {
      id: String(docData.prescriptionId ?? ''),
      code: String(docData.code ?? ''),
      prescriptionType: String(docData.prescriptionType ?? 'C'),
      facilityCode: String(docData.facilityCode ?? ''),
      facilityName: String(docData.facilityName ?? 'Bệnh viện Đa khoa Quốc tế An Lão'),
      facilityAddress:
        !docData.facilityAddress ||
        String(docData.facilityAddress).includes('189 Hoàng Thiết Tâm')
          ? 'Thôn Câu Hạ A, xã An Quang, TP. Hải Phòng'
          : String(docData.facilityAddress),
      facilityPhone: String(docData.facilityPhone || '0225.3922.666'),
      patientCode: String(docData.patientCode ?? ''),
      patientName: String(docData.patientName ?? ''),
      patientIdNumber: '',
      patientDob: String(docData.patientDob ?? ''),
      patientWeight: String(docData.patientWeight ?? ''),
      patientGender: String(docData.patientGender ?? ''),
      patientInsuranceCode: '',
      patientAddress: '',
      guardianName: String(docData.guardianName ?? ''),
      department: String(docData.department ?? ''),
      doctorCode: String(docData.doctorCode ?? ''),
      doctorName: String(docData.doctorName ?? ''),
      diagnosis: String(docData.diagnosis ?? ''),
      status: String(docData.status ?? 'pending'),
      prescribedAtIso: docData.prescribedAtIso ? String(docData.prescribedAtIso) : null,
      dispensedAtIso: docData.dispensedAtIso ? String(docData.dispensedAtIso) : null,
      acceptedByName: String(docData.acceptedByName ?? ''),
      dispensedByName: String(docData.dispensedByName ?? ''),
      notes: String(docData.notes ?? ''),
      dietAdvice: String(docData.dietAdvice ?? ''),
      lifestyleAdvice: String(docData.lifestyleAdvice ?? ''),
      followUpAdvice: String(docData.followUpAdvice ?? ''),
      purchaseDeadline: String(docData.purchaseDeadline ?? ''),
      contactPhone: maskedContact,
      pharmacistNote: String(docData.pharmacistNote ?? ''),
    },
    items,
  };
}

function getBearerToken(req: Request): string {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const bodyToken =
    req.body && typeof req.body.sessionToken === 'string' ? req.body.sessionToken.trim() : '';
  return bodyToken;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '32kb' }));

  // Direct 2-factor lookup: Mã tra cứu đơn thuốc + Số điện thoại đăng ký (no SMS OTP)
  app.post('/api/patient-lookup/query', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    const ipHash = getClientIpHash(req);
    const rawCode =
      typeof req.body?.lookupCode === 'string' ? req.body.lookupCode.trim().toUpperCase() : '';
    const rawPhone =
      typeof req.body?.phoneNumber === 'string' ? req.body.phoneNumber.trim() : '';
    const honeypot = typeof req.body?.website === 'string' ? req.body.website.trim() : '';
    const normalizedPhone = normalizePhoneVN(rawPhone);
    const maskedCode = maskLookupCode(rawCode);
    const maskedPhone = maskPhone(normalizedPhone);

    // 1. Anti-automation header & honeypot guard
    if (req.headers['x-requested-with'] !== 'AnLaoHospitalLookup' || honeypot.length > 0) {
      recordFailedAttempt(ipFailureLocks, ipHash, IP_LOCKOUT_MS);
      logLookupEvent({ ipHash, maskedCode, maskedPhone, outcome: 'BLOCKED_BOT' });
      await applyMinDelay(startedAt);
      res.status(403).json({ error: GENERIC_LOOKUP_ERROR });
      return;
    }

    // 2. Burst anti-automation throttle
    const now = Date.now();
    const lastTs = lastRequestByIp.get(ipHash) ?? 0;
    if (now - lastTs < BURST_MIN_INTERVAL_MS) {
      logLookupEvent({ ipHash, maskedCode, maskedPhone, outcome: 'RATE_LIMITED' });
      res.status(429).json({
        error: 'Thao tác quá nhanh. Vui lòng chờ vài giây rồi thử lại.',
      });
      return;
    }
    lastRequestByIp.set(ipHash, now);

    // 3. Temporary IP lockout check
    const ipLockMin = getRemainingLockMinutes(ipFailureLocks, ipHash);
    if (ipLockMin > 0) {
      logLookupEvent({ ipHash, maskedCode, maskedPhone, outcome: 'LOCKED' });
      res.status(429).json({
        error: `Bạn đã nhập sai nhiều lần. Vui lòng thử lại sau khoảng ${ipLockMin} phút.`,
      });
      return;
    }

    // 4. IP sliding window traffic limit
    if (!consumeRateLimit(`query_ip_${ipHash}`, MAX_IP_REQUESTS_PER_WINDOW, RATE_WINDOW_MS)) {
      logLookupEvent({ ipHash, maskedCode, maskedPhone, outcome: 'RATE_LIMITED' });
      res.status(429).json({
        error: 'Bạn đã thực hiện quá nhiều lượt tra cứu trong thời gian ngắn. Vui lòng thử lại sau 15 phút.',
      });
      return;
    }

    // 5. Input format validation (explicitly disallow patient code BN-... as lookup code)
    if (!rawCode) {
      logLookupEvent({ ipHash, maskedCode, maskedPhone, outcome: 'INVALID_INPUT' });
      res.status(400).json({ error: 'Vui lòng nhập Mã tra cứu đơn thuốc.' });
      return;
    }
    if (rawCode.startsWith('BN-')) {
      logLookupEvent({ ipHash, maskedCode, maskedPhone, outcome: 'INVALID_INPUT' });
      res.status(400).json({
        error:
          'Vui lòng nhập Mã tra cứu đơn thuốc (hoặc Mã đơn thuốc trên phiếu), không dùng Mã bệnh nhân (BN-...).',
      });
      return;
    }
    if (rawCode.length < 6 || rawCode.length > 40 || !/^[A-Z0-9-]+$/.test(rawCode)) {
      logLookupEvent({ ipHash, maskedCode, maskedPhone, outcome: 'INVALID_INPUT' });
      res.status(400).json({
        error: 'Mã tra cứu đơn thuốc không đúng định dạng (6–40 ký tự chữ, số hoặc dấu gạch ngang).',
      });
      return;
    }
    if (!isValidVNPhone(normalizedPhone)) {
      logLookupEvent({ ipHash, maskedCode, maskedPhone, outcome: 'INVALID_INPUT' });
      res.status(400).json({
        error: 'Số điện thoại không hợp lệ. Vui lòng nhập số điện thoại Việt Nam gồm 10–11 chữ số.',
      });
      return;
    }

    // 6. Per-lookup-code temporary lockout check (stops distributed brute-force against one code)
    const codeKey = sha256Hex(`code:${rawCode}`).slice(0, 32);
    const codeLockMin = getRemainingLockMinutes(codeFailureLocks, codeKey);
    if (codeLockMin > 0) {
      logLookupEvent({ ipHash, maskedCode, maskedPhone, outcome: 'LOCKED' });
      res.status(429).json({
        error: `Mã tra cứu này tạm thời bị khóa do nhập sai nhiều lần. Vui lòng thử lại sau khoảng ${codeLockMin} phút.`,
      });
      return;
    }

    // 7. Verify exact 2-factor match against Firestore patientLookupIndex
    try {
      const matched = await findLookupIndexByCodeAndPhone(rawCode, normalizedPhone);

      if (!matched) {
        const ipLockedNow = recordFailedAttempt(ipFailureLocks, ipHash, IP_LOCKOUT_MS);
        const codeLockedNow = recordFailedAttempt(codeFailureLocks, codeKey, CODE_LOCKOUT_MS);
        logLookupEvent({ ipHash, maskedCode, maskedPhone, outcome: 'FAILED' });
        await applyMinDelay(startedAt);

        const lockMins = Math.max(ipLockedNow, codeLockedNow);
        if (lockMins > 0) {
          res.status(429).json({
            error: `Bạn đã nhập sai nhiều lần. Tạm khóa tra cứu trong ${lockMins} phút để bảo vệ thông tin y tế.`,
          });
          return;
        }

        res.status(403).json({ error: GENERIC_LOOKUP_ERROR });
        return;
      }

      // Success: clear failure counters for this IP/code and issue 15-minute session
      ipFailureLocks.delete(ipHash);
      codeFailureLocks.delete(codeKey);

      const sessionId = crypto.randomBytes(16).toString('hex');
      const sessionSecret = crypto.randomBytes(32).toString('hex');
      const expiresAtMs = Date.now() + SESSION_TTL_MS;

      sessions.set(sessionId, {
        sessionId,
        tokenHash: sha256Hex(sessionSecret),
        matchedHash: matched.hash,
        revoked: false,
        expiresAtMs,
      });

      logLookupEvent({ ipHash, maskedCode, maskedPhone, outcome: 'SUCCESS' });

      res.json({
        sessionToken: `${sessionId}.${sessionSecret}`,
        expiresAtIso: new Date(expiresAtMs).toISOString(),
        ...formatMinimizedPayload(matched.data),
      });
    } catch {
      res.status(503).json({
        error: 'Hệ thống tra cứu đang bận. Vui lòng thử lại sau ít phút.',
      });
    }
  });

  // Refresh active verified prescription session (reads fresh live status from Firestore)
  app.post('/api/patient-lookup/session', async (req: Request, res: Response) => {
    const token = getBearerToken(req);
    const [sessionId, sessionSecret] = token.split('.');
    if (
      !sessionId ||
      !sessionSecret ||
      !/^[a-f0-9]{32}$/.test(sessionId) ||
      !/^[a-f0-9]{64}$/.test(sessionSecret)
    ) {
      res.status(401).json({ error: 'Phiên tra cứu không hợp lệ hoặc đã hết hạn.' });
      return;
    }

    const session = sessions.get(sessionId);
    if (
      !session ||
      session.revoked ||
      Date.now() > session.expiresAtMs ||
      !safeEquals(sha256Hex(sessionSecret), session.tokenHash)
    ) {
      res.status(401).json({ error: 'Phiên tra cứu đã hết hạn. Vui lòng tra cứu lại.' });
      return;
    }

    try {
      const freshDoc = await fetchLookupIndexDoc(session.matchedHash);
      if (!freshDoc) {
        res.status(404).json({ error: 'Đơn thuốc không còn khả dụng.' });
        return;
      }
      res.json({
        expiresAtIso: new Date(session.expiresAtMs).toISOString(),
        ...formatMinimizedPayload(freshDoc),
      });
    } catch {
      res.status(503).json({ error: 'Không thể cập nhật trạng thái đơn thuốc lúc này.' });
    }
  });

  // Explicit logout / revoke session
  app.post('/api/patient-lookup/revoke', (req: Request, res: Response) => {
    const token = getBearerToken(req);
    const [sessionId, sessionSecret] = token.split('.');
    if (
      sessionId &&
      sessionSecret &&
      /^[a-f0-9]{32}$/.test(sessionId) &&
      /^[a-f0-9]{64}$/.test(sessionSecret)
    ) {
      const session = sessions.get(sessionId);
      if (session && safeEquals(sha256Hex(sessionSecret), session.tokenHash)) {
        session.revoked = true;
        sessions.delete(sessionId);
      }
    }
    res.json({ ok: true });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`An Lao Hospital server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
