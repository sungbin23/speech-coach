/**
 * scriptEditor.js — 대본 편집기 화면
 * 새 대본 작성 및 기존 대본 수정을 담당합니다. (2단계에서 완성 예정)
 */

import { scripts, generateId } from '../store.js';
import { navigate } from '../router.js';
import { escapeHtml } from '../utils/korean.js';

export function renderScriptEditor(container, params) {
  document.body.classList.remove('rehearsal-mode');

  const id       = params?.id ?? null;
  const script   = id ? scripts.getById(id) : null;
  const isNew    = !script;
  const title    = script?.title ?? '';
  const content  = script?.content ?? '';
  const total    = script?.totalTargetSeconds ?? 300;

  container.innerHTML = `
    <div class="page page-script-editor">
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">${isNew ? '새 대본' : '대본 수정'}</h1>
          ${!isNew ? `<p class="page-subtitle">${escapeHtml(title)}</p>` : ''}
        </div>
        <div class="page-header-actions">
          <a href="#/scripts" class="btn btn-ghost">취소</a>
        </div>
      </div>

      <form id="script-form" class="editor-form" novalidate>
        <div class="input-group">
          <label class="input-label" for="script-title">
            제목 <span class="required" aria-hidden="true">*</span>
          </label>
          <input class="input" type="text" id="script-title" name="title"
                 value="${escapeHtml(title)}"
                 placeholder="예: AI 윤리 발표 (5분)"
                 required maxlength="100" />
        </div>

        <div class="input-group">
          <label class="input-label" for="script-content">
            대본 <span class="required" aria-hidden="true">*</span>
          </label>
          <p class="input-hint"><code>---</code>만 있는 줄로 슬라이드를 구분하세요.</p>
          <textarea class="input textarea" id="script-content" name="content"
                    rows="16" required
                    placeholder="여기에 대본을 입력하세요.&#10;&#10;슬라이드 1 내용&#10;---&#10;슬라이드 2 내용&#10;---&#10;슬라이드 3 내용"
          >${escapeHtml(content)}</textarea>
        </div>

        <div class="editor-toolbar" aria-live="polite">
          <div class="editor-stats">
            <span>슬라이드: <strong id="stat-slides">1</strong>개</span>
            <span>예상 시간: <strong id="stat-time">—</strong></span>
          </div>
          <span class="text-xs text-3">— 로 슬라이드 구분</span>
        </div>

        <div class="input-group">
          <label class="input-label" for="script-total-time">전체 목표 시간 (초)</label>
          <input class="input" type="number" id="script-total-time" name="totalTargetSeconds"
                 value="${total}" min="30" max="7200" step="30" />
          <p class="input-hint">초 단위로 입력하세요. 예: 5분 = 300</p>
        </div>

        <div class="editor-footer">
          <a href="#/scripts" class="btn btn-secondary">취소</a>
          <button type="submit" class="btn btn-primary" id="save-btn">
            ${isNew ? '대본 저장' : '변경사항 저장'}
          </button>
        </div>
      </form>
    </div>
  `;

  // 실시간 슬라이드 통계
  const contentEl  = document.getElementById('script-content');
  const statSlides = document.getElementById('stat-slides');
  const statTime   = document.getElementById('stat-time');

  function updateStats() {
    const text   = contentEl.value;
    const slides = (text.match(/^---$/gm) || []).length + 1;
    statSlides.textContent = slides;
    // 대략적인 예상 시간: 300 SPM 기준
    const { countSyllables } = window._korean || {};
    if (countSyllables) {
      const spm = 300;
      const secs = Math.round(countSyllables(text) / spm * 60);
      const m = Math.floor(secs / 60), s = secs % 60;
      statTime.textContent = s > 0 ? `약 ${m}분 ${s}초` : `약 ${m}분`;
    } else {
      statTime.textContent = '—';
    }
  }

  contentEl?.addEventListener('input', updateStats);
  updateStats();

  // 폼 제출
  document.getElementById('script-form')?.addEventListener('submit', e => {
    e.preventDefault();

    const titleVal   = document.getElementById('script-title').value.trim();
    const contentVal = document.getElementById('script-content').value.trim();
    const totalVal   = parseInt(document.getElementById('script-total-time').value, 10);

    if (!titleVal) {
      document.getElementById('script-title').classList.add('has-error');
      document.getElementById('script-title').focus();
      return;
    }
    if (!contentVal) {
      document.getElementById('script-content').classList.add('has-error');
      document.getElementById('script-content').focus();
      return;
    }

    const slideTexts = contentVal.split(/^---$/gm).map(s => s.trim());
    const slideTimings = slideTexts.map((_, i) => ({
      index: i,
      targetSeconds: Math.round((totalVal || 300) / slideTexts.length),
    }));

    const now = Date.now();
    const saved = {
      id:                  id ?? generateId('scr'),
      title:               titleVal,
      content:             contentVal,
      slides:              slideTimings,
      totalTargetSeconds:  isNaN(totalVal) ? 300 : totalVal,
      createdAt:           script?.createdAt ?? now,
      updatedAt:           now,
    };

    scripts.save(saved);
    navigate('/scripts');
  });
}
