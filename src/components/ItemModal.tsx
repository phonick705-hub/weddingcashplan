import React, { useEffect, useState } from 'react';
import { PayerType, PaymentMethod, WeddingCategory, WeddingExpenseItem } from '../types/wedding';
import { PAYER_OPTIONS, WEDDING_CATEGORIES } from '../data/initialData';
import {
  formatCompactKRW,
  formatMonthKorean,
  formatWon,
  resolveCategoryForGroup,
} from '../utils/calculations';
import { X } from 'lucide-react';

interface ItemModalProps {
  isOpen: boolean;
  editingItem: WeddingExpenseItem | null;
  defaultCategory?: WeddingCategory;
  defaultStartMonth?: string;
  existingGroups?: string[];
  groupCategoryMap?: Record<string, WeddingCategory>;
  initialPreset?: { groupName?: string; isDiscount?: boolean } | null;
  onClose: () => void;
  onSave: (item: Omit<WeddingExpenseItem, 'id'>, existingId?: string) => Promise<void> | void;
}

export const ItemModal: React.FC<ItemModalProps> = ({
  isOpen,
  editingItem,
  defaultCategory = '웨딩홀',
  defaultStartMonth = '2026-11',
  existingGroups = [],
  groupCategoryMap = {},
  initialPreset = null,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [groupName, setGroupName] = useState<string>(defaultCategory);
  const [payer, setPayer] = useState<PayerType>('joint');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('card');
  const [isInstallment, setIsInstallment] = useState(false);
  const [installments, setInstallments] = useState('3');
  const [cashReceipt, setCashReceipt] = useState(false);
  const [isDiscount, setIsDiscount] = useState(false);
  const [totalCost, setTotalCost] = useState('0');
  const [startMonth, setStartMonth] = useState(defaultStartMonth);
  const [dueDate, setDueDate] = useState('');
  const [completed, setCompleted] = useState(false);
  const [notes, setNotes] = useState('');
  const [clearOverrides, setClearOverrides] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setSaving(false);
    setClearOverrides(false);
    if (editingItem) {
      setName(editingItem.name);
      setGroupName((editingItem.groupName || '').trim());
      setPayer(
        editingItem.payer === 'groom' || editingItem.payer === 'bride' || editingItem.payer === 'joint'
          ? editingItem.payer
          : 'joint'
      );
      setPaymentMethod(editingItem.paymentMethod || 'card');
      setIsInstallment(Boolean(editingItem.isInstallment));
      setInstallments(String(Math.max(2, editingItem.installments || 3)));
      setCashReceipt(Boolean(editingItem.cashReceipt));
      setIsDiscount(editingItem.totalCost < 0);
      setTotalCost(String(Math.abs(editingItem.totalCost || 0)));
      setStartMonth(editingItem.startMonth || defaultStartMonth);
      setDueDate(editingItem.dueDate || '');
      setCompleted(editingItem.completed);
      setNotes(editingItem.notes || '');
    } else {
      const presetGroup = (initialPreset?.groupName || '').trim();
      setName('');
      setGroupName(presetGroup || defaultCategory || existingGroups[0] || '웨딩홀');
      setPayer('joint');
      setPaymentMethod(initialPreset?.isDiscount ? 'point' : 'card');
      setIsInstallment(false);
      setInstallments('3');
      setCashReceipt(false);
      setIsDiscount(Boolean(initialPreset?.isDiscount));
      setTotalCost('0');
      setStartMonth(defaultStartMonth);
      setDueDate('');
      setCompleted(false);
      setNotes('');
    }
  }, [isOpen, editingItem, defaultCategory, defaultStartMonth, initialPreset, existingGroups]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const absCostNum = Math.max(
    0,
    Math.min(10000000000, Math.round(Number(String(totalCost).replace(/[^0-9]/g, '')) || 0))
  );
  const costNum = isDiscount ? -Math.min(1000000000, absCostNum) : absCostNum;
  const instNum =
    paymentMethod === 'card' && isInstallment
      ? Math.max(2, Math.min(36, Math.round(Number(installments) || 2)))
      : 1;
  const monthlyPayment = Math.round(costNum / instNum);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError('항목 이름을 입력해 주세요.');
      return;
    }

    const keepOverrides =
      editingItem?.monthlyOverrides &&
      !clearOverrides &&
      costNum === editingItem.totalCost &&
      startMonth === editingItem.startMonth &&
      paymentMethod === editingItem.paymentMethod &&
      isInstallment === editingItem.isInstallment &&
      instNum === editingItem.installments
        ? editingItem.monthlyOverrides
        : undefined;

    const resolvedGroup = groupName.trim().slice(0, 40);
    const resolvedCategory = resolveCategoryForGroup(
      resolvedGroup,
      groupCategoryMap,
      editingItem?.category || defaultCategory
    );

    setError('');
    setSaving(true);
    try {
      await onSave(
        {
          name: trimmed,
          category: resolvedCategory,
          groupName: resolvedGroup,
          sortOrder: editingItem?.sortOrder,
          payer,
          paymentMethod,
          isInstallment: paymentMethod === 'card' ? isInstallment : false,
          installments: instNum,
          cashReceipt: paymentMethod === 'cash' ? cashReceipt : false,
          totalCost: costNum,
          startMonth,
          monthlyOverrides: keepOverrides,
          dueDate,
          completed,
          notes: notes.trim(),
        },
        editingItem?.id
      );
      onClose();
    } catch {
      setError('항목 저장 중 오류가 발생했습니다. 로그인 상태와 입력 값을 확인한 뒤 다시 시도해 주세요.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="item-modal-title"
    >
      <div
        className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h3 id="item-modal-title" className="text-base font-semibold text-slate-900">
            {editingItem ? '지출 항목 · 결제 조건 수정' : '새 결혼 지출 · 일정 추가'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form noValidate onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          {error && (
            <div className="px-3.5 py-2.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="modal-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                항목명
              </label>
              <input
                id="modal-name"
                type="text"
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={
                  isDiscount
                    ? '예: 카드 포인트 사용, 축의금 차감, 제휴 할인'
                    : '예: 본식 DVD, 폐백, 가전'
                }
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/20 focus:border-[#1B4D3E]"
              />
            </div>

            <div>
              <label htmlFor="modal-group-select" className="block text-xs font-medium text-slate-700 mb-1.5">
                그룹
              </label>
              <select
                id="modal-group-select"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/20 focus:border-[#1B4D3E]"
              >
                {editingItem && !groupName && (
                  <option value="">미지정 ({editingItem.category})</option>
                )}
                {Array.from(
                  new Set([
                    ...existingGroups,
                    ...(initialPreset?.groupName ? [initialPreset.groupName.trim()] : []),
                    ...(editingItem?.groupName ? [editingItem.groupName.trim()] : []),
                    ...WEDDING_CATEGORIES,
                  ].filter(Boolean))
                ).map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Amount Type + Total Cost */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-700">금액 유형 및 총액</span>
              <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setIsDiscount(false)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
                    !isDiscount
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  일반 지출 (+)
                </button>
                <button
                  type="button"
                  onClick={() => setIsDiscount(true)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
                    isDiscount
                      ? 'bg-emerald-700 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  포인트 · 축의 · 할인 (-)
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between mb-1">
              <label htmlFor="modal-cost" className="text-xs font-medium text-slate-700">
                {isDiscount ? '포인트 · 축의 · 할인 차감액 (원)' : '총비용 (원)'}
              </label>
              <span
                className={`text-xs font-mono tabular-nums font-medium ${
                  isDiscount ? 'text-emerald-700' : 'text-slate-700'
                }`}
              >
                {formatCompactKRW(costNum)}
              </span>
            </div>

            <div className="relative">
              {isDiscount && (
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-mono font-bold text-emerald-700 select-none">
                  -
                </span>
              )}
              <input
                id="modal-cost"
                type="text"
                inputMode="numeric"
                value={totalCost}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val.includes('-')) setIsDiscount(true);
                  setTotalCost(val.replace(/[^0-9]/g, ''));
                }}
                placeholder="0"
                className={`w-full ${
                  isDiscount ? 'pl-7 bg-emerald-50/50 border-emerald-300 text-emerald-900' : 'pl-3.5 bg-amber-50/40 border-slate-200 text-slate-900'
                } pr-3.5 py-2 text-sm font-mono tabular-nums border rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/20 focus:border-[#1B4D3E]`}
              />
            </div>

            {isDiscount && (
              <p className="text-[11px] text-emerald-800 bg-emerald-50/70 border border-emerald-200/80 rounded-lg px-3 py-1.5">
                포인트·축의·할인 금액이 <strong>-금액</strong>으로 반영되어 속한 그룹 총액과 월 지출에서 자동 차감됩니다.
              </p>
            )}
          </div>

          {/* Payer Tab: Groom / Bride / Joint */}
          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1.5">결제자</span>
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-lg">
              {PAYER_OPTIONS.map((opt) => {
                const active = payer === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setPayer(opt.value)}
                    className={`py-2 text-xs font-medium rounded-md transition-colors ${
                      active
                        ? opt.value === 'groom'
                          ? 'bg-white text-sky-800 shadow-xs'
                          : opt.value === 'bride'
                          ? 'bg-white text-rose-700 shadow-xs'
                          : 'bg-white text-[#1B4D3E] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Payment Method: Card vs Cash vs Point vs Gift vs Service */}
          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1.5">결제 수단</span>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setPaymentMethod('card')}
                className={`py-2 text-xs font-medium rounded-md transition-colors ${
                  paymentMethod === 'card'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                카드 결제
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod('cash')}
                className={`py-2 text-xs font-medium rounded-md transition-colors ${
                  paymentMethod === 'cash'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                현금 / 계좌이체
              </button>
              <button
                type="button"
                onClick={() => {
                  setPaymentMethod('point');
                  if (!editingItem) setIsDiscount(true);
                }}
                className={`py-2 text-xs font-medium rounded-md transition-colors ${
                  paymentMethod === 'point'
                    ? 'bg-white text-violet-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                포인트
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod('gift')}
                className={`py-2 text-xs font-medium rounded-md transition-colors ${
                  paymentMethod === 'gift'
                    ? 'bg-white text-teal-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                축의
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod('service')}
                className={`py-2 text-xs font-medium rounded-md transition-colors ${
                  paymentMethod === 'service'
                    ? 'bg-white text-amber-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                서비스
              </button>
            </div>
          </div>

          {/* Conditional Card Options vs Cash Options vs Point Options vs Service Options */}
          {paymentMethod === 'card' ? (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-slate-700">할부 여부</span>
                <div className="inline-flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-md">
                  <button
                    type="button"
                    onClick={() => setIsInstallment(false)}
                    className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
                      !isInstallment ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    일시불
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsInstallment(true)}
                    className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
                      isInstallment ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    할부
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="modal-start-month"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    {isInstallment ? '할부 시작 월' : '결제 월'}
                  </label>
                  <input
                    id="modal-start-month"
                    type="month"
                    value={startMonth}
                    onChange={(e) => setStartMonth(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm font-mono bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/20 focus:border-[#1B4D3E]"
                  />
                </div>

                {isInstallment && (
                  <div>
                    <label
                      htmlFor="modal-installments"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      할부 개월 수
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        id="modal-installments"
                        type="number"
                        min={2}
                        max={36}
                        value={installments}
                        onChange={(e) => setInstallments(e.target.value)}
                        className="w-full px-3 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/20 focus:border-[#1B4D3E]"
                      />
                      {[3, 6, 12].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setInstallments(String(preset))}
                          className={`px-2 py-1.5 text-[11px] font-mono rounded border shrink-0 ${
                            Number(installments) === preset
                              ? 'bg-[#1B4D3E] text-white border-[#1B4D3E]'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {preset}m
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="text-xs text-slate-600 pt-1 border-t border-slate-200/80 tabular-nums">
                {startMonth ? formatMonthKorean(startMonth) : '시작 월 미지정'} 기준{' '}
                {isInstallment ? (
                  <>
                    <strong>{instNum}개월</strong> 동안 매월{' '}
                    <strong className="text-[#1B4D3E] font-mono">{formatWon(monthlyPayment)}</strong>
                    씩 시트에 반영됩니다.
                  </>
                ) : (
                  <>
                    일시불 <strong className="text-[#1B4D3E] font-mono">{formatWon(costNum)}</strong>
                    이 반영됩니다.
                  </>
                )}
              </div>
            </div>
          ) : paymentMethod === 'cash' ? (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label
                    htmlFor="modal-cash-month"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    {isDiscount ? '할인 · 포인트 적용 월' : '현금 지출 월'}
                  </label>
                  <input
                    id="modal-cash-month"
                    type="month"
                    value={startMonth}
                    onChange={(e) => setStartMonth(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm font-mono bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/20 focus:border-[#1B4D3E]"
                  />
                </div>

                <label className="flex items-center gap-2.5 py-2 px-3 bg-white border border-slate-200 rounded-lg cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={cashReceipt}
                    onChange={(e) => setCashReceipt(e.target.checked)}
                    className="w-4 h-4 accent-[#1B4D3E] rounded"
                  />
                  <span className="text-xs font-medium text-slate-800">현금영수증 발행 여부</span>
                </label>
              </div>

              <div className="text-xs text-slate-600 pt-1 border-t border-slate-200/80 tabular-nums">
                {startMonth ? formatMonthKorean(startMonth) : '지출 월 미지정'}에 현금{' '}
                <strong className="text-[#1B4D3E] font-mono">{formatWon(costNum)}</strong>{' '}
                {isDiscount ? '할인 반영' : '지출'} (
                {cashReceipt ? '현금영수증 발행' : '현금영수증 미발행'})
              </div>
            </div>
          ) : paymentMethod === 'point' ? (
            <div className="p-4 bg-violet-50/50 border border-violet-200/80 rounded-lg space-y-3">
              <div>
                <label
                  htmlFor="modal-point-month"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  {isDiscount ? '포인트 차감 적용 월' : '포인트 결제 월'}
                </label>
                <input
                  id="modal-point-month"
                  type="month"
                  value={startMonth}
                  onChange={(e) => setStartMonth(e.target.value)}
                  className="w-full sm:w-52 px-3 py-1.5 text-sm font-mono bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/20 focus:border-[#1B4D3E]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-1 border-t border-violet-200/60 tabular-nums">
                <span>
                  {startMonth ? formatMonthKorean(startMonth) : '적용 월 미지정'}에 포인트{' '}
                  <strong className="text-violet-700 font-mono">{formatWon(costNum)}</strong>{' '}
                  {isDiscount ? '차감 반영됩니다.' : '결제됩니다.'}
                </span>
                {!isDiscount && absCostNum > 0 && (
                  <button
                    type="button"
                    onClick={() => setIsDiscount(true)}
                    className="text-[11px] font-medium text-emerald-700 hover:underline whitespace-nowrap"
                  >
                    -차감으로 전환
                  </button>
                )}
              </div>
            </div>
          ) : paymentMethod === 'gift' ? (
            <div className="p-4 bg-teal-50/50 border border-teal-200/80 rounded-lg space-y-3">
              <div>
                <label
                  htmlFor="modal-gift-month"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  {isDiscount ? '축의 차감 적용 월' : '축의 결제 월'}
                </label>
                <input
                  id="modal-gift-month"
                  type="month"
                  value={startMonth}
                  onChange={(e) => setStartMonth(e.target.value)}
                  className="w-full sm:w-52 px-3 py-1.5 text-sm font-mono bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/20 focus:border-[#1B4D3E]"
                />
              </div>

              <div className="text-xs text-slate-600 pt-1 border-t border-teal-200/60 tabular-nums">
                {startMonth ? formatMonthKorean(startMonth) : '적용 월 미지정'}에 축의{' '}
                <strong className="text-teal-700 font-mono">{formatWon(costNum)}</strong>{' '}
                {isDiscount ? '차감 반영됩니다.' : '결제됩니다.'}
              </div>
            </div>
          ) : (
            <div className="p-4 bg-amber-50/50 border border-amber-200/80 rounded-lg space-y-3">
              <div>
                <label
                  htmlFor="modal-service-month"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  서비스 적용 월
                </label>
                <input
                  id="modal-service-month"
                  type="month"
                  value={startMonth}
                  onChange={(e) => setStartMonth(e.target.value)}
                  className="w-full sm:w-52 px-3 py-1.5 text-sm font-mono bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/20 focus:border-[#1B4D3E]"
                />
              </div>

              <div className="text-xs text-slate-600 pt-1 border-t border-amber-200/60 tabular-nums space-y-1">
                <div>
                  {startMonth ? formatMonthKorean(startMonth) : '적용 월 미지정'} · 서비스{' '}
                  <strong className="text-amber-700 font-mono">{formatWon(costNum)}</strong>
                </div>
                <div className="text-[11px] text-amber-800">
                  결제수단이 서비스인 항목은 <strong>결혼 지출 소계 및 월별 현금흐름에 합산되지 않습니다.</strong>
                </div>
              </div>
            </div>
          )}

          {editingItem?.monthlyOverrides && Object.keys(editingItem.monthlyOverrides).length > 0 && (
            <label className="flex items-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 cursor-pointer">
              <input
                type="checkbox"
                checked={clearOverrides}
                onChange={(e) => setClearOverrides(e.target.checked)}
                className="accent-[#1B4D3E]"
              />
              <span>현재 월별 수동 분할이 적용되어 있습니다. 위 결제 조건대로 다시 계산하기</span>
            </label>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <div>
              <label htmlFor="modal-due" className="block text-xs font-medium text-slate-700 mb-1.5">
                준비 일정 기한 (선택)
              </label>
              <input
                id="modal-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/20 focus:border-[#1B4D3E]"
              />
            </div>

            <label className="flex items-center gap-2.5 py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer select-none">
              <input
                type="checkbox"
                checked={completed}
                onChange={(e) => setCompleted(e.target.checked)}
                className="w-4 h-4 accent-[#1B4D3E] rounded"
              />
              <span className="text-xs font-medium text-slate-700">준비 완료 체크</span>
            </label>
          </div>

          <div>
            <label htmlFor="modal-notes" className="block text-xs font-medium text-slate-700 mb-1.5">
              메모 (계약 조건 · 업체명 등)
            </label>
            <textarea
              id="modal-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="계약금, 잔금 조건, 특이사항 등을 메모하세요."
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/20 focus:border-[#1B4D3E] resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#153D31] disabled:opacity-50 rounded-lg"
            >
              {saving ? '저장 중...' : editingItem ? '변경사항 저장' : '항목 추가'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
