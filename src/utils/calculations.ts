import {
  CashflowSettings,
  MonthlyCashflowPoint,
  WeddingCategory,
  WeddingExpenseItem,
} from '../types/wedding';
import { WEDDING_CATEGORIES } from '../data/initialData';

const GROUP_CATEGORY_ALIASES: Record<string, WeddingCategory> = {
  웨딩홀: '웨딩홀',
  예식장: '웨딩홀',
  식장: '웨딩홀',
  홀: '웨딩홀',
  스드메: '스드메·예복',
  예복: '스드메·예복',
  정장: '스드메·예복',
  턱시도: '스드메·예복',
  촬영: '스드메·예복',
  스튜디오: '스드메·예복',
  드레스: '스드메·예복',
  메이크업: '스드메·예복',
  '스드메·예복': '스드메·예복',
  '스드메, 예복': '스드메·예복',
  '스드메,예복': '스드메·예복',
  예물: '예물·혼주',
  혼주: '예물·혼주',
  한복: '예물·혼주',
  웨딩밴드: '예물·혼주',
  '예물·혼주': '예물·혼주',
  '예물, 혼주': '예물·혼주',
  '예물,혼주': '예물·혼주',
  예식: '예식(본식)',
  본식: '예식(본식)',
  '예식(본식)': '예식(본식)',
  본식스냅: '예식(본식)',
  신혼여행: '신혼여행',
  허니문: '신혼여행',
  혼수: '혼수(가전·가구)',
  가전: '혼수(가전·가구)',
  가구: '혼수(가전·가구)',
  '가전·가구': '혼수(가전·가구)',
  '혼수(가전·가구)': '혼수(가전·가구)',
  청첩장: '청첩장·모임',
  모임: '청첩장·모임',
  청첩장모임: '청첩장·모임',
  '청첩장·모임': '청첩장·모임',
  '청첩장, 모임': '청첩장·모임',
  '청첩장,모임': '청첩장·모임',
};

export function migrateLegacyCategory(
  rawCategory: unknown,
  itemName = '',
  groupName = ''
): WeddingCategory {
  const cat = String(rawCategory || '').trim();
  if (WEDDING_CATEGORIES.includes(cat as WeddingCategory)) {
    return cat as WeddingCategory;
  }

  const groupMatch = resolveKnownCategoryFromGroup(groupName);
  if (groupMatch) {
    return groupMatch;
  }

  const hay = `${groupName} ${itemName}`.trim();

  if (cat === '스드메·본식') {
    if (hay.includes('촬영용')) return '스드메·예복';
    if (
      hay.includes('본식') ||
      hay.includes('예식') ||
      hay.includes('스냅') ||
      hay.includes('DVD') ||
      hay.includes('주례') ||
      hay.includes('사회') ||
      hay.includes('축가') ||
      hay.includes('원판') ||
      hay.includes('폐백')
    ) {
      return '예식(본식)';
    }
    return '스드메·예복';
  }

  if (cat === '예물·예복·혼주') {
    if (
      hay.includes('예복') ||
      hay.includes('정장') ||
      hay.includes('턱시도') ||
      hay.includes('수트')
    ) {
      return '스드메·예복';
    }
    return '예물·혼주';
  }

  const aliasMatch = resolveKnownCategoryFromGroup(cat);
  if (aliasMatch) return aliasMatch;

  return '웨딩홀';
}

export function migrateCategoryBudgets(
  rawBudgets: Record<string, unknown> | undefined,
  defaults: Record<WeddingCategory, number>
): Record<WeddingCategory, number> {
  const src = rawBudgets || {};
  const hasNewSplitKeys =
    '스드메·예복' in src || '예물·혼주' in src || '예식(본식)' in src;

  const result = {} as Record<WeddingCategory, number>;
  WEDDING_CATEGORIES.forEach((cat) => {
    if (cat in src && src[cat] !== undefined && src[cat] !== null) {
      result[cat] = Math.max(0, Math.round(Number(src[cat]) || 0));
    } else if (!hasNewSplitKeys && cat === '스드메·예복' && '스드메·본식' in src) {
      result[cat] = Math.max(0, Math.round(Number(src['스드메·본식']) || defaults[cat]));
    } else if (!hasNewSplitKeys && cat === '예물·혼주' && '예물·예복·혼주' in src) {
      result[cat] = Math.max(0, Math.round(Number(src['예물·예복·혼주']) || defaults[cat]));
    } else {
      result[cat] = Math.max(0, Math.round(Number(defaults[cat]) || 0));
    }
  });
  return result;
}

export function resolveKnownCategoryFromGroup(groupVal: string): WeddingCategory | null {
  const clean = (groupVal || '').trim();
  if (!clean) return null;
  if (WEDDING_CATEGORIES.includes(clean as WeddingCategory)) {
    return clean as WeddingCategory;
  }
  if (GROUP_CATEGORY_ALIASES[clean]) {
    return GROUP_CATEGORY_ALIASES[clean];
  }
  return null;
}

export function buildGroupCategoryMap(
  items: WeddingExpenseItem[]
): Record<string, WeddingCategory> {
  const map: Record<string, WeddingCategory> = {};

  // First pass: prefer regular positive expense items (non-point, non-service) as anchor categories
  items.forEach((item) => {
    const g = (item.groupName || '').trim();
    if (!g || map[g]) return;
    if (
      item.totalCost >= 0 &&
      item.paymentMethod !== 'point' &&
      item.paymentMethod !== 'service'
    ) {
      map[g] = resolveKnownCategoryFromGroup(g) ?? item.category;
    }
  });

  // Second pass: fill remaining groups from any item
  items.forEach((item) => {
    const g = (item.groupName || '').trim();
    if (!g || map[g]) return;
    map[g] = resolveKnownCategoryFromGroup(g) ?? item.category;
  });

  return map;
}

export function resolveCategoryForGroup(
  groupVal: string,
  groupCategoryMap: Record<string, WeddingCategory>,
  fallback: WeddingCategory
): WeddingCategory {
  const known = resolveKnownCategoryFromGroup(groupVal);
  if (known) return known;
  const clean = (groupVal || '').trim();
  if (clean && groupCategoryMap[clean]) {
    return groupCategoryMap[clean];
  }
  return fallback;
}

export function getEffectiveCategory(
  item: WeddingExpenseItem,
  groupCategoryMap: Record<string, WeddingCategory>
): WeddingCategory {
  const g = (item.groupName || '').trim();
  const known = resolveKnownCategoryFromGroup(g);
  if (known) return known;
  if (g && groupCategoryMap[g] && (item.totalCost < 0 || item.paymentMethod === 'point')) {
    return groupCategoryMap[g];
  }
  return item.category;
}

export function buildMonthKeys(startMonth: string, endMonth: string): string[] {
  if (!startMonth || !endMonth) return [];
  const [sy, sm] = startMonth.split('-').map(Number);
  const [ey, em] = endMonth.split('-').map(Number);
  if (!sy || !sm || !ey || !em) return [];

  const keys: string[] = [];
  let y = sy;
  let m = sm;
  let guard = 0;
  while ((y < ey || (y === ey && m <= em)) && guard < 60) {
    keys.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    guard += 1;
  }
  return keys;
}

export function diffMonths(startMonth: string, targetMonth: string): number {
  const [sy, sm] = startMonth.split('-').map(Number);
  const [ty, tm] = targetMonth.split('-').map(Number);
  if (!sy || !sm || !ty || !tm) return -1;
  return (ty - sy) * 12 + (tm - sm);
}

export function getEffectiveInstallments(item: WeddingExpenseItem): number {
  if (item.paymentMethod === 'card' && item.isInstallment) {
    return Math.max(2, Math.min(36, Math.round(item.installments || 2)));
  }
  return 1;
}

export function isServicePayment(item: WeddingExpenseItem): boolean {
  return item.paymentMethod === 'service';
}

export function getMonthlyPaymentPreview(item: WeddingExpenseItem): number {
  if (isServicePayment(item)) return 0;
  const total = Math.round(item.totalCost || 0);
  if (total === 0) return 0;
  const count = getEffectiveInstallments(item);
  return Math.round(total / count);
}

/**
 * Computes the payment amount for an item in a specific YYYY-MM month.
 * Respects per-month manual overrides if set; otherwise splits totalCost across effective installments.
 * Supports negative values for points or discount deductions.
 * Items with paymentMethod === 'service' are excluded from cashflow and subtotals.
 */
export function getItemAmountForMonth(item: WeddingExpenseItem, monthKey: string): number {
  if (isServicePayment(item)) return 0;

  if (
    item.monthlyOverrides &&
    Object.prototype.hasOwnProperty.call(item.monthlyOverrides, monthKey)
  ) {
    return Math.round(item.monthlyOverrides[monthKey] || 0);
  }

  const total = Math.round(item.totalCost || 0);
  const count = getEffectiveInstallments(item);
  if (total === 0 || !item.startMonth) return 0;

  const offset = diffMonths(item.startMonth, monthKey);
  if (offset < 0 || offset >= count) return 0;

  const base = Math.trunc(total / count);
  const remainder = total - base * count;
  return offset === 0 ? base + remainder : base;
}

export function getGiftIncomeForMonth(settings: CashflowSettings, monthKey: string): number {
  const total = Math.max(0, Math.round(settings.weddingGiftAmount || 0));
  const count = Math.max(1, Math.round(settings.weddingGiftInstallments || 1));
  if (total === 0 || !settings.weddingGiftMonth) return 0;

  const offset = diffMonths(settings.weddingGiftMonth, monthKey);
  if (offset < 0 || offset >= count) return 0;

  const base = Math.floor(total / count);
  const remainder = total - base * count;
  return offset === 0 ? base + remainder : base;
}

export function computeMonthlyCashflow(
  items: WeddingExpenseItem[],
  settings: CashflowSettings
): MonthlyCashflowPoint[] {
  const monthKeys = buildMonthKeys(settings.timelineStart, settings.timelineEnd);
  let cumulativeBalance = Math.round(settings.initialSavings || 0);
  let cumulativeWeddingExpense = 0;

  return monthKeys.map((monthKey) => {
    const breakdown: Array<{ item: WeddingExpenseItem; amount: number }> = [];
    let weddingExpense = 0;

    items.forEach((item) => {
      if (isServicePayment(item)) return;
      const amount = getItemAmountForMonth(item, monthKey);
      if (amount !== 0) {
        weddingExpense += amount;
        breakdown.push({ item, amount });
      }
    });

    const livingExpense = Math.max(0, Math.round(settings.monthlyLivingExpense || 0));
    const totalExpense = weddingExpense + livingExpense;

    const husbandIncome =
      Math.max(0, Math.round(settings.husbandSalary || 0)) +
      Math.max(0, Math.round(settings.husbandOtherIncome || 0));
    const wifeIncome =
      Math.max(0, Math.round(settings.wifeSalary || 0)) +
      Math.max(0, Math.round(settings.wifeOtherIncome || 0));
    const giftIncome = getGiftIncomeForMonth(settings, monthKey);
    const totalIncome = husbandIncome + wifeIncome + giftIncome;

    const netCashflow = totalIncome - totalExpense;
    cumulativeBalance += netCashflow;
    cumulativeWeddingExpense += weddingExpense;

    const [y, m] = monthKey.split('-');
    return {
      monthKey,
      label: `${y.slice(2)}.${m}`,
      fullLabel: `${y}년 ${Number(m)}월`,
      weddingExpense,
      livingExpense,
      totalExpense,
      husbandIncome,
      wifeIncome,
      giftIncome,
      totalIncome,
      netCashflow,
      cumulativeBalance,
      cumulativeWeddingExpense,
      breakdown: breakdown.sort((a, b) => b.amount - a.amount),
    };
  });
}

export function formatNum(amount: number): string {
  return Math.round(amount).toLocaleString('ko-KR');
}

export function formatWon(amount: number): string {
  return `${Math.round(amount).toLocaleString('ko-KR')}원`;
}

export function formatCompactKRW(amount: number): string {
  const abs = Math.abs(Math.round(amount));
  const sign = amount < 0 ? '-' : '';
  if (abs === 0) return '0원';
  if (abs >= 100000000) {
    const eok = Math.floor(abs / 100000000);
    const man = Math.round((abs % 100000000) / 10000);
    return man > 0
      ? `${sign}${eok}억 ${man.toLocaleString('ko-KR')}만원`
      : `${sign}${eok}억원`;
  }
  if (abs >= 10000) {
    const man = Math.round(abs / 10000);
    return `${sign}${man.toLocaleString('ko-KR')}만원`;
  }
  return `${sign}${abs.toLocaleString('ko-KR')}원`;
}

export function formatMonthKorean(monthKey: string): string {
  const [y, m] = monthKey.split('-');
  if (!y || !m) return monthKey;
  return `${y}년 ${Number(m)}월`;
}

export function getDDayInfo(weddingDate: string): { label: string; daysRemaining: number } {
  if (!weddingDate) return { label: '일정 미정', daysRemaining: 0 };
  const today = new Date();
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const [y, m, d] = weddingDate.split('-').map(Number);
  const target = new Date(y, m - 1, d);
  const diffDays = Math.round((target.getTime() - startOfToday.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return { label: 'D-Day', daysRemaining: 0 };
  if (diffDays > 0) return { label: `D-${diffDays}`, daysRemaining: diffDays };
  return { label: `D+${Math.abs(diffDays)}`, daysRemaining: diffDays };
}
