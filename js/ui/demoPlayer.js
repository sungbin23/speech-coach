/**
 * demoPlayer.js — 데모 세션 재생 화면
 * sample-session.json의 타임스탬프대로 자막을 재생합니다.
 * 완료 또는 건너뛰기 시 analyzeSession()을 실행하고 리포트로 이동합니다.
 */

import { sessions }              from '../store.js';
import { analyzeSession }        from '../analysis/index.js';
import { navigate }              from '../router.js';
import { escapeHtml, formatDuration } from '../utils/korean.js';

export const DEMO_SESSION_ID = 'demo_latest';

export async function renderDemoPlayer(container) {
  document.body.classList.add('rehearsal-mode');

  container.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:center;
      height:calc(100dvh - var(--nav-height));gap:12px;flex-direction:column">
      <div class="spinner"></div>
      <p class="text-sm text-3">데모 불러오는 중…</p>
    </div>`;

  let raw, script;
  try {
    [raw, script] = await Promise.all([
      fetch('./data/demo/sample-session.json').then(r => r.json()),
      fetch('./data/demo/sample-script.json').then(r => r.json()),
    ]);
  } catch {
    document.body.classList.remove('rehearsal-mode');
    container.innerHTML = `
      <div class="page"><div class="empty-state">
        <div class="empty-state-icon">
          <svg xmlns="http://www.w3.org/2000/svg" width="52" height="52" viewBox="0 0 24 24"
               fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round">
            <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/>
            <line x1="12" y1="16" x2="12.01" y2="16"/></svg></div>
        <h3 class="empty-state-title">데모를 불러오지 못했어요</h3>
        <p class="empty-state-desc">네트워크 상태를 확인하고 다시 시도해 주세요.</p>
        <a href="#/scripts" class="btn btn-primary">돌아가기</a>
      </div></div>`;
    return;
  }

  const finalSegs  = raw.segments.filter(s => s.isFinal);
  const slideTexts = script.content.split(/^[ \t]*---[ \t]*$/m).map(s => s.trim());
  const { slideTimings, durationMs } = raw;

  container.innerHTML = `
    <div class="rehearsal-view" id="demo-root">
      <header class="rehearsal-hud">
        <div class="hud-slide-info" aria-live="polite">
          <span class="badge badge-info">데모 재생 중</span>&thinsp;슬라이드&thinsp;<span id="d-slide-n">1</span>&thinsp;/&thinsp;${slideTexts.length}
        </div>
        <div class="hud-timer" id="d-timer">00:00</div>
        <div class="hud-actions">
          <div class="speed-btn-group" role="group" aria-label="재생 속도">
            ${[1,2,4].map(s => `
              <button class="speed-btn${s===1?' is-active':''}" data-speed="${s}"
                      aria-pressed="${s===1}">${s}×</button>`).join('')}
          </div>
          <button class="btn btn-ghost btn-sm" id="d-skip">
            건너뛰기
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24"
                 fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true">
              <line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>
            </svg>
          </button>
        </div>
      </header>

      <main class="rehearsal-main">
        <div class="script-panel">
          <p class="script-panel-text" id="d-script">${escapeHtml(slideTexts[0] ?? '')}</p>
        </div>
        <div class="caption-panel" aria-live="assertive" aria-atomic="false">
          <span class="caption-final" id="d-caption"></span>
        </div>
      </main>

      <footer class="rehearsal-footer">
        <div class="demo-progress-track">
          <div class="demo-progress-fill" id="d-prog"
               role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"
               style="width:0%"></div>
        </div>
        <div class="shortcut-hints">
          <span class="text-xs text-3">데모 모드 — 실제 발표 연습 시 마이크를 사용해요</span>
        </div>
      </footer>
    </div>`;

  let speed = 1, curMs = 0, lastWall = Date.now(), curSlide = -1, done = false;
  const shownSegs = new Set();

  document.querySelectorAll('.speed-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.speed-btn').forEach(b => {
        b.classList.remove('is-active'); b.setAttribute('aria-pressed', 'false');
      });
      btn.classList.add('is-active'); btn.setAttribute('aria-pressed', 'true');
      speed = Number(btn.dataset.speed);
    });
  });

  document.getElementById('d-skip')?.addEventListener('click', () => {
    done = true; finishDemo(raw, script);
  });

  function tick() {
    if (done) return;
    const now = Date.now();
    curMs += (now - lastWall) * speed;
    lastWall = now;

    if (curMs >= durationMs) { done = true; finishDemo(raw, script); return; }

    const t = document.getElementById('d-timer');
    if (t) t.textContent = formatDuration(curMs);
    const p = document.getElementById('d-prog');
    if (p) {
      const pct = Math.min(100, curMs / durationMs * 100);
      p.style.width = pct + '%';
      p.setAttribute('aria-valuenow', Math.round(pct));
    }

    for (let i = slideTimings.length - 1; i >= 0; i--) {
      if (curMs >= slideTimings[i].startMs) {
        if (curSlide !== i) {
          curSlide = i;
          const se = document.getElementById('d-script');
          if (se) se.textContent = slideTexts[i] ?? '';
          const ne = document.getElementById('d-slide-n');
          if (ne) ne.textContent = i + 1;
        }
        break;
      }
    }

    for (const seg of finalSegs) {
      if (!shownSegs.has(seg.resultIndex) && curMs >= seg.startMs) {
        shownSegs.add(seg.resultIndex);
        const ce = document.getElementById('d-caption');
        if (ce) ce.textContent = seg.text;
      }
    }

    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  window._pageCleanup = () => { done = true; document.body.classList.remove('rehearsal-mode'); };
}

function finishDemo(raw, script) {
  document.body.classList.remove('rehearsal-mode');

  const scriptSnapshot = {
    title:              script.title,
    content:            script.content,
    slides:             script.slides,
    totalTargetSeconds: script.totalTargetSeconds,
  };

  const analysis = analyzeSession(raw, {
    content: script.content,
    slides:  script.slides,
  });

  const finalSegs  = raw.segments.filter(s => s.isFinal);
  const transcript = finalSegs.map(seg => ({
    slideIndex: seg.slideIndex,
    startMs:    seg.startMs,
    endMs:      seg.endMs ?? seg.startMs + 2000,
    text:       seg.text,
  }));

  sessions.save({
    id:             DEMO_SESSION_ID,
    scriptId:       'demo_script_001',
    isDemo:         true,
    scriptSnapshot,
    startedAt:      raw.startedAt  ?? Date.now() - raw.durationMs,
    endedAt:        raw.endedAt    ?? Date.now(),
    durationMs:     raw.durationMs,
    analysis,
    transcript,
  });

  navigate(`/report/${DEMO_SESSION_ID}`);
}
