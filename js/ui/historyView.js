/**
 * historyView.js — 연습 기록 화면
 * 추이 그래프(Chart.js), 대본별 필터, 데모 세션 토글,
 * 최근/직전 비교 문구, 삭제+실행취소, JSON 가져오기(형식 검증) 포함.
 */

import { sessions, scripts, settings as appSettings } from '../store.js';
import { escapeHtml, formatDuration } from '../utils/korean.js';
import { showConfirm } from './modal.js';
import { showToast }   from './toast.js';

// ── 차트 인스턴스 (페이지 이탈 시 destroy) ─────────────────────────────────────
let trendChart = null;

function destroyChart() {
  trendChart?.destroy();
  trendChart = null;
}

// ── 진입점 ────────────────────────────────────────────────────────────────────

export function renderHistory(container) {
  document.body.classList.remove('rehearsal-mode');
  destroyChart();

  // 상태
  let showDemo       = false;
  let selectedScript = '';

  const cfg = appSettings.get();

  function getAll() {
    return sessions.getAll().sort((a, b) => b.startedAt - a.startedAt);
  }

  // 실제 기록이 없고 데모 기록만 있으면 → 자동으로 데모 표시
  function isAutoDemoMode() {
    const all = getAll();
    return all.length > 0 && all.every(s => s.isDemo);
  }

  function getFiltered() {
    const autoDemo = isAutoDemoMode();
    return getAll().filter(s => {
      if (autoDemo) return true; // 자동 데모 모드: 전체 표시
      if (!showDemo && s.isDemo) return false;
      if (selectedScript && s.scriptId !== selectedScript) return false;
      return true;
    });
  }

  function getScriptOptions() {
    const seen = new Map();
    getAll().forEach(s => {
      const id    = s.scriptId ?? 'unknown';
      const title = s.scriptSnapshot?.title ?? s.scriptTitle ?? '알 수 없음';
      if (!seen.has(id)) seen.set(id, title);
    });
    return seen;
  }

  // ── 렌더 ─────────────────────────────────────────────────────────────────
  function render() {
    destroyChart();
    const filtered = getFiltered();
    const opts     = getScriptOptions();

    container.innerHTML = `
      <div class="page page-history">
        <div class="page-header">
          <div class="page-header-left">
            <h1 class="page-title">연습 기록</h1>
            <p class="page-subtitle">회차별 연습 결과를 확인하세요</p>
          </div>
          <div class="page-header-actions">
            <button class="btn btn-secondary btn-sm" id="btn-export">내보내기</button>
            <label class="btn btn-secondary btn-sm" for="file-import" style="cursor:pointer">가져오기</label>
            <input type="file" id="file-import" accept=".json" class="visually-hidden" />
          </div>
        </div>

        <!-- 필터 바 -->
        <div class="history-filter">
          <select class="input history-filter-select" id="filter-script" aria-label="대본 필터">
            <option value="">전체 대본</option>
            ${[...opts.entries()].map(([id, title]) =>
              `<option value="${escapeHtml(id)}"${selectedScript === id ? ' selected' : ''}>${escapeHtml(title)}</option>`
            ).join('')}
          </select>
          <label class="history-demo-toggle">
            <input type="checkbox" id="toggle-demo"${(showDemo || isAutoDemoMode()) ? ' checked' : ''} />
            <span>데모 세션 포함</span>
          </label>
        </div>

        ${renderContent(filtered, cfg)}
      </div>`;

    bindEvents();

    if (filtered.length >= 2) {
      requestAnimationFrame(() => initChart(filtered, 'total', cfg));
    }
  }

  function renderContent(filtered, cfg) {
    const autoDemo = isAutoDemoMode();
    const hiddenDemoCount = (!showDemo && !autoDemo) ? getAll().filter(s => s.isDemo).length : 0;
    if (filtered.length === 0) return renderEmpty(hiddenDemoCount);

    const demoBanner = autoDemo ? `
      <div class="demo-banner" role="status">
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24"
             fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <circle cx="12" cy="12" r="10"/>
          <line x1="12" y1="8" x2="12" y2="12"/>
          <line x1="12" y1="16" x2="12.01" y2="16"/>
        </svg>
        <span>데모 기록을 보여주고 있어요. 직접 연습하면 내 기록으로 바뀌어요.</span>
        <a href="#/demo" class="btn-link">데모 체험하기</a>
      </div>` : '';

    if (filtered.length === 1) return `
      ${demoBanner}
      <div class="history-hint card">
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24"
             fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
          <line x1="18" y1="20" x2="18" y2="10"/>
          <line x1="12" y1="20" x2="12" y2="4"/>
          <line x1="6"  y1="20" x2="6"  y2="14"/>
        </svg>
        한 번 더 연습하면 변화 그래프가 보여요
      </div>
      ${renderSessionList(filtered)}`;

    return `
      ${demoBanner}
      ${renderChartSection(filtered, cfg)}
      ${renderSessionList(filtered)}`;
  }

  function renderEmpty(hiddenDemoCount = 0) {
    const demoNotice = hiddenDemoCount > 0
      ? `<p class="history-demo-notice">
           데모 기록 ${hiddenDemoCount}개는 숨겨져 있어요.
           <button class="btn-link" id="btn-show-demo">표시하기</button>
         </p>` : '';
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
        ${demoNotice}
        <a href="#/scripts" class="btn btn-primary">대본 목록으로</a>
      </div>`;
  }

  function renderChartSection(filtered, cfg) {
    const delta = buildDeltaText(filtered[0], filtered[1]);
    return `
      <div class="history-chart-card card" id="chart-section">
        <div class="card-header history-chart-header">
          <span class="history-chart-title">추이 그래프</span>
          <div class="metric-chips" role="tablist" aria-label="그래프 지표 선택">
            ${[
              { key: 'total',  label: '종합 점수' },
              { key: 'speed',  label: '말하기 속도' },
              { key: 'filler', label: '분당 군말' },
              { key: 'match',  label: '대본 충실도' },
            ].map(m => `
              <button class="chip${m.key === 'total' ? ' chip-active' : ''}"
                      role="tab" aria-selected="${m.key === 'total'}"
                      data-metric="${m.key}">${m.label}</button>`).join('')}
          </div>
        </div>
        <div class="history-chart-wrap">
          <canvas id="trend-chart" aria-label="연습 추이 그래프"></canvas>
        </div>
        ${delta ? `<div class="history-delta" id="history-delta">${delta}</div>` : ''}
      </div>`;
  }

  function josa(word, ga, i) {
    const code = word.charCodeAt(word.length - 1);
    if (code < 0xAC00 || code > 0xD7A3) return i;
    return (code - 0xAC00) % 28 === 0 ? ga : i;
  }

  function buildDeltaText(latest, prev) {
    if (!latest?.analysis || !prev?.analysis) return '';
    const la = latest.analysis, pa = prev.analysis;

    const comparisons = [
      {
        label:   '종합 점수',
        cur:     la.scores?.total ?? 0,
        prv:     pa.scores?.total ?? 0,
        better:  v => v > 0,
        format:  d => `${Math.abs(d)}점`,
      },
      {
        label:   '군말',
        cur:     la.fillers?.total ?? 0,
        prv:     pa.fillers?.total ?? 0,
        better:  v => v < 0,
        format:  d => `${Math.abs(d)}회`,
        invert:  true,
      },
      {
        label:   '대본 충실도',
        cur:     Math.round((la.overallMatchRate ?? 0) * 100),
        prv:     Math.round((pa.overallMatchRate ?? 0) * 100),
        better:  v => v > 0,
        format:  d => `${Math.abs(d)}%p`,
      },
    ];

    for (const c of comparisons) {
      const diff = c.cur - c.prv;
      if (diff === 0) continue;
      const improved = c.invert ? diff < 0 : diff > 0;
      const cls      = improved ? 'delta-good' : 'delta-neutral';
      const arrow    = improved ? '↑' : '↓';
      const verb     = improved ? '좋아졌어요' : '늘었어요';
      if (c.invert && diff > 0) {
        return `<span class="${cls}">${arrow} 지난번보다 ${c.label}${josa(c.label, '가', '이')} ${c.format(diff)} 늘었어요</span>`;
      }
      return `<span class="${cls}">${arrow} 지난번보다 ${c.label}${josa(c.label, '가', '이')} ${c.format(diff)} ${improved ? '좋아졌어요' : '늘었어요'}</span>`;
    }
    return '';
  }

  function renderSessionList(filtered) {
    return `
      <div class="session-list" id="session-list">
        ${filtered.map(s => renderSessionCard(s)).join('')}
      </div>`;
  }

  function renderSessionCard(session) {
    const score    = session.analysis?.scores?.total ?? session.analysis?.score?.total;
    const scoreStr = score != null ? String(score) : '—';
    const dur      = session.durationMs ? formatDuration(session.durationMs) : '—';
    const date     = new Date(session.startedAt).toLocaleDateString('ko-KR', {
      year: 'numeric', month: 'short', day: 'numeric',
    });
    const title    = session.scriptSnapshot?.title ?? session.scriptTitle ?? '알 수 없음';
    const isDemo   = session.isDemo ?? false;
    return `
      <div class="session-card card card-hoverable" data-session-id="${escapeHtml(session.id)}">
        <a href="#/report/${escapeHtml(session.id)}" class="session-card-link" aria-label="${escapeHtml(title)} 리포트 보기">
          <div class="session-score${score == null ? ' session-score--empty' : ''}" aria-label="점수 ${scoreStr}">${escapeHtml(scoreStr)}</div>
          <div class="session-info">
            <div class="session-title">
              ${escapeHtml(title)}
              ${isDemo ? '<span class="badge badge-info">데모</span>' : ''}
            </div>
            <div class="session-meta">
              <span>${date}</span>
              <span>소요 ${dur}</span>
              ${session.analysis?.fillers?.total != null
                ? `<span>군말 ${session.analysis.fillers.total}회</span>` : ''}
            </div>
          </div>
        </a>
        <button class="btn btn-ghost btn-sm session-delete-btn"
                aria-label="${escapeHtml(title)} 삭제"
                data-session-id="${escapeHtml(session.id)}">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24"
               fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/>
            <path d="M10 11v6"/><path d="M14 11v6"/>
          </svg>
        </button>
      </div>`;
  }

  // ── 이벤트 바인딩 ─────────────────────────────────────────────────────────
  function bindEvents() {
    // 필터
    document.getElementById('filter-script')?.addEventListener('change', e => {
      selectedScript = e.target.value;
      render();
    });
    document.getElementById('toggle-demo')?.addEventListener('change', e => {
      showDemo = e.target.checked;
      render();
    });
    document.getElementById('btn-show-demo')?.addEventListener('click', () => {
      showDemo = true;
      render();
    });

    // 지표 칩 (차트 전환)
    document.querySelectorAll('.metric-chips [data-metric]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.metric-chips [data-metric]').forEach(b => {
          b.classList.remove('chip-active');
          b.setAttribute('aria-selected', 'false');
        });
        btn.classList.add('chip-active');
        btn.setAttribute('aria-selected', 'true');
        const filtered = getFiltered();
        destroyChart();
        initChart(filtered, btn.dataset.metric, cfg);
      });
    });

    // 삭제 버튼
    document.querySelectorAll('.session-delete-btn').forEach(btn => {
      btn.addEventListener('click', async e => {
        e.preventDefault();
        e.stopPropagation();
        const id = btn.dataset.sessionId;
        const session = sessions.getById(id);
        if (!session) return;

        const confirmed = await showConfirm({
          title:        '연습 기록을 삭제할까요?',
          message:      '삭제한 기록은 복구할 수 없어요. 정말 삭제하시겠어요?',
          confirmLabel: '삭제',
          cancelLabel:  '취소',
          isDanger:     true,
        });
        if (!confirmed) return;

        sessions.delete(id);

        // 실행 취소 토스트 (5초)
        let undone = false;
        showToast(`기록이 삭제됐어요.`, 'info', {
          duration: 5000,
          action: {
            label: '실행 취소',
            fn: () => {
              undone = true;
              sessions.save(session);
              render();
            },
          },
        });

        render();
      });
    });

    // 내보내기
    document.getElementById('btn-export')?.addEventListener('click', () => {
      const json = sessions.exportAll();
      const blob = new Blob([json], { type: 'application/json' });
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement('a');
      a.href     = url;
      a.download = `말하기_연습기록_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });

    // 가져오기 (형식 검증)
    document.getElementById('file-import')?.addEventListener('change', e => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = ev => {
        const err = importWithValidation(ev.target.result);
        if (err) {
          showToast(`가져오기 실패: ${err}`, 'error');
        } else {
          render();
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });
  }

  // ── 가져오기 형식 검증 ────────────────────────────────────────────────────
  function importWithValidation(jsonString) {
    let incoming;
    try { incoming = JSON.parse(jsonString); }
    catch { return '유효한 JSON 파일이 아니에요.'; }

    if (!incoming || typeof incoming !== 'object')
      return '올바른 형식의 파일이 아니에요.';
    if (typeof incoming.version !== 'number')
      return '"version" 필드가 없어요. 말:하기 앱에서 내보낸 파일인지 확인해 주세요.';
    if (!Array.isArray(incoming.items))
      return '"items" 배열이 없어요.';

    for (const [i, item] of incoming.items.entries()) {
      if (!item.id)
        return `항목 #${i + 1}에 "id" 필드가 없어요.`;
      if (!item.startedAt)
        return `항목 #${i + 1}에 "startedAt" 필드가 없어요.`;
    }

    const ok = sessions.importAll(jsonString);
    if (!ok) return '가져오기 중 오류가 발생했어요.';
    showToast(`${incoming.items.length}개 기록을 가져왔어요.`, 'success');
    return null;
  }

  // ── Chart.js 추이 그래프 ─────────────────────────────────────────────────
  function initChart(filtered, metric, cfg) {
    const canvas = document.getElementById('trend-chart');
    if (!canvas || !window.Chart) return;

    const recent  = filtered.slice(0, 10).reverse(); // 오래된 순
    const labels  = recent.map(s =>
      new Date(s.startedAt).toLocaleDateString('ko-KR', { month: 'short', day: 'numeric' })
    );

    const getTokenColor = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
    const accent = getTokenColor('--c-accent');
    const border = getTokenColor('--c-border');
    const text2  = getTokenColor('--c-text-2');
    const success= getTokenColor('--c-success');
    const warning= getTokenColor('--c-warning');
    const minSpm = cfg.speed?.minSpm ?? 250;
    const maxSpm = cfg.speed?.maxSpm ?? 350;

    let data, yLabel, yMin, yMax, extraDatasets = [];

    switch (metric) {
      case 'speed': {
        data   = recent.map(s => s.analysis?.spm ?? null);
        yLabel = '음절/분';
        yMin   = 100;
        yMax   = 500;
        // 적정 범위 띠
        extraDatasets = [
          {
            label: '범위 상한',
            data: recent.map(() => maxSpm),
            borderColor: 'transparent',
            backgroundColor: 'rgba(0,0,0,0)',
            pointRadius: 0,
            fill: false,
          },
          {
            label: '적정 범위',
            data: recent.map(() => minSpm),
            borderColor: 'transparent',
            backgroundColor: `${success}22`,
            pointRadius: 0,
            fill: '-1',
          },
        ];
        break;
      }
      case 'filler': {
        data   = recent.map(s => {
          const t = s.analysis?.fillers?.total ?? 0;
          const m = s.analysis?.speakMinutes   ?? 1;
          return m > 0 ? parseFloat((t / m).toFixed(2)) : 0;
        });
        yLabel = '회/분';
        yMin   = 0;
        yMax   = undefined;
        break;
      }
      case 'match': {
        data   = recent.map(s => Math.round((s.analysis?.overallMatchRate ?? 0) * 100));
        yLabel = '%';
        yMin   = 0;
        yMax   = 100;
        break;
      }
      default: {
        data   = recent.map(s => s.analysis?.scores?.total ?? s.analysis?.score?.total ?? null);
        yLabel = '점';
        yMin   = 0;
        yMax   = 100;
      }
    }

    trendChart = new Chart(canvas.getContext('2d'), {
      type: 'line',
      data: {
        labels,
        datasets: [
          ...extraDatasets,
          {
            label: yLabel,
            data,
            borderColor: accent,
            backgroundColor: `${accent}22`,
            borderWidth: 2,
            pointBackgroundColor: accent,
            pointRadius: 4,
            pointHoverRadius: 6,
            tension: 0.3,
            fill: extraDatasets.length === 0,
            spanGaps: true,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: ctx => `${ctx.dataset.label}: ${ctx.parsed.y ?? '—'}`,
            },
          },
        },
        scales: {
          x: {
            ticks: { color: text2, font: { size: 11 } },
            grid: { color: border },
          },
          y: {
            min: yMin,
            max: yMax,
            ticks: { color: text2, font: { size: 11 } },
            grid: { color: border },
          },
        },
      },
    });
  }

  // ── cleanup ───────────────────────────────────────────────────────────────
  window._pageCleanup = destroyChart;

  render();
}
