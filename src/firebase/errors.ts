import { auth, FIREBASE_PROJECT_ID } from './config';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function extractFriendlyFirebaseError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  try {
    const parsed = JSON.parse(raw) as FirestoreErrorInfo;
    if (parsed?.error) {
      if (parsed.error.includes('permission-denied') || parsed.error.includes('Missing or insufficient permissions')) {
        return `Không đủ quyền truy cập dữ liệu (${parsed.path ?? 'Firestore'}). Vui lòng kiểm tra vai trò tài khoản.`;
      }
      if (parsed.error.includes('Quota exceeded')) {
        return 'Hệ thống đã chạm giới hạn truy cập miễn phí trong ngày của Firestore.';
      }
      return parsed.error;
    }
  } catch {
    // not JSON
  }

  if (raw.includes('permission-denied') || raw.includes('Missing or insufficient permissions')) {
    return 'Bạn không có quyền thực hiện thao tác này theo quy định phân quyền.';
  }
  if (raw.includes('the client is offline')) {
    return 'Không thể kết nối máy chủ Firebase. Vui lòng kiểm tra kết nối mạng.';
  }
  if (raw.includes('auth/unauthorized-domain')) {
    const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
    return `Tên miền hiện tại (${currentHost || 'preview domain'}) chưa được thêm vào Authorized domains của dự án ${FIREBASE_PROJECT_ID} trong Firebase Authentication → Settings.`;
  }
  if (raw.includes('auth/popup-blocked')) {
    return 'Trình duyệt đã chặn cửa sổ đăng nhập Google (popup). Vui lòng cho phép popup rồi thử lại.';
  }
  if (raw.includes('auth/popup-closed-by-user')) {
    return 'Cửa sổ đăng nhập Google đã bị đóng trước khi hoàn tất.';
  }
  if (raw.includes('auth/operation-not-allowed')) {
    return 'Phương thức đăng nhập Email/Mật khẩu chưa được bật trên Firebase Console. Vui lòng dùng Đăng nhập Google hoặc kích hoạt Email/Password trong Firebase Authentication.';
  }
  if (raw.includes('auth/invalid-credential') || raw.includes('auth/wrong-password') || raw.includes('auth/user-not-found')) {
    return 'Email hoặc mật khẩu không chính xác.';
  }
  if (raw.includes('auth/email-already-in-use')) {
    return 'Địa chỉ email này đã được sử dụng cho một tài khoản khác.';
  }
  if (raw.includes('auth/invalid-email')) {
    return 'Định dạng địa chỉ email không hợp lệ.';
  }
  if (raw.includes('auth/weak-password')) {
    return 'Mật khẩu quá yếu. Vui lòng nhập mật khẩu có tối thiểu 6 ký tự.';
  }
  if (raw.includes('auth/requires-recent-login')) {
    return 'Phiên đăng nhập đã lâu. Vui lòng đăng xuất và đăng nhập lại trước khi thay đổi email hoặc mật khẩu.';
  }
  return raw;
}
