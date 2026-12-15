import React from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Loader,
  Lock,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  PRESCRIPTION_STATUS_LABELS,
  type MedicineAlertLevel,
  type PrescriptionStatus,
} from '../types';

export const PrescriptionStatusText: React.FC<{ status: PrescriptionStatus }> = ({ status }) => {
  const config: Record<
    PrescriptionStatus,
    { textColor: string; icon: React.ReactNode }
  > = {
    pending: {
      textColor: 'text-amber-700',
      icon: <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />,
    },
    processing: {
      textColor: 'text-sky-700',
      icon: <Loader className="w-3.5 h-3.5 text-sky-600 shrink-0" />,
    },
    dispensed: {
      textColor: 'text-teal-700',
      icon: <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0" />,
    },
    cancelled: {
      textColor: 'text-rose-700',
      icon: <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />,
    },
  };

  const item = config[status];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${item.textColor}`}>
      {item.icon}
      <span>{PRESCRIPTION_STATUS_LABELS[status]}</span>
    </span>
  );
};

export const MedicineAlertText: React.FC<{ level: MedicineAlertLevel }> = ({ level }) => {
  const config: Record<
    MedicineAlertLevel,
    { label: string; textColor: string; icon: React.ReactNode }
  > = {
    ok: {
      label: 'Ổn định',
      textColor: 'text-teal-700',
      icon: <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0" />,
    },
    low_stock: {
      label: 'Sắp hết hàng',
      textColor: 'text-amber-700',
      icon: <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />,
    },
    out_of_stock: {
      label: 'Hết hàng',
      textColor: 'text-rose-700',
      icon: <Ban className="w-3.5 h-3.5 text-rose-600 shrink-0" />,
    },
    expiring_soon: {
      label: 'Sắp hết hạn',
      textColor: 'text-amber-700',
      icon: <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />,
    },
    expired: {
      label: 'Đã hết hạn',
      textColor: 'text-rose-700',
      icon: <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />,
    },
  };

  const item = config[level];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${item.textColor}`}>
      {item.icon}
      <span>{item.label}</span>
    </span>
  );
};

export const AccountStatusText: React.FC<{ isActive: boolean }> = ({ isActive }) => {
  if (isActive) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 whitespace-nowrap">
        <ShieldCheck className="w-3.5 h-3.5 text-teal-600 shrink-0" />
        <span>Đang hoạt động</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 whitespace-nowrap">
      <Lock className="w-3.5 h-3.5 text-rose-600 shrink-0" />
      <span>Đã khóa</span>
    </span>
  );
};
