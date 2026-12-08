import React, { useEffect, useRef, useState } from 'react';
import {
  CashflowSettings,
  WeddingCategory,
  WeddingExpenseItem,
} from '../types/wedding';
import { CATEGORY_COLORS, WEDDING_CATEGORIES } from '../data/initialData';
import { formatCompactKRW, formatWon } from '../utils/calculations';
import { Check, Download, RotateCcw, Trash2, Upload, Users } from 'lucide-react';

interface BudgetSettingsViewProps {
  settings: CashflowSettings;
  items: WeddingExpenseItem[];
  isSignedIn: boolean;
  coManagerCount: number;
  onOpenCoManager: () => void;
  onSaveSettings: (next: CashflowSettings) => Promise<void> | void;
  onImportData: (settings: CashflowSettings, items: WeddingExpenseItem[]) => Promise<void> | void;
  onResetSample: () => Promise<void> | void;
  onSetZeroSheet: () => Promise<void> | void;
}

export const BudgetSettingsView: React.FC<BudgetSettingsViewProps> = ({
  settings,
  items,
  isSignedIn,
  coManagerCount,
  onOpenCoManager,
  onSaveSettings,
  onImportData,
  onResetSample,
  onSetZeroSheet,
}) => {
  const [coupleTitle, setCoupleTitle] = useState(settings.coupleTitle);
  const [weddingDate, setWeddingDate] = useState(settings.weddingDate);
  const [timelineStart, setTimelineStart] = useState(settings.timelineStart);
  const [timelineEnd, setTimelineEnd] = useState(settings.timelineEnd);
  const [categoryBudgets, setCategoryBudgets] = useState<Record<WeddingCategory, string>>(() => {
    const rec = {} as Record<WeddingCategory, string>;
    WEDDING_CATEGORIES.forEach((c) => {
      rec[c] = String(settings.categoryBudgets[c] || 0);
    });
    return rec;
  });
  const [savedNotice, setSavedNotice] = useState(false);
  const [dataNotice, setDataNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmAction, setConfirmAction] = useState<'reset' | 'zero' | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setCoupleTitle(settings.coupleTitle);
    setWeddingDate(settings.weddingDate);
    setTimelineStart(settings.timelineStart);
    setTimelineEnd(settings.timelineEnd);
    const rec = {} as Record<WeddingCategory, string>;
    WEDDING_CATEGORIES.forEach((c) => {
      rec[c] = String(settings.categoryBudgets[c] || 0);
    });
    setCategoryBudgets(rec);
  }, [settings]);

  const categorySum = WEDDING_CATEGORIES.reduce(
    (sum, cat) => sum + Math.max(0, Math.round(Number(categoryBudgets[cat]) || 0)),
    0
  );

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const nextBudgets = {} as Record<WeddingCategory, number>;
    WEDDING_CATEGORIES.forEach((c) => {
      nextBudgets[c] = Math.max(0, Math.round(Number(categoryBudgets[c]) || 0));
    });

    onSaveSettings({
      ...settings,
      coupleTitle: coupleTitle.trim() || '우리의 결혼 준비',
      weddingDate,
      timelineStart: timelineStart <= timelineEnd ? timelineStart : settings.timelineStart,
      timelineEnd: timelineEnd >= timelineStart ? timelineEnd : settings.timelineEnd,
      categoryBudgets: nextBudgets,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleExportJSON = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      settings,
      items,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wedding-cashflow-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setDataNotice({ type: 'ok', text: '백업 JSON 파일을 다운로드했습니다.' });
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || !parsed.settings || !Array.isArray(parsed.items)) {
          throw new Error('invalid');
        }
        onImportData(parsed.settings, parsed.items);
        setDataNotice({ type: 'ok', text: `${parsed.items.length}개 항목을 불러왔습니다.` });
      } catch {
        setDataNotice({ type: 'err', text: '올바른 백업 JSON 파일이 아닙니다.' });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <form
        noValidate
        onSubmit={handleSave}
        className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-6"
      >
        <div className="pb-4 border-b border-slate-100 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">기본 정보 및 카테고리 목표 예산</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              결혼 예정일과 월별 시트 기간, 항목별 목표 예산을 설정합니다.
            </p>
          </div>
          {savedNotice && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 whitespace-nowrap shrink-0">
              <Check className="w-3.5 h-3.5" />
              저장 완료
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="s-title" className="block text-xs font-medium text-slate-700 mb-1.5">
              플래너 제목
            </label>
            <input
              id="s-title"
              type="text"
              value={coupleTitle}
              onChange={(e) => setCoupleTitle(e.target.value)}
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/20 focus:border-[#1B4D3E]"
            />
          </div>

          <div>
            <label htmlFor="s-wdate" className="block text-xs font-medium text-slate-700 mb-1.5">
              결혼 예정일 (D-Day)
            </label>
            <input
              id="s-wdate"
              type="date"
              value={weddingDate}
              onChange={(e) => setWeddingDate(e.target.value)}
              className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/20 focus:border-[#1B4D3E]"
            />
          </div>

          <div>
            <label htmlFor="s-tstart" className="block text-xs font-medium text-slate-700 mb-1.5">
              시트 시작 월
            </label>
            <input
              id="s-tstart"
              type="month"
              value={timelineStart}
              onChange={(e) => setTimelineStart(e.target.value)}
              className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/20 focus:border-[#1B4D3E]"
            />
          </div>

          <div>
            <label htmlFor="s-tend" className="block text-xs font-medium text-slate-700 mb-1.5">
              시트 종료 월
            </label>
            <input
              id="s-tend"
              type="month"
              value={timelineEnd}
              onChange={(e) => setTimelineEnd(e.target.value)}
              className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/20 focus:border-[#1B4D3E]"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-800">카테고리별 목표 예산</span>
            <span className="text-xs text-slate-500 tabular-nums">
              총 목표 합계 <strong className="text-slate-900">{formatWon(categorySum)}</strong>
            </span>
          </div>

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg px-4">
            {WEDDING_CATEGORIES.map((cat) => {
              const val = Math.max(0, Number(categoryBudgets[cat]) || 0);
              const share = categorySum > 0 ? (val / categorySum) * 100 : 0;
              return (
                <div
                  key={cat}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: CATEGORY_COLORS[cat] }}
                      aria-hidden="true"
                    />
                    <label htmlFor={`sb-${cat}`} className="text-sm font-medium text-slate-800">
                      {cat}
                    </label>
                    <span className="text-xs font-mono text-slate-400 tabular-nums">
                      {share.toFixed(0)}%
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="text-xs font-mono text-slate-400 tabular-nums w-24 text-right">
                      {formatCompactKRW(val)}
                    </span>
                    <input
                      id={`sb-${cat}`}
                      type="number"
                      min={0}
                      step={1}
                      value={categoryBudgets[cat]}
                      onChange={(e) =>
                        setCategoryBudgets((prev) => ({ ...prev, [cat]: e.target.value }))
                      }
                      className="w-40 px-3 py-1.5 text-sm font-mono text-right tabular-nums bg-amber-50/40 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/20 focus:border-[#1B4D3E]"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-end pt-3 border-t border-slate-100">
          <button
            type="submit"
            className="px-5 py-2 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#153D31] rounded-lg"
          >
            설정 저장
          </button>
        </div>
      </form>

      {/* Data Management & Co-Managers (5 cols) */}
      <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="pb-4 border-b border-slate-100">
          <h2 className="text-lg font-semibold text-slate-900">공동관리자 · 데이터 백업</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isSignedIn
              ? 'Google 클라우드에 실시간 동기화 중이며 공동관리자와 함께 관리할 수 있습니다.'
              : 'Google 로그인 후 공동관리자를 지정하거나 JSON 백업으로 보관할 수 있습니다.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenCoManager}
          className="w-full flex items-center justify-between px-4 py-3 text-left text-sm font-medium text-[#1B4D3E] bg-[#1B4D3E]/8 hover:bg-[#1B4D3E]/12 border border-[#1B4D3E]/20 rounded-lg transition-colors"
        >
          <span>
            {isSignedIn
              ? `공동관리자 지정 및 공유 관리 (현재 ${coManagerCount}명)`
              : 'Google 로그인 및 공동관리자 설정'}
          </span>
          <Users className="w-4 h-4 shrink-0" />
        </button>

        {dataNotice && (
          <div
            className={`px-3.5 py-2.5 text-xs rounded-lg border ${
              dataNotice.type === 'ok'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-red-50 text-red-700 border-red-200'
            }`}
          >
            {dataNotice.text}
          </div>
        )}

        <div className="space-y-3">
          <button
            type="button"
            onClick={handleExportJSON}
            className="w-full flex items-center justify-between px-4 py-3 text-left text-sm font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg"
          >
            <span>전체 백업 내보내기 (JSON)</span>
            <Download className="w-4 h-4 text-slate-500" />
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleFileImport}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full flex items-center justify-between px-4 py-3 text-left text-sm font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg"
          >
            <span>백업 불러오기 (JSON)</span>
            <Upload className="w-4 h-4 text-slate-500" />
          </button>
        </div>

        <div className="pt-4 border-t border-slate-100 space-y-3">
          <div className="text-xs font-medium text-slate-500">시트 초기화 옵션</div>

          {confirmAction === 'reset' ? (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
              <p className="text-xs text-slate-700">예시 결혼 준비 데이터로 복원할까요?</p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={async () => {
                    setActionBusy(true);
                    try {
                      await onResetSample();
                      setConfirmAction(null);
                      setDataNotice({ type: 'ok', text: '예시 데이터로 복원되었습니다.' });
                    } catch {
                      setDataNotice({ type: 'err', text: '예시 데이터 복원 중 오류가 발생했습니다.' });
                    } finally {
                      setActionBusy(false);
                    }
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-[#1B4D3E] disabled:opacity-50 rounded-md"
                >
                  {actionBusy ? '처리 중...' : '확인'}
                </button>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => setConfirmAction(null)}
                  className="px-3 py-1.5 text-xs text-slate-600"
                >
                  취소
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmAction('reset')}
              className="w-full flex items-center justify-between px-4 py-2.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 border border-slate-200 rounded-lg"
            >
              <span>예시 데이터로 채우기</span>
              <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
            </button>
          )}

          {confirmAction === 'zero' ? (
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-lg space-y-2.5">
              <p className="text-xs text-rose-800">
                항목 목록과 고정 생활비·수입·축의금은 그대로 두고 결혼 지출 항목 금액만 0원으로 초기화할까요?
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={async () => {
                    setActionBusy(true);
                    try {
                      await onSetZeroSheet();
                      setConfirmAction(null);
                      setDataNotice({
                        type: 'ok',
                        text: '결혼 지출 항목의 금액만 0원으로 초기화되었습니다.',
                      });
                    } catch {
                      setDataNotice({ type: 'err', text: '0원 초기화 중 오류가 발생했습니다.' });
                    } finally {
                      setActionBusy(false);
                    }
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 disabled:opacity-50 rounded-md"
                >
                  {actionBusy ? '처리 중...' : '0원 초기화 확인'}
                </button>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => setConfirmAction(null)}
                  className="px-3 py-1.5 text-xs text-slate-600"
                >
                  취소
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmAction('zero')}
              className="w-full flex items-center justify-between px-4 py-2.5 text-left text-xs font-medium text-red-700 hover:bg-red-50 border border-red-200/80 rounded-lg"
            >
              <span>결혼 지출 항목만 0원으로 초기화 (목록·생활비·수입 유지)</span>
              <Trash2 className="w-3.5 h-3.5 text-red-500" />
            </button>
          )}
        </div>
      </section>
    </div>
  );
};
