import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CashflowSettings,
  MonthlyCashflowPoint,
  PayerType,
  PaymentMethod,
  WeddingCategory,
  WeddingExpenseItem,
} from '../types/wedding';
import { PAYER_LABELS, PAYER_OPTIONS } from '../data/initialData';
import {
  formatCompactKRW,
  formatNum,
  getEffectiveInstallments,
  getItemAmountForMonth,
  getMonthlyPaymentPreview,
  resolveCategoryForGroup,
} from '../utils/calculations';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Download,
  FolderPlus,
  GripVertical,
  Layers,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';

interface SpreadsheetLedgerProps {
  items: WeddingExpenseItem[];
  settings: CashflowSettings;
  cashflowPoints: MonthlyCashflowPoint[];
  groupCategoryMap?: Record<string, WeddingCategory>;
  highlightedItemId?: string | null;
  onUpdateItem: (id: string, patch: Partial<WeddingExpenseItem>) => void;
  onEditItemModal: (item: WeddingExpenseItem) => void;
  onDeleteItem: (id: string) => void;
  onAddItemModal: (preset?: { groupName?: string; isDiscount?: boolean }) => void;
  onUpdateSettings: (patch: Partial<CashflowSettings>) => void;
  onSetZeroSheet: () => Promise<void> | void;
  onRestoreSample: () => Promise<void> | void;
  onCommitItemsArrangement: (
    nextItems: WeddingExpenseItem[],
    noticeText?: string
  ) => Promise<void> | void;
}

function sanitizeSignedNumericDraft(raw: string, allowNegative: boolean): string {
  if (!allowNegative) return raw.replace(/[^0-9]/g, '');
  const trimmed = raw.trim();
  const hasMinus = trimmed.startsWith('-');
  const digits = trimmed.replace(/[^0-9]/g, '');
  return hasMinus ? `-${digits}` : digits;
}

function parseSignedInt(raw: string, allowNegative: boolean): number {
  const cleaned = raw.replace(/,/g, '').trim();
  if (cleaned === '-' || cleaned === '') return 0;
  const num = Math.round(Number(cleaned) || 0);
  if (!allowNegative) return Math.max(0, num);
  return Math.max(-1000000000, Math.min(10000000000, num));
}

interface NumberInputCellProps {
  value: number;
  onCommit: (next: number) => void;
  ariaLabel: string;
  allowNegative?: boolean;
  className?: string;
}

const NumberInputCell: React.FC<NumberInputCellProps> = ({
  value,
  onCommit,
  ariaLabel,
  allowNegative = false,
  className = '',
}) => {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(String(value));

  const handleFocus = () => {
    setDraft(value === 0 ? '' : String(value));
    setFocused(true);
  };

  const handleBlur = () => {
    setFocused(false);
    const parsed = parseSignedInt(draft, allowNegative);
    if (parsed !== value) {
      onCommit(parsed);
    }
  };

  return (
    <input
      type="text"
      inputMode="text"
      aria-label={ariaLabel}
      value={focused ? draft : formatNum(value)}
      onFocus={handleFocus}
      onChange={(e) => setDraft(sanitizeSignedNumericDraft(e.target.value, allowNegative))}
      onBlur={handleBlur}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          (e.currentTarget as HTMLInputElement).blur();
        }
      }}
      className={`w-full bg-transparent text-right font-mono text-xs tabular-nums focus:outline-none focus:bg-white focus:ring-1 focus:ring-[#1B4D3E] rounded px-1.5 py-1 ${className}`}
    />
  );
};

interface GroupRunInfo {
  groupName: string;
  isStart: boolean;
  span: number;
  startIndex: number;
  groupTotalCost: number;
}

export const SpreadsheetLedger: React.FC<SpreadsheetLedgerProps> = ({
  items,
  settings,
  cashflowPoints,
  groupCategoryMap = {},
  highlightedItemId,
  onUpdateItem,
  onEditItemModal,
  onDeleteItem,
  onAddItemModal,
  onUpdateSettings,
  onSetZeroSheet,
  onRestoreSample,
  onCommitItemsArrangement,
}) => {
  const [editingCell, setEditingCell] = useState<{
    itemId: string;
    monthKey: string;
    value: string;
  } | null>(null);
  const [confirmResetMode, setConfirmResetMode] = useState<'zero' | 'sample' | null>(null);
  const [isResetting, setIsResetting] = useState(false);

  // Ordering & Grouping state
  const [isOrganizeMode, setIsOrganizeMode] = useState(false);
  const [payerFilter, setPayerFilter] = useState<'all' | PayerType>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkGroupInput, setBulkGroupInput] = useState('');
  const [editingGroupRunStart, setEditingGroupRunStart] = useState<number | null>(null);
  const [editingGroupDraft, setEditingGroupDraft] = useState('');
  const [assigningRowId, setAssigningRowId] = useState<string | null>(null);
  const [assigningRowDraft, setAssigningRowDraft] = useState('');

  // Drag-and-drop state
  const [dragArmedId, setDragArmedId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const rowRefs = useRef<Record<string, HTMLTableRowElement | null>>({});

  useEffect(() => {
    if (!highlightedItemId) return;
    const rowEl = rowRefs.current[highlightedItemId];
    if (rowEl) {
      rowEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [highlightedItemId, items.length]);

  useEffect(() => {
    setSelectedIds((prev) => prev.filter((id) => items.some((item) => item.id === id)));
  }, [items]);

  const monthKeys = useMemo(() => cashflowPoints.map((p) => p.monthKey), [cashflowPoints]);

  const totalWeddingSum = useMemo(
    () =>
      items
        .filter((item) => item.paymentMethod !== 'service')
        .reduce((sum, item) => sum + item.totalCost, 0),
    [items]
  );

  const existingGroups = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    items.forEach((item) => {
      const g = (item.groupName || '').trim();
      if (g && !seen.has(g)) {
        seen.add(g);
        list.push(g);
      }
    });
    return list;
  }, [items]);

  const payerTotals = useMemo(() => {
    const acc = {
      all: { count: items.length, sum: 0 },
      groom: { count: 0, sum: 0 },
      bride: { count: 0, sum: 0 },
      joint: { count: 0, sum: 0 },
    };
    items.forEach((item) => {
      const p: PayerType = item.payer === 'groom' || item.payer === 'bride' ? item.payer : 'joint';
      const costForTotal = item.paymentMethod === 'service' ? 0 : item.totalCost;
      acc.all.sum += costForTotal;
      acc[p].count += 1;
      acc[p].sum += costForTotal;
    });
    return acc;
  }, [items]);

  const visibleItems = useMemo(
    () =>
      payerFilter === 'all'
        ? items
        : items.filter((item) => (item.payer || 'joint') === payerFilter),
    [items, payerFilter]
  );

  const visibleWeddingSum = useMemo(
    () =>
      visibleItems
        .filter((item) => item.paymentMethod !== 'service')
        .reduce((sum, item) => sum + item.totalCost, 0),
    [visibleItems]
  );

  // Precompute contiguous group spans for leftmost merged column
  const groupRuns = useMemo<GroupRunInfo[]>(() => {
    const result: GroupRunInfo[] = new Array(visibleItems.length);
    let i = 0;
    while (i < visibleItems.length) {
      const g = (visibleItems[i].groupName || '').trim();
      const firstCost =
        visibleItems[i].paymentMethod === 'service' ? 0 : visibleItems[i].totalCost;
      if (!g) {
        result[i] = {
          groupName: '',
          isStart: true,
          span: 1,
          startIndex: i,
          groupTotalCost: firstCost,
        };
        i += 1;
        continue;
      }
      let end = i + 1;
      let sum = firstCost;
      while (end < visibleItems.length && (visibleItems[end].groupName || '').trim() === g) {
        sum += visibleItems[end].paymentMethod === 'service' ? 0 : visibleItems[end].totalCost;
        end += 1;
      }
      const span = end - i;
      for (let k = i; k < end; k += 1) {
        result[k] = {
          groupName: g,
          isStart: k === i,
          span,
          startIndex: i,
          groupTotalCost: sum,
        };
      }
      i = end;
    }
    return result;
  }, [visibleItems]);

  const moveItemByIndex = (fromIdx: number, toIdx: number) => {
    if (
      fromIdx < 0 ||
      toIdx < 0 ||
      fromIdx >= items.length ||
      toIdx >= items.length ||
      fromIdx === toIdx
    ) {
      return;
    }
    const next = [...items];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    void onCommitItemsArrangement(next);
  };

  const moveGroupBlock = (startIndex: number, span: number, direction: 'up' | 'down') => {
    if (direction === 'up') {
      if (startIndex <= 0) return;
      const prevRunStart = groupRuns[startIndex - 1].startIndex;
      const next = [...items];
      const block = next.splice(startIndex, span);
      next.splice(prevRunStart, 0, ...block);
      void onCommitItemsArrangement(next);
    } else {
      const blockEnd = startIndex + span;
      if (blockEnd >= items.length) return;
      const nextRunSpan = groupRuns[blockEnd].span;
      const next = [...items];
      const block = next.splice(startIndex, span);
      next.splice(startIndex + nextRunSpan, 0, ...block);
      void onCommitItemsArrangement(next);
    }
  };

  const handleRenameGroupRun = (startIndex: number, span: number, nextNameRaw: string) => {
    const clean = nextNameRaw.trim().slice(0, 40);
    const targetIds = new Set(
      visibleItems.slice(startIndex, startIndex + span).map((item) => item.id)
    );
    const next = items.map((item) =>
      targetIds.has(item.id)
        ? {
            ...item,
            groupName: clean,
            category: clean
              ? resolveCategoryForGroup(clean, groupCategoryMap, item.category)
              : item.category,
          }
        : item
    );
    setEditingGroupRunStart(null);
    void onCommitItemsArrangement(
      next,
      clean ? `그룹 이름이 '${clean}'(으)로 변경되었습니다.` : '그룹 지정이 해제되었습니다.'
    );
  };

  const assignGroupAndCluster = (targetIds: string[], rawGroupName: string) => {
    const clean = rawGroupName.trim().slice(0, 40);
    const targetSet = new Set(targetIds);
    if (targetSet.size === 0) return;

    const updatedSelected = items
      .filter((i) => targetSet.has(i.id))
      .map((i) => ({
        ...i,
        groupName: clean,
        category: clean
          ? resolveCategoryForGroup(clean, groupCategoryMap, i.category)
          : i.category,
      }));

    if (!clean) {
      // Ungroup in place
      const next = items.map((item) =>
        targetSet.has(item.id) ? { ...item, groupName: '' } : item
      );
      void onCommitItemsArrangement(next, `${targetSet.size}개 항목의 그룹이 해제되었습니다.`);
      return;
    }

    const remaining = items.filter((i) => !targetSet.has(i.id));
    // Find if an existing group with the same name already exists among remaining items
    let insertIdx = -1;
    for (let i = remaining.length - 1; i >= 0; i -= 1) {
      if ((remaining[i].groupName || '').trim() === clean) {
        insertIdx = i + 1;
        break;
      }
    }

    if (insertIdx === -1) {
      // Insert at the original position of the first selected item
      const firstOrigIdx = items.findIndex((i) => targetSet.has(i.id));
      let precedingRemaining = 0;
      for (let i = 0; i < firstOrigIdx; i += 1) {
        if (!targetSet.has(items[i].id)) precedingRemaining += 1;
      }
      insertIdx = precedingRemaining;
    }

    const next = [
      ...remaining.slice(0, insertIdx),
      ...updatedSelected,
      ...remaining.slice(insertIdx),
    ];
    void onCommitItemsArrangement(
      next,
      `${updatedSelected.length}개 항목을 '${clean}' 그룹으로 묶었습니다.`
    );
  };

  const handleBulkGroupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIds.length === 0 || !bulkGroupInput.trim()) return;
    assignGroupAndCluster(selectedIds, bulkGroupInput);
    setSelectedIds([]);
    setBulkGroupInput('');
  };

  const handleBulkUngroup = () => {
    if (selectedIds.length === 0) return;
    assignGroupAndCluster(selectedIds, '');
    setSelectedIds([]);
  };

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleMonthCellCommit = () => {
    if (!editingCell) return;
    const item = items.find((i) => i.id === editingCell.itemId);
    if (!item) {
      setEditingCell(null);
      return;
    }

    const parsed = parseSignedInt(editingCell.value, true);
    const nextOverrides = { ...(item.monthlyOverrides || {}), [editingCell.monthKey]: parsed };
    const monthSum = monthKeys.reduce((acc, mk) => {
      if (Object.prototype.hasOwnProperty.call(nextOverrides, mk)) {
        return acc + nextOverrides[mk];
      }
      return acc + getItemAmountForMonth({ ...item, monthlyOverrides: nextOverrides }, mk);
    }, 0);

    onUpdateItem(item.id, {
      monthlyOverrides: nextOverrides,
      totalCost: monthSum,
    });
    setEditingCell(null);
  };

  const handlePaymentMethodChange = (item: WeddingExpenseItem, nextMethod: PaymentMethod) => {
    if (nextMethod === 'cash') {
      onUpdateItem(item.id, {
        paymentMethod: 'cash',
        isInstallment: false,
        installments: 1,
        monthlyOverrides: undefined,
      });
    } else if (nextMethod === 'point' || nextMethod === 'service' || nextMethod === 'gift') {
      onUpdateItem(item.id, {
        paymentMethod: nextMethod,
        isInstallment: false,
        installments: 1,
        cashReceipt: false,
        monthlyOverrides: undefined,
      });
    } else {
      onUpdateItem(item.id, {
        paymentMethod: 'card',
        cashReceipt: false,
        monthlyOverrides: undefined,
      });
    }
  };

  const handleExportCSV = () => {
    const header = [
      '그룹',
      '구분',
      '항목',
      '결제자',
      '결제수단',
      '할부/현금영수증',
      '총비용',
      '시작월',
      '월납입액',
      ...monthKeys,
    ];

    const rows: string[][] = [];
    items.forEach((item) => {
      const payerLabel = PAYER_LABELS[item.payer || 'joint'];
      const methodLabel =
        item.paymentMethod === 'card'
          ? '카드'
          : item.paymentMethod === 'point'
          ? '포인트'
          : item.paymentMethod === 'gift'
          ? '축의'
          : item.paymentMethod === 'service'
          ? '서비스'
          : '현금';
      const detailLabel =
        item.paymentMethod === 'card'
          ? item.isInstallment
            ? `${getEffectiveInstallments(item)}개월 할부`
            : '일시불'
          : item.paymentMethod === 'point'
          ? item.totalCost < 0
            ? '포인트 차감'
            : '포인트 결제'
          : item.paymentMethod === 'gift'
          ? item.totalCost < 0
            ? '축의 차감'
            : '축의 결제'
          : item.paymentMethod === 'service'
          ? item.totalCost < 0
            ? '서비스 차감'
            : item.totalCost === 0
            ? '무상 서비스'
            : '서비스 제공'
          : item.cashReceipt
          ? '현금영수증 발행'
          : '현금영수증 미발행';

      rows.push([
        item.groupName || '-',
        '결혼지출',
        item.name,
        payerLabel,
        methodLabel,
        detailLabel,
        String(item.totalCost),
        item.startMonth || '',
        String(getMonthlyPaymentPreview(item)),
        ...monthKeys.map((mk) => String(getItemAmountForMonth(item, mk))),
      ]);
    });

    rows.push([
      '고정지출',
      '고정지출',
      '월 고정 생활비',
      '공동',
      '-',
      '매월',
      String(settings.monthlyLivingExpense),
      '-',
      String(settings.monthlyLivingExpense),
      ...cashflowPoints.map((p) => String(p.livingExpense)),
    ]);
    rows.push([
      '합계',
      '합계',
      '결혼 지출 소계',
      '-',
      '-',
      '-',
      String(totalWeddingSum),
      '-',
      '-',
      ...cashflowPoints.map((p) => String(p.weddingExpense)),
    ]);
    rows.push([
      '합계',
      '합계',
      '지출계 (결혼+생활비)',
      '-',
      '-',
      '-',
      '-',
      '-',
      '-',
      ...cashflowPoints.map((p) => String(p.totalExpense)),
    ]);
    rows.push([
      '수입',
      '수입',
      '남편 월급',
      '신랑',
      '-',
      '-',
      String(settings.husbandSalary),
      '-',
      String(settings.husbandSalary),
      ...monthKeys.map(() => String(settings.husbandSalary)),
    ]);
    rows.push([
      '수입',
      '수입',
      '남편 기타수입',
      '신랑',
      '-',
      '-',
      String(settings.husbandOtherIncome),
      '-',
      String(settings.husbandOtherIncome),
      ...monthKeys.map(() => String(settings.husbandOtherIncome)),
    ]);
    rows.push([
      '수입',
      '수입',
      '아내 월급',
      '신부',
      '-',
      '-',
      String(settings.wifeSalary),
      '-',
      String(settings.wifeSalary),
      ...monthKeys.map(() => String(settings.wifeSalary)),
    ]);
    rows.push([
      '수입',
      '수입',
      '아내 기타수입',
      '신부',
      '-',
      '-',
      String(settings.wifeOtherIncome),
      '-',
      String(settings.wifeOtherIncome),
      ...monthKeys.map(() => String(settings.wifeOtherIncome)),
    ]);
    rows.push([
      '수입',
      '수입',
      '예상 축의금',
      '공동',
      '-',
      `${settings.weddingGiftInstallments}개월`,
      String(settings.weddingGiftAmount),
      settings.weddingGiftMonth,
      '-',
      ...cashflowPoints.map((p) => String(p.giftIncome)),
    ]);
    rows.push([
      '합계',
      '합계',
      '수입계',
      '-',
      '-',
      '-',
      '-',
      '-',
      '-',
      ...cashflowPoints.map((p) => String(p.totalIncome)),
    ]);
    rows.push([
      '현금흐름',
      '현금흐름',
      '수입 - 지출',
      '-',
      '-',
      '-',
      '-',
      '-',
      '-',
      ...cashflowPoints.map((p) => String(p.netCashflow)),
    ]);
    rows.push([
      '현금흐름',
      '현금흐름',
      '누적 여유자금 (초기자금 포함)',
      '-',
      '-',
      '-',
      String(settings.initialSavings),
      '-',
      '-',
      ...cashflowPoints.map((p) => String(p.cumulativeBalance)),
    ]);

    const csvContent =
      '\uFEFF' +
      [header, ...rows]
        .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
        .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wedding-cashflow-${settings.timelineStart}-to-${settings.timelineEnd}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Toolbar */}
      <div className="p-4 sm:px-6 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3 bg-white">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-slate-900">
              월별 결혼 예산 &amp; 수입·지출 현금흐름 시트
            </h2>
            <span className="text-xs text-slate-400">·</span>
            <span className="text-xs text-slate-500">
              가장 왼편의 그룹과 행 순서를 직접 편집하거나 드래그해 정리할 수 있습니다.
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs">
            <span className="text-slate-500 whitespace-nowrap">기간</span>
            <input
              type="month"
              aria-label="타임라인 시작 월"
              value={settings.timelineStart}
              onChange={(e) => {
                if (e.target.value && e.target.value <= settings.timelineEnd) {
                  onUpdateSettings({ timelineStart: e.target.value });
                }
              }}
              className="bg-transparent font-mono text-xs text-slate-800 focus:outline-none"
            />
            <span className="text-slate-400">~</span>
            <input
              type="month"
              aria-label="타임라인 종료 월"
              value={settings.timelineEnd}
              onChange={(e) => {
                if (e.target.value && e.target.value >= settings.timelineStart) {
                  onUpdateSettings({ timelineEnd: e.target.value });
                }
              }}
              className="bg-transparent font-mono text-xs text-slate-800 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              setIsOrganizeMode((v) => !v);
              setSelectedIds([]);
              setAssigningRowId(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              isOrganizeMode
                ? 'bg-[#1B4D3E]/10 text-[#1B4D3E] border-[#1B4D3E]/30'
                : 'text-slate-700 bg-slate-50 hover:bg-slate-100 border-slate-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            {isOrganizeMode ? '그룹·순서 편집 완료' : '그룹·순서 편집'}
          </button>

          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            CSV 내보내기
          </button>

          {confirmResetMode ? (
            <div
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs border ${
                confirmResetMode === 'zero'
                  ? 'bg-rose-50 border-rose-200 text-rose-900'
                  : 'bg-slate-100 border-slate-200 text-slate-800'
              }`}
            >
              <span className="font-medium">
                {confirmResetMode === 'zero'
                  ? '결혼 지출 항목 금액만 0원으로 초기화할까요? (생활비·수입 유지)'
                  : '예시 금액으로 채울까요?'}
              </span>
              <button
                type="button"
                disabled={isResetting}
                onClick={async () => {
                  setIsResetting(true);
                  try {
                    if (confirmResetMode === 'zero') {
                      await onSetZeroSheet();
                    } else {
                      await onRestoreSample();
                    }
                    setConfirmResetMode(null);
                  } finally {
                    setIsResetting(false);
                  }
                }}
                className={`px-2.5 py-1 text-white rounded font-medium disabled:opacity-50 ${
                  confirmResetMode === 'zero'
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-[#1B4D3E] hover:bg-[#153D31]'
                }`}
              >
                {isResetting ? '처리 중...' : '확인'}
              </button>
              <button
                type="button"
                disabled={isResetting}
                onClick={() => setConfirmResetMode(null)}
                className="px-1.5 py-1 text-slate-600 hover:text-slate-900 disabled:opacity-50"
              >
                취소
              </button>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setConfirmResetMode('zero')}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                0원 초기화
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetMode('sample')}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                예시 채우기
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => onAddItemModal({ isDiscount: true })}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            포인트·축의·할인 (-)
          </button>

          <button
            type="button"
            onClick={() => onAddItemModal()}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#153D31] rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            항목 추가
          </button>
        </div>
      </div>

      {/* Payer Filter & Summary Tabs */}
      <div className="px-4 sm:px-6 py-2.5 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[11px] font-medium text-slate-500">결제자별 보기</span>
          <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
            {(
              [
                { id: 'all', label: '전체', meta: payerTotals.all },
                { id: 'groom', label: '신랑', meta: payerTotals.groom },
                { id: 'bride', label: '신부', meta: payerTotals.bride },
                { id: 'joint', label: '공동', meta: payerTotals.joint },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPayerFilter(tab.id)}
                className={`px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  payerFilter === tab.id
                    ? 'bg-white text-slate-900 font-semibold shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 font-medium'
                }`}
              >
                {tab.label} {tab.meta.count}건 · {formatCompactKRW(tab.meta.sum)}
              </button>
            ))}
          </div>
        </div>
        {payerFilter !== 'all' && (
          <span className="text-[11px] text-slate-500">
            * 행 순서 이동은 <strong className="text-slate-700">전체</strong> 보기에서 가능합니다.
          </span>
        )}
      </div>

      {/* Bulk Grouping & Reorder Bar (visible when organize mode is active) */}
      {isOrganizeMode && (
        <div className="px-4 sm:px-6 py-3 bg-emerald-50/60 border-b border-emerald-200/80 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="text-xs text-slate-700 space-y-1">
            <div className="font-semibold text-[#1B4D3E]">
              항목 선택 그룹화 및 순서 조정 ({selectedIds.length}개 선택됨)
            </div>
            <p className="text-[11px] text-slate-600">
              원하는 항목 왼쪽의 체크박스를 여러 개 선택한 뒤 그룹 이름을 입력하면 자동으로 묶여 가장 왼편에 표시됩니다. 핸들 드래그 또는 ▲/▼ 버튼으로 순서도 변경할 수 있습니다.
            </p>
          </div>

          <form
            onSubmit={handleBulkGroupSubmit}
            className="flex flex-wrap items-center gap-2 shrink-0"
          >
            <input
              type="text"
              maxLength={40}
              value={bulkGroupInput}
              onChange={(e) => setBulkGroupInput(e.target.value)}
              placeholder="새 그룹명 (예: 스드메, 예식)"
              aria-label="선택 항목 그룹 이름"
              className="w-44 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#1B4D3E]"
            />
            {existingGroups.slice(0, 5).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setBulkGroupInput(g)}
                className={`px-2 py-1 text-[11px] rounded border transition-colors ${
                  bulkGroupInput.trim() === g
                    ? 'bg-[#1B4D3E] text-white border-[#1B4D3E]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {g}
              </button>
            ))}
            <button
              type="submit"
              disabled={selectedIds.length === 0 || !bulkGroupInput.trim()}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#153D31] disabled:opacity-40 rounded-lg whitespace-nowrap"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              선택 항목 그룹화
            </button>
            {selectedIds.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleBulkUngroup}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg whitespace-nowrap"
                >
                  그룹 해제
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="px-2 py-1.5 text-xs text-slate-500 hover:text-slate-900"
                >
                  선택 취소
                </button>
              </>
            )}
          </form>
        </div>
      )}

      {/* Horizontal Cashflow Spreadsheet */}
      <div className="overflow-x-auto relative">
        <table className="border-collapse text-xs w-max min-w-full">
          <thead>
            <tr className="bg-slate-100 border-b border-slate-300 text-slate-700 font-semibold">
              <th className="sticky left-0 z-20 bg-slate-100 border-r border-slate-200 py-2.5 px-2.5 text-left min-w-[124px] w-[124px]">
                그룹
              </th>
              <th className="sm:sticky sm:left-[124px] sm:z-20 bg-slate-100 border-r border-slate-200 py-2.5 px-2.5 text-left min-w-[206px] w-[206px]">
                항목
              </th>
              <th className="md:sticky md:left-[330px] md:z-20 bg-slate-100 border-r border-slate-200 py-2.5 px-2 text-right min-w-[106px] w-[106px]">
                총비용
              </th>
              <th className="bg-slate-100 border-r border-slate-200 py-2.5 px-2 text-center min-w-[126px] w-[126px]">
                결제자
              </th>
              <th className="bg-slate-100 border-r border-slate-200 py-2.5 px-2 text-center min-w-[74px] w-[74px]">
                결제수단
              </th>
              <th className="bg-slate-100 border-r border-slate-200 py-2.5 px-2 text-center min-w-[94px] w-[94px]">
                시작 월
              </th>
              <th className="bg-slate-100 border-r border-slate-200 py-2.5 px-2 text-center min-w-[130px] w-[130px]">
                할부 / 현금영수증
              </th>
              <th className="bg-slate-100 border-r-2 border-slate-300 py-2.5 px-2 text-right min-w-[92px] w-[92px]">
                월 납입액
              </th>
              {cashflowPoints.map((pt) => (
                <th
                  key={pt.monthKey}
                  className="py-2.5 px-2.5 text-right font-mono tabular-nums border-r border-slate-200 min-w-[94px] whitespace-nowrap"
                >
                  {pt.monthKey}
                </th>
              ))}
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-200">
            <tr className="bg-slate-50/90">
              <td
                colSpan={8 + monthKeys.length}
                className="py-1.5 px-3 text-[11px] font-semibold text-slate-600"
              >
                {payerFilter === 'all'
                  ? `결혼 지출 (${items.length}개 항목 · 합계 ${formatCompactKRW(totalWeddingSum)}) — 좌측 그룹 셀 클릭으로 이름 변경·이동, 행 드래그 또는 ▲/▼로 순서를 변경할 수 있습니다`
                  : `결혼 지출 · ${PAYER_LABELS[payerFilter]} 결제 (${visibleItems.length}개 항목 · 합계 ${formatCompactKRW(visibleWeddingSum)} / 전체 ${formatCompactKRW(totalWeddingSum)})`}
              </td>
            </tr>

            {visibleItems.length === 0 ? (
              <tr className="bg-white">
                <td
                  colSpan={8 + monthKeys.length}
                  className="py-6 px-4 text-center text-xs text-slate-500"
                >
                  {PAYER_LABELS[payerFilter as PayerType] || ''} 결제자로 지정된 항목이 없습니다.
                </td>
              </tr>
            ) : (
              visibleItems.map((item, idx) => {
              const hasOverrides =
                item.monthlyOverrides && Object.keys(item.monthlyOverrides).length > 0;
              const monthlyPreview = getMonthlyPaymentPreview(item);
              const isHighlighted = highlightedItemId === item.id;
              const run = groupRuns[idx];
              const isSelected = selectedIds.includes(item.id);
              const isDragging = draggingId === item.id;
              const isDragTarget = dragOverId === item.id && draggingId !== item.id;
              const currentPayer: PayerType =
                item.payer === 'groom' || item.payer === 'bride' ? item.payer : 'joint';
              const canReorder = payerFilter === 'all';

              return (
                <tr
                  key={item.id}
                  ref={(el) => {
                    rowRefs.current[item.id] = el;
                  }}
                  draggable={canReorder && dragArmedId === item.id}
                  onDragStart={(e) => {
                    if (!canReorder || dragArmedId !== item.id) {
                      e.preventDefault();
                      return;
                    }
                    setDraggingId(item.id);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', item.id);
                  }}
                  onDragOver={(e) => {
                    if (!canReorder || !draggingId) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverId !== item.id) setDragOverId(item.id);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (canReorder && draggingId && draggingId !== item.id) {
                      const fromIdx = items.findIndex((i) => i.id === draggingId);
                      const toIdx = items.findIndex((i) => i.id === item.id);
                      if (fromIdx !== -1 && toIdx !== -1) {
                        moveItemByIndex(fromIdx, toIdx);
                      }
                    }
                    setDragArmedId(null);
                    setDraggingId(null);
                    setDragOverId(null);
                  }}
                  onDragEnd={() => {
                    setDragArmedId(null);
                    setDraggingId(null);
                    setDragOverId(null);
                  }}
                  className={`hover:bg-slate-50/70 group transition-colors ${
                    isHighlighted ? 'bg-emerald-50/80' : ''
                  } ${isDragging ? 'opacity-45' : ''} ${
                    isDragTarget ? 'outline-2 outline-[#1B4D3E] -outline-offset-2' : ''
                  }`}
                >
                  {/* Sticky Col 1 (Leftmost): Group */}
                  {isOrganizeMode ? (
                    <td
                      className={`sticky left-0 z-10 border-r border-slate-200 py-1 px-1.5 ${
                        isSelected ? 'bg-emerald-50/90' : 'bg-slate-50/70'
                      }`}
                    >
                      <div className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectRow(item.id)}
                          aria-label={`${item.name} 그룹화 선택`}
                          className="w-3.5 h-3.5 accent-[#1B4D3E] rounded shrink-0 cursor-pointer"
                        />
                        <input
                          type="text"
                          list="wedding-group-options"
                          maxLength={40}
                          value={
                            assigningRowId === item.id
                              ? assigningRowDraft
                              : item.groupName || ''
                          }
                          placeholder="미지정"
                          aria-label={`${item.name} 그룹 입력`}
                          onFocus={() => {
                            setAssigningRowId(item.id);
                            setAssigningRowDraft(item.groupName || '');
                          }}
                          onChange={(e) => setAssigningRowDraft(e.target.value)}
                          onBlur={() => {
                            if (assigningRowId === item.id) {
                              const trimmed = assigningRowDraft.trim();
                              if (trimmed !== (item.groupName || '').trim()) {
                                assignGroupAndCluster([item.id], trimmed);
                              }
                              setAssigningRowId(null);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              (e.currentTarget as HTMLInputElement).blur();
                            }
                            if (e.key === 'Escape') {
                              setAssigningRowId(null);
                            }
                          }}
                          className="w-full min-w-0 bg-white border border-slate-200 rounded px-1.5 py-0.5 text-[11px] font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#1B4D3E]"
                        />
                      </div>
                    </td>
                  ) : run.isStart ? (
                    run.groupName ? (
                      <td
                        rowSpan={run.span}
                        className="sticky left-0 z-10 bg-slate-50/95 border-r border-slate-200 py-2 px-2 align-middle"
                      >
                        {editingGroupRunStart === run.startIndex ? (
                          <input
                            type="text"
                            autoFocus
                            maxLength={40}
                            value={editingGroupDraft}
                            onChange={(e) => setEditingGroupDraft(e.target.value)}
                            onBlur={() =>
                              handleRenameGroupRun(run.startIndex, run.span, editingGroupDraft)
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                handleRenameGroupRun(run.startIndex, run.span, editingGroupDraft);
                              }
                              if (e.key === 'Escape') {
                                setEditingGroupRunStart(null);
                              }
                            }}
                            aria-label="그룹 이름 수정"
                            className="w-full bg-white border border-[#1B4D3E] rounded px-1.5 py-1 text-[11px] font-semibold text-slate-900 focus:outline-none"
                          />
                        ) : (
                          <div className="space-y-1 group/grp">
                            <div className="flex items-start justify-between gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingGroupRunStart(run.startIndex);
                                  setEditingGroupDraft(run.groupName);
                                }}
                                title="클릭하여 그룹 이름 수정"
                                className="text-left text-[11px] font-semibold text-[#1B4D3E] hover:underline leading-tight break-keep"
                              >
                                {run.groupName}
                              </button>
                              {canReorder && (
                                <div className="flex items-center gap-0.5 opacity-0 group-hover/grp:opacity-100 transition-opacity shrink-0">
                                  <button
                                    type="button"
                                    disabled={run.startIndex === 0}
                                    onClick={() => moveGroupBlock(run.startIndex, run.span, 'up')}
                                    aria-label={`${run.groupName} 그룹 위로 이동`}
                                    className="p-0.5 text-slate-400 hover:text-slate-800 disabled:opacity-25"
                                  >
                                    <ArrowUp className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={run.startIndex + run.span >= items.length}
                                    onClick={() => moveGroupBlock(run.startIndex, run.span, 'down')}
                                    aria-label={`${run.groupName} 그룹 아래로 이동`}
                                    className="p-0.5 text-slate-400 hover:text-slate-800 disabled:opacity-25"
                                  >
                                    <ArrowDown className="w-3 h-3" />
                                  </button>
                                </div>
                              )}
                            </div>
                            <div className="flex items-center justify-between gap-1 text-[10px] text-slate-500 font-mono tabular-nums leading-tight">
                              <span>
                                {run.span}건 · {formatCompactKRW(run.groupTotalCost)}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  onAddItemModal({ groupName: run.groupName, isDiscount: true })
                                }
                                title={`${run.groupName} 그룹에 포인트·축의·할인 차감 추가`}
                                className="opacity-0 group-hover/grp:opacity-100 transition-opacity font-sans font-medium text-emerald-700 hover:underline whitespace-nowrap"
                              >
                                +차감
                              </button>
                            </div>
                          </div>
                        )}
                      </td>
                    ) : (
                      <td className="sticky left-0 z-10 bg-white group-hover:bg-slate-50 border-r border-slate-200 py-1 px-2">
                        {assigningRowId === item.id ? (
                          <input
                            type="text"
                            autoFocus
                            list="wedding-group-options"
                            maxLength={40}
                            value={assigningRowDraft}
                            placeholder="그룹명 입력"
                            onChange={(e) => setAssigningRowDraft(e.target.value)}
                            onBlur={() => {
                              const trimmed = assigningRowDraft.trim();
                              if (trimmed) assignGroupAndCluster([item.id], trimmed);
                              setAssigningRowId(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                const trimmed = assigningRowDraft.trim();
                                if (trimmed) assignGroupAndCluster([item.id], trimmed);
                                setAssigningRowId(null);
                              }
                              if (e.key === 'Escape') setAssigningRowId(null);
                            }}
                            className="w-full bg-white border border-[#1B4D3E] rounded px-1.5 py-0.5 text-[11px] text-slate-900 focus:outline-none"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setAssigningRowId(item.id);
                              setAssigningRowDraft('');
                            }}
                            className="text-[11px] text-slate-400 hover:text-[#1B4D3E] hover:underline whitespace-nowrap"
                          >
                            + 그룹 지정
                          </button>
                        )}
                      </td>
                    )
                  ) : null}

                  {/* Sticky Col 2: Reorder Handle + Complete + Name */}
                  <td
                    className={`sm:sticky sm:left-[124px] sm:z-10 group-hover:bg-slate-50 border-r border-slate-200 py-1.5 px-2 ${
                      isHighlighted ? 'bg-emerald-50' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1 min-w-0">
                        {canReorder && (
                          <span
                            onMouseDown={() => setDragArmedId(item.id)}
                            onMouseUp={() => setDragArmedId(null)}
                            title="드래그해 순서 변경"
                            className={`cursor-grab active:cursor-grabbing text-slate-300 hover:text-slate-600 shrink-0 ${
                              isOrganizeMode ? 'opacity-100' : 'opacity-40 group-hover:opacity-100'
                            }`}
                          >
                            <GripVertical className="w-3.5 h-3.5" />
                          </span>
                        )}

                        <button
                          type="button"
                          onClick={() => onUpdateItem(item.id, { completed: !item.completed })}
                          aria-label={`${item.name} 완료 토글`}
                          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                            item.completed
                              ? 'bg-[#1B4D3E] border-[#1B4D3E] text-white'
                              : 'border-slate-300 hover:border-[#1B4D3E]'
                          }`}
                        >
                          {item.completed && <Check className="w-3 h-3 stroke-[2.5]" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditItemModal(item)}
                          title={item.notes || item.category}
                          className={`truncate text-left font-medium hover:text-[#1B4D3E] ${
                            item.completed ? 'text-slate-400 line-through' : 'text-slate-800'
                          }`}
                        >
                          {item.name}
                        </button>
                      </div>

                      <div
                        className={`items-center gap-0.5 shrink-0 ${
                          isOrganizeMode ? 'flex' : 'hidden group-hover:flex'
                        }`}
                      >
                        {canReorder && (
                          <>
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveItemByIndex(idx, idx - 1)}
                              aria-label={`${item.name} 위로 이동`}
                              className="p-0.5 text-slate-400 hover:text-slate-800 disabled:opacity-25"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === items.length - 1}
                              onClick={() => moveItemByIndex(idx, idx + 1)}
                              aria-label={`${item.name} 아래로 이동`}
                              className="p-0.5 text-slate-400 hover:text-slate-800 disabled:opacity-25"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => onEditItemModal(item)}
                          aria-label={`${item.name} 상세 수정`}
                          className="p-0.5 text-slate-400 hover:text-slate-700"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteItem(item.id)}
                          aria-label={`${item.name} 삭제`}
                          className="p-0.5 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </td>

                  {/* Col 3: 총비용 */}
                  <td
                    title={
                      item.paymentMethod === 'service'
                        ? '결제수단이 서비스인 항목은 결혼 지출 소계에 합산되지 않습니다'
                        : undefined
                    }
                    className={`md:sticky md:left-[330px] md:z-10 border-r border-slate-200 py-0.5 px-1 ${
                      item.paymentMethod === 'service'
                        ? 'bg-slate-50/75'
                        : item.totalCost < 0
                        ? 'bg-emerald-50/75'
                        : 'bg-amber-50/55'
                    }`}
                  >
                    <NumberInputCell
                      value={item.totalCost}
                      allowNegative
                      ariaLabel={`${item.name} 총비용`}
                      onCommit={(next) =>
                        onUpdateItem(item.id, {
                          totalCost: next,
                          monthlyOverrides: undefined,
                        })
                      }
                      className={`font-medium ${
                        item.paymentMethod === 'service'
                          ? 'text-amber-700/80'
                          : item.totalCost < 0
                          ? 'text-emerald-700'
                          : 'text-slate-900'
                      }`}
                    />
                  </td>

                  {/* Col 4: 결제자 탭 (신랑 / 신부 / 공동) */}
                  <td className="bg-amber-50/55 border-r border-slate-200 py-1 px-1.5 text-center">
                    <div
                      role="group"
                      aria-label={`${item.name} 결제자 선택`}
                      className="inline-flex items-center p-0.5 bg-slate-200/75 rounded-md"
                    >
                      {PAYER_OPTIONS.map((opt) => {
                        const active = currentPayer === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => {
                              if (currentPayer !== opt.value) {
                                onUpdateItem(item.id, { payer: opt.value });
                              }
                            }}
                            aria-pressed={active}
                            className={`px-1.5 py-0.5 text-[11px] rounded transition-colors whitespace-nowrap ${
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

                  {/* Col 4: 결제수단 (카드 / 현금 / 포인트 / 축의 / 서비스) */}
                  <td className="bg-amber-50/55 border-r border-slate-200 py-0.5 px-1 text-center">
                    <select
                      aria-label={`${item.name} 결제수단`}
                      value={item.paymentMethod}
                      onChange={(e) =>
                        handlePaymentMethodChange(item, e.target.value as PaymentMethod)
                      }
                      className={`w-full bg-transparent text-center text-[11px] font-medium rounded py-1 focus:outline-none focus:bg-white focus:ring-1 focus:ring-[#1B4D3E] cursor-pointer ${
                        item.paymentMethod === 'card'
                          ? 'text-sky-800'
                          : item.paymentMethod === 'point'
                          ? 'text-violet-700'
                          : item.paymentMethod === 'gift'
                          ? 'text-teal-700'
                          : item.paymentMethod === 'service'
                          ? 'text-amber-700'
                          : 'text-emerald-800'
                      }`}
                    >
                      <option value="card">카드</option>
                      <option value="cash">현금</option>
                      <option value="point">포인트</option>
                      <option value="gift">축의</option>
                      <option value="service">서비스</option>
                    </select>
                  </td>

                  {/* Col 5: 시작 월 */}
                  <td className="bg-amber-50/55 border-r border-slate-200 py-0.5 px-1">
                    <input
                      type="month"
                      aria-label={`${item.name} 시작 월`}
                      value={item.startMonth}
                      onChange={(e) =>
                        onUpdateItem(item.id, {
                          startMonth: e.target.value,
                          monthlyOverrides: undefined,
                        })
                      }
                      className="w-full bg-transparent text-center font-mono text-[11px] text-slate-800 focus:outline-none focus:bg-white focus:ring-1 focus:ring-[#1B4D3E] rounded py-1"
                    />
                  </td>

                  {/* Col 6: 카드 -> 할부 여부 & 개월 / 현금 -> 현금영수증 체크 */}
                  <td className="bg-amber-50/55 border-r border-slate-200 py-0.5 px-1.5">
                    {hasOverrides ? (
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onUpdateItem(item.id, { monthlyOverrides: undefined })}
                          title="수동 분할 적용 중 — 클릭하면 자동 계산으로 복원합니다"
                          className="text-[11px] font-medium text-amber-800 hover:underline whitespace-nowrap"
                        >
                          수동분할 (복원)
                        </button>
                      </div>
                    ) : item.paymentMethod === 'card' ? (
                      item.isInstallment ? (
                        <div className="flex items-center justify-center gap-1.5">
                          <label className="inline-flex items-center gap-1 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={true}
                              aria-label={`${item.name} 할부 해제`}
                              onChange={() =>
                                onUpdateItem(item.id, {
                                  isInstallment: false,
                                  installments: 1,
                                })
                              }
                              className="w-3.5 h-3.5 accent-[#1B4D3E] rounded"
                            />
                            <span className="text-[11px] font-medium text-slate-800 whitespace-nowrap">
                              할부
                            </span>
                          </label>

                          <div className="inline-flex items-center">
                            <input
                              type="number"
                              min={2}
                              max={36}
                              aria-label={`${item.name} 할부 개월`}
                              value={Math.max(2, item.installments)}
                              onChange={(e) =>
                                onUpdateItem(item.id, {
                                  installments: Math.max(
                                    2,
                                    Math.min(36, Math.round(Number(e.target.value) || 2))
                                  ),
                                })
                              }
                              className="w-9 bg-white/80 border border-slate-300/70 rounded px-1 py-0.5 text-center font-mono text-[11px] tabular-nums text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#1B4D3E]"
                            />
                            <span className="text-[10px] text-slate-500 ml-0.5">개월</span>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-center gap-2">
                          <span className="text-[11px] font-medium text-slate-600 whitespace-nowrap">
                            일시불
                          </span>
                          <label className="inline-flex items-center gap-1 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={false}
                              aria-label={`${item.name} 할부 선택`}
                              onChange={() =>
                                onUpdateItem(item.id, {
                                  isInstallment: true,
                                  installments: Math.max(2, item.installments || 3),
                                })
                              }
                              className="w-3.5 h-3.5 accent-[#1B4D3E] rounded"
                            />
                            <span className="text-[11px] text-slate-500 whitespace-nowrap">
                              할부
                            </span>
                          </label>
                        </div>
                      )
                    ) : item.paymentMethod === 'point' ? (
                      <div className="flex items-center justify-center gap-1 py-0.5">
                        <span className="text-[11px] font-medium text-violet-700 whitespace-nowrap">
                          {item.totalCost < 0 ? '포인트 차감' : '포인트 사용'}
                        </span>
                        {item.totalCost > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateItem(item.id, {
                                totalCost: -Math.abs(item.totalCost),
                                monthlyOverrides: undefined,
                              })
                            }
                            title="총액에서 차감(-금액)되도록 부호를 전환합니다"
                            className="text-[10px] font-medium text-emerald-700 hover:underline whitespace-nowrap"
                          >
                            (-전환)
                          </button>
                        )}
                      </div>
                    ) : item.paymentMethod === 'gift' ? (
                      <div className="flex items-center justify-center py-0.5">
                        <span className="text-[11px] font-medium text-teal-700 whitespace-nowrap">
                          {item.totalCost < 0 ? '축의 차감' : '축의 사용'}
                        </span>
                      </div>
                    ) : item.paymentMethod === 'service' ? (
                      <div className="flex items-center justify-center py-0.5">
                        <span className="text-[11px] font-medium text-amber-700 whitespace-nowrap">
                          서비스 · 소계 제외
                        </span>
                      </div>
                    ) : (
                      <label className="flex items-center justify-center gap-1.5 cursor-pointer select-none py-0.5">
                        <input
                          type="checkbox"
                          checked={item.cashReceipt}
                          aria-label={`${item.name} 현금영수증 여부`}
                          onChange={(e) =>
                            onUpdateItem(item.id, { cashReceipt: e.target.checked })
                          }
                          className="w-3.5 h-3.5 accent-[#1B4D3E] rounded"
                        />
                        <span
                          className={`text-[11px] whitespace-nowrap ${
                            item.cashReceipt ? 'font-medium text-emerald-800' : 'text-slate-500'
                          }`}
                        >
                          현금영수증
                        </span>
                      </label>
                    )}
                  </td>

                  {/* Col 7: 월 납입액 미리보기 */}
                  <td
                    className={`bg-slate-50/70 border-r-2 border-slate-300 py-1.5 px-2 text-right font-mono tabular-nums whitespace-nowrap ${
                      item.paymentMethod === 'service'
                        ? 'text-amber-700/80 text-[11px] font-sans'
                        : item.totalCost < 0
                        ? 'text-emerald-700 font-medium'
                        : 'text-slate-700'
                    }`}
                  >
                    {item.paymentMethod === 'service'
                      ? '소계제외'
                      : hasOverrides
                      ? '직접입력'
                      : item.totalCost !== 0
                      ? formatNum(monthlyPreview)
                      : '0'}
                  </td>

                  {/* Monthly Timeline Cells */}
                  {monthKeys.map((mk) => {
                    const isService = item.paymentMethod === 'service';
                    const cellVal = getItemAmountForMonth(item, mk);
                    const isOverridden =
                      !isService &&
                      item.monthlyOverrides &&
                      Object.prototype.hasOwnProperty.call(item.monthlyOverrides, mk);
                    const isEditingThis =
                      !isService && editingCell?.itemId === item.id && editingCell?.monthKey === mk;

                    return (
                      <td
                        key={mk}
                        title={
                          isService
                            ? '결제수단이 서비스인 항목은 소계에 합산되지 않습니다'
                            : undefined
                        }
                        onClick={() => {
                          if (!isService && !isEditingThis) {
                            setEditingCell({
                              itemId: item.id,
                              monthKey: mk,
                              value: cellVal === 0 ? '' : String(cellVal),
                            });
                          }
                        }}
                        className={`border-r border-slate-100 py-1.5 px-2 text-right font-mono tabular-nums transition-colors ${
                          isService
                            ? 'text-slate-300 bg-slate-50/40 cursor-default'
                            : cellVal < 0
                            ? 'bg-emerald-50/50 text-emerald-700 font-semibold cursor-pointer hover:bg-slate-100/80'
                            : isOverridden
                            ? 'bg-amber-50/40 text-slate-900 font-medium cursor-pointer hover:bg-slate-100/80'
                            : cellVal > 0
                            ? 'text-slate-900 font-medium bg-white cursor-pointer hover:bg-slate-100/80'
                            : 'text-slate-300 bg-white cursor-pointer hover:bg-slate-100/80'
                        }`}
                      >
                        {isEditingThis ? (
                          <div onClick={(e) => e.stopPropagation()}>
                            <input
                              type="text"
                              inputMode="text"
                              autoFocus
                              value={editingCell.value}
                              onChange={(e) =>
                                setEditingCell({
                                  ...editingCell,
                                  value: sanitizeSignedNumericDraft(e.target.value, true),
                                })
                              }
                              onBlur={handleMonthCellCommit}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleMonthCellCommit();
                                if (e.key === 'Escape') setEditingCell(null);
                              }}
                              className="w-20 bg-white border border-[#1B4D3E] rounded px-1 py-0.5 text-right font-mono text-xs text-slate-900 focus:outline-none"
                            />
                          </div>
                        ) : (
                          formatNum(cellVal)
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            }))}

            {/* Row: 결혼 지출 소계 */}
            <tr className="bg-slate-50 font-semibold border-t-2 border-slate-300">
              <td className="sticky left-0 z-10 bg-slate-50 border-r border-slate-200 py-2 px-2.5 text-[11px] text-slate-500">
                소계
              </td>
              <td className="sm:sticky sm:left-[124px] sm:z-10 bg-slate-50 border-r border-slate-200 py-2 px-2.5 text-slate-800">
                결혼 지출 소계
              </td>
              <td className="md:sticky md:left-[330px] md:z-10 bg-slate-50 border-r border-slate-200 py-2 px-2 text-right font-mono tabular-nums text-slate-900">
                {formatNum(totalWeddingSum)}
              </td>
              <td className="bg-slate-50 border-r border-slate-200" />
              <td className="bg-slate-50 border-r border-slate-200" />
              <td className="bg-slate-50 border-r border-slate-200" />
              <td className="bg-slate-50 border-r border-slate-200" />
              <td className="bg-slate-50 border-r-2 border-slate-300" />
              {cashflowPoints.map((pt) => (
                <td
                  key={pt.monthKey}
                  className="py-2 px-2 text-right font-mono tabular-nums border-r border-slate-200 text-slate-900"
                >
                  {formatNum(pt.weddingExpense)}
                </td>
              ))}
            </tr>

            {/* Row: 월 고정 생활비 */}
            <tr className="bg-white">
              <td className="sticky left-0 z-10 bg-white border-r border-slate-200 py-1.5 px-2.5 text-[11px] text-slate-400">
                고정지출
              </td>
              <td className="sm:sticky sm:left-[124px] sm:z-10 bg-white border-r border-slate-200 py-1.5 px-2.5 text-slate-700 font-medium">
                월 고정 생활비
              </td>
              <td className="md:sticky md:left-[330px] md:z-10 bg-amber-50/55 border-r border-slate-200 py-0.5 px-1">
                <NumberInputCell
                  value={settings.monthlyLivingExpense}
                  ariaLabel="월 고정 생활비"
                  onCommit={(val) => onUpdateSettings({ monthlyLivingExpense: val })}
                  className="text-slate-900"
                />
              </td>
              <td className="bg-slate-50/40 border-r border-slate-200 text-center text-[11px] text-slate-400">
                공동
              </td>
              <td className="bg-slate-50/40 border-r border-slate-200 text-center text-[11px] text-slate-400">
                고정
              </td>
              <td className="bg-slate-50/40 border-r border-slate-200 text-center text-[11px] text-slate-400">
                매월
              </td>
              <td className="bg-slate-50/40 border-r border-slate-200" />
              <td className="bg-slate-50/40 border-r-2 border-slate-300 py-1.5 px-2 text-right font-mono tabular-nums text-slate-600">
                {formatNum(settings.monthlyLivingExpense)}
              </td>
              {cashflowPoints.map((pt) => (
                <td
                  key={pt.monthKey}
                  className="py-1.5 px-2 text-right font-mono tabular-nums border-r border-slate-100 text-slate-600"
                >
                  {formatNum(pt.livingExpense)}
                </td>
              ))}
            </tr>

            {/* Row: 지출계 */}
            <tr className="font-semibold border-t border-slate-300">
              <td className="sticky left-0 z-10 bg-slate-100 border-r border-slate-200 py-2 px-2.5 text-[11px] text-slate-500">
                지출합계
              </td>
              <td className="sm:sticky sm:left-[124px] sm:z-10 bg-slate-100 border-r border-slate-200 py-2 px-2.5 text-slate-900">
                지출계 (결혼+생활비)
              </td>
              <td className="md:sticky md:left-[330px] md:z-10 bg-slate-100 border-r border-slate-200 py-2 px-2 text-right font-mono text-slate-500">
                -
              </td>
              <td className="bg-slate-100 border-r border-slate-200" />
              <td className="bg-slate-100 border-r border-slate-200" />
              <td className="bg-slate-100 border-r border-slate-200" />
              <td className="bg-slate-100 border-r border-slate-200" />
              <td className="bg-slate-100 border-r-2 border-slate-300" />
              {cashflowPoints.map((pt) => {
                const isHeavy = pt.totalExpense > pt.totalIncome;
                const hasWeddingSpike = pt.weddingExpense > 3000000;
                return (
                  <td
                    key={pt.monthKey}
                    className={`py-2 px-2 text-right font-mono tabular-nums border-r border-slate-200 ${
                      isHeavy || hasWeddingSpike
                        ? 'bg-rose-50 text-rose-800'
                        : 'bg-emerald-50 text-emerald-900'
                    }`}
                  >
                    {formatNum(pt.totalExpense)}
                  </td>
                );
              })}
            </tr>

            {/* Section Header: 수입 */}
            <tr className="bg-slate-50/90 border-t-2 border-slate-300">
              <td
                colSpan={8 + monthKeys.length}
                className="py-1.5 px-3 text-[11px] font-semibold text-slate-600"
              >
                수입 및 예상 축의금
              </td>
            </tr>

            {[
              {
                group: '수입',
                label: '남편 · 월급',
                payerLabel: '신랑',
                value: settings.husbandSalary,
                key: 'husbandSalary' as const,
              },
              {
                group: '수입',
                label: '남편 · 기타수입',
                payerLabel: '신랑',
                value: settings.husbandOtherIncome,
                key: 'husbandOtherIncome' as const,
              },
              {
                group: '수입',
                label: '아내 · 월급',
                payerLabel: '신부',
                value: settings.wifeSalary,
                key: 'wifeSalary' as const,
              },
              {
                group: '수입',
                label: '아내 · 기타수입',
                payerLabel: '신부',
                value: settings.wifeOtherIncome,
                key: 'wifeOtherIncome' as const,
              },
            ].map((row) => (
              <tr key={row.key} className="bg-white">
                <td className="sticky left-0 z-10 bg-white border-r border-slate-200 py-1.5 px-2.5 text-[11px] text-slate-400">
                  {row.group}
                </td>
                <td className="sm:sticky sm:left-[124px] sm:z-10 bg-white border-r border-slate-200 py-1.5 px-2.5 text-slate-700">
                  {row.label}
                </td>
                <td className="md:sticky md:left-[330px] md:z-10 bg-amber-50/55 border-r border-slate-200 py-0.5 px-1">
                  <NumberInputCell
                    value={row.value}
                    ariaLabel={row.label}
                    onCommit={(val) => onUpdateSettings({ [row.key]: val })}
                  />
                </td>
                <td className="bg-slate-50/40 border-r border-slate-200 text-center text-[11px] text-slate-400">
                  {row.payerLabel}
                </td>
                <td className="bg-slate-50/40 border-r border-slate-200 text-center text-[11px] text-slate-400">
                  수입
                </td>
                <td className="bg-slate-50/40 border-r border-slate-200 text-center text-[11px] text-slate-400">
                  매월
                </td>
                <td className="bg-slate-50/40 border-r border-slate-200" />
                <td className="bg-slate-50/40 border-r-2 border-slate-300 py-1.5 px-2 text-right font-mono tabular-nums text-slate-600">
                  {formatNum(row.value)}
                </td>
                {monthKeys.map((mk) => (
                  <td
                    key={mk}
                    className="py-1.5 px-2 text-right font-mono tabular-nums border-r border-slate-100 text-slate-700"
                  >
                    {formatNum(row.value)}
                  </td>
                ))}
              </tr>
            ))}

            {/* 예상 축의금 */}
            <tr className="bg-white">
              <td className="sticky left-0 z-10 bg-white border-r border-slate-200 py-1.5 px-2.5 text-[11px] text-slate-400">
                축의금
              </td>
              <td className="sm:sticky sm:left-[124px] sm:z-10 bg-white border-r border-slate-200 py-1.5 px-2.5 text-slate-800 font-medium">
                예상 축의금
              </td>
              <td className="md:sticky md:left-[330px] md:z-10 bg-amber-50/55 border-r border-slate-200 py-0.5 px-1">
                <NumberInputCell
                  value={settings.weddingGiftAmount}
                  ariaLabel="예상 축의금"
                  onCommit={(val) => onUpdateSettings({ weddingGiftAmount: val })}
                  className="font-medium text-slate-900"
                />
              </td>
              <td className="bg-slate-50/40 border-r border-slate-200 text-center text-[11px] text-slate-400">
                공동
              </td>
              <td className="bg-slate-50/40 border-r border-slate-200 text-center text-[11px] text-slate-400">
                축의금
              </td>
              <td className="bg-amber-50/55 border-r border-slate-200 py-0.5 px-1">
                <input
                  type="month"
                  aria-label="축의금 유입 월"
                  value={settings.weddingGiftMonth}
                  onChange={(e) => onUpdateSettings({ weddingGiftMonth: e.target.value })}
                  className="w-full bg-transparent text-center font-mono text-[11px] text-slate-800 focus:outline-none focus:bg-white focus:ring-1 focus:ring-[#1B4D3E] rounded py-1"
                />
              </td>
              <td className="bg-amber-50/55 border-r border-slate-200 py-0.5 px-1 text-center">
                <div className="inline-flex items-center">
                  <input
                    type="number"
                    min={1}
                    max={12}
                    aria-label="축의금 분할 개월"
                    value={settings.weddingGiftInstallments}
                    onChange={(e) =>
                      onUpdateSettings({
                        weddingGiftInstallments: Math.max(
                          1,
                          Math.min(12, Math.round(Number(e.target.value) || 1))
                        ),
                      })
                    }
                    className="w-10 bg-white/80 border border-slate-300/70 rounded px-1 py-0.5 text-center font-mono text-[11px] tabular-nums text-slate-900"
                  />
                  <span className="text-[10px] text-slate-500 ml-1">개월</span>
                </div>
              </td>
              <td className="bg-slate-50/40 border-r-2 border-slate-300 py-1.5 px-2 text-right font-mono tabular-nums text-slate-600">
                {formatNum(
                  Math.round(
                    settings.weddingGiftAmount / Math.max(1, settings.weddingGiftInstallments)
                  )
                )}
              </td>
              {cashflowPoints.map((pt) => (
                <td
                  key={pt.monthKey}
                  className={`py-1.5 px-2 text-right font-mono tabular-nums border-r border-slate-100 ${
                    pt.giftIncome > 0
                      ? 'text-emerald-800 font-semibold bg-emerald-50/40'
                      : 'text-slate-300'
                  }`}
                >
                  {formatNum(pt.giftIncome)}
                </td>
              ))}
            </tr>

            {/* Row: 수입계 */}
            <tr className="bg-slate-50 font-semibold border-t border-slate-300">
              <td className="sticky left-0 z-10 bg-slate-50 border-r border-slate-200 py-2 px-2.5 text-[11px] text-slate-500">
                수입합계
              </td>
              <td className="sm:sticky sm:left-[124px] sm:z-10 bg-slate-50 border-r border-slate-200 py-2 px-2.5 text-slate-900">
                수입계
              </td>
              <td className="md:sticky md:left-[330px] md:z-10 bg-slate-50 border-r border-slate-200 py-2 px-2 text-right font-mono text-slate-500">
                -
              </td>
              <td className="bg-slate-50 border-r border-slate-200" />
              <td className="bg-slate-50 border-r border-slate-200" />
              <td className="bg-slate-50 border-r border-slate-200" />
              <td className="bg-slate-50 border-r border-slate-200" />
              <td className="bg-slate-50 border-r-2 border-slate-300" />
              {cashflowPoints.map((pt) => (
                <td
                  key={pt.monthKey}
                  className={`py-2 px-2 text-right font-mono tabular-nums border-r border-slate-200 ${
                    pt.giftIncome > 0 ? 'bg-emerald-50 text-emerald-900' : 'text-slate-900'
                  }`}
                >
                  {formatNum(pt.totalIncome)}
                </td>
              ))}
            </tr>

            {/* Row: 수입 - 지출 */}
            <tr className="font-semibold border-t border-slate-200">
              <td className="sticky left-0 z-10 bg-white border-r border-slate-200 py-2 px-2.5 text-[11px] text-slate-400">
                현금흐름
              </td>
              <td className="sm:sticky sm:left-[124px] sm:z-10 bg-white border-r border-slate-200 py-2 px-2.5 text-slate-900">
                수입 - 지출 (월 순수지)
              </td>
              <td className="md:sticky md:left-[330px] md:z-10 bg-white border-r border-slate-200 py-2 px-2 text-right font-mono text-slate-400">
                -
              </td>
              <td className="bg-white border-r border-slate-200" />
              <td className="bg-white border-r border-slate-200" />
              <td className="bg-white border-r border-slate-200" />
              <td className="bg-white border-r border-slate-200" />
              <td className="bg-white border-r-2 border-slate-300" />
              {cashflowPoints.map((pt) => (
                <td
                  key={pt.monthKey}
                  className={`py-2 px-2 text-right font-mono tabular-nums border-r border-slate-200 ${
                    pt.netCashflow >= 0
                      ? 'bg-emerald-50/70 text-emerald-900'
                      : 'bg-rose-50 text-rose-800'
                  }`}
                >
                  {pt.netCashflow > 0 ? `+${formatNum(pt.netCashflow)}` : formatNum(pt.netCashflow)}
                </td>
              ))}
            </tr>

            {/* Row: 누적 여유자금 */}
            <tr className="font-bold border-t-2 border-slate-300">
              <td className="sticky left-0 z-10 bg-slate-100 border-r border-slate-200 py-2.5 px-2.5 text-[11px] text-slate-500">
                누적잔액
              </td>
              <td className="sm:sticky sm:left-[124px] sm:z-10 bg-slate-100 border-r border-slate-200 py-2.5 px-2.5 text-slate-900">
                누적 여유자금 (초기자금 포함)
              </td>
              <td
                title="부부합산 초기 여유자금"
                className="md:sticky md:left-[330px] md:z-10 bg-amber-50/80 border-r border-slate-200 py-1 px-1"
              >
                <NumberInputCell
                  value={settings.initialSavings}
                  ariaLabel="부부합산 초기 여유자금"
                  onCommit={(val) => onUpdateSettings({ initialSavings: val })}
                  className="font-bold text-slate-900"
                />
              </td>
              <td className="bg-slate-100 border-r border-slate-200 text-center text-[10px] font-normal text-slate-500">
                공동
              </td>
              <td className="bg-slate-100 border-r border-slate-200 text-center text-[10px] font-normal text-slate-500">
                초기자금
              </td>
              <td className="bg-slate-100 border-r border-slate-200" />
              <td className="bg-slate-100 border-r border-slate-200" />
              <td className="bg-slate-100 border-r-2 border-slate-300" />
              {cashflowPoints.map((pt) => (
                <td
                  key={pt.monthKey}
                  className={`py-2.5 px-2 text-right font-mono tabular-nums border-r border-slate-200 ${
                    pt.cumulativeBalance >= 0
                      ? 'bg-emerald-50 text-emerald-950'
                      : 'bg-rose-100 text-rose-900'
                  }`}
                >
                  {formatNum(pt.cumulativeBalance)}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      <datalist id="wedding-group-options">
        {existingGroups.map((g) => (
          <option key={g} value={g} />
        ))}
      </datalist>
    </section>
  );
};
