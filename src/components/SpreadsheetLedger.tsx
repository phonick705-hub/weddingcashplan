import React, { useMemo, useState } from 'react';
import {
  CashflowSettings,
  MonthlyCashflowPoint,
  PaymentMethod,
  WeddingExpenseItem,
} from '../types/wedding';
import {
  formatCompactKRW,
  formatNum,
  getEffectiveInstallments,
  getItemAmountForMonth,
  getMonthlyPaymentPreview,
} from '../utils/calculations';
import { Check, Download, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';

interface SpreadsheetLedgerProps {
  items: WeddingExpenseItem[];
  settings: CashflowSettings;
  cashflowPoints: MonthlyCashflowPoint[];
  onUpdateItem: (id: string, patch: Partial<WeddingExpenseItem>) => void;
  onEditItemModal: (item: WeddingExpenseItem) => void;
  onDeleteItem: (id: string) => void;
  onAddItemModal: () => void;
  onUpdateSettings: (patch: Partial<CashflowSettings>) => void;
  onSetZeroSheet: () => void;
  onRestoreSample: () => void;
}

interface NumberInputCellProps {
  value: number;
  onCommit: (next: number) => void;
  ariaLabel: string;
  className?: string;
}

const NumberInputCell: React.FC<NumberInputCellProps> = ({
  value,
  onCommit,
  ariaLabel,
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
    const parsed = Math.max(0, Math.round(Number(draft.replace(/,/g, '')) || 0));
    if (parsed !== value) {
      onCommit(parsed);
    }
  };

  return (
    <input
      type="text"
      inputMode="numeric"
      aria-label={ariaLabel}
      value={focused ? draft : formatNum(value)}
      onFocus={handleFocus}
      onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, ''))}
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

export const SpreadsheetLedger: React.FC<SpreadsheetLedgerProps> = ({
  items,
  settings,
  cashflowPoints,
  onUpdateItem,
  onEditItemModal,
  onDeleteItem,
  onAddItemModal,
  onUpdateSettings,
  onSetZeroSheet,
  onRestoreSample,
}) => {
  const [editingCell, setEditingCell] = useState<{
    itemId: string;
    monthKey: string;
    value: string;
  } | null>(null);
  const [confirmResetMode, setConfirmResetMode] = useState<'zero' | 'sample' | null>(null);

  const monthKeys = useMemo(() => cashflowPoints.map((p) => p.monthKey), [cashflowPoints]);

  const totalWeddingSum = useMemo(
    () => items.reduce((sum, item) => sum + item.totalCost, 0),
    [items]
  );

  const handleMonthCellCommit = () => {
    if (!editingCell) return;
    const item = items.find((i) => i.id === editingCell.itemId);
    if (!item) {
      setEditingCell(null);
      return;
    }

    const parsed = Math.max(0, Math.round(Number(editingCell.value.replace(/,/g, '')) || 0));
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
      '구분',
      '항목',
      '결제수단',
      '할부/현금영수증',
      '총비용',
      '시작월',
      '월납입액',
      ...monthKeys,
    ];

    const rows: string[][] = [];
    items.forEach((item) => {
      const methodLabel = item.paymentMethod === 'card' ? '카드' : '현금';
      const detailLabel =
        item.paymentMethod === 'card'
          ? item.isInstallment
            ? `${getEffectiveInstallments(item)}개월 할부`
            : '일시불'
          : item.cashReceipt
          ? '현금영수증 발행'
          : '현금영수증 미발행';

      rows.push([
        '결혼지출',
        item.name,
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
      '월 고정 생활비',
      '-',
      '매월',
      String(settings.monthlyLivingExpense),
      '-',
      String(settings.monthlyLivingExpense),
      ...cashflowPoints.map((p) => String(p.livingExpense)),
    ]);
    rows.push([
      '합계',
      '결혼 지출 소계',
      '-',
      '-',
      String(totalWeddingSum),
      '-',
      '-',
      ...cashflowPoints.map((p) => String(p.weddingExpense)),
    ]);
    rows.push([
      '합계',
      '지출계 (결혼+생활비)',
      '-',
      '-',
      '-',
      '-',
      '-',
      ...cashflowPoints.map((p) => String(p.totalExpense)),
    ]);
    rows.push([
      '수입',
      '남편 월급',
      '-',
      '-',
      String(settings.husbandSalary),
      '-',
      String(settings.husbandSalary),
      ...monthKeys.map(() => String(settings.husbandSalary)),
    ]);
    rows.push([
      '수입',
      '남편 기타수입',
      '-',
      '-',
      String(settings.husbandOtherIncome),
      '-',
      String(settings.husbandOtherIncome),
      ...monthKeys.map(() => String(settings.husbandOtherIncome)),
    ]);
    rows.push([
      '수입',
      '아내 월급',
      '-',
      '-',
      String(settings.wifeSalary),
      '-',
      String(settings.wifeSalary),
      ...monthKeys.map(() => String(settings.wifeSalary)),
    ]);
    rows.push([
      '수입',
      '아내 기타수입',
      '-',
      '-',
      String(settings.wifeOtherIncome),
      '-',
      String(settings.wifeOtherIncome),
      ...monthKeys.map(() => String(settings.wifeOtherIncome)),
    ]);
    rows.push([
      '수입',
      '예상 축의금',
      '-',
      `${settings.weddingGiftInstallments}개월`,
      String(settings.weddingGiftAmount),
      settings.weddingGiftMonth,
      '-',
      ...cashflowPoints.map((p) => String(p.giftIncome)),
    ]);
    rows.push([
      '합계',
      '수입계',
      '-',
      '-',
      '-',
      '-',
      '-',
      ...cashflowPoints.map((p) => String(p.totalIncome)),
    ]);
    rows.push([
      '현금흐름',
      '수입 - 지출',
      '-',
      '-',
      '-',
      '-',
      '-',
      ...cashflowPoints.map((p) => String(p.netCashflow)),
    ]);
    rows.push([
      '현금흐름',
      '누적 여유자금 (초기자금 포함)',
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
              카드(할부 개월별 분할) 또는 현금(현금영수증 체크)을 선택하면 월별 지출이 자동 계산됩니다.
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
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            CSV 내보내기
          </button>

          {confirmResetMode ? (
            <div className="inline-flex items-center gap-1.5 bg-slate-100 px-2.5 py-1 rounded-lg text-xs">
              <span className="text-slate-700">
                {confirmResetMode === 'zero'
                  ? '모든 금액을 0원으로 초기화할까요?'
                  : '예시 금액으로 채울까요?'}
              </span>
              <button
                type="button"
                onClick={() => {
                  if (confirmResetMode === 'zero') onSetZeroSheet();
                  else onRestoreSample();
                  setConfirmResetMode(null);
                }}
                className="px-2 py-0.5 bg-[#1B4D3E] text-white rounded font-medium"
              >
                확인
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetMode(null)}
                className="px-1.5 py-0.5 text-slate-500 hover:text-slate-900"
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
            onClick={onAddItemModal}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#153D31] rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            항목 추가
          </button>
        </div>
      </div>

      {/* Horizontal Cashflow Spreadsheet */}
      <div className="overflow-x-auto relative">
        <table className="border-collapse text-xs w-max min-w-full">
          <thead>
            <tr className="bg-slate-100 border-b border-slate-300 text-slate-700 font-semibold">
              <th className="sticky left-0 z-20 bg-slate-100 border-r border-slate-200 py-2.5 px-3 text-left min-w-[162px] w-[162px]">
                항목
              </th>
              <th className="sm:sticky sm:left-[162px] sm:z-20 bg-slate-100 border-r border-slate-200 py-2.5 px-2 text-right min-w-[106px] w-[106px]">
                총비용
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
                colSpan={6 + monthKeys.length}
                className="py-1.5 px-3 text-[11px] font-semibold text-slate-600"
              >
                결혼 지출 ({items.length}개 항목 · 합계 {formatCompactKRW(totalWeddingSum)}) — 노란 입력 셀을 수정하거나 개별 월 셀을 클릭해 직접 조정하세요
              </td>
            </tr>

            {items.map((item) => {
              const hasOverrides =
                item.monthlyOverrides && Object.keys(item.monthlyOverrides).length > 0;
              const monthlyPreview = getMonthlyPaymentPreview(item);

              return (
                <tr key={item.id} className="hover:bg-slate-50/70 group">
                  {/* Sticky Col 1: Name + Complete */}
                  <td className="sticky left-0 z-10 bg-white group-hover:bg-slate-50 border-r border-slate-200 py-1.5 px-2.5">
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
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

                      <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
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

                  {/* Col 2: 총비용 */}
                  <td className="sm:sticky sm:left-[162px] sm:z-10 bg-amber-50/55 border-r border-slate-200 py-0.5 px-1">
                    <NumberInputCell
                      value={item.totalCost}
                      ariaLabel={`${item.name} 총비용`}
                      onCommit={(next) =>
                        onUpdateItem(item.id, {
                          totalCost: next,
                          monthlyOverrides: undefined,
                        })
                      }
                      className="font-medium text-slate-900"
                    />
                  </td>

                  {/* Col 3: 결제수단 (카드 / 현금) */}
                  <td className="bg-amber-50/55 border-r border-slate-200 py-0.5 px-1 text-center">
                    <select
                      aria-label={`${item.name} 결제수단`}
                      value={item.paymentMethod}
                      onChange={(e) =>
                        handlePaymentMethodChange(item, e.target.value as PaymentMethod)
                      }
                      className={`w-full bg-transparent text-center text-[11px] font-medium rounded py-1 focus:outline-none focus:bg-white focus:ring-1 focus:ring-[#1B4D3E] cursor-pointer ${
                        item.paymentMethod === 'card' ? 'text-sky-800' : 'text-emerald-800'
                      }`}
                    >
                      <option value="card">카드</option>
                      <option value="cash">현금</option>
                    </select>
                  </td>

                  {/* Col 4: 시작 월 */}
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

                  {/* Col 5: 카드 -> 할부 여부 & 개월 / 현금 -> 현금영수증 체크 */}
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

                  {/* Col 6: 월 납입액 미리보기 */}
                  <td className="bg-slate-50/70 border-r-2 border-slate-300 py-1.5 px-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                    {hasOverrides
                      ? '직접입력'
                      : item.totalCost > 0
                      ? formatNum(monthlyPreview)
                      : '0'}
                  </td>

                  {/* Monthly Timeline Cells */}
                  {monthKeys.map((mk) => {
                    const cellVal = getItemAmountForMonth(item, mk);
                    const isOverridden =
                      item.monthlyOverrides &&
                      Object.prototype.hasOwnProperty.call(item.monthlyOverrides, mk);
                    const isEditingThis =
                      editingCell?.itemId === item.id && editingCell?.monthKey === mk;

                    return (
                      <td
                        key={mk}
                        onClick={() => {
                          if (!isEditingThis) {
                            setEditingCell({
                              itemId: item.id,
                              monthKey: mk,
                              value: cellVal === 0 ? '' : String(cellVal),
                            });
                          }
                        }}
                        className={`border-r border-slate-100 py-1.5 px-2 text-right font-mono tabular-nums cursor-pointer transition-colors ${
                          isOverridden
                            ? 'bg-amber-50/40 text-slate-900 font-medium'
                            : cellVal > 0
                            ? 'text-slate-900 font-medium bg-white'
                            : 'text-slate-300 bg-white'
                        } hover:bg-slate-100/80`}
                      >
                        {isEditingThis ? (
                          <div onClick={(e) => e.stopPropagation()}>
                            <input
                              type="text"
                              inputMode="numeric"
                              autoFocus
                              value={editingCell.value}
                              onChange={(e) =>
                                setEditingCell({
                                  ...editingCell,
                                  value: e.target.value.replace(/[^0-9]/g, ''),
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
            })}

            {/* Row: 결혼 지출 소계 */}
            <tr className="bg-slate-50 font-semibold border-t-2 border-slate-300">
              <td className="sticky left-0 z-10 bg-slate-50 border-r border-slate-200 py-2 px-3 text-slate-800">
                결혼 지출 소계
              </td>
              <td className="sm:sticky sm:left-[162px] sm:z-10 bg-slate-50 border-r border-slate-200 py-2 px-2 text-right font-mono tabular-nums text-slate-900">
                {formatNum(totalWeddingSum)}
              </td>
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
              <td className="sticky left-0 z-10 bg-white border-r border-slate-200 py-1.5 px-3 text-slate-700 font-medium">
                월 고정 생활비
              </td>
              <td className="sm:sticky sm:left-[162px] sm:z-10 bg-amber-50/55 border-r border-slate-200 py-0.5 px-1">
                <NumberInputCell
                  value={settings.monthlyLivingExpense}
                  ariaLabel="월 고정 생활비"
                  onCommit={(val) => onUpdateSettings({ monthlyLivingExpense: val })}
                  className="text-slate-900"
                />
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
              <td className="sticky left-0 z-10 bg-slate-100 border-r border-slate-200 py-2 px-3 text-slate-900">
                지출계 (결혼+생활비)
              </td>
              <td className="sm:sticky sm:left-[162px] sm:z-10 bg-slate-100 border-r border-slate-200 py-2 px-2 text-right font-mono text-slate-500">
                -
              </td>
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
                colSpan={6 + monthKeys.length}
                className="py-1.5 px-3 text-[11px] font-semibold text-slate-600"
              >
                수입 및 예상 축의금
              </td>
            </tr>

            {[
              {
                label: '남편 · 월급',
                value: settings.husbandSalary,
                key: 'husbandSalary' as const,
              },
              {
                label: '남편 · 기타수입',
                value: settings.husbandOtherIncome,
                key: 'husbandOtherIncome' as const,
              },
              {
                label: '아내 · 월급',
                value: settings.wifeSalary,
                key: 'wifeSalary' as const,
              },
              {
                label: '아내 · 기타수입',
                value: settings.wifeOtherIncome,
                key: 'wifeOtherIncome' as const,
              },
            ].map((row) => (
              <tr key={row.key} className="bg-white">
                <td className="sticky left-0 z-10 bg-white border-r border-slate-200 py-1.5 px-3 text-slate-700">
                  {row.label}
                </td>
                <td className="sm:sticky sm:left-[162px] sm:z-10 bg-amber-50/55 border-r border-slate-200 py-0.5 px-1">
                  <NumberInputCell
                    value={row.value}
                    ariaLabel={row.label}
                    onCommit={(val) => onUpdateSettings({ [row.key]: val })}
                  />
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
              <td className="sticky left-0 z-10 bg-white border-r border-slate-200 py-1.5 px-3 text-slate-800 font-medium">
                예상 축의금
              </td>
              <td className="sm:sticky sm:left-[162px] sm:z-10 bg-amber-50/55 border-r border-slate-200 py-0.5 px-1">
                <NumberInputCell
                  value={settings.weddingGiftAmount}
                  ariaLabel="예상 축의금"
                  onCommit={(val) => onUpdateSettings({ weddingGiftAmount: val })}
                  className="font-medium text-slate-900"
                />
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
              <td className="sticky left-0 z-10 bg-slate-50 border-r border-slate-200 py-2 px-3 text-slate-900">
                수입계
              </td>
              <td className="sm:sticky sm:left-[162px] sm:z-10 bg-slate-50 border-r border-slate-200 py-2 px-2 text-right font-mono text-slate-500">
                -
              </td>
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
              <td className="sticky left-0 z-10 bg-white border-r border-slate-200 py-2 px-3 text-slate-900">
                수입 - 지출 (월 순수지)
              </td>
              <td className="sm:sticky sm:left-[162px] sm:z-10 bg-white border-r border-slate-200 py-2 px-2 text-right font-mono text-slate-400">
                -
              </td>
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
              <td className="sticky left-0 z-10 bg-slate-100 border-r border-slate-200 py-2.5 px-3 text-slate-900">
                누적 여유자금 (초기자금 포함)
              </td>
              <td
                title="부부합산 초기 여유자금"
                className="sm:sticky sm:left-[162px] sm:z-10 bg-amber-50/80 border-r border-slate-200 py-1 px-1"
              >
                <NumberInputCell
                  value={settings.initialSavings}
                  ariaLabel="부부합산 초기 여유자금"
                  onCommit={(val) => onUpdateSettings({ initialSavings: val })}
                  className="font-bold text-slate-900"
                />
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
    </section>
  );
};
