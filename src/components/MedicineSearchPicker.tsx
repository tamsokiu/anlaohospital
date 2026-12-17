import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Pill, Plus, Search, X } from 'lucide-react';
import type { Medicine } from '../types';
import { getMedicineAlertLevel } from '../utils/format';
import { classifyMedicineLegalGroup } from '../utils/prescriptionClassification';

/**
 * Normalize Vietnamese text for accent-insensitive, case-insensitive search.
 * Example: "Hạ sốt, giảm đau" -> "ha sot, giam dau"
 */
export function normalizeVietnameseSearch(text: string): string {
  return (text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .trim();
}

export interface MedicineSearchResult {
  medicine: Medicine;
  matchedByUsage: boolean;
  matchedByNameOrIngredient: boolean;
  score: number;
}

/**
 * Filter and rank medicines by name, active ingredient, code, category, or usage/description.
 * Supports multi-word queries where every keyword must appear in at least one field.
 */
export function searchMedicines(
  medicines: Medicine[],
  rawQuery: string,
  categoryFilter = 'all',
  inStockOnly = false
): MedicineSearchResult[] {
  const normalizedQuery = normalizeVietnameseSearch(rawQuery);
  const tokens = normalizedQuery ? normalizedQuery.split(/\s+/).filter(Boolean) : [];

  const results: MedicineSearchResult[] = [];

  for (const med of medicines) {
    if (categoryFilter !== 'all' && med.category !== categoryFilter) {
      continue;
    }

    const alert = getMedicineAlertLevel(med);
    if (inStockOnly && (alert === 'out_of_stock' || alert === 'expired')) {
      continue;
    }

    if (tokens.length === 0) {
      // Default sort: available first, then low/expiring, then out of stock / expired, then alphabetical
      const stockWeight =
        alert === 'ok'
          ? 0
          : alert === 'low_stock' || alert === 'expiring_soon'
            ? 1
            : 2;
      results.push({
        medicine: med,
        matchedByUsage: false,
        matchedByNameOrIngredient: false,
        score: stockWeight * 1000,
      });
      continue;
    }

    const nName = normalizeVietnameseSearch(med.name);
    const nIngredient = normalizeVietnameseSearch(med.activeIngredient);
    const nCode = normalizeVietnameseSearch(med.code);
    const nConcentration = normalizeVietnameseSearch(med.concentration);
    const nCategory = normalizeVietnameseSearch(med.category);
    const nDesc = normalizeVietnameseSearch(med.description);
    const legal = classifyMedicineLegalGroup(med);
    const nLegal = normalizeVietnameseSearch(`${legal.type} ${legal.label} ${legal.shortTag}`);

    const combined = `${nName} ${nIngredient} ${nCode} ${nConcentration} ${nCategory} ${nDesc} ${nLegal}`;

    const allMatch = tokens.every((t) => combined.includes(t));
    if (!allMatch) continue;

    const matchedByNameOrIngredient = tokens.some(
      (t) => nName.includes(t) || nIngredient.includes(t) || nCode.includes(t)
    );
    const matchedByUsage = tokens.some(
      (t) => nDesc.includes(t) || nCategory.includes(t)
    );

    // Lower score = higher priority
    let score = 0;
    if (nName.startsWith(normalizedQuery)) {
      score += 10;
    } else if (nName.includes(normalizedQuery)) {
      score += 20;
    } else if (nIngredient.includes(normalizedQuery) || nCode.includes(normalizedQuery)) {
      score += 30;
    } else if (nDesc.includes(normalizedQuery) || nCategory.includes(normalizedQuery)) {
      score += 40;
    } else {
      score += 60;
    }

    if (alert === 'out_of_stock' || alert === 'expired') {
      score += 500;
    } else if (alert === 'low_stock' || alert === 'expiring_soon') {
      score += 50;
    }

    results.push({
      medicine: med,
      matchedByUsage,
      matchedByNameOrIngredient,
      score,
    });
  }

  return results.sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    return a.medicine.name.localeCompare(b.medicine.name, 'vi');
  });
}

function getStockBadge(med: Medicine): { label: string; className: string; unavailable: boolean } {
  const alert = getMedicineAlertLevel(med);
  if (alert === 'expired') {
    return {
      label: `Hết hạn · Tồn ${med.stockQuantity}`,
      className: 'bg-rose-50 text-rose-700 border-rose-200',
      unavailable: true,
    };
  }
  if (alert === 'out_of_stock') {
    return {
      label: 'Hết hàng',
      className: 'bg-rose-50 text-rose-700 border-rose-200',
      unavailable: true,
    };
  }
  if (alert === 'low_stock' || alert === 'expiring_soon') {
    return {
      label: `Tồn: ${med.stockQuantity} ${med.unit}`,
      className: 'bg-amber-50 text-amber-800 border-amber-200',
      unavailable: false,
    };
  }
  return {
    label: `Tồn: ${med.stockQuantity} ${med.unit}`,
    className: 'bg-teal-50 text-teal-700 border-teal-200',
    unavailable: false,
  };
}

interface MedicineQuickSearchPanelProps {
  medicines: Medicine[];
  selectedMedicineIds: Set<string>;
  onQuickAdd: (medicine: Medicine) => void;
}

export const MedicineQuickSearchPanel: React.FC<MedicineQuickSearchPanelProps> = ({
  medicines,
  selectedMedicineIds,
  onQuickAdd,
}) => {
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [inStockOnly, setInStockOnly] = useState(true);
  const [catalogExpanded, setCatalogExpanded] = useState(false);

  const categories = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of medicines) {
      const cat = (m.category || '').trim();
      if (!cat) continue;
      map.set(cat, (map.get(cat) ?? 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0], 'vi'));
  }, [medicines]);

  const results = useMemo(
    () => searchMedicines(medicines, query, selectedCategory, inStockOnly),
    [medicines, query, selectedCategory, inStockOnly]
  );

  const isFiltering = query.trim().length > 0 || selectedCategory !== 'all';
  const showResults = isFiltering || catalogExpanded;

  return (
    <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
            <Search className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Tìm nhanh thuốc theo tên, hoạt chất hoặc công dụng
            </h3>
            <p className="text-xs text-slate-500">
              Gõ có dấu hoặc không dấu (VD: <em>ha sot</em>, <em>giam dau</em>, <em>khang sinh</em>,{' '}
              <em>da day</em>, <em>ho</em>, <em>paracetamol</em>) để chọn và thêm nhanh vào đơn.
            </p>
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none shrink-0">
          <input
            type="checkbox"
            checked={inStockOnly}
            onChange={(e) => setInStockOnly(e.target.checked)}
            className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
          />
          Chỉ hiện thuốc còn tồn
        </label>
      </div>

      {/* Search bar + expand button */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nhập tên thuốc, hoạt chất, nhóm thuốc hoặc công dụng cần kê..."
            className="w-full pl-9 pr-9 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Xóa từ khóa tìm thuốc"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 rounded"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {!isFiltering && (
          <button
            type="button"
            onClick={() => setCatalogExpanded((prev) => !prev)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Pill className="w-3.5 h-3.5 text-sky-600" />
            {catalogExpanded ? 'Thu gọn danh mục' : `Mở nhanh kho thuốc (${results.length})`}
          </button>
        )}
      </div>

      {/* Category quick filters */}
      {categories.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
              selectedCategory === 'all'
                ? 'bg-sky-600 text-white border-sky-600'
                : 'bg-white text-slate-600 border-slate-200 hover:border-sky-300 hover:text-sky-700'
            }`}
          >
            Tất cả nhóm
          </button>
          {categories.map(([cat, count]) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory((prev) => (prev === cat ? 'all' : cat))}
              className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
                selectedCategory === cat
                  ? 'bg-sky-600 text-white border-sky-600'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-sky-300 hover:text-sky-700'
              }`}
            >
              {cat} <span className="opacity-70">({count})</span>
            </button>
          ))}
        </div>
      )}

      {/* Results list */}
      {showResults && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 text-xs text-slate-600">
            <span>
              Tìm thấy <strong className="text-slate-900 font-mono-tabular">{results.length}</strong>{' '}
              thuốc phù hợp
              {query.trim() ? (
                <>
                  {' '}
                  với từ khóa <strong className="text-sky-700">“{query.trim()}”</strong>
                </>
              ) : null}
            </span>
            {(query || selectedCategory !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setSelectedCategory('all');
                }}
                className="text-sky-700 hover:text-sky-800 font-semibold"
              >
                Xóa bộ lọc
              </button>
            )}
          </div>

          {results.length === 0 ? (
            <div className="p-5 text-center text-xs text-slate-500">
              Không tìm thấy thuốc nào khớp với yêu cầu. Thử bỏ dấu, đổi từ khóa công dụng hoặc bỏ
              chọn “Chỉ hiện thuốc còn tồn”.
            </div>
          ) : (
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
              {results.map(({ medicine: med, matchedByUsage }) => {
                const stock = getStockBadge(med);
                const legal = classifyMedicineLegalGroup(med);
                const alreadyInRx = selectedMedicineIds.has(med.id);
                return (
                  <div
                    key={med.id}
                    className="p-3 hover:bg-sky-50/40 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">{med.name}</span>
                        {legal.type === 'N' && (
                          <span className="text-[11px] font-bold px-1.5 py-0.5 rounded border bg-rose-50 text-rose-700 border-rose-300">
                            {legal.shortTag}
                          </span>
                        )}
                        {legal.type === 'H' && (
                          <span className="text-[11px] font-bold px-1.5 py-0.5 rounded border bg-violet-50 text-violet-700 border-violet-300">
                            {legal.shortTag}
                          </span>
                        )}
                        <span className="text-xs font-mono-tabular text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                          {med.concentration}
                        </span>
                        <span className="text-[11px] font-mono-tabular text-slate-400">
                          {med.code}
                        </span>
                        <span
                          className={`text-[11px] font-semibold font-mono-tabular px-2 py-0.5 rounded border ${stock.className}`}
                        >
                          {stock.label}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-600">
                        {med.activeIngredient && (
                          <span>
                            <span className="text-slate-400">Hoạt chất:</span>{' '}
                            <span className="font-medium text-slate-700">{med.activeIngredient}</span>
                          </span>
                        )}
                        {med.category && (
                          <span>
                            <span className="text-slate-400">Nhóm:</span>{' '}
                            <span className="font-medium text-sky-700">{med.category}</span>
                          </span>
                        )}
                      </div>

                      {med.description && (
                        <p
                          className={`text-xs leading-relaxed ${
                            matchedByUsage
                              ? 'text-sky-900 bg-sky-50 border border-sky-100 rounded px-2 py-1'
                              : 'text-slate-500'
                          }`}
                        >
                          <span className="font-semibold text-slate-700">Công dụng: </span>
                          {med.description}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {alreadyInRx && (
                        <span className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-teal-700 bg-teal-50 border border-teal-200 rounded-md">
                          <Check className="w-3 h-3" />
                          Đã trong đơn
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => onQuickAdd(med)}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                          stock.unavailable
                            ? 'bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-200'
                            : alreadyInRx
                              ? 'bg-white text-sky-700 hover:bg-sky-50 border border-sky-300'
                              : 'bg-sky-600 text-white hover:bg-sky-700'
                        }`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {alreadyInRx ? 'Thêm dòng nữa' : 'Thêm vào đơn'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface MedicineLineComboboxProps {
  medicines: Medicine[];
  value: string;
  onChange: (medicineId: string) => void;
  placeholder?: string;
}

export const MedicineLineCombobox: React.FC<MedicineLineComboboxProps> = ({
  medicines,
  value,
  onChange,
  placeholder = 'Gõ tên thuốc, hoạt chất hoặc công dụng...',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedMed = useMemo(
    () => medicines.find((m) => m.id === value),
    [medicines, value]
  );

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const results = useMemo(
    () => searchMedicines(medicines, query, 'all', false).slice(0, 30),
    [medicines, query]
  );

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelect = (med: Medicine) => {
    onChange(med.id);
    setOpen(false);
    setQuery('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'Enter')) {
      setOpen(true);
      return;
    }
    if (!open) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => Math.min(prev + 1, Math.max(0, results.length - 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = results[activeIndex];
      if (target) {
        handleSelect(target.medicine);
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
      setQuery('');
    }
  };

  const displayValue = open
    ? query
    : selectedMed
      ? `${selectedMed.name} (${selectedMed.concentration})`
      : '';

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          value={displayValue}
          onFocus={() => {
            setOpen(true);
            setQuery('');
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={
            selectedMed
              ? `${selectedMed.name} (${selectedMed.concentration})`
              : placeholder
          }
          className="w-full pl-8 pr-14 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
        />

        <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
          {(value || query) && (
            <button
              type="button"
              onClick={() => {
                onChange('');
                setQuery('');
                setOpen(true);
                inputRef.current?.focus();
              }}
              aria-label="Xóa thuốc đã chọn"
              className="p-1 text-slate-400 hover:text-slate-700 rounded"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setOpen((prev) => !prev);
              if (!open) {
                setQuery('');
                inputRef.current?.focus();
              }
            }}
            aria-label="Mở danh sách thuốc"
            className="p-1 text-slate-400 hover:text-slate-700 rounded"
          >
            <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
        </div>
      </div>

      {open && (
        <div className="absolute z-30 mt-1 w-full min-w-[300px] sm:min-w-[420px] bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
          <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-100 text-[11px] text-slate-500 flex items-center justify-between">
            <span>Tìm theo tên thuốc, hoạt chất hoặc công dụng</span>
            <span className="font-mono-tabular">{results.length} kết quả</span>
          </div>

          {results.length === 0 ? (
            <div className="p-4 text-center text-xs text-slate-500">
              Không tìm thấy thuốc phù hợp với “{query}”.
            </div>
          ) : (
            <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
              {results.map(({ medicine: med }, idx) => {
                const stock = getStockBadge(med);
                const legal = classifyMedicineLegalGroup(med);
                const isSelected = med.id === value;
                const isHighlighted = idx === activeIndex;
                return (
                  <button
                    key={med.id}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => handleSelect(med)}
                    className={`w-full text-left px-3 py-2.5 transition-colors block ${
                      isHighlighted
                        ? 'bg-sky-50'
                        : isSelected
                          ? 'bg-teal-50/50'
                          : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex items-center gap-1.5">
                        {isSelected && <Check className="w-3.5 h-3.5 text-teal-600 shrink-0" />}
                        <span className="text-sm font-semibold text-slate-900 truncate">
                          {med.name}
                        </span>
                        {legal.type === 'N' && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded border bg-rose-50 text-rose-700 border-rose-300 shrink-0">
                            Đơn N
                          </span>
                        )}
                        {legal.type === 'H' && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded border bg-violet-50 text-violet-700 border-violet-300 shrink-0">
                            Đơn H
                          </span>
                        )}
                        <span className="text-xs font-mono-tabular text-slate-500 shrink-0">
                          ({med.concentration})
                        </span>
                      </div>
                      <span
                        className={`text-[11px] font-semibold font-mono-tabular px-1.5 py-0.5 rounded border shrink-0 ${stock.className}`}
                      >
                        {stock.label}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 truncate">
                      {med.activeIngredient ? `Hoạt chất: ${med.activeIngredient}` : ''}
                      {med.activeIngredient && med.category ? ' · ' : ''}
                      {med.category ? `Nhóm: ${med.category}` : ''}
                    </div>
                    {med.description && (
                      <div className="mt-0.5 text-[11px] text-slate-600 line-clamp-2 leading-snug">
                        <span className="font-medium text-sky-700">Công dụng:</span> {med.description}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
