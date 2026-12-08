import React, { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { auth, googleProvider } from './firebase';
import {
  CloudPlannerDoc,
  createPersonalPlanner,
  deletePlannerItemFromCloud,
  replacePlannerItemsBatch,
  subscribePlannerItems,
  subscribeUserPlanners,
  updatePlannerCoManagers,
  updatePlannerSettings,
  upsertPlannerItem,
} from './services/plannerService';
import {
  ActiveTab,
  CashflowSettings,
  CategoryStat,
  WeddingCategory,
  WeddingExpenseItem,
} from './types/wedding';
import {
  DEFAULT_SETTINGS,
  EMPTY_ZERO_ITEMS,
  INITIAL_ITEMS,
  WEDDING_CATEGORIES,
} from './data/initialData';
import {
  computeMonthlyCashflow,
  formatCompactKRW,
  formatWon,
  getDDayInfo,
} from './utils/calculations';
import { SpreadsheetLedger } from './components/SpreadsheetLedger';
import { MonthlyLineChart } from './components/MonthlyLineChart';
import { CategoryAnalytics } from './components/CategoryAnalytics';
import { ChecklistTable } from './components/ChecklistTable';
import { ItemModal } from './components/ItemModal';
import { BudgetSettingsView } from './components/BudgetSettingsView';
import { CoManagerModal } from './components/CoManagerModal';
import {
  BarChart3,
  Calendar,
  CheckSquare,
  LogIn,
  LogOut,
  Plus,
  SlidersHorizontal,
  Table2,
  Users,
} from 'lucide-react';

const STORAGE_ITEMS_KEY = 'wedding_cashflow_items_v2';
const STORAGE_SETTINGS_KEY = 'wedding_cashflow_settings_v2';
const STORAGE_ACTIVE_PLANNER_KEY = 'wedding_active_planner_id_v1';

function loadLocalItems(): WeddingExpenseItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_ITEMS_KEY);
    if (!raw) return INITIAL_ITEMS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return INITIAL_ITEMS;
    return parsed.map((item) => ({
      ...item,
      paymentMethod: item.paymentMethod === 'cash' ? 'cash' : 'card',
      isInstallment:
        typeof item.isInstallment === 'boolean'
          ? item.isInstallment
          : (item.installments || 1) > 1,
      installments: Math.max(1, Number(item.installments) || 1),
      cashReceipt: Boolean(item.cashReceipt),
    }));
  } catch {
    return INITIAL_ITEMS;
  }
}

function loadLocalSettings(): CashflowSettings {
  try {
    const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.categoryBudgets) {
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        categoryBudgets: {
          ...DEFAULT_SETTINGS.categoryBudgets,
          ...parsed.categoryBudgets,
        },
      };
    }
    return DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export default function App() {
  const [localItems, setLocalItems] = useState<WeddingExpenseItem[]>(loadLocalItems);
  const [localSettings, setLocalSettings] = useState<CashflowSettings>(loadLocalSettings);

  // Firebase Auth & Cloud State
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState('');
  const [planners, setPlanners] = useState<CloudPlannerDoc[]>([]);
  const [activePlannerId, setActivePlannerId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(STORAGE_ACTIVE_PLANNER_KEY);
    } catch {
      return null;
    }
  });
  const [cloudItems, setCloudItems] = useState<WeddingExpenseItem[]>([]);
  const [cloudLoading, setCloudLoading] = useState(false);
  const bootstrapLockRef = useRef<string | null>(null);

  // UI Navigation & Modals
  const [activeTab, setActiveTab] = useState<ActiveTab>('sheet');
  const [selectedCategory, setSelectedCategory] = useState<WeddingCategory | 'ALL'>('ALL');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<WeddingExpenseItem | null>(null);
  const [isCoManagerOpen, setIsCoManagerOpen] = useState(false);

  // Persist local fallback when signed out
  useEffect(() => {
    if (user) return;
    try {
      localStorage.setItem(STORAGE_ITEMS_KEY, JSON.stringify(localItems));
    } catch {
      // Ignore
    }
  }, [localItems, user]);

  useEffect(() => {
    if (user) return;
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(localSettings));
    } catch {
      // Ignore
    }
  }, [localSettings, user]);

  useEffect(() => {
    if (!activePlannerId) return;
    try {
      localStorage.setItem(STORAGE_ACTIVE_PLANNER_KEY, activePlannerId);
    } catch {
      // Ignore
    }
  }, [activePlannerId]);

  // Listen to Firebase Auth
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setPlanners([]);
        setCloudItems([]);
        setCloudLoading(false);
        bootstrapLockRef.current = null;
      }
    });
    return unsub;
  }, []);

  // Subscribe to planners when signed in
  useEffect(() => {
    if (!authReady || !user?.email) return;
    setCloudLoading(true);
    const unsub = subscribeUserPlanners(
      user.email,
      async (list) => {
        if (list.length === 0) {
          if (bootstrapLockRef.current !== user.uid) {
            bootstrapLockRef.current = user.uid;
            try {
              const createdId = await createPersonalPlanner(user, localSettings, localItems);
              setActivePlannerId(createdId);
            } catch (err) {
              console.error(err);
              setCloudLoading(false);
            }
          }
          return;
        }

        setPlanners(list);
        setActivePlannerId((prev) => {
          if (prev && list.some((p) => p.id === prev)) return prev;
          const own = list.find((p) => p.ownerUid === user.uid);
          return (own ?? list[0]).id;
        });
        setCloudLoading(false);
      },
      () => {
        setCloudLoading(false);
      }
    );
    return unsub;
  }, [authReady, user]);

  const activePlanner = useMemo(() => {
    if (!user || planners.length === 0) return null;
    return planners.find((p) => p.id === activePlannerId) ?? planners[0];
  }, [user, planners, activePlannerId]);

  // Subscribe to items of the active planner
  useEffect(() => {
    if (!authReady || !user || !activePlanner) return;
    const unsub = subscribePlannerItems(activePlanner.id, (nextItems) => {
      setCloudItems(nextItems);
    });
    return unsub;
  }, [authReady, user, activePlanner?.id]);

  // Unified active items & settings
  const items = user && activePlanner ? cloudItems : localItems;
  const settings: CashflowSettings = user && activePlanner ? activePlanner : localSettings;

  const cashflowPoints = useMemo(
    () => computeMonthlyCashflow(items, settings),
    [items, settings]
  );

  const summary = useMemo(() => {
    const totalWeddingCost = items.reduce((s, i) => s + i.totalCost, 0);
    const totalTargetBudget = Object.values(settings.categoryBudgets).reduce(
      (s, v) => s + v,
      0
    );
    const completedCount = items.filter((i) => i.completed).length;
    const completionPct = items.length > 0 ? Math.round((completedCount / items.length) * 100) : 0;
    const budgetUsedPct =
      totalTargetBudget > 0 ? Math.round((totalWeddingCost / totalTargetBudget) * 100) : 0;

    const finalBalance =
      cashflowPoints.length > 0
        ? cashflowPoints[cashflowPoints.length - 1].cumulativeBalance
        : settings.initialSavings;

    const minBalance =
      cashflowPoints.length > 0
        ? Math.min(...cashflowPoints.map((p) => p.cumulativeBalance))
        : settings.initialSavings;

    return {
      totalWeddingCost,
      totalTargetBudget,
      completedCount,
      completionPct,
      budgetUsedPct,
      finalBalance,
      minBalance,
    };
  }, [items, settings, cashflowPoints]);

  const categoryStats: CategoryStat[] = useMemo(() => {
    const total = summary.totalWeddingCost;
    return WEDDING_CATEGORIES.map((category) => {
      const catItems = items.filter((i) => i.category === category);
      const allocated = settings.categoryBudgets[category] || 0;
      const plannedTotal = catItems.reduce((s, i) => s + i.totalCost, 0);
      const completedTotal = catItems
        .filter((i) => i.completed)
        .reduce((s, i) => s + i.totalCost, 0);
      const completedCount = catItems.filter((i) => i.completed).length;

      return {
        category,
        allocated,
        plannedTotal,
        completedTotal,
        variance: plannedTotal - allocated,
        shareOfTotal: total > 0 ? (plannedTotal / total) * 100 : 0,
        utilizationPct: allocated > 0 ? (plannedTotal / allocated) * 100 : plannedTotal > 0 ? 100 : 0,
        itemCount: catItems.length,
        completedCount,
      };
    });
  }, [items, settings.categoryBudgets, summary.totalWeddingCost]);

  const dDayInfo = useMemo(() => getDDayInfo(settings.weddingDate), [settings.weddingDate]);

  // Auth Actions
  const handleSignIn = async () => {
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError('Google 로그인에 실패했습니다. 팝업 차단 설정을 확인한 뒤 다시 시도해 주세요.');
      }
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  // Unified Data Mutations (Cloud when signed in, LocalStorage when signed out)
  const handleUpdateItem = (id: string, patch: Partial<WeddingExpenseItem>) => {
    if (user && activePlanner) {
      const target = cloudItems.find((i) => i.id === id);
      if (!target) return;
      const merged = { ...target, ...patch };
      void upsertPlannerItem(activePlanner.id, merged, user.uid);
    } else {
      setLocalItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
    }
  };

  const handleSaveModalItem = (data: Omit<WeddingExpenseItem, 'id'>, existingId?: string) => {
    const id = existingId || `w-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const nextItem: WeddingExpenseItem = { ...data, id };
    if (user && activePlanner) {
      void upsertPlannerItem(activePlanner.id, nextItem, user.uid);
    } else if (existingId) {
      setLocalItems((prev) => prev.map((item) => (item.id === existingId ? nextItem : item)));
    } else {
      setLocalItems((prev) => [...prev, nextItem]);
    }
  };

  const handleDeleteItem = (id: string) => {
    if (user && activePlanner) {
      void deletePlannerItemFromCloud(activePlanner.id, id);
    } else {
      setLocalItems((prev) => prev.filter((item) => item.id !== id));
    }
  };

  const handleToggleComplete = (id: string) => {
    const target = items.find((i) => i.id === id);
    if (!target) return;
    handleUpdateItem(id, { completed: !target.completed });
  };

  const handleUpdateSettings = (patch: Partial<CashflowSettings>) => {
    const nextSettings: CashflowSettings = { ...settings, ...patch };
    if (user && activePlanner) {
      void updatePlannerSettings(activePlanner.id, nextSettings);
    } else {
      setLocalSettings(nextSettings);
    }
  };

  const handleSaveFullSettings = (next: CashflowSettings) => {
    if (user && activePlanner) {
      void updatePlannerSettings(activePlanner.id, next);
    } else {
      setLocalSettings(next);
    }
  };

  const handleSetZeroSheet = () => {
    const zeroSettings: CashflowSettings = {
      ...settings,
      initialSavings: 0,
      monthlyLivingExpense: 0,
      husbandSalary: 0,
      husbandOtherIncome: 0,
      wifeSalary: 0,
      wifeOtherIncome: 0,
      weddingGiftAmount: 0,
    };
    if (user && activePlanner) {
      void updatePlannerSettings(activePlanner.id, zeroSettings);
      void replacePlannerItemsBatch(activePlanner.id, EMPTY_ZERO_ITEMS, user.uid);
    } else {
      setLocalItems(EMPTY_ZERO_ITEMS);
      setLocalSettings(zeroSettings);
    }
  };

  const handleRestoreSample = () => {
    if (user && activePlanner) {
      void updatePlannerSettings(activePlanner.id, DEFAULT_SETTINGS);
      void replacePlannerItemsBatch(activePlanner.id, INITIAL_ITEMS, user.uid);
    } else {
      setLocalItems(INITIAL_ITEMS);
      setLocalSettings(DEFAULT_SETTINGS);
    }
  };

  const handleImportData = (importedSettings: CashflowSettings, importedItems: WeddingExpenseItem[]) => {
    if (user && activePlanner) {
      void updatePlannerSettings(activePlanner.id, importedSettings);
      void replacePlannerItemsBatch(activePlanner.id, importedItems, user.uid);
    } else {
      setLocalSettings(importedSettings);
      setLocalItems(importedItems);
    }
  };

  const tabTitles: Record<ActiveTab, string> = {
    sheet: '월별 예산 시트',
    analytics: '항목별 통계 · 분석',
    checklist: '일정 체크리스트',
    settings: '예산 · 기간 설정',
  };

  const coManagerCount = activePlanner
    ? Math.max(0, activePlanner.memberEmails.length - 1)
    : 0;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:shrink-0 bg-white border-r border-slate-200 justify-between">
        <div>
          <div className="h-16 px-6 flex items-center border-b border-slate-100">
            <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
              웨딩 노트
            </span>
          </div>

          <nav className="p-3 space-y-1" aria-label="주 메뉴">
            <button
              type="button"
              onClick={() => setActiveTab('sheet')}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                activeTab === 'sheet'
                  ? 'bg-[#1B4D3E]/8 text-[#1B4D3E]'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Table2 className="w-4 h-4 shrink-0" />
              <span>월별 예산 시트</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('analytics')}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                activeTab === 'analytics'
                  ? 'bg-[#1B4D3E]/8 text-[#1B4D3E]'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="w-4 h-4 shrink-0" />
              <span>항목별 통계 · 분석</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('checklist')}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                activeTab === 'checklist'
                  ? 'bg-[#1B4D3E]/8 text-[#1B4D3E]'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <CheckSquare className="w-4 h-4 shrink-0" />
              <span>일정 체크리스트</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                activeTab === 'settings'
                  ? 'bg-[#1B4D3E]/8 text-[#1B4D3E]'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4 shrink-0" />
              <span>예산 · 기간 설정</span>
            </button>
          </nav>

          {/* Shared Planner Switcher & Co-Manager Entry */}
          <div className="px-3 pt-2 mt-2 border-t border-slate-100 space-y-2">
            {user && planners.length > 1 && (
              <div className="px-1">
                <label
                  htmlFor="sidebar-planner-select"
                  className="block text-[11px] font-medium text-slate-400 mb-1"
                >
                  참여 시트 전환
                </label>
                <select
                  id="sidebar-planner-select"
                  value={activePlanner?.id || ''}
                  onChange={(e) => setActivePlannerId(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
                >
                  {planners.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.coupleTitle} ({p.ownerUid === user.uid ? '내 시트' : '공유됨'})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={() => setIsCoManagerOpen(true)}
              className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 rounded-lg transition-colors"
            >
              <span className="inline-flex items-center gap-2.5">
                <Users className="w-4 h-4 text-slate-500 shrink-0" />
                <span>공동관리자 관리</span>
              </span>
              {user && coManagerCount > 0 && (
                <span className="font-mono text-emerald-700">{coManagerCount}명</span>
              )}
            </button>
          </div>
        </div>

        {/* Sidebar Bottom: D-Day + Google Account */}
        <div className="p-4 border-t border-slate-100 space-y-3">
          <div className="space-y-1">
            <div className="text-xs font-medium text-slate-900 truncate">{settings.coupleTitle}</div>
            <div className="flex items-center gap-1.5 text-xs text-slate-500 font-mono tabular-nums">
              <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>{settings.weddingDate || '예식일 미정'}</span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-[#1B4D3E]">{dDayInfo.label}</span>
            </div>
          </div>

          {user ? (
            <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || '프로필'}
                    referrerPolicy="no-referrer"
                    className="w-7 h-7 rounded-full object-cover shrink-0 border border-slate-200"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-full bg-[#1B4D3E] text-white text-xs font-semibold flex items-center justify-center shrink-0">
                    {(user.email || 'U')[0].toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-900 truncate">
                    {user.displayName || 'Google 사용자'}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">{user.email}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                title="로그아웃"
                aria-label="로그아웃"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleSignIn}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Google 로그인</span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-sm min-w-0">
            <span className="font-bold text-slate-900 lg:hidden whitespace-nowrap shrink-0">
              웨딩 노트
            </span>
            <span className="text-slate-300 lg:hidden" aria-hidden="true">/</span>
            <span className="hidden lg:inline text-slate-400 whitespace-nowrap shrink-0">
              {settings.coupleTitle}
            </span>
            <span className="hidden lg:inline text-slate-300" aria-hidden="true">/</span>
            <h1 className="font-semibold text-slate-900 truncate">{tabTitles[activeTab]}</h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setIsCoManagerOpen(true)}
              className="lg:hidden inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0"
            >
              <Users className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">공동관리자</span>
            </button>

            {!user ? (
              <button
                type="button"
                onClick={handleSignIn}
                className="lg:hidden inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>로그인</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSignOut}
                title="로그아웃"
                className="lg:hidden inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setEditingItem(null);
                setIsModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#153D31] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              지출·일정 추가
            </button>
          </div>
        </header>

        {/* Mobile Navigation Tabs */}
        <div className="lg:hidden bg-white border-b border-slate-200 px-4 py-2 flex items-center gap-1.5 overflow-x-auto">
          {(
            [
              { id: 'sheet', label: '월별 시트' },
              { id: 'analytics', label: '통계 · 그래프' },
              { id: 'checklist', label: '체크리스트' },
              { id: 'settings', label: '예산 설정' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                activeTab === tab.id
                  ? 'bg-[#1B4D3E] text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Workspace Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto space-y-6">
          {/* Cloud Sync / Google Login Banner when signed out */}
          {authReady && !user && (
            <div className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="text-xs sm:text-sm text-slate-700">
                <strong className="text-slate-900">Google 계정으로 로그인</strong>하면 이동 중에도 모바일·PC에서 실시간으로 확인하고, 배우자나 가족을 <strong className="text-slate-900">공동관리자</strong>로 지정해 함께 편집할 수 있습니다.
              </div>
              <button
                type="button"
                onClick={handleSignIn}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#153D31] rounded-lg whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                Google 로그인 연결
              </button>
            </div>
          )}

          {authError && (
            <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl px-4 py-3">
              {authError}
            </div>
          )}

          {user && cloudLoading ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              클라우드 웨딩 시트를 불러오는 중입니다...
            </div>
          ) : (
            <>
              {(activeTab === 'sheet' || activeTab === 'analytics') && (
                <section
                  aria-label="예산 및 현금흐름 요약"
                  className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
                >
                  <div className="bg-white border border-slate-200 rounded-xl p-5">
                    <div className="text-xs font-medium text-slate-500">결혼 총 비용 합계</div>
                    <div className="mt-2 text-2xl font-bold text-slate-900 font-mono tabular-nums">
                      {formatCompactKRW(summary.totalWeddingCost)}
                    </div>
                    <div className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
                      {formatWon(summary.totalWeddingCost)}
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-5">
                    <div className="text-xs font-medium text-slate-500">목표 예산 대비</div>
                    <div
                      className={`mt-2 text-2xl font-bold font-mono tabular-nums ${
                        summary.budgetUsedPct > 100 ? 'text-red-600' : 'text-[#1B4D3E]'
                      }`}
                    >
                      {summary.budgetUsedPct}%
                    </div>
                    <div className="mt-1 text-xs text-slate-500 tabular-nums">
                      목표 {formatCompactKRW(summary.totalTargetBudget)}
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-5">
                    <div className="text-xs font-medium text-slate-500">
                      기간 종료 시점 누적 여유자금
                    </div>
                    <div
                      className={`mt-2 text-2xl font-bold font-mono tabular-nums ${
                        summary.finalBalance < 0 ? 'text-red-600' : 'text-slate-900'
                      }`}
                    >
                      {formatCompactKRW(summary.finalBalance)}
                    </div>
                    <div className="mt-1 text-xs text-slate-500 tabular-nums">
                      기간 내 최저 잔액 {formatCompactKRW(summary.minBalance)}
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-5">
                    <div className="text-xs font-medium text-slate-500">준비 체크리스트</div>
                    <div className="mt-2 text-2xl font-bold text-slate-900 font-mono tabular-nums">
                      {summary.completedCount} / {items.length}건
                    </div>
                    <div className="mt-1 text-xs text-slate-500 tabular-nums">
                      완료율 {summary.completionPct}%
                    </div>
                  </div>
                </section>
              )}

              {activeTab === 'sheet' && (
                <>
                  <MonthlyLineChart
                    points={cashflowPoints}
                    totalBudget={summary.totalTargetBudget}
                    compact
                    onAddItem={() => {
                      setEditingItem(null);
                      setIsModalOpen(true);
                    }}
                    onEditItem={(item) => {
                      setEditingItem(item);
                      setIsModalOpen(true);
                    }}
                  />

                  <SpreadsheetLedger
                    items={items}
                    settings={settings}
                    cashflowPoints={cashflowPoints}
                    onUpdateItem={handleUpdateItem}
                    onEditItemModal={(item) => {
                      setEditingItem(item);
                      setIsModalOpen(true);
                    }}
                    onDeleteItem={handleDeleteItem}
                    onAddItemModal={() => {
                      setEditingItem(null);
                      setIsModalOpen(true);
                    }}
                    onUpdateSettings={handleUpdateSettings}
                    onSetZeroSheet={handleSetZeroSheet}
                    onRestoreSample={handleRestoreSample}
                  />
                </>
              )}

              {activeTab === 'analytics' && (
                <>
                  <MonthlyLineChart
                    points={cashflowPoints}
                    totalBudget={summary.totalTargetBudget}
                    onAddItem={() => {
                      setEditingItem(null);
                      setIsModalOpen(true);
                    }}
                    onEditItem={(item) => {
                      setEditingItem(item);
                      setIsModalOpen(true);
                    }}
                  />

                  <CategoryAnalytics
                    stats={categoryStats}
                    items={items}
                    settings={settings}
                    cashflowPoints={cashflowPoints}
                    totalWeddingCost={summary.totalWeddingCost}
                    onSelectCategory={(cat) => {
                      setSelectedCategory(cat);
                      setActiveTab('checklist');
                    }}
                    onEditItem={(item) => {
                      setEditingItem(item);
                      setIsModalOpen(true);
                    }}
                  />
                </>
              )}

              {activeTab === 'checklist' && (
                <ChecklistTable
                  items={items}
                  selectedCategory={selectedCategory}
                  onSelectCategory={setSelectedCategory}
                  onToggleComplete={handleToggleComplete}
                  onEditItem={(item) => {
                    setEditingItem(item);
                    setIsModalOpen(true);
                  }}
                  onDeleteItem={handleDeleteItem}
                  onAddItem={() => {
                    setEditingItem(null);
                    setIsModalOpen(true);
                  }}
                />
              )}

              {activeTab === 'settings' && (
                <BudgetSettingsView
                  settings={settings}
                  items={items}
                  isSignedIn={Boolean(user)}
                  coManagerCount={coManagerCount}
                  onOpenCoManager={() => setIsCoManagerOpen(true)}
                  onSaveSettings={handleSaveFullSettings}
                  onImportData={handleImportData}
                  onResetSample={handleRestoreSample}
                  onSetZeroSheet={handleSetZeroSheet}
                />
              )}
            </>
          )}
        </main>
      </div>

      <ItemModal
        isOpen={isModalOpen}
        editingItem={editingItem}
        defaultCategory={selectedCategory === 'ALL' ? '웨딩홀' : selectedCategory}
        defaultStartMonth={settings.timelineStart}
        onClose={() => setIsModalOpen(false)}
        onSave={handleSaveModalItem}
      />

      <CoManagerModal
        isOpen={isCoManagerOpen}
        user={user}
        activePlanner={activePlanner}
        planners={planners}
        onClose={() => setIsCoManagerOpen(false)}
        onSignIn={handleSignIn}
        onSelectPlanner={(id) => setActivePlannerId(id)}
        onUpdateCoManagers={async (coEmails) => {
          if (!activePlanner) return;
          await updatePlannerCoManagers(activePlanner.id, activePlanner.ownerEmail, coEmails);
        }}
      />
    </div>
  );
}
