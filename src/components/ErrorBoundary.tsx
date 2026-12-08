import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || '알 수 없는 오류가 발생했습니다.',
    };
  }

  render() {
    if (this.state.hasError) {
      let friendly = '데이터를 불러오는 중 문제가 발생했습니다. 새로고침 후 다시 시도해 주세요.';
      if (this.state.message.includes('Missing or insufficient permissions')) {
        friendly =
          '이 플래너에 접근할 권한이 없거나 공동관리자 권한이 해제되었습니다. 로그인 계정을 확인해 주세요.';
      } else if (this.state.message.includes('Quota exceeded')) {
        friendly = '일일 데이터베이스 사용 한도를 초과했습니다. 내일 다시 이용해 주세요.';
      }

      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h1 className="text-lg font-semibold text-slate-900">연결 상태를 확인해 주세요</h1>
            <p className="text-sm text-slate-600 leading-relaxed">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#153D31] rounded-lg"
            >
              페이지 새로고침
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
