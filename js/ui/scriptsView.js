/**
 * scriptsView.js — 대본 목록 화면
 */

import { scripts, sessions, generateId } from '../store.js';
import { navigate }                       from '../router.js';
import { escapeHtml, formatSeconds }      from '../utils/korean.js';
import { showToast }                      from './toast.js';
import { showConfirm }                    from './modal.js';

// ─── 화면 렌더 ──────────────────────────────────────────────────────────────────

export function renderScripts(container) {
  document.body.classList.remove('rehearsal-mode');

  let query   = '';
  let sortKey = 'recent';

  function refresh() {
    const all  = scripts.getAll();
    const sess = sessions.getAll();
    renderPage(container, all, sess, query, sortKey, {
      onSearch: q  => { query   = q;   refresh(); },
      onSort:   sk => { sortKey = sk;  refresh(); },
    });
  }

  refresh();
}

// ─── 페이지 HTML ────────────────────────────────────────────────────────────────

function renderPage(container, allScripts, allSessions, query, sortKey, callbacks) {
  let filtered = allScripts.filter(s =>
    s.title.toLowerCase().includes(query.toLowerCase())
  );

  if (sortKey === 'name') {
    filtered = filtered.slice().sort((a, b) => a.title.localeCompare(b.title, 'ko'));
  } else {
    filtered = filtered.slice().sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  }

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

      ${allScripts.length > 0 ? `
        <div class="scripts-toolbar">
          <div class="scripts-search-wrap">
            <svg class="scripts-search-icon" xmlns="http://www.w3.org/2000/svg" width="16" height="16"
                 viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                 stroke-linecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
            </svg>
            <input class="input scripts-search-input" type="search" id="scripts-search"
                   placeholder="제목 검색" value="${escapeHtml(query)}" aria-label="대본 검색" />
          </div>
          <select class="input scripts-sort-select" id="scripts-sort" aria-label="정렬 기준">
            <option value="recent" ${sortKey === 'recent' ? 'selected' : ''}>최근 수정순</option>
            <option value="name"   ${sortKey === 'name'   ? 'selected' : ''}>이름순</option>
          </select>
        </div>
      ` : ''}

      ${filtered.length === 0 && allScripts.length === 0
        ? renderEmpty()
        : filtered.length === 0
          ? `<p class="text-sm text-3" style="padding:var(--sp-8) 0;text-align:center">
               검색 결과가 없어요
             </p>`
          : `<div class="script-list" id="script-list">
               ${filtered.map(s => renderCard(s, allSessions)).join('')}
             </div>`
      }
    </div>
  `;

  // Search & sort
  document.getElementById('scripts-search')?.addEventListener('input', e => {
    callbacks.onSearch(e.target.value);
  });
  document.getElementById('scripts-sort')?.addEventListener('change', e => {
    callbacks.onSort(e.target.value);
  });

  // Event delegation: actions on cards
  document.getElementById('script-list')?.addEventListener('click', async e => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;

    const id     = btn.dataset.id;
    const action = btn.dataset.action;
    if (!id || !action) return;

    const script = scripts.getById(id);
    if (!script) return;

    // Close any open more-menus
    closeAllMenus();

    if (action === 'more') {
      toggleMoreMenu(btn, id);
      return;
    }
    if (action === 'edit') {
      navigate(`/scripts/${id}/edit`);
    } else if (action === 'duplicate') {
      duplicateScript(script);
      callbacks.onSearch(query); // re-render same state
    } else if (action === 'delete') {
      await handleDelete(id, script.title, callbacks, query);
    }
  });

  // Close menus on outside click
  document.addEventListener('click', closeAllMenus, { capture: true, once: false });
}

// ─── 빈 상태 ────────────────────────────────────────────────────────────────────

function renderEmpty() {
  return `
    <div class="empty-state">
      <div class="empty-state-icon">
        <svg xmlns="http://www.w3.org/2000/svg" width="52" height="52" viewBox="0 0 24 24"
             fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
          <polyline points="14 2 14 8 20 8"/>
          <line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>
        </svg>
      </div>
      <h3 class="empty-state-title">아직 대본이 없어요</h3>
      <p class="empty-state-desc">
        첫 대본을 만들거나 샘플로 시작해 보세요.<br>
        <code>---</code>으로 슬라이드를 나눌 수 있어요.
      </p>
      <div style="display:flex;gap:var(--sp-3);flex-wrap:wrap;justify-content:center">
        <a href="#/scripts/new" class="btn btn-primary">새 대본 만들기</a>
        <a href="#/demo" class="btn btn-secondary">
          <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24"
               fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <polygon points="5 3 19 12 5 21 5 3"/>
          </svg>
          데모로 체험하기
        </a>
        <button class="btn btn-ghost" id="btn-load-sample">샘플 대본으로 시작하기</button>
      </div>
    </div>
  `;
}

// ─── 카드 ────────────────────────────────────────────────────────────────────────

function renderCard(script, allSessions) {
  const slideCount  = (script.content?.match(/^[ \t]*---[ \t]*$/m) || []).length + 1;
  const timeStr     = script.totalTargetSeconds ? formatSeconds(script.totalTargetSeconds) : '목표 없음';
  const updatedDate = script.updatedAt
    ? new Date(script.updatedAt).toLocaleDateString('ko-KR', { month: 'short', day: 'numeric' })
    : '';

  const scriptSessions = allSessions.filter(s => s.scriptId === script.id);
  const practiceCount  = scriptSessions.length;
  const bestScore      = scriptSessions.reduce((best, s) => {
    const sc = s.analysis?.score?.total ?? -1;
    return sc > best ? sc : best;
  }, -1);

  const scoreHtml = bestScore >= 0
    ? `<span class="badge badge-accent">최고 ${bestScore}점</span>`
    : `<span class="text-xs text-3">아직 연습 전</span>`;

  return `
    <div class="card script-card card-hoverable">
      <div class="card-body">
        <div class="script-card-header">
          <h3 class="script-card-title">${escapeHtml(script.title)}</h3>
          <div class="script-card-actions">
            <a href="#/rehearsal/${script.id}" class="btn btn-primary btn-sm">연습 시작</a>
            <div class="script-more-wrap" style="position:relative">
              <button class="btn btn-secondary btn-sm script-more-btn"
                      data-action="more" data-id="${script.id}"
                      aria-haspopup="true" aria-expanded="false"
                      aria-label="${escapeHtml(script.title)} 더보기">
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24"
                     fill="currentColor" aria-hidden="true">
                  <circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/>
                  <circle cx="19" cy="12" r="2"/>
                </svg>
              </button>
              <div class="script-more-menu" id="more-menu-${script.id}" role="menu" hidden>
                <button class="more-menu-item" role="menuitem" data-action="edit" data-id="${script.id}">
                  수정
                </button>
                <button class="more-menu-item" role="menuitem" data-action="duplicate" data-id="${script.id}">
                  복제
                </button>
                <button class="more-menu-item more-menu-item-danger" role="menuitem"
                        data-action="delete" data-id="${script.id}">
                  삭제
                </button>
              </div>
            </div>
          </div>
        </div>
        <div class="script-card-meta">
          <span class="badge badge-default">슬라이드 ${slideCount}개</span>
          <span class="badge badge-default">${timeStr}</span>
          ${practiceCount > 0 ? `<span class="badge badge-default">연습 ${practiceCount}회</span>` : ''}
          ${scoreHtml}
          ${updatedDate ? `<span class="text-xs text-3">${updatedDate} 수정</span>` : ''}
        </div>
      </div>
    </div>
  `;
}

// ─── 더보기 메뉴 ─────────────────────────────────────────────────────────────────

function toggleMoreMenu(triggerBtn, id) {
  const menu    = document.getElementById(`more-menu-${id}`);
  const isOpen  = !menu.hidden;
  closeAllMenus();
  if (isOpen) return;

  menu.hidden = false;
  triggerBtn.setAttribute('aria-expanded', 'true');

  // Position below button (menu is relative to .script-more-wrap)
  setTimeout(() => {
    const item = menu.querySelector('[role="menuitem"]');
    item?.focus();
  }, 10);
}

function closeAllMenus() {
  document.querySelectorAll('.script-more-menu:not([hidden])').forEach(menu => {
    menu.hidden = true;
    const wrap  = menu.closest('.script-more-wrap');
    wrap?.querySelector('.script-more-btn')?.setAttribute('aria-expanded', 'false');
  });
}

// ─── 삭제 (확인 모달 + 실행 취소 토스트) ───────────────────────────────────────

async function handleDelete(id, title, callbacks, query) {
  const confirmed = await showConfirm({
    title:        '대본 삭제',
    message:      `"${escapeHtml(title)}" 대본을 삭제할까요? 연습 기록은 유지됩니다.`,
    confirmLabel: '삭제',
    isDanger:     true,
  });
  if (!confirmed) return;

  const backup = scripts.getById(id);
  scripts.delete(id);
  callbacks.onSearch(query);

  showToast(`"${escapeHtml(title)}" 삭제됨`, 'info', {
    duration: 5000,
    action: {
      label: '실행 취소',
      fn: () => {
        if (backup) {
          scripts.save(backup);
          callbacks.onSearch(query);
        }
      },
    },
  });
}

// ─── 복제 ────────────────────────────────────────────────────────────────────────

function duplicateScript(original) {
  const now  = Date.now();
  const copy = {
    ...original,
    id:        generateId('scr'),
    title:     `${original.title} (복사)`,
    createdAt: now,
    updatedAt: now,
  };
  scripts.save(copy);
  showToast('대본을 복제했어요', 'success');
}

// ─── 샘플 대본 로드 ──────────────────────────────────────────────────────────────

document.addEventListener('click', async e => {
  if (!e.target.closest('#btn-load-sample')) return;
  try {
    const res    = await fetch('./data/demo/sample-script.json');
    if (!res.ok) throw new Error();
    const sample = await res.json();
    const now    = Date.now();
    scripts.save({ ...sample, id: generateId('scr'), createdAt: now, updatedAt: now });
    // Re-render by navigating to the scripts page
    navigate('/scripts');
    showToast('샘플 대본을 불러왔어요', 'success');
  } catch {
    showToast('샘플 대본을 불러오지 못했어요', 'error');
  }
});
