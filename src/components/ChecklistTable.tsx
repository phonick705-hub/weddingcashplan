import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PayerType, PaymentMethod, WeddingCategory, WeddingExpenseItem } from '../types/wedding';
import { CATEGORY_COLORS, PAYER_OPTIONS, WEDDING_CATEGORIES } from '../data/initialData';
import {
  formatCompactKRW,
  formatWon,
  getEffectiveCategory,
  getEffectiveInstallments,
  getMonthlyPaymentPreview,
} from '../utils/calculations';
import { Check, Pencil, Plus, Search, Trash2, X } from 'lucide-react';

interface ChecklistTableProps {
  items: WeddingExpenseItem[];
  groupCategoryMap?: Record<string, WeddingCategory>;
  selectedCategory: WeddingCategory | 'ALL';
  highlightedItemId?: string | null;
  filterResetKey?: number;
  onSelectCategory: (cat: WeddingCategory | 'ALL') => void;
  onToggleComplete: (id: string) => void;
  onChangePayer?: (id: string, payer: PayerType) => void;
  onEditItem: (item: WeddingExpenseItem) => void;
  onDeleteItem: (id: string) => void;
  onAddItem: () => void;
}

type CompletionFilter = 'all' | 'pending' | 'completed';
type MethodFilter = 'all' | PaymentMethod;
type PayerFilter = 'all' | PayerType;
type SortMode = 'custom' | 'dueDate';

export const ChecklistTable: React.FC<ChecklistTableProps> = ({
  items,
  groupCategoryMap = {},
  selectedCategory,
  highlightedItemId,
  filterResetKey = 0,
  onSelectCategory,
  onToggleComplete,
  onChangePayer,
  onEditItem,
  onDeleteItem,
  onAddItem,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<CompletionFilter>('all');
  const [methodFilter, setMethodFilter] = useState<MethodFilter>('all');
  const [payerFilter, setPayerFilter] = useState<PayerFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('custom');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const rowRefs = useRef<Record<string, HTMLTableRowElement | null>>({});

  useEffect(() => {
    if (filterResetKey === 0) return;
    setSearchQuery('');
    setStatusFilter('all');
    setMethodFilter('all');
    setPayerFilter('all');
  }, [filterResetKey]);

  useEffect(() => {
    if (!highlightedItemId) return;
    const rowEl = rowRefs.current[highlightedItemId];
    if (rowEl) {
      rowEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [highlightedItemId, items.length]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = items.filter((item) => {
      if (
        selectedCategory !== 'ALL' &&
        getEffectiveCategory(item, groupCategoryMap) !== selectedCategory
      ) {
        return false;
      }
      if (statusFilter === 'pending' && item.completed) return false;
      if (statusFilter === 'completed' && !item.completed) return false;
      if (methodFilter !== 'all' && item.paymentMethod !== methodFilter) return false;
      if (payerFilter !== 'all' && (item.payer || 'joint') !== payerFilter) return false;
      if (q) {
        const hay = `${item.groupName || ''} ${item.name} ${item.notes} ${item.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortMode === 'dueDate') {
      return [...filtered].sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        return (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99');
      });
    }

    return filtered;
  }, [items, groupCategoryMap, selectedCategory, statusFilter, methodFilter, payerFilter, searchQuery, sortMode]);

  const groupRuns = useMemo(() => {
    const runs: Array<{ groupName: string; isStart: boolean; span: number }> = new Array(
      filteredItems.length
    );
    if (sortMode !== 'custom') {
      return filteredItems.map((item) => ({
        groupName: (item.groupName || '').trim(),
        isStart: true,
        span: 1,
      }));
    }
    let i = 0;
    while (i < filteredItems.length) {
      const g = (filteredItems[i].groupName || '').trim();
      if (!g) {
        runs[i] = { groupName: '', isStart: true, span: 1 };
        i += 1;
        continue;
      }
      let end = i + 1;
      while (end < filteredItems.length && (filteredItems[end].groupName || '').trim() === g) {
        end += 1;
      }
      const span = end - i;
      for (let k = i; k < end; k += 1) {
        runs[k] = { groupName: g, isStart: k === i, span };
      }
      i = end;
    }
    return runs;
  }, [filteredItems, sortMode]);

  const filteredTotals = useMemo(() => {
    return filteredItems.reduce(
      (acc, item) => {
        if (item.paymentMethod !== 'service') {
          acc.cost += item.totalCost;
        }
        if (item.completed) acc.completed += 1;
        return acc;
      },
      { cost: 0, completed: 0 }
    );
  }, [filteredItems]);

  const hasFilters =
    selectedCategory !== 'ALL' ||
    statusFilter !== 'all' ||
    methodFilter !== 'all' ||
    payerFilter !== 'all' ||
    searchQuery.trim() !== '';

  return (
    <section className="bg-white border border-slate-200 rounded-xl">
      <div className="p-5 sm:p-6 border-b border-slate-100 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">결혼 준비 일정 체크리스트</h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1 tabular-nums">
              <span>표시 {filteredItems.length}건</span>
              <span aria-hidden="true">·</span>
              <span>완료 {filteredTotals.completed}건</span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-slate-800">
                항목 총비용 합계 {formatCompactKRW(filteredTotals.cost)}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 sm:flex-initial min-w-[190px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="항목명, 메모 검색"
                aria-label="체크리스트 검색"
                className="w-full pl-9 pr-8 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/20 focus:border-[#1B4D3E]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="검색어 지우기"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'all', label: '전체결제자' },
                  { id: 'groom', label: '신랑' },
                  { id: 'bride', label: '신부' },
                  { id: 'joint', label: '공동' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPayerFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    payerFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'all', label: '전체수단' },
                  { id: 'card', label: '카드' },
                  { id: 'cash', label: '현금' },
                  { id: 'point', label: '포인트' },
                  { id: 'gift', label: '축의' },
                  { id: 'service', label: '서비스' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMethodFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    methodFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'all', label: '전체' },
                  { id: 'pending', label: '예정' },
                  { id: 'completed', label: '완료' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    statusFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'custom', label: '그룹·사용자순' },
                  { id: 'dueDate', label: '일정 기한순' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSortMode(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    sortMode === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => onSelectCategory('ALL')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              selectedCategory === 'ALL'
                ? 'bg-[#1B4D3E] text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
            }`}
          >
            전체 항목
          </button>
          {WEDDING_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => onSelectCategory(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                selectedCategory === cat
                  ? 'bg-[#1B4D3E] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {filteredItems.length === 0 ? (
        <div className="py-16 px-6 text-center">
          <p className="text-sm font-medium text-slate-800">표시할 준비 항목이 없습니다</p>
          <p className="text-xs text-slate-500 mt-1">
            검색 조건을 초기화하거나 새로운 준비 일정을 추가해 보세요.
          </p>
          <div className="mt-4 flex items-center justify-center gap-2">
            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  onSelectCategory('ALL');
                  setStatusFilter('all');
                  setMethodFilter('all');
                  setPayerFilter('all');
                  setSearchQuery('');
                }}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                필터 초기화
              </button>
            )}
            <button
              type="button"
              onClick={onAddItem}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#153D31] rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              항목 추가하기
            </button>
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-3 pl-5 pr-3 whitespace-nowrap w-[112px]">그룹</th>
                <th className="py-3 px-2 w-12">완료</th>
                <th className="py-3 px-3">항목 및 메모</th>
                <th className="py-3 px-3 whitespace-nowrap">일정 기한</th>
                <th className="py-3 px-3 whitespace-nowrap text-center">결제자</th>
                <th className="py-3 px-3 whitespace-nowrap">결제 수단 · 할부/영수증</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">총비용</th>
                <th className="py-3 pl-3 pr-5 text-right whitespace-nowrap">관리</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredItems.map((item, rowIndex) => {
                const isConfirming = confirmDeleteId === item.id;
                const hasOverrides =
                  item.monthlyOverrides && Object.keys(item.monthlyOverrides).length > 0;
                const effInst = getEffectiveInstallments(item);
                const monthlyPreview = getMonthlyPaymentPreview(item);

                const isHighlighted = highlightedItemId === item.id;
                const run = groupRuns[rowIndex] || { groupName: '', isStart: true, span: 1 };

                return (
                  <tr
                    key={item.id}
                    ref={(el) => {
                      rowRefs.current[item.id] = el;
                    }}
                    className={`hover:bg-slate-50/80 transition-colors ${
                      isHighlighted
                        ? 'bg-emerald-50/80'
                        : item.completed
                        ? 'bg-slate-50/30'
                        : ''
                    }`}
                  >
                    {run.isStart && (
                      <td
                        rowSpan={run.span}
                        className="py-3.5 pl-5 pr-3 align-top border-r border-slate-100 bg-slate-50/50 text-xs"
                      >
                        {run.groupName ? (
                          <span className="inline-block font-semibold text-[#1B4D3E] break-keep">
                            {run.groupName}
                          </span>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>
                    )}

                    <td className="py-3.5 px-2 align-top">
                      <button
                        type="button"
                        onClick={() => onToggleComplete(item.id)}
                        aria-label={`${item.name} ${item.completed ? '완료 취소' : '완료 처리'}`}
                        className={`w-6 h-6 mt-0.5 rounded-md border flex items-center justify-center transition-colors ${
                          item.completed
                            ? 'bg-[#1B4D3E] border-[#1B4D3E] text-white'
                            : 'bg-white border-slate-300 hover:border-[#1B4D3E]'
                        }`}
                      >
                        {item.completed && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                      </button>
                    </td>

                    <td className="py-3.5 px-3 align-top min-w-[210px] max-w-[360px]">
                      <button
                        type="button"
                        onClick={() => onEditItem(item)}
                        className={`text-left font-medium hover:text-[#1B4D3E] transition-colors ${
                          item.completed ? 'text-slate-400 line-through' : 'text-slate-900'
                        }`}
                      >
                        {item.name}
                      </button>
                      <div className="flex items-center gap-2 text-xs text-slate-500 mt-1">
                        <span
                          className="w-1.5 h-1.5 rounded-xs shrink-0"
                          style={{ backgroundColor: CATEGORY_COLORS[item.category] }}
                          aria-hidden="true"
                        />
                        <span>{item.category}</span>
                        {item.notes && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate text-slate-400">{item.notes}</span>
                          </>
                        )}
                      </div>
                    </td>

                    <td className="py-3.5 px-3 align-top whitespace-nowrap text-xs font-mono tabular-nums text-slate-600">
                      {item.dueDate || '미정'}
                    </td>

                    <td className="py-3 px-3 align-top whitespace-nowrap text-center">
                      <div
                        role="group"
                        aria-label={`${item.name} 결제자 선택`}
                        className="inline-flex items-center p-0.5 bg-slate-100 rounded-md"
                      >
                        {PAYER_OPTIONS.map((opt) => {
                          const currentPayer: PayerType =
                            item.payer === 'groom' || item.payer === 'bride'
                              ? item.payer
                              : 'joint';
                          const active = currentPayer === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => {
                                if (onChangePayer && currentPayer !== opt.value) {
                                  onChangePayer(item.id, opt.value);
                                }
                              }}
                              aria-pressed={active}
                              className={`px-2 py-0.5 text-[11px] rounded transition-colors whitespace-nowrap ${
                                active
                                  ? opt.value === 'groom'
                                    ? 'bg-white text-sky-800 font-semibold shadow-xs'
                                    : opt.value === 'bride'
                                    ? 'bg-white text-rose-700 font-semibold shadow-xs'
                                    : 'bg-white text-[#1B4D3E] font-semibold shadow-xs'
                                  : 'text-slate-500 hover:text-slate-800'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </td>

                    <td className="py-3.5 px-3 align-top whitespace-nowrap text-xs tabular-nums">
                      {item.paymentMethod === 'card' ? (
                        <div>
                          <span className="font-medium text-sky-800">카드</span>
                          <span className="text-slate-300 mx-1.5" aria-hidden="true">·</span>
                          {hasOverrides ? (
                            <span className="text-amber-800">월별 수동 분할</span>
                          ) : item.isInstallment ? (
                            <span className="text-slate-700 font-mono">
                              {item.startMonth || '미정'} ~ {effInst}개월 (월{' '}
                              {formatCompactKRW(monthlyPreview)})
                            </span>
                          ) : (
                            <span className="text-slate-600 font-mono">
                              {item.startMonth || '미정'} · 일시불
                            </span>
                          )}
                        </div>
                      ) : item.paymentMethod === 'point' ? (
                        <div>
                          <span className="font-medium text-violet-700">포인트</span>
                          <span className="text-slate-300 mx-1.5" aria-hidden="true">·</span>
                          <span className="text-slate-600 font-mono">
                            {item.startMonth || '미정'}
                          </span>
                          <span className="text-slate-300 mx-1.5" aria-hidden="true">·</span>
                          <span className="text-violet-700 font-medium">
                            {item.totalCost < 0 ? '포인트 차감' : '포인트 결제'}
                          </span>
                        </div>
                      ) : item.paymentMethod === 'gift' ? (
                        <div>
                          <span className="font-medium text-teal-700">축의</span>
                          <span className="text-slate-300 mx-1.5" aria-hidden="true">·</span>
                          <span className="text-slate-600 font-mono">
                            {item.startMonth || '미정'}
                          </span>
                          <span className="text-slate-300 mx-1.5" aria-hidden="true">·</span>
                          <span className="text-teal-700 font-medium">
                            {item.totalCost < 0 ? '축의 차감' : '축의 결제'}
                          </span>
                        </div>
                      ) : item.paymentMethod === 'service' ? (
                        <div>
                          <span className="font-medium text-amber-700">서비스</span>
                          <span className="text-slate-300 mx-1.5" aria-hidden="true">·</span>
                          <span className="text-slate-600 font-mono">
                            {item.startMonth || '미정'}
                          </span>
                          <span className="text-slate-300 mx-1.5" aria-hidden="true">·</span>
                          <span className="text-amber-700 font-medium">
                            {item.totalCost < 0
                              ? '서비스 차감'
                              : item.totalCost === 0
                              ? '무상 서비스'
                              : '서비스 제공'}
                          </span>
                        </div>
                      ) : (
                        <div>
                          <span className="font-medium text-emerald-800">현금</span>
                          <span className="text-slate-300 mx-1.5" aria-hidden="true">·</span>
                          <span className="text-slate-600 font-mono">
                            {item.startMonth || '미정'}
                          </span>
                          <span className="text-slate-300 mx-1.5" aria-hidden="true">·</span>
                          <span
                            className={
                              item.cashReceipt ? 'text-emerald-700 font-medium' : 'text-slate-400'
                            }
                          >
                            {item.cashReceipt ? '현금영수증 발행' : '현금영수증 미발행'}
                          </span>
                        </div>
                      )}
                    </td>

                    <td
                      className={`py-3.5 px-3 align-top text-right whitespace-nowrap font-mono text-xs sm:text-sm font-semibold tabular-nums ${
                        item.paymentMethod === 'service'
                          ? 'text-amber-700/80'
                          : item.totalCost < 0
                          ? 'text-emerald-700'
                          : 'text-slate-900'
                      }`}
                    >
                      {formatWon(item.totalCost)}
                      {item.paymentMethod === 'service' ? (
                        <div className="text-[10px] font-sans font-medium text-amber-700">
                          소계 제외
                        </div>
                      ) : item.totalCost < 0 ? (
                        <div className="text-[10px] font-sans font-medium text-emerald-600">
                          {item.paymentMethod === 'gift'
                            ? '축의 차감'
                            : item.paymentMethod === 'point'
                            ? '포인트 차감'
                            : '포인트·할인 차감'}
                        </div>
                      ) : null}
                    </td>

                    <td className="py-3.5 pl-3 pr-5 align-top text-right whitespace-nowrap">
                      {isConfirming ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteItem(item.id);
                              setConfirmDeleteId(null);
                            }}
                            className="px-2.5 py-1 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-md"
                          >
                            삭제 확인
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 text-xs text-slate-600 hover:text-slate-900"
                          >
                            취소
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onEditItem(item)}
                            aria-label={`${item.name} 수정`}
                            className="p-2 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded-lg"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            aria-label={`${item.name} 삭제`}
                            className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
