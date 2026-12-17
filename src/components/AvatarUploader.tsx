import React, { useEffect, useRef, useState } from 'react';
import { Camera, Link2, RotateCcw, Upload, X } from 'lucide-react';
import { BLUEPRINT_LIMITS } from '../utils/validation';

export const DEFAULT_STAFF_AVATAR =
  '/src/assets/images/avatar_medical_staff_1797348745516.jpg';

const MAX_SOURCE_FILE_BYTES = 10 * 1024 * 1024; // 10 MB before client-side resize
const TARGET_AVATAR_PX = 192;
const SAFE_DATA_URL_MAX_CHARS = 95_000; // Well under 120,000 Firestore rules cap

export function validateAvatarUrlInput(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('data:image/')) {
    if (!/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
      return 'Định dạng ảnh không được hỗ trợ. Vui lòng chọn ảnh JPG, PNG hoặc WebP.';
    }
    if (trimmed.length > BLUEPRINT_LIMITS.AVATAR_URL_MAX) {
      return 'Dung lượng ảnh sau khi nén vẫn vượt giới hạn cho phép.';
    }
    return null;
  }
  if (/^https?:\/\/.+/i.test(trimmed) || trimmed.startsWith('/')) {
    if (trimmed.length > 500) {
      return 'Đường dẫn ảnh quá dài (tối đa 500 ký tự).';
    }
    return null;
  }
  return 'Đường dẫn ảnh phải bắt đầu bằng https:// hoặc http://.';
}

/**
 * Center-crops and resizes any uploaded image file to a crisp 192x192 JPEG data URL
 * so it can be safely stored in Firestore without requiring external bucket configuration.
 */
export async function compressAvatarFile(file: File): Promise<string> {
  if (!file.type || !/^image\/(jpeg|jpg|png|webp|gif|bmp)$/i.test(file.type)) {
    throw new Error('Vui lòng chọn tệp hình ảnh hợp lệ (JPG, PNG hoặc WebP).');
  }
  if (file.size > MAX_SOURCE_FILE_BYTES) {
    throw new Error('Tệp ảnh quá lớn (tối đa 10 MB). Vui lòng chọn ảnh nhẹ hơn.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Không thể đọc tệp ảnh này. Vui lòng thử ảnh khác.'));
      el.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      throw new Error('Kích thước hình ảnh không hợp lệ.');
    }

    const side = Math.min(srcW, srcH);
    const sx = Math.floor((srcW - side) / 2);
    const sy = Math.floor((srcH - side) / 2);

    const canvas = document.createElement('canvas');
    canvas.width = TARGET_AVATAR_PX;
    canvas.height = TARGET_AVATAR_PX;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Trình duyệt không hỗ trợ xử lý ảnh.');
    }

    // White background so transparent PNGs render cleanly as JPEG
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, TARGET_AVATAR_PX, TARGET_AVATAR_PX);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, side, side, 0, 0, TARGET_AVATAR_PX, TARGET_AVATAR_PX);

    for (const quality of [0.86, 0.74, 0.62, 0.5]) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrl.length <= SAFE_DATA_URL_MAX_CHARS) {
        return dataUrl;
      }
    }

    // Fallback to smaller dimensions if still oversized
    const smallCanvas = document.createElement('canvas');
    smallCanvas.width = 128;
    smallCanvas.height = 128;
    const sCtx = smallCanvas.getContext('2d');
    if (!sCtx) {
      throw new Error('Không thể nén ảnh đại diện.');
    }
    sCtx.fillStyle = '#FFFFFF';
    sCtx.fillRect(0, 0, 128, 128);
    sCtx.drawImage(canvas, 0, 0, 128, 128);
    const smallUrl = smallCanvas.toDataURL('image/jpeg', 0.72);
    if (smallUrl.length > SAFE_DATA_URL_MAX_CHARS) {
      throw new Error('Không thể nén ảnh xuống dưới dung lượng cho phép.');
    }
    return smallUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

interface UserAvatarProps {
  src?: string;
  name?: string;
  sizeClassName?: string;
  className?: string;
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  src,
  name = 'Nhân viên',
  sizeClassName = 'w-9 h-9',
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [src]);

  const resolvedSrc = !imgFailed && src && src.trim() ? src.trim() : DEFAULT_STAFF_AVATAR;

  return (
    <img
      src={resolvedSrc}
      alt={name}
      referrerPolicy="no-referrer"
      onError={() => {
        if (!imgFailed && src && src.trim()) {
          setImgFailed(true);
        }
      }}
      className={`${sizeClassName} rounded-lg object-cover border border-slate-200 bg-slate-100 shrink-0 ${className}`}
    />
  );
};

interface AvatarUploaderProps {
  value: string;
  displayName: string;
  onChange: (nextAvatarUrl: string) => void | Promise<void>;
  saving?: boolean;
  compact?: boolean;
}

export const AvatarUploader: React.FC<AvatarUploaderProps> = ({
  value,
  displayName,
  onChange,
  saving = false,
  compact = false,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [processing, setProcessing] = useState(false);
  const [urlInputOpen, setUrlInputOpen] = useState(false);
  const [urlDraft, setUrlDraft] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const busy = processing || saving;

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setLocalError(null);
    setProcessing(true);
    try {
      const compressedDataUrl = await compressAvatarFile(file);
      await onChange(compressedDataUrl);
      setUrlInputOpen(false);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Không thể xử lý tệp ảnh.');
    } finally {
      setProcessing(false);
    }
  };

  const handleApplyExternalUrl = async () => {
    const trimmed = urlDraft.trim();
    const errMsg = validateAvatarUrlInput(trimmed);
    if (errMsg) {
      setLocalError(errMsg);
      return;
    }
    setLocalError(null);
    setProcessing(true);
    try {
      await onChange(trimmed);
      setUrlDraft('');
      setUrlInputOpen(false);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Không thể cập nhật đường dẫn ảnh.');
    } finally {
      setProcessing(false);
    }
  };

  const handleResetDefault = async () => {
    setLocalError(null);
    setProcessing(true);
    try {
      await onChange('');
      setUrlInputOpen(false);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Không thể khôi phục ảnh mặc định.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="space-y-2.5">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleFileSelected}
        className="hidden"
        aria-label="Chọn ảnh đại diện từ thiết bị"
      />

      <div className="flex flex-wrap items-center gap-4">
        <div className="relative group shrink-0">
          <UserAvatar
            src={value}
            name={displayName}
            sizeClassName={compact ? 'w-14 h-14 rounded-xl' : 'w-20 h-20 rounded-xl'}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            title="Tải ảnh đại diện mới"
            className="absolute inset-0 rounded-xl bg-slate-900/50 text-white opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity flex items-center justify-center disabled:opacity-50"
          >
            <Camera className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-w-[200px] space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              {busy ? 'Đang xử lý...' : 'Tải ảnh từ máy'}
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setLocalError(null);
                setUrlDraft(value && /^https?:\/\//i.test(value) ? value : '');
                setUrlInputOpen((prev) => !prev);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 disabled:opacity-60 rounded-lg transition-colors"
            >
              <Link2 className="w-3.5 h-3.5 text-slate-500" />
              Dán link ảnh
            </button>

            {Boolean(value) && (
              <button
                type="button"
                disabled={busy}
                onClick={handleResetDefault}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-rose-700 hover:bg-rose-50 disabled:opacity-60 rounded-lg transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Ảnh mặc định
              </button>
            )}
          </div>

          <p className="text-[11px] text-slate-500">
            Hỗ trợ JPG, PNG, WebP (tự động căn giữa vuông và tối ưu dung lượng khi lưu).
          </p>
        </div>
      </div>

      {urlInputOpen && (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
          <input
            type="url"
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            placeholder="https://example.com/avatar.jpg"
            className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
          />
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={busy || !urlDraft.trim()}
              onClick={handleApplyExternalUrl}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg whitespace-nowrap"
            >
              Áp dụng
            </button>
            <button
              type="button"
              onClick={() => {
                setUrlInputOpen(false);
                setLocalError(null);
              }}
              className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
              aria-label="Đóng nhập link ảnh"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {localError && (
        <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
          {localError}
        </p>
      )}
    </div>
  );
};
