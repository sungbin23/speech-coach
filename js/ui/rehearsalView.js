/**
 * rehearsalView.js — 리허설 집중 모드 화면
 * 5단계에서 음성 인식·음량 분석과 연결해 완성됩니다.
 * 현재는 UI 껍데기만 렌더링합니다.
 */

import { scripts } from '../store.js';
import { navigate } from '../router.js';
import { escapeHtml } from '../utils/korean.js';

export function renderRehearsal(container, params) {
  const scriptId = params?.scriptId;
  const script   = scripts.getById(scriptId);

  // nav 숨김 (집중 모드)
  document.body.classList.add('rehearsal-mode');

  if (!script) {
    container.innerHTML = `
      <div class="page">
        <div class="empty-state">
          <div class="empty-state-icon">
            <svg xmlns="http://www.w3.org/2000/svg" width="52" height="52" viewBox="0 0 24 24"
                 fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round">
              <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/>
              <line x1="12" y1="16" x2="12.01" y2="16"/>
            </svg>
          </div>
          <h3 class="empty-state-title">대본을 찾을 수 없어요</h3>
          <p class="empty-state-desc">삭제되었거나 잘못된 주소일 수 있어요.</p>
          <a href="#/scripts" class="btn btn-primary">대본 목록으로</a>
        </div>
      </div>
    `;
    document.body.classList.remove('rehearsal-mode');
    return;
  }

  const slides = script.content.split(/^---$/gm).map(s => s.trim());

  container.innerHTML = `
    <div class="rehearsal-view" id="rehearsal-root">
      <!-- 상단 HUD -->
      <header class="rehearsal-hud">
        <div class="hud-slide-info" aria-live="polite">
          슬라이드 <span id="hud-current">1</span> / ${slides.length}
        </div>
        <div class="hud-timer" id="hud-timer" aria-label="경과 시간">00:00</div>
        <div class="hud-actions">
          <button class="btn btn-ghost btn-sm" id="btn-pause" title="일시정지 (P)">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24"
                 fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>
            </svg>
          </button>
          <button class="btn btn-ghost btn-sm" id="btn-exit" title="종료 (Esc)">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24"
                 fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
            종료
          </button>
        </div>
      </header>

      <!-- 메인: 대본 + 자막 -->
      <main class="rehearsal-main">
        <div class="script-panel" id="script-panel">
          <p class="script-panel-text" id="script-text">${escapeHtml(slides[0] || '')}</p>
        </div>
        <div class="caption-panel" aria-live="assertive" aria-atomic="false">
          <span class="caption-final" id="caption-final"></span>
          <span class="caption-interim" id="caption-interim"></span>
        </div>
      </main>

      <!-- 하단 컨트롤 -->
      <footer class="rehearsal-footer">
        <div class="shortcut-hints" aria-label="단축키">
          <span><kbd>Space</kbd> 다음 슬라이드</span>
          <span><kbd>←</kbd> 이전</span>
          <span><kbd>P</kbd> 일시정지</span>
          <span><kbd>Esc</kbd> 종료</span>
        </div>
        <div class="slide-progress-bar" aria-hidden="true">
          <div class="slide-progress-fill" id="slide-progress" style="width:0%"></div>
        </div>
        <div class="volume-meter" aria-hidden="true">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24"
               fill="none" stroke="currentColor" stroke-width="2">
            <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
            <path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/>
            <line x1="8" y1="23" x2="16" y2="23"/>
          </svg>
          <div class="volume-bars" id="volume-bars">
            ${Array.from({length: 7}, (_, i) =>
              `<div class="volume-bar" style="height:${4 + i * 2}px"></div>`
            ).join('')}
          </div>
        </div>
      </footer>
    </div>

    <div id="feedback-chip-slot" aria-live="polite"></div>
  `;

  // 종료 버튼
  document.getElementById('btn-exit')?.addEventListener('click', exitRehearsal);

  // 단축키
  function onKeyDown(e) {
    if (e.code === 'Escape') exitRehearsal();
    // 나머지 단축키는 5단계에서 완성
  }
  document.addEventListener('keydown', onKeyDown);

  function exitRehearsal() {
    document.removeEventListener('keydown', onKeyDown);
    document.body.classList.remove('rehearsal-mode');
    navigate('/scripts');
  }

  // TODO(5단계): 카운트다운 → 소음 측정 → 녹음 시작 로직 연결
}
