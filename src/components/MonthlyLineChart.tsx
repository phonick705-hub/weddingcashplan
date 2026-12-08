import React, { useMemo, useState } from 'react';
import { MonthlyCashflowPoint, WeddingExpenseItem } from '../types/wedding';
import { formatCompactKRW, formatWon } from '../utils/calculations';
import { Plus, TrendingUp } from 'lucide-react';

interface MonthlyLineChartProps {
  points: MonthlyCashflowPoint[];
  totalBudget: number;
  compact?: boolean;
  onAddItem: () => void;
  onEditItem: (item: WeddingExpenseItem) => void;
}

type ChartMode = 'wedding' | 'income_vs_expense' | 'balance';

export const MonthlyLineChart: React.FC<MonthlyLineChartProps> = ({
  points,
  totalBudget,
  compact = false,
  onAddItem,
  onEditItem,
}) => {
  const [mode, setMode] = useState<ChartMode>('wedding');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [selectedMonthKey, setSelectedMonthKey] = useState<string | null>(() => {
    const firstNonZero = points.find((p) => p.weddingExpense > 0);
    return firstNonZero?.monthKey ?? points[0]?.monthKey ?? null;
  });

  const activePoint = useMemo(() => {
    if (points.length === 0) return null;
    if (hoveredIdx !== null && points[hoveredIdx]) {
      return points[hoveredIdx];
    }
    return points.find((p) => p.monthKey === selectedMonthKey) ?? points[0];
  }, [points, hoveredIdx, selectedMonthKey]);

  const geometry = useMemo(() => {
    const width = 880;
    const height = compact ? 230 : 285;
    const padLeft = 78;
    const padRight = 26;
    const padTop = 24;
    const padBottom = 36;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    let allValues: number[] = [];
    if (mode === 'wedding') {
      allValues = points.map((p) => p.weddingExpense);
    } else if (mode === 'income_vs_expense') {
      allValues = points.flatMap((p) => [p.totalIncome, p.totalExpense]);
    } else {
      allValues = points.map((p) => p.cumulativeBalance);
    }

    const minRaw = Math.min(...allValues, 0);
    const maxRaw = Math.max(...allValues, 1000000);
    const span = maxRaw - minRaw;
    const stepBase =
      span > 80000000
        ? 20000000
        : span > 30000000
        ? 10000000
        : span > 10000000
        ? 5000000
        : 2000000;

    const yMin = minRaw < 0 ? Math.floor((minRaw * 1.1) / stepBase) * stepBase : 0;
    const yMax = Math.ceil((maxRaw * 1.12) / stepBase) * stepBase;
    const yRange = Math.max(1, yMax - yMin);

    const toX = (i: number) =>
      points.length <= 1 ? padLeft + plotW / 2 : padLeft + (i / (points.length - 1)) * plotW;
    const toY = (v: number) => padTop + plotH - ((v - yMin) / yRange) * plotH;

    const primaryCoords = points.map((p, i) => {
      const val =
        mode === 'wedding'
          ? p.weddingExpense
          : mode === 'income_vs_expense'
          ? p.totalExpense
          : p.cumulativeBalance;
      return { x: toX(i), y: toY(val), val, point: p };
    });

    const secondaryCoords =
      mode === 'income_vs_expense'
        ? points.map((p, i) => ({
            x: toX(i),
            y: toY(p.totalIncome),
            val: p.totalIncome,
            point: p,
          }))
        : [];

    const buildPath = (coords: Array<{ x: number; y: number }>) =>
      coords.map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');

    const primaryPath = buildPath(primaryCoords);
    const secondaryPath = buildPath(secondaryCoords);

    const zeroY = toY(0);
    const primaryAreaPath =
      primaryCoords.length > 0 && mode !== 'income_vs_expense'
        ? `${primaryPath} L ${primaryCoords[primaryCoords.length - 1].x.toFixed(1)} ${zeroY.toFixed(
            1
          )} L ${primaryCoords[0].x.toFixed(1)} ${zeroY.toFixed(1)} Z`
        : '';

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((r) => {
      const val = yMin + yRange * r;
      return { val, y: toY(val) };
    });

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      plotH,
      primaryCoords,
      secondaryCoords,
      primaryPath,
      secondaryPath,
      primaryAreaPath,
      yTicks,
      zeroY,
    };
  }, [points, mode, compact]);

  const weddingStats = useMemo(() => {
    const totalWedding = points.reduce((s, p) => s + p.weddingExpense, 0);
    const activeMonths = points.filter((p) => p.weddingExpense > 0);
    const peak = points.reduce(
      (best, cur) => (cur.weddingExpense > best.weddingExpense ? cur : best),
      points[0]
    );
    return {
      totalWedding,
      avgActive: activeMonths.length > 0 ? Math.round(totalWedding / activeMonths.length) : 0,
      peak,
    };
  }, [points]);

  if (points.length === 0) {
    return (
      <section className="bg-white border border-slate-200 rounded-xl p-6 text-center">
        <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-3">
          <TrendingUp className="w-5 h-5" />
        </div>
        <p className="text-sm font-medium text-slate-800">표시할 월별 기간이 설정되지 않았습니다</p>
        <button
          type="button"
          onClick={onAddItem}
          className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1B4D3E] rounded-lg"
        >
          <Plus className="w-3.5 h-3.5" />
          항목 추가하기
        </button>
      </section>
    );
  }

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-4 border-b border-slate-100">
        <div>
          <h2 className="text-base sm:text-lg font-semibold text-slate-900">
            월별 예산 흐름 선그래프
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1 tabular-nums">
            <span>
              결혼 총 지출 {formatCompactKRW(weddingStats.totalWedding)} (목표{' '}
              {formatCompactKRW(totalBudget)})
            </span>
            {weddingStats.peak && weddingStats.peak.weddingExpense > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  최다 지출월 {weddingStats.peak.fullLabel} (
                  {formatCompactKRW(weddingStats.peak.weddingExpense)})
                </span>
              </>
            )}
          </div>
        </div>

        <div
          className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start md:self-auto"
          role="tablist"
          aria-label="선그래프 모드 선택"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'wedding'}
            onClick={() => setMode('wedding')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              mode === 'wedding'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            월별 결혼 지출
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'income_vs_expense'}
            onClick={() => setMode('income_vs_expense')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              mode === 'income_vs_expense'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            수입 vs 지출계
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'balance'}
            onClick={() => setMode('balance')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              mode === 'balance'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            누적 여유자금
          </button>
        </div>
      </div>

      {/* Legend for Dual Line Mode */}
      {mode === 'income_vs_expense' && (
        <div className="mt-3 flex items-center gap-4 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-[#0369A1] inline-block" />
            월 수입계 (월급+축의금)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-[#DC2626] inline-block" />
            월 지출계 (결혼지출+생활비)
          </span>
        </div>
      )}

      {/* SVG Chart */}
      <div className="mt-4">
        <svg
          viewBox={`0 0 ${geometry.width} ${geometry.height}`}
          className="w-full h-auto overflow-visible select-none"
          role="img"
          aria-label="월별 예산 현금흐름 선그래프"
        >
          <defs>
            <linearGradient id="weddingFlowGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1B4D3E" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#1B4D3E" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {geometry.yTicks.map((tick, idx) => (
            <g key={idx}>
              <line
                x1={geometry.padLeft}
                x2={geometry.width - geometry.padRight}
                y1={tick.y}
                y2={tick.y}
                stroke={Math.abs(tick.val) < 1 ? '#CBD5E1' : '#F1F5F9'}
                strokeWidth="1"
              />
              <text
                x={geometry.padLeft - 10}
                y={tick.y + 4}
                textAnchor="end"
                className="fill-slate-400 text-[11px] font-mono tabular-nums"
              >
                {Math.abs(tick.val) < 1 ? '0' : formatCompactKRW(tick.val)}
              </text>
            </g>
          ))}

          {geometry.primaryAreaPath && (
            <path d={geometry.primaryAreaPath} fill="url(#weddingFlowGrad)" />
          )}

          {/* Secondary Line (Income in Dual Mode) */}
          {mode === 'income_vs_expense' && geometry.secondaryPath && (
            <path
              d={geometry.secondaryPath}
              fill="none"
              stroke="#0369A1"
              strokeWidth="2"
              strokeDasharray="4 3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Primary Line */}
          {geometry.primaryPath && (
            <path
              d={geometry.primaryPath}
              fill="none"
              stroke={mode === 'income_vs_expense' ? '#DC2626' : '#1B4D3E'}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Active Vertical Guide */}
          {activePoint &&
            (() => {
              const coord = geometry.primaryCoords.find(
                (c) => c.point.monthKey === activePoint.monthKey
              );
              if (!coord) return null;
              return (
                <line
                  x1={coord.x}
                  x2={coord.x}
                  y1={geometry.padTop}
                  y2={geometry.padTop + geometry.plotH}
                  stroke="#94A3B8"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
              );
            })()}

          {/* Secondary Points */}
          {geometry.secondaryCoords.map((c) => {
            const isSelected = activePoint?.monthKey === c.point.monthKey;
            return (
              <circle
                key={`sec-${c.point.monthKey}`}
                cx={c.x}
                cy={c.y}
                r={isSelected ? 4.5 : 3}
                fill={isSelected ? '#0369A1' : '#FFFFFF'}
                stroke="#0369A1"
                strokeWidth={2}
                className="pointer-events-none"
              />
            );
          })}

          {/* Primary Points & X-axis labels */}
          {geometry.primaryCoords.map((c, idx) => {
            const isSelected = activePoint?.monthKey === c.point.monthKey;
            const showLabel =
              geometry.primaryCoords.length <= 14 || idx === 0 || idx === geometry.primaryCoords.length - 1 || idx % 2 === 0;
            const dotColor = mode === 'income_vs_expense' ? '#DC2626' : '#1B4D3E';

            return (
              <g key={c.point.monthKey}>
                {showLabel && (
                  <text
                    x={c.x}
                    y={geometry.height - 10}
                    textAnchor="middle"
                    className={`text-[11px] font-mono tabular-nums ${
                      isSelected ? 'fill-slate-900 font-semibold' : 'fill-slate-500'
                    }`}
                  >
                    {c.point.label}
                  </text>
                )}

                <circle
                  cx={c.x}
                  cy={c.y}
                  r={16}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  onClick={() => setSelectedMonthKey(c.point.monthKey)}
                />

                <circle
                  cx={c.x}
                  cy={c.y}
                  r={isSelected ? 5.5 : 3.5}
                  fill={isSelected ? dotColor : '#FFFFFF'}
                  stroke={dotColor}
                  strokeWidth={isSelected ? 2.5 : 2}
                  className="pointer-events-none"
                />

                {isSelected && (
                  <text
                    x={c.x}
                    y={c.y - 12}
                    textAnchor="middle"
                    className="fill-slate-900 text-[11px] font-semibold tabular-nums pointer-events-none"
                  >
                    {formatCompactKRW(c.val)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Selected Month Detail Footer */}
      {activePoint && (
        <div className="mt-4 pt-4 border-t border-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
            <div className="flex flex-wrap items-center gap-2 tabular-nums">
              <span className="font-semibold text-slate-900">{activePoint.fullLabel}</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="text-slate-600">
                결혼 지출 <strong className="text-slate-900">{formatWon(activePoint.weddingExpense)}</strong>
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="text-slate-600">
                수입계 <strong className="text-sky-700">{formatCompactKRW(activePoint.totalIncome)}</strong>
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="text-slate-600">
                누적 여유자금{' '}
                <strong
                  className={
                    activePoint.cumulativeBalance >= 0 ? 'text-[#1B4D3E]' : 'text-red-600'
                  }
                >
                  {formatCompactKRW(activePoint.cumulativeBalance)}
                </strong>
              </span>
            </div>
            <span className="text-[11px] text-slate-400">월 지점을 클릭해 상세 내역 확인</span>
          </div>

          {activePoint.breakdown.length > 0 ? (
            <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1.5 text-xs">
              {activePoint.breakdown.map(({ item, amount }) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onEditItem(item)}
                  className="inline-flex items-center gap-1.5 text-slate-700 hover:text-[#1B4D3E] tabular-nums"
                >
                  <span className="font-medium">{item.name}</span>
                  <span
                    className={`font-mono ${
                      amount < 0 ? 'text-emerald-700 font-semibold' : 'text-slate-500'
                    }`}
                  >
                    {formatCompactKRW(amount)}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-400">이 달에 배정된 결혼 지출 항목이 없습니다.</p>
          )}
        </div>
      )}
    </section>
  );
};
