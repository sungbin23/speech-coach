/**
 * scriptsView.js — 대본 목록 화면
 * 저장된 대본을 카드 형태로 보여주고 연습·수정·삭제를 제공합니다.
 */

import { scripts, sessions } from '../store.js';
import { escapeHtml, formatSeconds } from '../utils/korean.js';

export function renderScripts(container) {
  document.body.classList.remove('rehearsal-mode');

  const allScripts  = scripts.getAll();
  const allSessions = sessions.getAll();

  container.innerHTML = `
    <div class="page page-scripts">
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">대본</h1>
          <p class="page-subtitle">연습할 발표 대본을 관리하세요</p>
        </div>
        <div class="page-header-actions">
          <a href="#/scripts/new" class="btn btn-primary">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24"
                 fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true">
              <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
            </svg>
            새 대본
          </a>
        </div>
      </div>

      ${allScripts.length === 0 ? renderEmpty() : renderList(allScripts, allSessions)}
    </div>
  `;

  // 삭제 버튼 이벤트 위임
  container.querySelector('.script-list')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-delete-script]');
    if (!btn) return;
    const id = btn.dataset.deleteScript;
    const script = scripts.getById(id);
    if (!script) return;
    if (confirm(`"${script.title}" 대본을 삭제할까요?\n연습 기록은 유지됩니다.`)) {
      scripts.delete(id);
      renderScripts(container);
    }
  });
}

function renderEmpty() {
  return `
    <div class="empty-state">
      <div class="empty-state-icon">
        <svg xmlns="http://www.w3.org/2000/svg" width="52" height="52" viewBox="0 0 24 24"
             fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
          <polyline points="14 2 14 8 20 8"/>
          <line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>
          <polyline points="10 9 9 9 8 9"/>
        </svg>
      </div>
      <h3 class="empty-state-title">아직 대본이 없어요</h3>
      <p class="empty-state-desc">
        첫 대본을 만들어서 발표 연습을 시작해볼까요?<br>
        <code>---</code>으로 슬라이드를 나눌 수 있어요.
      </p>
      <a href="#/scripts/new" class="btn btn-primary">첫 대본 만들기</a>
    </div>
  `;
}

function renderList(allScripts, allSessions) {
  return `
    <div class="script-list">
      ${allScripts.map(s => renderCard(s, allSessions)).join('')}
    </div>
  `;
}

function renderCard(script, allSessions) {
  // 슬라이드 수: '---' 구분자 개수 + 1
  const slideCount = (script.content.match(/^---$/gm) || []).length + 1;
  const timeStr = script.totalTargetSeconds
    ? formatSeconds(script.totalTargetSeconds)
    : '목표 없음';

  const lastSession = allSessions
    .filter(s => s.scriptId === script.id)
    .sort((a, b) => b.startedAt - a.startedAt)[0];

  const lastPracticed = lastSession
    ? `마지막 연습: ${new Date(lastSession.startedAt).toLocaleDateString('ko-KR')}`
    : '아직 연습하지 않았어요';

  const lastScore = lastSession?.analysis?.score?.total;
  const scoreHtml = lastScore != null
    ? `<span class="badge badge-accent">최근 ${lastScore}점</span>`
    : '';

  return `
    <div class="card script-card card-hoverable">
      <div class="card-body">
        <div class="script-card-header">
          <h3 class="script-card-title">${escapeHtml(script.title)}</h3>
          <div class="script-card-actions">
            <a href="#/rehearsal/${script.id}" class="btn btn-primary btn-sm">연습 시작</a>
            <a href="#/scripts/${script.id}/edit" class="btn btn-secondary btn-sm">수정</a>
            <button class="btn btn-ghost btn-sm" data-delete-script="${script.id}"
                    aria-label="${escapeHtml(script.title)} 삭제"
                    title="삭제">
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24"
                   fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
                <polyline points="3 6 5 6 21 6"/>
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
              </svg>
            </button>
          </div>
        </div>
        <div class="script-card-meta">
          <span class="badge badge-default">슬라이드 ${slideCount}개</span>
          <span class="badge badge-default">${timeStr}</span>
          ${scoreHtml}
          <span class="text-sm text-3">${lastPracticed}</span>
        </div>
      </div>
    </div>
  `;
}
