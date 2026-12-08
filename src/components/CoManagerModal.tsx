import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { CloudPlannerDoc } from '../services/plannerService';
import { Check, Copy, Trash2, UserPlus, Users, X } from 'lucide-react';

interface CoManagerModalProps {
  isOpen: boolean;
  user: User | null;
  activePlanner: CloudPlannerDoc | null;
  planners: CloudPlannerDoc[];
  onClose: () => void;
  onSignIn: () => void;
  onSelectPlanner: (plannerId: string) => void;
  onUpdateCoManagers: (coManagerEmails: string[]) => Promise<void>;
}

export const CoManagerModal: React.FC<CoManagerModalProps> = ({
  isOpen,
  user,
  activePlanner,
  planners,
  onClose,
  onSignIn,
  onSelectPlanner,
  onUpdateCoManagers,
}) => {
  const [emailInput, setEmailInput] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setEmailInput('');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isOwner = Boolean(user && activePlanner && activePlanner.ownerUid === user.uid);
  const coManagers = activePlanner
    ? activePlanner.memberEmails.filter((e) => e !== activePlanner.ownerEmail)
    : [];

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePlanner || !isOwner) return;

    const clean = emailInput.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      setError('올바른 Google 이메일 주소를 입력해 주세요.');
      return;
    }
    if (clean === activePlanner.ownerEmail) {
      setError('소유자 본인의 이메일은 이미 등록되어 있습니다.');
      return;
    }
    if (coManagers.includes(clean)) {
      setError('이미 공동관리자로 등록된 이메일입니다.');
      return;
    }
    if (activePlanner.memberEmails.length >= 10) {
      setError('공동관리자는 최대 9명(본인 포함 10명)까지 지정할 수 있습니다.');
      return;
    }

    setError('');
    setSaving(true);
    try {
      await onUpdateCoManagers([...coManagers, clean]);
      setEmailInput('');
    } catch {
      setError('공동관리자 저장 중 오류가 발생했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async (targetEmail: string) => {
    if (!activePlanner || !isOwner) return;
    setSaving(true);
    setError('');
    try {
      await onUpdateCoManagers(coManagers.filter((e) => e !== targetEmail));
    } catch {
      setError('공동관리자 해제 중 오류가 발생했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyShareMessage = () => {
    const appUrl = window.location.origin;
    const text = `[웨딩 노트] 결혼 예산·일정 시트에 공동관리자로 초대합니다.\n아래 주소로 접속해 지정된 Google 계정으로 로그인하면 실시간으로 함께 관리할 수 있습니다.\n${appUrl}`;
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="comanager-modal-title"
    >
      <div
        className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#1B4D3E]" />
            <h3 id="comanager-modal-title" className="text-base font-semibold text-slate-900">
              공동관리자 및 공유 시트 관리
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {!user ? (
            <div className="py-6 text-center space-y-3">
              <p className="text-sm font-medium text-slate-800">
                Google 로그인 후 공동관리자를 지정할 수 있습니다
              </p>
              <p className="text-xs text-slate-500">
                로그인하면 언제 어디서나 모바일·PC에서 동기화된 데이터를 보고 배우자나 가족을 공동관리자로 초대할 수 있습니다.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSignIn();
                }}
                className="px-4 py-2 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#153D31] rounded-lg"
              >
                Google 계정으로 로그인
              </button>
            </div>
          ) : !activePlanner ? (
            <p className="text-sm text-slate-500 py-4 text-center">
              클라우드 플래너를 불러오는 중입니다...
            </p>
          ) : (
            <>
              {/* Switch between owned / shared planners */}
              {planners.length > 1 && (
                <div>
                  <label
                    htmlFor="planner-switch"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    참여 중인 웨딩 시트 선택 ({planners.length}개)
                  </label>
                  <select
                    id="planner-switch"
                    value={activePlanner.id}
                    onChange={(e) => onSelectPlanner(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
                  >
                    {planners.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.coupleTitle} ({p.ownerUid === user.uid ? '내 시트' : `공유: ${p.ownerEmail}`})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Add Co-Manager Form (Owner only) */}
              {isOwner ? (
                <form onSubmit={handleAdd} className="space-y-2.5">
                  <label htmlFor="comanager-email" className="block text-xs font-medium text-slate-700">
                    공동관리자 Google 이메일 지정
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="comanager-email"
                      type="email"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="partner@gmail.com"
                      className="flex-1 px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/20 focus:border-[#1B4D3E]"
                    />
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#153D31] disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      추가
                    </button>
                  </div>
                  {error && <p className="text-xs text-red-600">{error}</p>}
                  <p className="text-xs text-slate-500">
                    지정된 Google 이메일로 로그인하면 이 시트의 지출·체크리스트를 실시간으로 함께 확인하고 수정할 수 있습니다.
                  </p>
                </form>
              ) : (
                <div className="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
                  현재 <strong className="text-slate-900">{activePlanner.ownerEmail}</strong>님이 공유한 시트에 공동관리자로 참여 중입니다. 공동관리자 추가·해제는 소유자만 할 수 있습니다.
                </div>
              )}

              {/* Current Members List */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-slate-800">
                    접근 가능한 멤버 ({activePlanner.memberEmails.length}명)
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyShareMessage}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#1B4D3E] hover:underline"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? '초대 안내 복사됨' : '초대 링크·안내 복사'}
                  </button>
                </div>

                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg px-3.5">
                  <div className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-medium text-slate-900 truncate block">
                        {activePlanner.ownerEmail}
                      </span>
                    </div>
                    <span className="text-slate-500 shrink-0">소유자</span>
                  </div>

                  {coManagers.length === 0 ? (
                    <div className="py-3 text-xs text-slate-400">
                      아직 지정된 공동관리자가 없습니다.
                    </div>
                  ) : (
                    coManagers.map((email) => (
                      <div
                        key={email}
                        className="py-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="text-slate-800 truncate">{email}</span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-emerald-700 font-medium">공동관리자</span>
                          {isOwner && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleRemove(email)}
                              aria-label={`${email} 공동관리자 해제`}
                              className="p-1 text-slate-400 hover:text-red-600 rounded"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
