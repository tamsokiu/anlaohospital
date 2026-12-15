import type { Timestamp } from 'firebase/firestore';
import type { Medicine, MedicineAlertLevel } from '../types';

export function formatDateTime(ts?: Timestamp | Date | null): string {
  if (!ts) return '—';
  const date = ts instanceof Date ? ts : typeof ts.toDate === 'function' ? ts.toDate() : null;
  if (!date) return '—';
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatDateOnly(ts?: Timestamp | Date | string | null): string {
  if (!ts) return '—';
  if (typeof ts === 'string') {
    if (/^\d{4}-\d{2}-\d{2}$/.test(ts)) {
      const [y, m, d] = ts.split('-');
      return `${d}/${m}/${y}`;
    }
    return ts;
  }
  const date = ts instanceof Date ? ts : typeof ts.toDate === 'function' ? ts.toDate() : null;
  if (!date) return '—';
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

export function toIsoDateInput(ts?: Timestamp | Date | null): string {
  if (!ts) return '';
  const date = ts instanceof Date ? ts : typeof ts.toDate === 'function' ? ts.toDate() : null;
  if (!date) return '';
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatNumber(n: number | undefined | null): string {
  return new Intl.NumberFormat('vi-VN').format(n ?? 0);
}

export function emailToInviteId(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
}

export function generatePrescriptionCode(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  const timePart = String(now.getHours()).padStart(2, '0') + String(now.getMinutes()).padStart(2, '0');
  return `DT-${y}${m}${d}-${timePart}${rand}`;
}

export function generateLookupCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  for (let i = 0; i < 8; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

export function generateSafeId(prefix: string): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).substring(2, 8);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export function getMedicineAlertLevel(med: Pick<Medicine, 'stockQuantity' | 'minThreshold' | 'expiryDate'>): MedicineAlertLevel {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const exp = new Date(`${med.expiryDate}T00:00:00`);
  const diffDays = Math.ceil((exp.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) return 'expired';
  if (med.stockQuantity <= 0) return 'out_of_stock';
  if (diffDays <= 60) return 'expiring_soon';
  if (med.stockQuantity <= med.minThreshold) return 'low_stock';
  return 'ok';
}

export function getDaysUntilExpiry(expiryDate: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const exp = new Date(`${expiryDate}T00:00:00`);
  return Math.ceil((exp.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function sanitizeCsvText(val: string): string {
  return (val ?? '').replace(/\s+/g, ' ').trim();
}
