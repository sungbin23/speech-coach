/**
 * settingsView.js — 설정 화면
 * 테마, 속도 기준, 군말 목록, 멈춤 감지 설정을 관리합니다. (6단계에서 완성 예정)
 */

import { settings } from '../store.js';
import { escapeHtml } from '../utils/korean.js';

export function renderSettings(container) {
  document.body.classList.remove('rehearsal-mode');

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
            ${renderThemeOption('dark',   '다크',   '🌙', cfg.theme)}
            ${renderThemeOption('light',  '라이트', '☀️', cfg.theme)}
            ${renderThemeOption('system', '시스템', '💻', cfg.theme)}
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
        </section>

        <!-- 군말 목록 -->
        <section class="settings-section">
          <h2 class="settings-section-title">군말 목록</h2>

          <div class="filler-group">
            <p class="filler-group-title">순간 군말 (어·음 등)</p>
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
            <div style="display:flex;gap:var(--sp-2);margin-top:var(--sp-2)">
              <input class="input" type="text" id="filler-add-input"
                     placeholder="새 군말 입력" maxlength="20"
                     style="max-width:200px" />
              <button class="btn btn-secondary btn-sm" id="filler-add-btn">추가</button>
            </div>
          </div>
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
        </section>

      </div>
    </div>
  `;

  bindSettingsEvents(cfg);
}

function renderThemeOption(value, label, icon, current) {
  const isSelected = current === value;
  return `
    <button class="theme-option${isSelected ? ' selected' : ''}"
            data-theme-value="${value}" role="radio" aria-checked="${isSelected}">
      <div class="theme-option-icon">${icon}</div>
      ${escapeHtml(label)}
    </button>
  `;
}

function renderFillerTag(word, group) {
  return `
    <div class="filler-tag" data-filler-word="${escapeHtml(word)}" data-filler-group="${group}">
      ${escapeHtml(word)}
      <button class="filler-tag-remove" aria-label="${escapeHtml(word)} 삭제">×</button>
    </div>
  `;
}

function bindSettingsEvents(cfg) {
  // 테마 변경
  document.querySelectorAll('[data-theme-value]').forEach(btn => {
    btn.addEventListener('click', () => {
      const val = btn.dataset.themeValue;
      settings.set({ theme: val });
      document.documentElement.dataset.theme = val === 'system' ? '' : val;
      // 선택 상태 업데이트
      document.querySelectorAll('[data-theme-value]').forEach(b => {
        b.classList.toggle('selected', b.dataset.themeValue === val);
        b.setAttribute('aria-checked', b.dataset.themeValue === val);
      });
      // 테마 토글 아이콘 동기화
      window._updateThemeToggleIcon?.(val);
    });
  });

  // 속도 슬라이더
  document.getElementById('spm-min')?.addEventListener('input', e => {
    const v = Number(e.target.value);
    document.getElementById('spm-min-val').textContent = v;
    settings.set({ speed: { ...settings.get().speed, minSpm: v } });
  });
  document.getElementById('spm-max')?.addEventListener('input', e => {
    const v = Number(e.target.value);
    document.getElementById('spm-max-val').textContent = v;
    settings.set({ speed: { ...settings.get().speed, maxSpm: v } });
  });

  // 멈춤 슬라이더
  document.getElementById('pause-threshold')?.addEventListener('input', e => {
    const v = Number(e.target.value);
    document.getElementById('pause-val').textContent = `${v}초`;
    settings.set({ pause: { thresholdMs: v * 1000 } });
  });

  // 군말 삭제
  document.querySelectorAll('.filler-tag .filler-tag-remove').forEach(btn => {
    btn.addEventListener('click', () => {
      const tag   = btn.closest('[data-filler-word]');
      const word  = tag?.dataset.fillerWord;
      const group = tag?.dataset.fillerGroup;
      if (!word || !group) return;
      const f = settings.get().fillers;
      f[group] = f[group].filter(w => w !== word);
      settings.set({ fillers: f });
      tag.remove();
    });
  });

  // 군말 추가
  document.getElementById('filler-add-btn')?.addEventListener('click', () => {
    const input = document.getElementById('filler-add-input');
    const word  = input?.value.trim();
    if (!word) return;
    const f = settings.get().fillers;
    if (!f.custom.includes(word)) {
      f.custom = [...f.custom, word];
      settings.set({ fillers: f });
      document.getElementById('filler-custom')?.insertAdjacentHTML(
        'beforeend', renderFillerTag(word, 'custom')
      );
    }
    input.value = '';
  });

  document.getElementById('filler-add-input')?.addEventListener('keydown', e => {
    if (e.key === 'Enter') document.getElementById('filler-add-btn')?.click();
  });
}
