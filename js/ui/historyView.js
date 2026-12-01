/**
 * historyView.js — 연습 기록 화면
 * 회차별 세션 목록과 추이 그래프를 표시합니다. (8단계에서 완성 예정)
 */

import { sessions, scripts } from '../store.js';
import { escapeHtml, formatDuration } from '../utils/korean.js';

export function renderHistory(container) {
  document.body.classList.remove('rehearsal-mode');

  const allSessions = sessions.getAll()
    .sort((a, b) => b.startedAt - a.startedAt);

  container.innerHTML = `
    <div class="page page-history">
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">연습 기록</h1>
          <p class="page-subtitle">회차별 연습 결과를 확인하세요</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-secondary btn-sm" id="btn-export" title="JSON으로 내보내기">내보내기</button>
          <label class="btn btn-secondary btn-sm" for="btn-import" style="cursor:pointer">가져오기</label>
          <input type="file" id="btn-import" accept=".json" class="visually-hidden" />
        </div>
      </div>

      ${allSessions.length === 0 ? renderEmpty() : renderSessionList(allSessions)}
    </div>
  `;

  // 내보내기
  document.getElementById('btn-export')?.addEventListener('click', () => {
    const json = sessions.exportAll();
    const blob = new Blob([json], { type: 'application/json' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = `말하기_연습기록_${new Date().toISOString().slice(0,10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  // 가져오기
  document.getElementById('btn-import')?.addEventListener('change', e => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      const ok = sessions.importAll(ev.target.result);
      if (ok) renderHistory(container);
      else alert('가져오기에 실패했어요. 올바른 형식의 파일인지 확인해 주세요.');
    };
    reader.readAsText(file);
  });
}

function renderEmpty() {
  return `
    <div class="empty-state">
      <div class="empty-state-icon">
        <svg xmlns="http://www.w3.org/2000/svg" width="52" height="52" viewBox="0 0 24 24"
             fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round">
          <line x1="18" y1="20" x2="18" y2="10"/>
          <line x1="12" y1="20" x2="12" y2="4"/>
          <line x1="6"  y1="20" x2="6"  y2="14"/>
        </svg>
      </div>
      <h3 class="empty-state-title">아직 연습 기록이 없어요</h3>
      <p class="empty-state-desc">대본을 선택하고 첫 번째 연습을 시작해 보세요!</p>
      <a href="#/scripts" class="btn btn-primary">대본 목록으로</a>
    </div>
  `;
}

function renderSessionList(allSessions) {
  return `
    <div class="session-list">
      ${allSessions.map(s => renderSessionCard(s)).join('')}
    </div>
  `;
}

function renderSessionCard(session) {
  const score    = session.analysis?.score?.total;
  const scoreStr = score != null ? String(score) : '—';
  const dur      = session.totalDuration ? formatDuration(session.totalDuration * 1000) : '—';
  const date     = new Date(session.startedAt).toLocaleDateString('ko-KR');
  const title    = session.scriptSnapshot?.title ?? session.scriptTitle ?? '알 수 없음';

  return `
    <a href="#/report/${session.id}" class="card session-card card-hoverable" style="text-decoration:none">
      <div class="session-score">${escapeHtml(scoreStr)}</div>
      <div class="session-info">
        <div class="session-title">${escapeHtml(title)}</div>
        <div class="session-meta">
          <span>${date}</span>
          <span>소요 ${dur}</span>
          ${session.analysis?.fillerCount != null
            ? `<span>군말 ${session.analysis.fillerCount}회</span>`
            : ''}
        </div>
      </div>
    </a>
  `;
}
