/**
 * app.js — 앱 초기화
 * 테마 토글, 라우트 등록, 라우터 시작을 담당합니다.
 */

import { startRouter, registerRoute, navigate } from './router.js';
import { settings, sessions }   from './store.js';
import { renderOnboarding }     from './ui/onboarding.js';
import { renderScripts }        from './ui/scriptsView.js';
import { renderScriptEditor }   from './ui/scriptEditor.js';
import { renderRehearsal }      from './ui/rehearsalView.js';
import { renderReport }         from './ui/reportView.js';
import { renderHistory }        from './ui/historyView.js';
import { renderSettings }       from './ui/settingsView.js';
import { renderDemoPlayer }     from './ui/demoPlayer.js';
import { countSyllables }       from './utils/korean.js';

// scriptEditor에서 음절 계산 접근용 (ES Module 방식으로 대체하면 제거 가능)
window._korean = { countSyllables };

// ─── 테마 ──────────────────────────────────────────────────────────────────────

function initTheme() {
  const { theme } = settings.get();
  applyTheme(theme);
}

/** data-theme 속성 적용 + 아이콘 갱신 */
function applyTheme(theme) {
  document.documentElement.dataset.theme = (theme === 'system') ? '' : theme;
  updateThemeIcon(theme);
}

/** 현재 실제 테마가 다크인지 반환 */
function isDarkActive() {
  const t = settings.get().theme;
  if (t === 'dark')  return true;
  if (t === 'light') return false;
  return !window.matchMedia('(prefers-color-scheme: light)').matches;
}

const THEME_LABELS = {
  dark:   ['다크 모드',    '라이트로'],
  light:  ['라이트 모드',  '시스템 설정으로'],
  system: ['시스템 설정',  '다크로'],
};

function updateThemeIcon(theme) {
  const moon    = document.querySelector('#theme-toggle .icon-moon');
  const sun     = document.querySelector('#theme-toggle .icon-sun');
  const monitor = document.querySelector('#theme-toggle .icon-monitor');
  const btn     = document.getElementById('theme-toggle');
  if (!moon || !sun || !monitor) return;

  moon.style.display    = theme === 'dark'   ? 'block' : 'none';
  sun.style.display     = theme === 'light'  ? 'block' : 'none';
  monitor.style.display = theme === 'system' ? 'block' : 'none';

  if (btn) {
    const [current, next] = THEME_LABELS[theme] ?? THEME_LABELS.system;
    const label = `현재: ${current} (클릭하면 ${next})`;
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
  }
}

// 설정 화면에서도 호출 가능하도록 전역 노출
window._updateThemeToggleIcon = updateThemeIcon;

function setupThemeToggle() {
  document.getElementById('theme-toggle')?.addEventListener('click', () => {
    const current = settings.get().theme;
    // 토글 순서: dark → light → system → dark
    const next = current === 'dark' ? 'light' : current === 'light' ? 'system' : 'dark';
    settings.set({ theme: next });
    applyTheme(next);
  });

  // OS 테마 변경 감지 (system 모드일 때)
  window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
    if (settings.get().theme === 'system') updateThemeIcon('system');
  });
}

// ─── 라우트 등록 ───────────────────────────────────────────────────────────────

function registerRoutes() {
  // 홈: 온보딩 여부에 따라 분기
  registerRoute('/', (el) => {
    if (settings.get().hasSeenOnboarding) {
      navigate('/scripts');
    } else {
      renderOnboarding(el);
    }
  });

  registerRoute('/scripts',              renderScripts);
  registerRoute('/scripts/new',          (el, p) => renderScriptEditor(el, { ...p, id: null }));
  registerRoute('/scripts/:id/edit',     renderScriptEditor);
  registerRoute('/rehearsal/:scriptId',  renderRehearsal);
  registerRoute('/report/:id',           renderReport);
  registerRoute('/demo',                 renderDemoPlayer);
  registerRoute('/history',              renderHistory);
  registerRoute('/settings',             renderSettings);
}

// ─── 브라우저 체크 ─────────────────────────────────────────────────────────────

function checkBrowser() {
  const isChrome = /Chrome/.test(navigator.userAgent) && /Google Inc/.test(navigator.vendor);
  if (!isChrome) {
    // 비 크롬 브라우저 배너 표시 (데모 모드 안내는 9단계에서 완성)
    const banner = document.createElement('div');
    banner.id    = 'browser-banner';
    banner.setAttribute('role', 'alert');
    banner.innerHTML = `
      <div style="
        position:fixed; top:var(--nav-height); left:0; right:0; z-index:900;
        background:var(--c-warning-muted); border-bottom:1px solid var(--c-warning);
        padding:var(--sp-3) var(--sp-6); font-size:var(--text-sm); color:var(--c-text-1);
        display:flex; align-items:center; justify-content:space-between; gap:var(--sp-4);
      ">
        <span>⚠️ 음성 인식은 Chrome에서만 지원됩니다. 현재 브라우저에서는 데모 모드로 체험할 수 있어요.</span>
        <button onclick="this.parentElement.parentElement.remove()" style="font-size:18px;line-height:1;background:none;border:none;cursor:pointer;color:inherit">×</button>
      </div>
    `;
    document.body.appendChild(banner);
  }
}

// ─── 데모 기록 사전 주입 ───────────────────────────────────────────────────────
// 추이 그래프를 첫 방문부터 볼 수 있도록 2회차 사전 세션을 localStorage에 저장.
// 실제 기록과 섞이지 않게 isDemo:true로 표시.

async function initDemoSessions() {
  try {
    const list = await fetch('./data/demo/demo-sessions.json').then(r => r.json());
    for (const s of list) {
      if (!sessions.getById(s.id)) sessions.save(s);
    }
  } catch {}
}

// ─── 초기화 ────────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  setupThemeToggle();
  checkBrowser();
  registerRoutes();
  initDemoSessions(); // async, 비차단
  startRouter();
});
