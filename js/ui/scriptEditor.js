/**
 * scriptEditor.js — 대본 편집기 화면
 * 데스크톱 2열 레이아웃: 왼쪽 편집, 오른쪽 슬라이드 미리보기
 */

import { scripts, drafts, generateId } from '../store.js';
import { settings }                    from '../store.js';
import { navigate }                    from '../router.js';
import { escapeHtml, formatSeconds }   from '../utils/korean.js';
import { parseSlides, calcSlideMeta,
         autoDistribute, secsToMinSec } from '../utils/scriptParser.js';
import { showToast }                   from './toast.js';
import { showConfirm }                 from './modal.js';

// ─── 모듈 상태 ─────────────────────────────────────────────────────────────────

let _isDirty    = false;
let _draftTimer = null;

// ─── 진입점 ───────────────────────────────────────────────────────────────────

export function renderScriptEditor(container, params) {
  document.body.classList.remove('rehearsal-mode');

  const id      = params?.id ?? null;
  const script  = id ? scripts.getById(id) : null;
  const isNew   = !script;
  const draftKey = id ?? 'new';

  // Initial values: prefer draft if available and newer
  const draft = drafts.load(draftKey);
  const useDraft = draft && (!script || draft._savedAt > (script.updatedAt ?? 0));

  const initTitle   = (useDraft ? draft.title   : null) ?? script?.title   ?? '';
  const initContent = (useDraft ? draft.content : null) ?? script?.content ?? '';
  const initTotal   = (useDraft ? draft.totalTargetSeconds : null)
                   ?? script?.totalTargetSeconds
                   ?? 300;

  // Build initial slide targets
  const initSlides    = parseSlides(initContent);
  const savedTargets  = script?.slides?.map(s => s.targetSeconds) ?? [];
  const slideTargets  = initSlides.map((_, i) => savedTargets[i] ?? Math.round(initTotal / initSlides.length));

  // Render HTML
  container.innerHTML = buildHtml(isNew, initTitle, initContent, initTotal);

  const titleEl   = document.getElementById('script-title');
  const contentEl = document.getElementById('script-content');
  const totalEl   = document.getElementById('script-total-time');

  const state = { id, isNew, draftKey, titleEl, contentEl, totalEl, slideTargets };

  // If draft found, ask user whether to restore
  if (useDraft) {
    showDraftBanner(state, draft._savedAt);
  }

  updateLivePreview(state);

  // ─── Event listeners ──────────────────────────────────────────────────────

  let _previewTimer = null;

  function onContentChange() {
    _isDirty = true;
    scheduleDraftSave(state);

    clearTimeout(_previewTimer);
    _previewTimer = setTimeout(() => updateLivePreview(state), 300);
  }

  contentEl.addEventListener('input', onContentChange);
  titleEl.addEventListener('input', () => { _isDirty = true; scheduleDraftSave(state); });
  totalEl.addEventListener('input', () => {
    updateTotalTimeDisplay(totalEl);
    updateLivePreview(state);
  });

  // Slide target changes (delegated)
  document.getElementById('slide-preview-list')?.addEventListener('input', e => {
    const inp = e.target.closest('.slide-target-input');
    if (!inp) return;
    const idx = parseInt(inp.dataset.slideIdx);
    const val = parseInt(inp.value) || 0;
    state.slideTargets[idx] = val;
    const display = inp.nextElementSibling;
    if (display) display.textContent = `초 (${secsToMinSec(val)})`;
    _isDirty = true;
  });

  // Insert separator
  document.getElementById('btn-insert-sep')?.addEventListener('click', () => {
    insertSeparator(contentEl);
  });

  // Auto-distribute
  document.getElementById('btn-auto-dist')?.addEventListener('click', () => {
    const totalSecs  = parseInt(totalEl.value) || 300;
    const slideTexts = parseSlides(contentEl.value);
    const meta       = calcSlideMeta(slideTexts);
    const distributed = autoDistribute(totalSecs, meta.map(s => s.syllables));
    state.slideTargets = distributed;
    updateLivePreview(state);
    showToast('목표 시간을 자동 배분했어요', 'info');
  });

  // Save buttons (top and bottom)
  document.getElementById('save-btn')?.addEventListener('click', () => saveScript(state));
  document.getElementById('save-btn-bottom')?.addEventListener('click', () => saveScript(state));

  // Cancel: if dirty, confirm
  document.querySelectorAll('.editor-cancel-btn').forEach(btn => {
    btn.addEventListener('click', async e => {
      e.preventDefault();
      if (_isDirty) {
        const ok = await showConfirm({
          title: '변경사항 저장 안 함',
          message: '저장하지 않고 이동하면 작성 중인 내용이 사라져요.',
          confirmLabel: '이동',
        });
        if (!ok) return;
      }
      _isDirty = false;
      navigate('/scripts');
    });
  });

  // Ctrl+S / Cmd+S
  const keydownHandler = e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 's') {
      e.preventDefault();
      saveScript(state);
    }
  };
  document.addEventListener('keydown', keydownHandler);

  // Mobile tabs
  document.getElementById('editor-tabs')?.addEventListener('click', e => {
    const tab = e.target.closest('[data-tab]');
    if (!tab) return;
    document.querySelectorAll('.editor-tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    const isPreview = tab.dataset.tab === 'preview';
    document.getElementById('editor-pane-left')?.classList.toggle('editor-tab-hidden', isPreview);
    document.getElementById('editor-pane-right')?.classList.toggle('editor-tab-hidden', !isPreview);
  });

  // 이탈 방지: 라우터의 nav guard 훅에 등록 (router.js handleRoute에서 렌더 전 호출됨)
  window._navGuard = async (_targetPath) => {
    if (!_isDirty) return true;
    const ok = await showConfirm({
      title:        '변경사항 저장 안 함',
      message:      '저장하지 않고 이동하면 작성 중인 내용이 사라져요.',
      confirmLabel: '이동',
    });
    if (ok) _isDirty = false;
    return ok;
  };
  window._navGuardHash = window.location.hash;

  // 페이지 정리
  window._pageCleanup = () => {
    document.removeEventListener('keydown', keydownHandler);
    window._navGuard     = null;
    window._navGuardHash = null;
    clearTimeout(_draftTimer);
    clearTimeout(_previewTimer);
    _isDirty = false;
  };
}

// ─── HTML 생성 ────────────────────────────────────────────────────────────────

function buildHtml(isNew, title, content, total) {
  return `
    <div class="page page-script-editor">
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">${isNew ? '새 대본' : '대본 수정'}</h1>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-ghost editor-cancel-btn">취소</button>
          <button class="btn btn-primary" id="save-btn">
            ${isNew ? '저장' : '변경 저장'}
          </button>
        </div>
      </div>

      <!-- 요약 바 -->
      <div class="editor-summary-bar" aria-live="polite">
        <div class="editor-summary-item">
          <span class="editor-summary-label">슬라이드</span>
          <span class="editor-summary-value" id="sum-slides">—</span>
        </div>
        <div class="editor-summary-item">
          <span class="editor-summary-label">음절 수</span>
          <span class="editor-summary-value" id="sum-syllables">—</span>
        </div>
        <div class="editor-summary-item">
          <span class="editor-summary-label">예상 시간</span>
          <span class="editor-summary-value" id="sum-estimated">—</span>
        </div>
        <div class="editor-summary-item">
          <span class="editor-summary-label">목표 시간</span>
          <span class="editor-summary-value" id="sum-target">—</span>
        </div>
        <div class="editor-summary-warn" id="sum-warn" hidden>
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24"
               fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
            <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
          </svg>
          <span id="sum-warn-text"></span>
        </div>
      </div>

      <!-- 모바일 탭 -->
      <div class="editor-tabs" id="editor-tabs" aria-label="편집기 탭">
        <button class="editor-tab active" data-tab="write">대본</button>
        <button class="editor-tab" data-tab="preview">미리보기</button>
      </div>

      <!-- 2열 레이아웃 -->
      <div class="editor-layout">
        <!-- 왼쪽: 입력 영역 -->
        <div class="editor-pane-left" id="editor-pane-left">
          <div class="input-group">
            <label class="input-label" for="script-title">
              제목 <span class="required" aria-hidden="true">*</span>
            </label>
            <input class="input" type="text" id="script-title"
                   value="${escapeHtml(title)}"
                   placeholder="예: 생성형 AI를 활용한 학습법 (3분)"
                   required maxlength="100" autocomplete="off" />
            <span class="input-hint error" id="title-error" hidden>제목을 입력해 주세요</span>
          </div>

          <div class="editor-btn-bar">
            <button class="btn btn-secondary btn-sm" id="btn-insert-sep" type="button">
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24"
                   fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
                <line x1="3" y1="12" x2="21" y2="12"/>
                <line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/>
              </svg>
              슬라이드 나누기 삽입
            </button>
            <button class="btn btn-secondary btn-sm" id="btn-auto-dist" type="button">
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24"
                   fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
                <line x1="3" y1="6" x2="21" y2="6"/><polyline points="8 12 3 12 8 12"/>
                <line x1="21" y1="12" x2="3" y2="12"/>
                <line x1="3" y1="18" x2="21" y2="18"/>
              </svg>
              목표 시간 자동 배분
            </button>
          </div>

          <div class="input-group">
            <label class="input-label" for="script-content">
              대본 <span class="required" aria-hidden="true">*</span>
            </label>
            <p class="input-hint"><code>---</code>만 있는 줄로 슬라이드를 나눠요. (Ctrl+S로 저장)</p>
            <textarea class="input textarea editor-textarea" id="script-content"
                      rows="20" required
                      placeholder="여기에 대본을 입력하세요.&#10;&#10;슬라이드 1 내용...&#10;&#10;---&#10;&#10;슬라이드 2 내용..."
            >${escapeHtml(content)}</textarea>
          </div>

          <div class="editor-time-row">
            <label class="input-label" for="script-total-time">전체 목표 시간</label>
            <div class="editor-time-input-wrap">
              <input class="input editor-time-input" type="number"
                     id="script-total-time" value="${total}"
                     min="30" max="7200" step="30" />
              <span class="text-sm text-3">초
                (<span id="total-time-display">${secsToMinSec(total)}</span>)
              </span>
            </div>
          </div>

          <div class="editor-footer">
            <button class="btn btn-secondary editor-cancel-btn" type="button">취소</button>
            <button class="btn btn-primary" id="save-btn-bottom" type="button">
              ${isNew ? '저장' : '변경 저장'}
            </button>
          </div>
        </div>

        <!-- 오른쪽: 미리보기 패널 -->
        <aside class="editor-pane-right" id="editor-pane-right">
          <h2 class="editor-pane-title">슬라이드 미리보기</h2>
          <div class="slide-preview-list" id="slide-preview-list"></div>
        </aside>
      </div>
    </div>
  `;
}

// ─── 미리보기 갱신 ────────────────────────────────────────────────────────────

function updateLivePreview(state) {
  const content    = state.contentEl.value;
  const totalSecs  = parseInt(state.totalEl.value) || 300;
  const slideTexts = parseSlides(content);
  const count      = slideTexts.length;

  // Sync targets array length
  while (state.slideTargets.length < count) {
    state.slideTargets.push(Math.round(totalSecs / count));
  }
  state.slideTargets.length = count;

  const meta = calcSlideMeta(slideTexts);

  // Update summary bar
  const totalSyls   = meta.reduce((s, m) => s + m.syllables, 0);
  const totalEstSec = meta.reduce((s, m) => s + m.estimatedSecs, 0);
  const sumSlides   = document.getElementById('sum-slides');
  const sumSyls     = document.getElementById('sum-syllables');
  const sumEst      = document.getElementById('sum-estimated');
  const sumTgt      = document.getElementById('sum-target');
  const sumWarn     = document.getElementById('sum-warn');
  const sumWarnTxt  = document.getElementById('sum-warn-text');

  if (sumSlides)   sumSlides.textContent   = `${count}개`;
  if (sumSyls)     sumSyls.textContent     = totalSyls.toLocaleString('ko-KR');
  if (sumEst)      sumEst.textContent      = formatSeconds(totalEstSec);
  if (sumTgt)      sumTgt.textContent      = formatSeconds(totalSecs);
  updateTotalTimeDisplay(state.totalEl);

  if (sumWarn && sumWarnTxt) {
    const diff = totalEstSec - totalSecs;
    if (Math.abs(diff) > 10) {
      sumWarn.hidden = false;
      if (diff > 0) {
        sumWarn.className      = 'editor-summary-warn editor-summary-warn--over';
        sumWarnTxt.textContent = `약 ${formatSeconds(diff)} 초과 예상`;
        if (sumEst) sumEst.className = 'editor-summary-value warn';
      } else {
        sumWarn.className      = 'editor-summary-warn editor-summary-warn--under';
        sumWarnTxt.textContent = `목표보다 약 ${formatSeconds(-diff)} 짧아요`;
        if (sumEst) sumEst.className = 'editor-summary-value';
      }
    } else {
      sumWarn.hidden = true;
      if (sumEst) sumEst.className = 'editor-summary-value';
    }
  }

  // Render slide preview cards
  const list = document.getElementById('slide-preview-list');
  if (!list) return;

  list.innerHTML = meta.map((slide, i) => {
    const target = state.slideTargets[i] ?? 0;
    return `
      <div class="slide-preview-card">
        <div class="slide-preview-header">
          <span class="slide-preview-index">슬라이드 ${i + 1}</span>
          <span class="slide-preview-est text-xs text-3">예상 ${secsToMinSec(slide.estimatedSecs)}</span>
        </div>
        ${slide.firstLine
          ? `<p class="slide-preview-first-line">${escapeHtml(slide.firstLine)}</p>`
          : `<p class="slide-preview-first-line text-3">(내용 없음)</p>`}
        <div class="slide-preview-stats">
          <span>음절 ${slide.syllables}개</span>
        </div>
        <div class="slide-target-row">
          <label class="text-xs text-3" for="slide-target-${i}">목표</label>
          <input class="input slide-target-input" type="number"
                 id="slide-target-${i}" data-slide-idx="${i}"
                 value="${target}" min="5" max="3600" step="5"
                 aria-label="슬라이드 ${i + 1} 목표 시간(초)" />
          <span class="text-xs text-3">초 (${secsToMinSec(target)})</span>
        </div>
      </div>
    `;
  }).join('');
}

// ─── 저장 ─────────────────────────────────────────────────────────────────────

function saveScript(state) {
  const titleVal   = state.titleEl.value.trim();
  const contentVal = state.contentEl.value.trim();
  const totalVal   = parseInt(state.totalEl.value) || 300;

  // Validate
  const titleError = document.getElementById('title-error');
  if (!titleVal) {
    state.titleEl.classList.add('has-error');
    if (titleError) titleError.hidden = false;
    state.titleEl.focus();
    return;
  }
  state.titleEl.classList.remove('has-error');
  if (titleError) titleError.hidden = true;

  // Build slides array from current preview inputs or state
  const slideTexts = parseSlides(contentVal);
  const slides     = slideTexts.map((_, i) => ({
    index:         i,
    targetSeconds: state.slideTargets[i] ?? Math.round(totalVal / slideTexts.length),
  }));

  const now   = Date.now();
  const saved = {
    id:                 state.id ?? generateId('scr'),
    title:              titleVal,
    content:            contentVal,
    slides,
    totalTargetSeconds: totalVal,
    createdAt:          state.isNew ? now : (scripts.getById(state.id)?.createdAt ?? now),
    updatedAt:          now,
  };

  scripts.save(saved);
  drafts.delete(state.draftKey);
  _isDirty = false;

  showToast(`"${escapeHtml(titleVal)}" 저장됨`, 'success');
  navigate('/scripts');
}

// ─── 임시 저장 ───────────────────────────────────────────────────────────────

function scheduleDraftSave(state) {
  clearTimeout(_draftTimer);
  _draftTimer = setTimeout(() => {
    drafts.save(state.draftKey, {
      title:              state.titleEl.value,
      content:            state.contentEl.value,
      totalTargetSeconds: parseInt(state.totalEl.value) || 300,
    });
  }, 1000);
}

// ─── 임시 저장 불러오기 배너 ─────────────────────────────────────────────────

function showDraftBanner(state, savedAt) {
  const banner = document.createElement('div');
  banner.className = 'draft-banner';
  const dateStr = new Date(savedAt).toLocaleString('ko-KR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  banner.innerHTML = `
    <span class="text-sm">이전에 작성 중이던 내용이 있어요 (${dateStr}). 불러올까요?</span>
    <div style="display:flex;gap:var(--sp-2);flex-shrink:0">
      <button class="btn btn-primary btn-sm" id="draft-yes">불러오기</button>
      <button class="btn btn-ghost btn-sm" id="draft-no">무시</button>
    </div>
  `;

  const form = document.querySelector('.editor-pane-left') ?? document.querySelector('.page-script-editor');
  form?.prepend(banner);

  document.getElementById('draft-yes')?.addEventListener('click', () => {
    banner.remove();
    // Content is already loaded from draft (set in buildHtml)
    updateLivePreview(state);
    showToast('작성 중이던 내용을 불러왔어요', 'info');
  });

  document.getElementById('draft-no')?.addEventListener('click', () => {
    banner.remove();
    drafts.delete(state.draftKey);
    // Reset to saved version
    const script = scripts.getById(state.id);
    state.titleEl.value   = script?.title   ?? '';
    state.contentEl.value = script?.content ?? '';
    state.totalEl.value   = script?.totalTargetSeconds ?? 300;
    updateLivePreview(state);
  });
}

// ─── 헬퍼 ────────────────────────────────────────────────────────────────────

function insertSeparator(ta) {
  const start  = ta.selectionStart;
  const val    = ta.value;
  const insert = '\n---\n';
  ta.value                   = val.slice(0, start) + insert + val.slice(start);
  ta.selectionStart          = start + insert.length;
  ta.selectionEnd            = start + insert.length;
  ta.dispatchEvent(new Event('input'));
  ta.focus();
}

function updateTotalTimeDisplay(totalEl) {
  const disp = document.getElementById('total-time-display');
  if (disp) disp.textContent = secsToMinSec(parseInt(totalEl.value) || 0);
}
