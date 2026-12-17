import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import type { Medicine } from '../types';
import { normalizeVietnameseSearch } from './MedicineSearchPicker';
import { BLUEPRINT_LIMITS } from '../utils/validation';

export interface RouteGroup {
  label: string;
  routes: string[];
}

export const ROUTE_GROUPS: RouteGroup[] = [
  {
    label: 'Đường tiêu hóa / Miệng',
    routes: [
      'Uống',
      'Uống (pha với nước)',
      'Nhai rồi uống',
      'Ngậm tan trong miệng',
      'Ngậm dưới lưỡi',
      'Súc miệng / Súc họng',
      'Xịt họng',
      'Bơm qua sonde dạ dày',
    ],
  },
  {
    label: 'Đường hô hấp',
    routes: ['Hít qua đường miệng', 'Xịt mũi', 'Khí dung'],
  },
  {
    label: 'Mắt - Tai - Mũi',
    routes: ['Nhỏ mắt', 'Tra thuốc mỡ mắt', 'Nhỏ mũi', 'Rửa mũi', 'Nhỏ tai'],
  },
  {
    label: 'Ngoài da / Niêm mạc',
    routes: [
      'Bôi ngoài da',
      'Dán ngoài da',
      'Xịt ngoài da',
      'Chấm tại chỗ',
      'Đắp / Rửa ngoài da',
    ],
  },
  {
    label: 'Đường đặt',
    routes: ['Đặt hậu môn', 'Thụt hậu môn', 'Đặt âm đạo'],
  },
  {
    label: 'Đường tiêm / Truyền',
    routes: [
      'Tiêm dưới da',
      'Tiêm trong da',
      'Tiêm bắp',
      'Tiêm tĩnh mạch',
      'Truyền tĩnh mạch',
      'Tiêm nội khớp',
    ],
  },
];

export const COMMON_ROUTES: string[] = ROUTE_GROUPS.flatMap((g) => g.routes);

/**
 * Infer a reasonable default route of administration when a doctor picks a medicine
 * whose name, unit, or description clearly specifies a non-oral dosage form.
 */
export function inferDefaultRouteForMedicine(med?: Medicine): string {
  if (!med) return 'Uống';
  const haystack = normalizeVietnameseSearch(
    `${med.name} ${med.unit} ${med.category} ${med.description || ''}`
  );

  if (haystack.includes('mo mat') || haystack.includes('tra mat')) return 'Tra thuốc mỡ mắt';
  if (haystack.includes('nho mat')) return 'Nhỏ mắt';
  if (haystack.includes('xit mui')) return 'Xịt mũi';
  if (haystack.includes('rua mui')) return 'Rửa mũi';
  if (haystack.includes('nho mui')) return 'Nhỏ mũi';
  if (haystack.includes('nho tai')) return 'Nhỏ tai';
  if (haystack.includes('khi dung')) return 'Khí dung';
  if (haystack.includes('binh xit') || haystack.includes('hit qua') || haystack.includes('inhaler')) {
    return 'Hít qua đường miệng';
  }
  if (haystack.includes('xit hong')) return 'Xịt họng';
  if (haystack.includes('suc mieng') || haystack.includes('suc hong')) return 'Súc miệng / Súc họng';
  if (haystack.includes('ngam duoi luoi')) return 'Ngậm dưới lưỡi';
  if (haystack.includes('vien ngam')) return 'Ngậm tan trong miệng';
  if (haystack.includes('dat hau mon') || haystack.includes('vien dan')) return 'Đặt hậu môn';
  if (haystack.includes('thut hau mon')) return 'Thụt hậu môn';
  if (haystack.includes('dat am dao')) return 'Đặt âm đạo';
  if (haystack.includes('mieng dan') || haystack.includes('dan ngoai da')) return 'Dán ngoài da';
  if (
    haystack.includes('boi ngoai da') ||
    haystack.includes('kem boi') ||
    haystack.includes('gel boi') ||
    haystack.includes('thuoc mo') ||
    normalizeVietnameseSearch(med.unit) === 'tuyp'
  ) {
    return 'Bôi ngoài da';
  }
  if (haystack.includes('tiem noi khop')) return 'Tiêm nội khớp';
  if (haystack.includes('truyen tinh mach') || haystack.includes('dich truyen')) {
    return 'Truyền tĩnh mạch';
  }
  if (haystack.includes('tiem duoi da') || haystack.includes('but tiem')) return 'Tiêm dưới da';
  if (haystack.includes('tiem trong da')) return 'Tiêm trong da';
  if (haystack.includes('tiem tinh mach')) return 'Tiêm tĩnh mạch';
  if (haystack.includes('tiem bap')) return 'Tiêm bắp';
  if (haystack.includes('vien sui') || haystack.includes('bot pha uong') || haystack.includes('oresol')) {
    return 'Uống (pha với nước)';
  }

  return 'Uống';
}

interface RouteSelectorProps {
  value: string;
  onChange: (route: string) => void;
  required?: boolean;
  placeholder?: string;
}

export const RouteSelector: React.FC<RouteSelectorProps> = ({
  value,
  onChange,
  required = true,
  placeholder = 'Chọn hoặc nhập đường dùng',
}) => {
  const [open, setOpen] = useState(false);
  const [isFiltering, setIsFiltering] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
        setIsFiltering(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const filteredGroups = useMemo(() => {
    const query = isFiltering ? normalizeVietnameseSearch(value) : '';
    if (!query) return ROUTE_GROUPS;

    const tokens = query.split(/\s+/).filter(Boolean);
    return ROUTE_GROUPS.map((group) => {
      const groupNorm = normalizeVietnameseSearch(group.label);
      const matched = group.routes.filter((route) => {
        const routeNorm = normalizeVietnameseSearch(route);
        return tokens.every((t) => routeNorm.includes(t) || groupNorm.includes(t));
      });
      return { ...group, routes: matched };
    }).filter((g) => g.routes.length > 0);
  }, [isFiltering, value]);

  const handleSelect = (route: string) => {
    onChange(route);
    setOpen(false);
    setIsFiltering(false);
  };

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <input
          ref={inputRef}
          type="text"
          required={required}
          maxLength={BLUEPRINT_LIMITS.ROUTE_MAX}
          value={value}
          onFocus={() => {
            setOpen(true);
            setIsFiltering(false);
          }}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
            setIsFiltering(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' || e.key === 'Enter') {
              if (e.key === 'Enter' && open) {
                e.preventDefault();
              }
              setOpen(false);
              setIsFiltering(false);
            } else if (e.key === 'ArrowDown' && !open) {
              setOpen(true);
              setIsFiltering(false);
            }
          }}
          placeholder={placeholder}
          autoComplete="off"
          className="w-full pl-3 pr-8 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label="Mở danh sách đường dùng thuốc"
          onClick={() => {
            if (open) {
              setOpen(false);
              setIsFiltering(false);
            } else {
              setOpen(true);
              setIsFiltering(false);
              inputRef.current?.focus();
            }
          }}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 rounded"
        >
          <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {open && (
        <div className="absolute left-0 z-40 mt-1 w-64 max-w-[calc(100vw-2rem)] bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
          <div className="max-h-64 overflow-y-auto py-1">
            {filteredGroups.length === 0 ? (
              <div className="px-3 py-2.5 text-xs text-slate-500 leading-relaxed">
                Không có trong danh sách gợi ý. Bạn có thể tiếp tục dùng đường dùng tùy chỉnh{' '}
                <strong className="text-slate-800">“{value.trim()}”</strong>.
              </div>
            ) : (
              filteredGroups.map((group) => (
                <div key={group.label} className="pb-1 last:pb-0">
                  <div className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400 bg-slate-50/90 border-y border-slate-100 first:border-t-0">
                    {group.label}
                  </div>
                  {group.routes.map((route) => {
                    const isSelected = value.trim().toLowerCase() === route.toLowerCase();
                    return (
                      <button
                        key={route}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleSelect(route);
                        }}
                        className={`w-full text-left px-3 py-1.5 text-sm flex items-center justify-between gap-2 transition-colors ${
                          isSelected
                            ? 'bg-sky-50 text-sky-900 font-medium'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span className="truncate">{route}</span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-sky-600 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>
          <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-100 text-[11px] text-slate-500">
            Gõ để tìm nhanh hoặc tự nhập đường dùng khác
          </div>
        </div>
      )}
    </div>
  );
};
