import React from 'react';
import {
  CashflowSettings,
  CategoryStat,
  MonthlyCashflowPoint,
  WeddingCategory,
  WeddingExpenseItem,
} from '../types/wedding';
import { CATEGORY_COLORS, PAYER_LABELS } from '../data/initialData';
import {
  formatCompactKRW,
  formatWon,
  getEffectiveInstallments,
  getMonthlyPaymentPreview,
} from '../utils/calculations';
import { ArrowUpRight } from 'lucide-react';

interface CategoryAnalyticsProps {
  stats: CategoryStat[];
  items: WeddingExpenseItem[];
  settings: CashflowSettings;
  cashflowPoints: MonthlyCashflowPoint[];
  totalWeddingCost: number;
  onSelectCategory: (category: WeddingCategory) => void;
  onEditItem: (item: WeddingExpenseItem) => void;
}

export const CategoryAnalytics: React.FC<CategoryAnalyticsProps> = ({
  stats,
  items,
  settings,
  cashflowPoints,
  totalWeddingCost,
  onSelectCategory,
  onEditItem,
}) => {
  const sortedStats = [...stats].sort((a, b) => b.plannedTotal - a.plannedTotal);
  const topCategory = sortedStats[0];
  const overBudgetCategories = stats.filter(
    (s) => s.allocated > 0 && s.plannedTotal > s.allocated
  );
  const topItems = [...items]
    .filter((i) => i.totalCost > 0 && i.paymentMethod !== 'service')
    .sort((a, b) => b.totalCost - a.totalCost)
    .slice(0, 5);

  const totalTargetBudget = Object.values(settings.categoryBudgets).reduce(
    (sum, val) => sum + val,
    0
  );
  const budgetDiff = totalTargetBudget - totalWeddingCost;

  const lowestBalancePoint =
    cashflowPoints.length > 0
      ? cashflowPoints.reduce(
          (min, cur) => (cur.cumulativeBalance < min.cumulativeBalance ? cur : min),
          cashflowPoints[0]
        )
      : null;

  const finalBalancePoint =
    cashflowPoints.length > 0 ? cashflowPoints[cashflowPoints.length - 1] : null;

  // Payment method statistics (Card vs Cash vs Point vs Gift; Service excluded from expense totals)
  const cardItems = items.filter((i) => i.paymentMethod === 'card' && i.totalCost > 0);
  const cashItems = items.filter((i) => i.paymentMethod === 'cash' && i.totalCost > 0);
  const pointItems = items.filter((i) => i.paymentMethod === 'point' && i.totalCost > 0);
  const giftItems = items.filter((i) => i.paymentMethod === 'gift' && i.totalCost > 0);
  const serviceItems = items.filter((i) => i.paymentMethod === 'service');
  const serviceAllCount = serviceItems.length;
  const serviceValueTotal = serviceItems
    .filter((i) => i.totalCost > 0)
    .reduce((s, i) => s + i.totalCost, 0);
  const cardTotal = cardItems.reduce((s, i) => s + i.totalCost, 0);
  const cashTotal = cashItems.reduce((s, i) => s + i.totalCost, 0);
  const pointTotal = pointItems.reduce((s, i) => s + i.totalCost, 0);
  const giftTotal = giftItems.reduce((s, i) => s + i.totalCost, 0);
  const positiveMethodTotal = cardTotal + cashTotal + pointTotal + giftTotal;
  const cardInstallmentTotal = cardItems
    .filter((i) => i.isInstallment)
    .reduce((s, i) => s + i.totalCost, 0);
  const cardLumpTotal = cardTotal - cardInstallmentTotal;
  const cashReceiptIssuedTotal = cashItems
    .filter((i) => i.cashReceipt)
    .reduce((s, i) => s + i.totalCost, 0);
  const cashReceiptMissingItems = cashItems.filter((i) => !i.cashReceipt);
  const cardShare = positiveMethodTotal > 0 ? (cardTotal / positiveMethodTotal) * 100 : 0;
  const cashShare = positiveMethodTotal > 0 ? (cashTotal / positiveMethodTotal) * 100 : 0;
  const pointShare = positiveMethodTotal > 0 ? (pointTotal / positiveMethodTotal) * 100 : 0;
  const giftShare = positiveMethodTotal > 0 ? (giftTotal / positiveMethodTotal) * 100 : 0;

  // Payer breakdown (Groom / Bride / Joint, excluding service items)
  const groomTotal = items
    .filter((i) => i.payer === 'groom' && i.paymentMethod !== 'service')
    .reduce((s, i) => s + i.totalCost, 0);
  const brideTotal = items
    .filter((i) => i.payer === 'bride' && i.paymentMethod !== 'service')
    .reduce((s, i) => s + i.totalCost, 0);
  const jointTotal = items
    .filter((i) => (!i.payer || i.payer === 'joint') && i.paymentMethod !== 'service')
    .reduce((s, i) => s + i.totalCost, 0);
  const groomShare = totalWeddingCost > 0 ? Math.max(0, (groomTotal / totalWeddingCost) * 100) : 0;
  const brideShare = totalWeddingCost > 0 ? Math.max(0, (brideTotal / totalWeddingCost) * 100) : 0;
  const jointShare = totalWeddingCost > 0 ? Math.max(0, (jointTotal / totalWeddingCost) * 100) : 0;

  const discountItems = items.filter((i) => i.totalCost < 0 && i.paymentMethod !== 'service');
  const discountTotal = discountItems.reduce((s, i) => s + i.totalCost, 0);
  const pointDeductionItems = discountItems.filter((i) => i.paymentMethod === 'point');
  const pointDeductionTotal = pointDeductionItems.reduce((s, i) => s + i.totalCost, 0);
  const otherDeductionTotal = discountTotal - pointDeductionTotal;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Category Statistics (7 cols) */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                항목별 지출 통계 (목표 대비)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                포인트·축의·할인 차감이 반영된 실지출 기준이며, 클릭 시 체크리스트로 이동합니다.
              </p>
            </div>
            <div className="text-right shrink-0">
              <span className="text-xs font-mono text-slate-700 font-medium tabular-nums whitespace-nowrap">
                총 {formatCompactKRW(totalWeddingCost)}
              </span>
              {discountTotal < 0 && (
                <div className="text-[11px] font-medium text-emerald-700 tabular-nums whitespace-nowrap">
                  차감 {formatCompactKRW(discountTotal)} 반영
                </div>
              )}
            </div>
          </div>

          <div className="mt-5">
            <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
              <span>결혼 지출 카테고리 비중</span>
              <span className="tabular-nums font-medium text-slate-700">
                전체 {formatWon(totalWeddingCost)}
              </span>
            </div>
            <div className="h-3 w-full rounded-md bg-slate-100 overflow-hidden flex">
              {totalWeddingCost > 0 ? (
                stats.map((s) => {
                  if (s.shareOfTotal <= 0) return null;
                  return (
                    <div
                      key={s.category}
                      style={{
                        width: `${s.shareOfTotal}%`,
                        backgroundColor: CATEGORY_COLORS[s.category],
                      }}
                      title={`${s.category}: ${formatWon(s.plannedTotal)} (${s.shareOfTotal.toFixed(1)}%)`}
                      className="h-full border-r border-white/60 last:border-r-0"
                    />
                  );
                })
              ) : (
                <div className="w-full h-full bg-slate-100" />
              )}
            </div>
          </div>

          <div className="mt-5 divide-y divide-slate-100">
            {stats.map((stat) => {
              const isOver = stat.allocated > 0 && stat.plannedTotal > stat.allocated;
              const isNear = !isOver && stat.allocated > 0 && stat.utilizationPct >= 88;
              const barW = Math.min(100, Math.max(0, stat.utilizationPct));

              return (
                <button
                  key={stat.category}
                  type="button"
                  onClick={() => onSelectCategory(stat.category)}
                  className="w-full py-3.5 text-left hover:bg-slate-50/90 px-2 -mx-2 rounded-lg transition-colors group"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: CATEGORY_COLORS[stat.category] }}
                        aria-hidden="true"
                      />
                      <span className="text-sm font-medium text-slate-900 truncate">
                        {stat.category}
                      </span>
                      <span className="text-xs text-slate-400 tabular-nums">
                        완료 {stat.completedCount}/{stat.itemCount}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <div>
                          <span className="text-sm font-semibold text-slate-900 font-mono tabular-nums">
                            {formatCompactKRW(stat.plannedTotal)}
                          </span>
                          <span className="text-xs text-slate-400 font-mono tabular-nums ml-1.5">
                            / {formatCompactKRW(stat.allocated)}
                          </span>
                        </div>
                        {stat.deductionTotal < 0 && (
                          <div className="text-[11px] font-medium text-emerald-700 tabular-nums">
                            원래 {formatCompactKRW(stat.grossTotal)} ·{' '}
                            {stat.pointDeductionTotal === stat.deductionTotal
                              ? `포인트 ${formatCompactKRW(stat.pointDeductionTotal)}`
                              : `차감 ${formatCompactKRW(stat.deductionTotal)}`}{' '}
                            반영
                          </div>
                        )}
                      </div>
                      <ArrowUpRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-slate-700" />
                    </div>
                  </div>

                  <div className="mt-2 flex items-center gap-3">
                    <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-200"
                        style={{
                          width: `${barW}%`,
                          backgroundColor: isOver
                            ? '#DC2626'
                            : isNear
                            ? '#D97706'
                            : CATEGORY_COLORS[stat.category],
                        }}
                      />
                    </div>
                    <div className="w-40 text-right text-xs tabular-nums shrink-0">
                      <span className="text-slate-500 mr-1.5">
                        비중 {stat.shareOfTotal.toFixed(0)}%
                      </span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      {isOver ? (
                        <span className="ml-1.5 font-medium text-red-600">
                          {formatCompactKRW(stat.plannedTotal - stat.allocated)} 초과
                        </span>
                      ) : isNear ? (
                        <span className="ml-1.5 font-medium text-amber-700">
                          주의 ({stat.utilizationPct.toFixed(0)}%)
                        </span>
                      ) : (
                        <span className="ml-1.5 text-emerald-700">
                          여유 ({stat.utilizationPct.toFixed(0)}%)
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Rational Spending & Cashflow Health (5 cols) */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <div className="pb-4 border-b border-slate-100">
            <h2 className="text-lg font-semibold text-slate-900">합리적 소비 및 현금흐름 점검</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              할부 분산과 현금영수증 발행 현황, 자금 여력을 종합 분석합니다.
            </p>
          </div>

          <div className="divide-y divide-slate-100 mt-1">
            <div className="py-4">
              <div className="text-xs text-slate-500">목표 예산 대비 총 결혼 지출</div>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span
                  className={`text-base font-semibold ${
                    budgetDiff >= 0 ? 'text-emerald-700' : 'text-red-600'
                  }`}
                >
                  {budgetDiff >= 0
                    ? `${formatCompactKRW(budgetDiff)} 예산 내 여유`
                    : `${formatCompactKRW(Math.abs(budgetDiff))} 목표 초과`}
                </span>
                <span className="text-xs font-mono text-slate-500 tabular-nums">
                  목표 {formatCompactKRW(totalTargetBudget)}
                </span>
              </div>
            </div>

            <div className="py-4">
              <div className="text-xs text-slate-500">결제 수단 비중 (카드 · 현금 · 포인트 · 축의)</div>
              <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-sm font-semibold text-sky-800 tabular-nums">
                  카드 {formatCompactKRW(cardTotal)} ({cardShare.toFixed(0)}%)
                </span>
                <span className="text-sm font-semibold text-emerald-800 tabular-nums">
                  현금 {formatCompactKRW(cashTotal)} ({cashShare.toFixed(0)}%)
                </span>
                {pointTotal > 0 && (
                  <span className="text-sm font-semibold text-violet-700 tabular-nums">
                    포인트 {formatCompactKRW(pointTotal)} ({pointShare.toFixed(0)}%)
                  </span>
                )}
                {giftTotal > 0 && (
                  <span className="text-sm font-semibold text-teal-700 tabular-nums">
                    축의 {formatCompactKRW(giftTotal)} ({giftShare.toFixed(0)}%)
                  </span>
                )}
              </div>
              <div className="mt-2 h-2 w-full rounded-full bg-slate-100 overflow-hidden flex">
                <div style={{ width: `${cardShare}%` }} className="bg-sky-700 h-full" />
                <div style={{ width: `${cashShare}%` }} className="bg-emerald-700 h-full" />
                {pointShare > 0 && (
                  <div style={{ width: `${pointShare}%` }} className="bg-violet-600 h-full" />
                )}
                {giftShare > 0 && (
                  <div style={{ width: `${giftShare}%` }} className="bg-teal-600 h-full" />
                )}
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 tabular-nums">
                <span>
                  카드 할부 {formatCompactKRW(cardInstallmentTotal)} · 일시불{' '}
                  {formatCompactKRW(cardLumpTotal)}
                </span>
                <span>현금영수증 발행 {formatCompactKRW(cashReceiptIssuedTotal)}</span>
              </div>
              {serviceAllCount > 0 && (
                <div className="mt-2 text-xs font-medium text-amber-700 tabular-nums">
                  서비스 항목 {serviceAllCount}건 (소계 합산 제외
                  {serviceValueTotal > 0 ? ` · 참고 금액 ${formatCompactKRW(serviceValueTotal)}` : ''})
                </div>
              )}
              {discountItems.length > 0 && (
                <div className="mt-2 text-xs font-medium text-emerald-700 tabular-nums space-y-0.5">
                  <div>
                    포인트·축의·할인 차감 ({discountItems.length}건): {formatCompactKRW(discountTotal)} 절감 반영됨
                  </div>
                  {pointDeductionItems.length > 0 && otherDeductionTotal < 0 && (
                    <div className="text-[11px] font-normal text-emerald-700/90">
                      포인트 차감 {formatCompactKRW(pointDeductionTotal)} · 기타 차감 {formatCompactKRW(otherDeductionTotal)}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="py-4">
              <div className="text-xs text-slate-500">결제자별 분담 비중 (신랑 · 신부 · 공동)</div>
              <div className="mt-1.5 grid grid-cols-3 gap-2 text-xs tabular-nums">
                <div>
                  <span className="text-slate-500">신랑 </span>
                  <strong className="text-sky-800">{formatCompactKRW(groomTotal)}</strong>
                  <span className="text-slate-400 ml-1">({groomShare.toFixed(0)}%)</span>
                </div>
                <div className="text-center">
                  <span className="text-slate-500">신부 </span>
                  <strong className="text-rose-700">{formatCompactKRW(brideTotal)}</strong>
                  <span className="text-slate-400 ml-1">({brideShare.toFixed(0)}%)</span>
                </div>
                <div className="text-right">
                  <span className="text-slate-500">공동 </span>
                  <strong className="text-[#1B4D3E]">{formatCompactKRW(jointTotal)}</strong>
                  <span className="text-slate-400 ml-1">({jointShare.toFixed(0)}%)</span>
                </div>
              </div>
              <div className="mt-2 h-2 w-full rounded-full bg-slate-100 overflow-hidden flex">
                <div style={{ width: `${groomShare}%` }} className="bg-sky-700 h-full" />
                <div style={{ width: `${brideShare}%` }} className="bg-rose-500 h-full" />
                <div style={{ width: `${jointShare}%` }} className="bg-[#1B4D3E] h-full" />
              </div>
            </div>

            <div className="py-4">
              <div className="text-xs text-slate-500">현금영수증 미체크 항목 점검</div>
              {cashReceiptMissingItems.length === 0 ? (
                <p className="mt-1 text-sm font-medium text-emerald-700">
                  모든 현금 지출 항목의 현금영수증이 체크되어 있습니다.
                </p>
              ) : (
                <div className="mt-1">
                  <span className="text-sm font-semibold text-amber-700">
                    {cashReceiptMissingItems.map((i) => i.name).join(', ')}
                  </span>
                  <p className="mt-1 text-xs text-slate-500">
                    소득공제를 위해 발행 가능한 현금 결제건은 영수증 발행 여부를 확인해 두세요.
                  </p>
                </div>
              )}
            </div>

            <div className="py-4">
              <div className="text-xs text-slate-500">최대 비중 카테고리 · 목표 초과 안내</div>
              {topCategory && topCategory.plannedTotal > 0 && (
                <div className="mt-1 flex items-baseline justify-between gap-2 text-sm">
                  <span className="font-semibold text-slate-900">
                    최다 지출: {topCategory.category} ({topCategory.shareOfTotal.toFixed(0)}%)
                  </span>
                  <span
                    className={`font-medium ${
                      overBudgetCategories.length === 0 ? 'text-emerald-700' : 'text-red-600'
                    }`}
                  >
                    {overBudgetCategories.length === 0
                      ? '초과 항목 없음'
                      : `${overBudgetCategories.map((c) => c.category).join(', ')} 초과`}
                  </span>
                </div>
              )}
            </div>

            <div className="py-4 pb-1">
              <div className="text-xs text-slate-500">기간 내 최저 여유자금 / 종료 시점 잔액</div>
              {lowestBalancePoint && finalBalancePoint ? (
                <>
                  <div className="mt-1 flex items-baseline justify-between gap-2">
                    <span
                      className={`text-base font-semibold font-mono tabular-nums ${
                        lowestBalancePoint.cumulativeBalance >= 0
                          ? 'text-slate-900'
                          : 'text-red-600'
                      }`}
                    >
                      최저 {formatCompactKRW(lowestBalancePoint.cumulativeBalance)}
                    </span>
                    <span className="text-xs text-slate-500">
                      {lowestBalancePoint.fullLabel} 기준
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    종료월({finalBalancePoint.fullLabel}) 예상 잔여 자산:{' '}
                    <strong className="text-slate-800">
                      {formatCompactKRW(finalBalancePoint.cumulativeBalance)}
                    </strong>
                  </p>
                </>
              ) : null}
            </div>
          </div>
        </section>
      </div>

      {/* Top 5 Highest-Cost Individual Items */}
      {topItems.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="pb-4 border-b border-slate-100 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">고액 지출 TOP 5 항목</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                전체 결혼 예산 중 비중이 가장 큰 개별 항목들입니다. 카드 할부 설정으로 월별 부담을 분산할 수 있습니다.
              </p>
            </div>
          </div>
          <div className="divide-y divide-slate-100 mt-1">
            {topItems.map((item, idx) => {
              const share = totalWeddingCost > 0 ? (item.totalCost / totalWeddingCost) * 100 : 0;
              const effInst = getEffectiveInstallments(item);
              const monthlyVal = getMonthlyPaymentPreview(item);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onEditItem(item)}
                  className="w-full py-3 flex items-center justify-between gap-4 hover:bg-slate-50 px-2 -mx-2 rounded-lg text-left transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-xs font-mono text-slate-400 w-5 tabular-nums">
                      0{idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">{item.name}</div>
                      <div className="text-xs text-slate-500">
                        {PAYER_LABELS[item.payer || 'joint']} 결제 · {item.category} ·{' '}
                        {item.paymentMethod === 'card'
                          ? item.isInstallment
                            ? `카드 ${effInst}개월 할부 (월 ${formatCompactKRW(monthlyVal)})`
                            : '카드 일시불'
                          : item.paymentMethod === 'point'
                          ? '포인트 결제'
                          : item.paymentMethod === 'gift'
                          ? '축의 결제'
                          : item.paymentMethod === 'service'
                          ? '서비스'
                          : `현금 (${item.cashReceipt ? '현금영수증 발행' : '미발행'})`}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <div className="text-sm font-mono font-semibold text-slate-900">
                      {formatWon(item.totalCost)}
                    </div>
                    <div className="text-xs text-slate-400 font-mono">{share.toFixed(1)}%</div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
