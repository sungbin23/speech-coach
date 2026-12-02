/**
 * settingsView.js — 설정 화면
 * 테마, 속도 기준, 군말 목록, 멈춤, 추정 군말, 기본값 되돌리기를 관리합니다.
 */

import { settings } from '../store.js';
import { escapeHtml } from '../utils/korean.js';
import { showToast }  from './toast.js';
import {
  SPEED_SPM_MIN, SPEED_SPM_MAX, PAUSE_THRESHOLD_MS,
  FILLER_INSTANT, FILLER_HABIT,
} from '../utils/constants.js';

const svgMoon = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;
const svgSun  = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>`;
const svgMonitor = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>`;

export function renderSettings(container) {
  document.body.classList.remove('rehearsal-mode');
  buildUI(container);
}

function buildUI(container) {
  const cfg = settings.get();

  container.innerHTML = `
    <div class="page page-settings">
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">설정</h1>
          <p class="page-subtitle">분석 기준과 앱 외관을 조정하세요</p>
        </div>
      </div>

      <div class="settings-sections">

        <!-- 외관 -->
        <section class="settings-section">
          <h2 class="settings-section-title">외관</h2>
          <div class="theme-options" role="radiogroup" aria-label="테마 선택">
            ${renderThemeOption('dark',   '다크',   svgMoon,     cfg.theme)}
            ${renderThemeOption('light',  '라이트', svgSun,      cfg.theme)}
            ${renderThemeOption('system', '시스템', svgMonitor,  cfg.theme)}
          </div>
        </section>

        <!-- 말하기 속도 -->
        <section class="settings-section">
          <h2 class="settings-section-title">말하기 속도 기준</h2>
          <p class="text-sm text-2" style="margin-bottom:var(--sp-5)">
            이 범위를 벗어나면 "빠름" 또는 "느림" 피드백이 표시됩니다.
            임시 기본값이므로 편하게 조정하세요.
          </p>
          <div class="input-group" style="margin-bottom:var(--sp-4)">
            <label class="input-label" for="spm-min">최솟값 (분당 음절)</label>
            <div class="range-row">
              <input type="range" id="spm-min" min="150" max="400" step="10"
                     value="${cfg.speed.minSpm}" />
              <span class="range-value" id="spm-min-val">${cfg.speed.minSpm}</span>
            </div>
          </div>
          <div class="input-group">
            <label class="input-label" for="spm-max">최댓값 (분당 음절)</label>
            <div class="range-row">
              <input type="range" id="spm-max" min="200" max="500" step="10"
                     value="${cfg.speed.maxSpm}" />
              <span class="range-value" id="spm-max-val">${cfg.speed.maxSpm}</span>
            </div>
          </div>
          <p class="settings-next-hint" id="speed-hint" hidden>다음 연습부터 적용돼요</p>
        </section>

        <!-- 군말 목록 -->
        <section class="settings-section">
          <h2 class="settings-section-title">군말 목록</h2>

          <div class="filler-group">
            <p class="filler-group-title">군말 (어·음 등)</p>
            <div class="filler-tags" id="filler-instant">
              ${cfg.fillers.instant.map(f => renderFillerTag(f, 'instant')).join('')}
            </div>
          </div>

          <div class="filler-group">
            <p class="filler-group-title">습관어 (그니까·약간 등)</p>
            <div class="filler-tags" id="filler-habit">
              ${cfg.fillers.habit.map(f => renderFillerTag(f, 'habit')).join('')}
            </div>
          </div>

          <div class="filler-group">
            <p class="filler-group-title">직접 추가</p>
            <div class="filler-tags" id="filler-custom">
              ${cfg.fillers.custom.map(f => renderFillerTag(f, 'custom')).join('')}
            </div>
            <div style="display:flex;gap:var(--sp-2);margin-top:var(--sp-2);flex-wrap:wrap;">
              <input class="input" type="text" id="filler-add-input"
                     placeholder="새 군말 입력" maxlength="20"
                     style="max-width:200px" />
              <button class="btn btn-secondary btn-sm" id="filler-add-btn">추가</button>
            </div>
            <p class="settings-input-error" id="filler-add-error" hidden></p>
          </div>
          <p class="settings-next-hint" id="filler-hint" hidden>다음 연습부터 적용돼요</p>
        </section>

        <!-- 멈춤 감지 -->
        <section class="settings-section">
          <h2 class="settings-section-title">멈춤 감지</h2>
          <div class="input-group">
            <label class="input-label" for="pause-threshold">멈춤 판정 최소 시간 (초)</label>
            <div class="range-row">
              <input type="range" id="pause-threshold" min="0.5" max="5" step="0.5"
                     value="${cfg.pause.thresholdMs / 1000}" />
              <span class="range-value" id="pause-val">${cfg.pause.thresholdMs / 1000}초</span>
            </div>
          </div>
          <p class="settings-next-hint" id="pause-hint" hidden>다음 연습부터 적용돼요</p>
        </section>

        <!-- 추정 군말 (실험 기능) -->
        <section class="settings-section">
          <h2 class="settings-section-title">추정 군말 <span class="settings-exp-badge">실험 기능</span></h2>
          <p class="text-sm text-2" style="margin-bottom:var(--sp-4)">
            Chrome 음성 인식이 "어/음" 같은 군말을 지우는 경우가 있어요.
            소리 에너지와 인식 텍스트 변화를 분석해 미인식 군말을 추정합니다.
            리포트에서 "추정 군말 N회 (실험)"으로만 표시되며 점수에 반영되지 않아요.
          </p>
          <label class="settings-toggle-label">
            <input type="checkbox" id="est-filler-toggle"
                   ${cfg.estimatedFiller?.enabled !== false ? 'checked' : ''} />
            <span>추정 군말 표시 활성화</span>
          </label>
        </section>

        <!-- 기본값으로 되돌리기 -->
        <section class="settings-section settings-danger-zone">
          <h2 class="settings-section-title danger">초기화</h2>
          <p class="text-sm text-2" style="margin-bottom:var(--sp-4)">
            모든 설정을 기본값으로 되돌립니다. 연습 기록과 대본은 삭제되지 않아요.
          </p>
          <button class="btn btn-danger btn-sm" id="btn-reset">기본값으로 되돌리기</button>
        </section>

      </div>
    </div>`;

  bindSettingsEvents(container);
}

function renderThemeOption(value, label, icon, current) {
  const isSelected = current === value;
  return `
    <button class="theme-option${isSelected ? ' selected' : ''}"
            data-theme-value="${value}" role="radio" aria-checked="${isSelected}">
      <div class="theme-option-icon">${icon}</div>
      ${escapeHtml(label)}
    </button>`;
}

function renderFillerTag(word, group) {
  return `
    <div class="filler-tag" data-filler-word="${escapeHtml(word)}" data-filler-group="${group}">
      ${escapeHtml(word)}
      <button class="filler-tag-remove" aria-label="${escapeHtml(word)} 삭제">×</button>
    </div>`;
}

function showHint(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.hidden = false;
  clearTimeout(el._hintTimer);
  el._hintTimer = setTimeout(() => { el.hidden = true; }, 3000);
}

function bindSettingsEvents(container) {
  // 테마 변경
  container.querySelectorAll('[data-theme-value]').forEach(btn => {
    btn.addEventListener('click', () => {
      const val = btn.dataset.themeValue;
      settings.set({ theme: val });
      document.documentElement.dataset.theme = val === 'system' ? '' : val;
      container.querySelectorAll('[data-theme-value]').forEach(b => {
        b.classList.toggle('selected', b.dataset.themeValue === val);
        b.setAttribute('aria-checked', b.dataset.themeValue === val);
      });
      window._updateThemeToggleIcon?.(val);
    });
  });

  // 속도 슬라이더 (서로 밀어내기: 간격 최소 20)
  document.getElementById('spm-min')?.addEventListener('input', e => {
    let v = Number(e.target.value);
    const maxSlider = document.getElementById('spm-max');
    const maxV = Number(maxSlider.value);
    if (v >= maxV) {
      v = maxV - 20;
      e.target.value = v;
    }
    document.getElementById('spm-min-val').textContent = v;
    settings.set({ speed: { ...settings.get().speed, minSpm: v } });
    showHint('speed-hint');
  });
  document.getElementById('spm-max')?.addEventListener('input', e => {
    let v = Number(e.target.value);
    const minSlider = document.getElementById('spm-min');
    const minV = Number(minSlider.value);
    if (v <= minV) {
      v = minV + 20;
      e.target.value = v;
    }
    document.getElementById('spm-max-val').textContent = v;
    settings.set({ speed: { ...settings.get().speed, maxSpm: v } });
    showHint('speed-hint');
  });

  // 멈춤 슬라이더
  document.getElementById('pause-threshold')?.addEventListener('input', e => {
    const v = Number(e.target.value);
    document.getElementById('pause-val').textContent = `${v}초`;
    settings.set({ pause: { thresholdMs: v * 1000 } });
    showHint('pause-hint');
  });

  // 군말 삭제
  container.querySelectorAll('.filler-tag .filler-tag-remove').forEach(btn => {
    btn.addEventListener('click', () => {
      const tag   = btn.closest('[data-filler-word]');
      const word  = tag?.dataset.fillerWord;
      const group = tag?.dataset.fillerGroup;
      if (!word || !group) return;
      const f = settings.get().fillers;
      f[group] = f[group].filter(w => w !== word);
      settings.set({ fillers: f });
      tag.remove();
      showHint('filler-hint');
    });
  });

  // 군말 추가 (입력 검증)
  function tryAddFiller() {
    const input  = document.getElementById('filler-add-input');
    const errEl  = document.getElementById('filler-add-error');
    const rawVal = input?.value ?? '';
    const word   = rawVal.trim();

    function setError(msg) {
      if (!errEl) return;
      errEl.textContent = msg;
      errEl.hidden = !msg;
    }

    setError('');

    if (!word) {
      setError('단어를 입력해 주세요.');
      return;
    }
    if (/\s/.test(word)) {
      setError('공백을 포함한 단어는 추가할 수 없어요.');
      return;
    }

    const f = settings.get().fillers;
    const all = [...f.instant, ...f.habit, ...f.custom];
    if (all.includes(word)) {
      setError(`"${word}"은(는) 이미 목록에 있어요.`);
      return;
    }

    f.custom = [...f.custom, word];
    settings.set({ fillers: f });
    document.getElementById('filler-custom')?.insertAdjacentHTML(
      'beforeend', renderFillerTag(word, 'custom')
    );
    // 새 태그 삭제 버튼 바인딩
    const newTag = document.querySelector(`[data-filler-word="${CSS.escape(word)}"][data-filler-group="custom"]`);
    newTag?.querySelector('.filler-tag-remove')?.addEventListener('click', () => {
      const f2 = settings.get().fillers;
      f2.custom = f2.custom.filter(w => w !== word);
      settings.set({ fillers: f2 });
      newTag.remove();
      showHint('filler-hint');
    });
    if (input) input.value = '';
    showHint('filler-hint');
  }

  document.getElementById('filler-add-btn')?.addEventListener('click', tryAddFiller);
  document.getElementById('filler-add-input')?.addEventListener('keydown', e => {
    if (e.key === 'Enter') tryAddFiller();
  });

  // 추정 군말 토글
  document.getElementById('est-filler-toggle')?.addEventListener('change', e => {
    settings.set({ estimatedFiller: { enabled: e.target.checked } });
    showToast(
      e.target.checked ? '추정 군말 표시가 활성화됐어요.' : '추정 군말 표시가 꺼졌어요.',
      'info'
    );
  });

  // 기본값으로 되돌리기
  document.getElementById('btn-reset')?.addEventListener('click', async () => {
    const confirmed = await import('./modal.js').then(m => m.showConfirm({
      title:        '설정을 기본값으로 되돌릴까요?',
      message:      '속도 기준, 군말 목록, 멈춤 감지 설정이 모두 초기화돼요.\n연습 기록과 대본은 그대로 유지됩니다.',
      confirmLabel: '초기화',
      cancelLabel:  '취소',
      isDanger:     true,
    }));
    if (!confirmed) return;

    settings.set({
      speed:           { minSpm: SPEED_SPM_MIN, maxSpm: SPEED_SPM_MAX },
      pause:           { thresholdMs: PAUSE_THRESHOLD_MS },
      fillers:         { instant: [...FILLER_INSTANT], habit: [...FILLER_HABIT], custom: [] },
      estimatedFiller: { enabled: false },
    });
    showToast('설정이 기본값으로 되돌아갔어요.', 'success');
    buildUI(container);
  });
}
