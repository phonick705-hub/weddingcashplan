export type WeddingCategory =
  | '웨딩홀'
  | '스드메·예복'
  | '예물·혼주'
  | '예식(본식)'
  | '신혼여행'
  | '혼수(가전·가구)'
  | '청첩장·모임';

export type PaymentMethod = 'card' | 'cash' | 'point' | 'service' | 'gift';
export type PayerType = 'groom' | 'bride' | 'joint';

export interface WeddingExpenseItem {
  id: string;
  name: string;
  category: WeddingCategory;
  paymentMethod: PaymentMethod; // 'card' | 'cash' | 'point' | 'service' | 'gift'
  isInstallment: boolean; // 카드일 경우 할부 여부
  installments: number; // 할부 개월 (할부 시 2~36, 일시불/현금은 1)
  cashReceipt: boolean; // 현금일 경우 현금영수증 여부
  totalCost: number; // 총비용 (원)
  startMonth: string; // 시작 월 YYYY-MM
  monthlyOverrides?: Record<string, number>; // 특정 월 수동 보정 금액
  dueDate: string; // 준비 일정 기한 YYYY-MM-DD
  completed: boolean;
  notes: string;
  groupName?: string; // 사용자 지정 그룹명 (예: 웨딩홀, 스드메, 예식)
  sortOrder?: number; // 사용자 지정 목록 순서
  payer?: PayerType; // 결제자 (신랑 / 신부 / 공동)
}

export interface CashflowSettings {
  coupleTitle: string;
  weddingDate: string; // YYYY-MM-DD
  timelineStart: string; // YYYY-MM
  timelineEnd: string; // YYYY-MM
  initialSavings: number; // 부부합산 초기 여유자금
  monthlyLivingExpense: number; // 월 고정 생활비
  husbandSalary: number;
  husbandOtherIncome: number;
  wifeSalary: number;
  wifeOtherIncome: number;
  weddingGiftAmount: number; // 예상 축의금
  weddingGiftMonth: string; // YYYY-MM
  weddingGiftInstallments: number;
  categoryBudgets: Record<WeddingCategory, number>;
}

export type ActiveTab = 'sheet' | 'analytics' | 'checklist' | 'settings';

export interface MonthlyCashflowPoint {
  monthKey: string; // YYYY-MM
  label: string; // 26.06
  fullLabel: string; // 2026년 6월
  weddingExpense: number;
  livingExpense: number;
  totalExpense: number;
  husbandIncome: number;
  wifeIncome: number;
  giftIncome: number;
  totalIncome: number;
  netCashflow: number; // totalIncome - totalExpense
  cumulativeBalance: number; // initialSavings + cumulative netCashflow
  cumulativeWeddingExpense: number;
  breakdown: Array<{ item: WeddingExpenseItem; amount: number }>;
}

export interface CategoryStat {
  category: WeddingCategory;
  allocated: number;
  grossTotal: number;
  deductionTotal: number; // negative or 0
  pointDeductionTotal: number; // negative or 0
  plannedTotal: number;
  completedTotal: number;
  variance: number; // plannedTotal - allocated
  shareOfTotal: number; // 0..100
  utilizationPct: number;
  itemCount: number;
  completedCount: number;
}
