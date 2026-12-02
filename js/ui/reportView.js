/**
 * reportView.js — 결과 리포트 화면 (4단계 완성)
 * Chart.js 게이지·타이밍 차트, 군말/대본 비교/자막 타임라인 등 전체 구현
 */

import { sessions }                      from '../store.js';
import { escapeHtml, formatDuration, formatSeconds } from '../utils/korean.js';
import { SPEED_SPM_MIN, SPEED_SPM_MAX, SCORE_WEIGHTS, FILLER_INSTANT, FILLER_HABIT, TIMING_RATIO_OVER, TIMING_RATIO_UNDER } from '../utils/constants.js';
import { analyzeSession }               from '../analysis/index.js';

const isDebug = new URLSearchParams(location.search).get('debug') === '1';

// ── 진입점 ────────────────────────────────────────────────────────────────────

export function renderReport(container, params) {
  document.body.classList.remove('rehearsal-mode');

  const id      = params?.id;
  const session = sessions.getById(id);

  if (!session || !session.analysis) {
    container.innerHTML = `
      <div class="page">
        <div class="empty-state">
          <div class="empty-state-icon">
            <svg xmlns="http://www.w3.org/2000/svg" width="52" height="52" viewBox="0 0 24 24"
                 fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
              <polyline points="14 2 14 8 20 8"/>
              <line x1="12" y1="11" x2="12" y2="17"/><line x1="9" y1="14" x2="15" y2="14"/>
            </svg>
          </div>
          <h3 class="empty-state-title">리포트를 찾을 수 없어요</h3>
          <p class="empty-state-desc">삭제되었거나 아직 분석이 완료되지 않은 세션이에요.</p>
          <a href="#/history" class="btn btn-primary">기록 목록으로</a>
        </div>
      </div>`;
    return;
  }

  const a       = session.analysis;
  const sc      = a.scores;
  const snap    = session.scriptSnapshot ?? {};
  const title   = snap.title ?? '알 수 없는 대본';
  const dateStr = new Date(session.startedAt).toLocaleDateString('ko-KR', { year:'numeric', month:'long', day:'numeric' });
  const durStr  = formatDuration(session.durationMs);

  container.innerHTML = buildHtml({ session, a, sc, title, dateStr, durStr, isDemo: session.isDemo ?? false });

  // 차트·인터랙션 초기화 (다음 프레임: DOM 완성 후)
  requestAnimationFrame(() => {
    initScoreGauge(sc.total);
    initTimingChart(a.slideTimingData ?? [], snap.slides ?? []);
    initScriptCompare();
    initTabNav();
    initThemeObserver();
    if (isDebug) initDebugMode(session);
  });

  window._pageCleanup = destroyCharts;
}

// ── HTML 빌드 ─────────────────────────────────────────────────────────────────

function buildHtml({ session, a, sc, title, dateStr, durStr, isDemo }) {
  const verdict = getVerdict(sc.total);
  const totalPauseSec = (a.pauses ?? []).reduce((s, p) => s + (p.endMs - p.startMs), 0) / 1000;
  const omitCount  = countSentencesByStatus(a.slideMatchResults, 'omit');
  const paraCount  = countSentencesByStatus(a.slideMatchResults, 'paraphrase');

  return `
<div class="page page-report" id="report-root">

  ${isDemo ? `<div class="report-demo-banner">
    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24"
         fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
      <polygon points="5 3 19 12 5 21 5 3"/>
    </svg>
    데모 세션 — 기록 통계에서 제외됩니다
    <a href="#/scripts" class="report-demo-banner-link">직접 연습하러 가기 →</a>
  </div>` : ''}

  <!-- 탭 내비게이션 (sticky) -->
  <nav class="report-tabs" aria-label="리포트 섹션" id="report-tabs">
    <a class="report-tab is-active" href="#sec-overview" data-sec="sec-overview" aria-current="true">개요</a>
    <a class="report-tab" href="#sec-metrics" data-sec="sec-metrics">지표</a>
    <a class="report-tab" href="#sec-transcript" data-sec="sec-transcript">자막</a>
    <a class="report-tab" href="#sec-compare" data-sec="sec-compare">대본 비교</a>
    <a class="report-tab" href="#sec-timing" data-sec="sec-timing">슬라이드 시간</a>
  </nav>

  <!-- ① 개요 (Hero + Top3) -->
  <section id="sec-overview" class="report-section report-section--first">
    <div class="report-hero">
      <!-- 원형 게이지 -->
      <div class="report-gauge-wrap" aria-label="종합 점수">
        <canvas id="score-gauge" width="180" height="180"></canvas>
        <div class="report-gauge-center" aria-hidden="true">
          <span class="report-gauge-num" id="score-counter">0</span>
          <span class="report-gauge-denom">/ 100</span>
        </div>
      </div>
      <!-- 메타 정보 -->
      <div class="report-hero-body">
        <p class="report-verdict">${escapeHtml(verdict)}</p>
        <div class="report-meta">
          <span class="report-meta-item">
            <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24"
                 fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
              <polyline points="14 2 14 8 20 8"/>
            </svg>
            ${escapeHtml(title)}
          </span>
          <span class="report-meta-item">
            <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24"
                 fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/>
              <line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
            </svg>
            ${escapeHtml(dateStr)}
            ${isDemo ? '<span class="badge badge-info" style="margin-left:4px">데모</span>' : ''}
          </span>
          <span class="report-meta-item">
            <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24"
                 fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
            </svg>
            ${escapeHtml(durStr)}
          </span>
        </div>
      </div>
    </div>

    <!-- 항목별 점수 막대 -->
    <div class="score-breakdown" aria-label="항목별 점수">
      ${buildScoreBars(sc)}
    </div>

    <!-- 가장 먼저 고칠 점 3가지 -->
    ${a.coaching?.length ? `
    <div class="report-issues">
      <h2 class="report-sub-title">
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24"
             fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/>
          <line x1="12" y1="16" x2="12.01" y2="16"/>
        </svg>
        가장 먼저 고칠 점
      </h2>
      <div class="issues-list">
        ${a.coaching.map((tip, i) => buildIssueCard(tip, i)).join('')}
      </div>
    </div>` : ''}
  </section>

  <!-- ② 지표 카드 5개 -->
  <section id="sec-metrics" class="report-section">
    <h2 class="report-section-title">세부 지표</h2>
    <div class="metrics-grid">
      ${buildSpeedCard(a.spm, sc.speed)}
      ${buildFillerCard(a.fillers, sc.filler, a.speakMinutes, isDemo ? 0 : a.estimatedFillerCount, session.settingsSnapshot?.estimatedFiller)}
      ${buildPauseCard(a.pauses, sc.pause, totalPauseSec)}
      ${buildScriptCard(a.overallMatchRate, sc.scriptMatch, omitCount, paraCount)}
      ${buildTimingCard(a.slideTimingData, sc.timing, session.durationMs)}
    </div>
  </section>

  <!-- ③ 자막 타임라인 -->
  <section id="sec-transcript" class="report-section">
    <h2 class="report-section-title">자막 타임라인</h2>
    <div class="transcript-wrap">
      ${buildTranscript(session.transcript ?? [], a.pauses ?? [], a.fillers)}
    </div>
  </section>

  <!-- ④ 대본 비교 -->
  <section id="sec-compare" class="report-section">
    <h2 class="report-section-title">대본 비교</h2>
    <div class="compare-wrap">
      <div class="compare-controls">
        <div class="compare-legend" role="list">
          <span class="compare-legend-item" role="listitem">
            <span class="compare-dot dot-match" aria-hidden="true"></span>일치
          </span>
          <span class="compare-legend-item" role="listitem">
            <span class="compare-dot dot-paraphrase" aria-hidden="true"></span>바꿔 말함
          </span>
          <span class="compare-legend-item" role="listitem">
            <span class="compare-dot dot-omit" aria-hidden="true"></span>누락
          </span>
          <span class="compare-legend-item" role="listitem">
            <span class="compare-dot dot-improv" aria-hidden="true"></span>즉흥 발언
          </span>
        </div>
        <div class="compare-filter" role="group" aria-label="필터">
          <button class="compare-filter-btn is-active" data-filter="all">전체</button>
          <button class="compare-filter-btn" data-filter="omit">누락만</button>
          <button class="compare-filter-btn" data-filter="paraphrase">바꿔 말함만</button>
        </div>
      </div>
      <div class="compare-body" id="compare-body">
        ${buildScriptCompare(a.slideMatchResults ?? [], session.transcript ?? [], session.scriptSnapshot)}
      </div>
    </div>
  </section>

  <!-- ⑤ 슬라이드별 시간 (Chart.js) -->
  <section id="sec-timing" class="report-section">
    <h2 class="report-section-title">슬라이드별 시간</h2>
    <div class="timing-chart-legend">
      <span class="tcl-item"><span class="tcl-swatch tcl-swatch--bar"></span>실제 시간</span>
      <span class="tcl-item"><span class="tcl-swatch tcl-swatch--line"></span>목표</span>
    </div>
    <div class="timing-chart-wrap">
      <canvas id="timing-chart" aria-label="슬라이드별 소요 시간 차트"></canvas>
    </div>
  </section>

  <!-- 하단 액션 -->
  <div class="report-actions-bottom">
    <a href="#/rehearsal/${session.scriptId ?? ''}" class="btn btn-primary">
      <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24"
           fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
        <polygon points="5 3 19 12 5 21 5 3"/>
      </svg>
      다시 연습하기
    </a>
    <a href="#/scripts/${session.scriptId ?? ''}/edit" class="btn btn-secondary">
      <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24"
           fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
        <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
      </svg>
      대본 수정하기
    </a>
    <a href="#/history" class="btn btn-ghost">
      <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24"
           fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
        <path d="M3 3h7l1 9h9l-1.5-6H9"/><circle cx="9" cy="20" r="1"/><circle cx="20" cy="20" r="1"/>
      </svg>
      기록 보기
    </a>
    <button class="btn btn-ghost" onclick="window.print()" aria-label="인쇄 또는 PDF로 저장">
      <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24"
           fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
        <polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/>
        <rect x="6" y="14" width="12" height="8"/>
      </svg>
      PDF로 저장
    </button>
  </div>

  ${isDebug ? `
  <div class="debug-toolbar" id="debug-toolbar" style="margin:16px 0;padding:12px 16px;background:var(--c-surface-raised);border:1px solid var(--c-border);border-radius:8px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
    <span style="font-size:11px;color:var(--c-text-3);font-weight:600;letter-spacing:.05em">DEBUG</span>
    <button class="btn btn-ghost" id="debug-reanalyze" style="font-size:12px">재분석</button>
    <button class="btn btn-ghost" id="debug-export" style="font-size:12px">fixture로 내보내기 (JSON)</button>
  </div>` : ''}

</div>`;
}

// ── 점수 막대 ─────────────────────────────────────────────────────────────────

function buildScoreBars(sc) {
  const items = [
    { key: 'speed',       label: '말하기 속도', max: SCORE_WEIGHTS.speed,       val: sc.speed },
    { key: 'filler',      label: '군말',        max: SCORE_WEIGHTS.filler,      val: sc.filler },
    { key: 'pause',       label: '멈춤',        max: SCORE_WEIGHTS.pause,       val: sc.pause },
    { key: 'scriptMatch', label: '대본 충실도', max: SCORE_WEIGHTS.scriptMatch, val: sc.scriptMatch },
    { key: 'timing',      label: '시간 준수',   max: SCORE_WEIGHTS.timing,      val: sc.timing },
  ];
  return `
    <div class="score-bars">
      ${items.map(it => {
        const pct   = it.max > 0 ? Math.round(it.val / it.max * 100) : 0;
        const color = pct >= 80 ? 'bar-good' : pct >= 50 ? 'bar-mid' : 'bar-low';
        return `
          <div class="score-bar-row">
            <span class="score-bar-label">${it.label}</span>
            <div class="score-bar-track" role="progressbar" aria-valuenow="${it.val}"
                 aria-valuemin="0" aria-valuemax="${it.max}" aria-label="${it.label} ${it.val}점">
              <div class="score-bar-fill ${color}" style="width:${pct}%"></div>
            </div>
            <span class="score-bar-val">${it.val}<span class="score-bar-max">/${it.max}</span></span>
          </div>`;
      }).join('')}
      <div class="score-bars-total">
        <span>종합</span>
        <span class="score-bars-total-val">${sc.total}<span class="score-bar-max">/100</span></span>
      </div>
    </div>`;
}

// ── 이슈 카드 ─────────────────────────────────────────────────────────────────

const AREA_ICONS = {
  speed:  `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14M12 5l7 7-7 7"/></svg>`,
  filler: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`,
  pause:  `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>`,
  script: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`,
  timing: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`,
};
const AREA_LABELS = { speed:'속도', filler:'군말', pause:'멈춤', script:'대본', timing:'시간' };
const AREA_SECTION = { speed:'sec-metrics', filler:'sec-metrics', pause:'sec-metrics', script:'sec-compare', timing:'sec-timing' };

function buildIssueCard(tip, i) {
  return `
    <div class="issue-card">
      <span class="issue-num" aria-hidden="true">${i + 1}</span>
      <div class="issue-body">
        <span class="issue-area-badge">
          ${AREA_ICONS[tip.area] ?? ''}
          ${escapeHtml(AREA_LABELS[tip.area] ?? tip.area)}
        </span>
        <p class="issue-text">${escapeHtml(tip.message)}</p>
        <a href="#${AREA_SECTION[tip.area] ?? 'sec-metrics'}" class="issue-link">자세히 보기 →</a>
      </div>
    </div>`;
}

// ── 지표 카드들 ───────────────────────────────────────────────────────────────

function buildSpeedCard(spm, score) {
  const min = SPEED_SPM_MIN, max = SPEED_SPM_MAX;
  const rangeLo = 150, rangeHi = 500;
  const clamp = v => Math.max(rangeLo, Math.min(rangeHi, v));
  const pct    = v => ((clamp(v) - rangeLo) / (rangeHi - rangeLo) * 100).toFixed(1);

  const inRange = spm >= min && spm <= max;
  const status  = spm < min ? '느림' : spm > max ? '빠름' : '적정';
  const desc    = inRange
    ? `적정 범위(${min}~${max}) 내 발화 속도예요.`
    : spm < min
      ? `목표 하한(${min}음절/분)보다 ${min - spm}음절 느려요.`
      : `목표 상한(${max}음절/분)보다 ${spm - max}음절 빨라요.`;

  return `
    <div class="metric-card-full" id="metric-speed">
      <div class="mc-header">
        <div class="mc-icon mc-icon--speed" aria-hidden="true">${AREA_ICONS.speed}</div>
        <h3 class="mc-title">말하기 속도</h3>
        <span class="mc-score">${score}<span class="mc-score-max">/${SCORE_WEIGHTS.speed}</span></span>
      </div>
      <div class="mc-body">
        <div class="speed-bar-wrap" aria-label="속도 범위 표시">
          <div class="speed-bar-track">
            <div class="speed-bar-range"
                 style="left:${pct(min)}%;width:${pct(max) - pct(min)}%;"></div>
            <div class="speed-bar-marker" style="left:${pct(spm)}%"
                 title="${spm} 음절/분"></div>
          </div>
          <div class="speed-bar-labels">
            <span>느림</span><span>적정 (${min}~${max})</span><span>빠름</span>
          </div>
        </div>
        <p class="mc-value">${spm} <span class="mc-unit">음절/분</span>
          <span class="badge ${inRange ? 'badge-success' : 'badge-warning'} mc-badge">${status}</span>
        </p>
        <p class="mc-desc">${escapeHtml(desc)}</p>
      </div>
    </div>`;
}

function buildFillerCard(fillers, score, speakMinutes, estimatedFillerCount, estSetting) {
  if (!fillers) return '';
  const perMin   = speakMinutes > 0 ? (fillers.total / speakMinutes).toFixed(1) : '—';
  const instAll  = sortObjAll(fillers.instants ?? {});
  const habAll   = sortObjAll(fillers.habits   ?? {});
  const showEst  = estSetting?.enabled !== false && estimatedFillerCount > 0;
  return `
    <div class="metric-card-full" id="metric-filler">
      <div class="mc-header">
        <div class="mc-icon mc-icon--filler" aria-hidden="true">${AREA_ICONS.filler}</div>
        <h3 class="mc-title">군말</h3>
        <span class="mc-score">${score}<span class="mc-score-max">/${SCORE_WEIGHTS.filler}</span></span>
      </div>
      <div class="mc-body">
        <p class="mc-value">${fillers.total} <span class="mc-unit">회</span>
          <span class="mc-secondary">· 분당 ${perMin}회</span></p>
        ${instAll.length ? `<div class="filler-group">
          <span class="filler-group-label">군말</span>
          ${instAll.map(([w,c]) => `<span class="filler-chip filler-instant">${escapeHtml(w)} <strong>${c}</strong></span>`).join('')}
        </div>` : ''}
        ${habAll.length ? `<div class="filler-group">
          <span class="filler-group-label">습관어</span>
          ${habAll.map(([w,c]) => `<span class="filler-chip filler-habit">${escapeHtml(w)} <strong>${c}</strong></span>`).join('')}
        </div>` : ''}
        ${showEst ? `<p class="mc-estimated-filler">
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24"
               fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/>
            <line x1="12" y1="16" x2="12.01" y2="16"/>
          </svg>
          추정 군말 ${estimatedFillerCount}회 <span class="mc-exp-label">(실험 기능)</span>
        </p>` : ''}
      </div>
    </div>`;
}

function buildPauseCard(pauses, score, totalSec) {
  const count = pauses?.length ?? 0;
  const avgSec = count > 0 ? (totalSec / count).toFixed(1) : '—';
  return `
    <div class="metric-card-full" id="metric-pause">
      <div class="mc-header">
        <div class="mc-icon mc-icon--pause" aria-hidden="true">${AREA_ICONS.pause}</div>
        <h3 class="mc-title">멈춤</h3>
        <span class="mc-score">${score}<span class="mc-score-max">/${SCORE_WEIGHTS.pause}</span></span>
      </div>
      <div class="mc-body">
        <p class="mc-value">${count} <span class="mc-unit">회</span>
          <span class="mc-secondary">· 총 ${totalSec.toFixed(1)}초</span></p>
        <p class="mc-desc">2초 이상 침묵 ${count}회, 평균 ${avgSec}초</p>
      </div>
    </div>`;
}

function buildScriptCard(rate, score, omitCount, paraCount) {
  const pct = Math.round((rate ?? 0) * 100);
  return `
    <div class="metric-card-full" id="metric-script">
      <div class="mc-header">
        <div class="mc-icon mc-icon--script" aria-hidden="true">${AREA_ICONS.script}</div>
        <h3 class="mc-title">대본 충실도</h3>
        <span class="mc-score">${score}<span class="mc-score-max">/${SCORE_WEIGHTS.scriptMatch}</span></span>
      </div>
      <div class="mc-body">
        <p class="mc-value">${pct}<span class="mc-unit">%</span></p>
        <p class="mc-desc">${omitCount}문장 누락 · ${paraCount}문장 바꿔 말함</p>
      </div>
    </div>`;
}

function buildTimingCard(slideTimings, score, durationMs) {
  const totalTarget = (slideTimings ?? []).reduce((s, t) => s + (t.targetSeconds ?? 0), 0);
  const actual = Math.round(durationMs / 1000);
  const diff   = actual - totalTarget;
  const diffStr = diff >= 0 ? `+${diff}초` : `${diff}초`;

  // 목표 대비 가장 많이 벗어난 슬라이드 1-2개 계산
  const worstSlides = (slideTimings ?? [])
    .map((t, i) => {
      const target = t.targetSeconds ?? 0;
      if (!target) return null;
      const a    = Math.round((t.durationMs ?? 0) / 1000);
      const pct  = Math.round((a / target - 1) * 100);
      return { idx: i, actual: a, target, pct };
    })
    .filter(Boolean)
    .sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct))
    .slice(0, 2);

  const worstHtml = worstSlides.length
    ? worstSlides.map(w => {
        const sign = w.pct > 0 ? '+' : '';
        return `<span class="mc-timing-slide">슬라이드 ${w.idx + 1}: 목표 대비 <strong>${sign}${w.pct}%</strong> (${w.actual}초 / ${w.target}초)</span>`;
      }).join('')
    : '';

  return `
    <div class="metric-card-full" id="metric-timing">
      <div class="mc-header">
        <div class="mc-icon mc-icon--timing" aria-hidden="true">${AREA_ICONS.timing}</div>
        <h3 class="mc-title">시간 준수</h3>
        <span class="mc-score">${score}<span class="mc-score-max">/${SCORE_WEIGHTS.timing}</span></span>
      </div>
      <div class="mc-body">
        <p class="mc-value">${formatSeconds(actual)} <span class="mc-secondary">/ 목표 ${formatSeconds(totalTarget)}</span></p>
        <p class="mc-desc">목표 대비 <strong>${diffStr}</strong></p>
        ${worstHtml ? `<div class="mc-timing-slides">${worstHtml}</div>` : ''}
      </div>
    </div>`;
}

// ── 자막 타임라인 ──────────────────────────────────────────────────────────────

function buildTranscript(transcript, pauses, fillers) {
  if (!transcript.length) return '<p class="text-sm text-3">자막 데이터가 없어요.</p>';

  const fillerWords = [...(FILLER_INSTANT ?? []), ...(FILLER_HABIT ?? [])];

  // 슬라이드별 그룹
  const bySlide = {};
  for (const seg of transcript) {
    const si = seg.slideIndex ?? 0;
    if (!bySlide[si]) bySlide[si] = [];
    bySlide[si].push(seg);
  }

  return Object.entries(bySlide).map(([si, segs]) => {
    const slideStart = segs[0]?.startMs ?? 0;
    const slideEnd   = segs[segs.length - 1]?.endMs ?? segs[segs.length - 1]?.startMs ?? 0;

    const rows = segs.flatMap(seg => {
      // 이 세그먼트 직전 멈춤 체크
      const prevEnd = segs[segs.indexOf(seg) - 1]?.endMs;
      const pauseChips = prevEnd ? pauses
        .filter(p => p.startMs >= prevEnd && p.endMs <= seg.startMs)
        .map(p => {
          const sec = ((p.endMs - p.startMs) / 1000).toFixed(1);
          return `<span class="transcript-pause" aria-label="멈춤 ${sec}초">
            ⏸ <span>${sec}초</span></span>`;
        }).join('') : '';

      const tokens = seg.text.split(/\s+/);
      const highlighted = tokens.map(tok => {
        const clean = tok.replace(/[.,!?…·~\-:;"'()\[\]{}/\\]/g, '');
        const isFiller = fillerWords.includes(clean);
        return isFiller
          ? `<mark class="transcript-filler" aria-label="군말: ${escapeHtml(clean)}">${escapeHtml(tok)}</mark>`
          : escapeHtml(tok);
      }).join(' ');

      return `
        ${pauseChips}
        <div class="transcript-row">
          <span class="transcript-time">${formatDuration(seg.startMs)}</span>
          <span class="transcript-text">${highlighted}</span>
        </div>`;
    }).join('');

    return `
      <div class="transcript-slide">
        <div class="transcript-slide-header">
          <span class="transcript-slide-label">슬라이드 ${Number(si) + 1}</span>
          <span class="transcript-slide-range text-xs text-3">${formatDuration(slideStart)}–${formatDuration(slideEnd)}</span>
        </div>
        ${rows}
      </div>`;
  }).join('');
}

// ── 대본 비교 ──────────────────────────────────────────────────────────────────

function buildScriptCompare(slideMatchResults, transcript, snap) {
  if (!slideMatchResults.length) return '<p class="text-sm text-3">비교 데이터가 없어요.</p>';

  const slideTexts = (snap?.content ?? '').split(/^[ \t]*---[ \t]*$/m).map(s => s.trim());

  // 슬라이드별 발화 텍스트 (paraphrase 클릭 시 보여줄 용)
  const spokenBySlide = {};
  for (const seg of transcript) {
    const si = seg.slideIndex ?? 0;
    if (!spokenBySlide[si]) spokenBySlide[si] = [];
    spokenBySlide[si].push(seg.text);
  }

  return slideMatchResults.map((res, si) => {
    const slideLabel = `슬라이드 ${si + 1}`;
    const rows = res.sentences.map((s, sentIdx) => {
      let cls, icon, detail = '';
      if (s.status === 'match') {
        cls  = 'compare-sent--match';
        icon = `<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24"
                   fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true">
                   <polyline points="20 6 9 17 4 12"/></svg>`;
      } else if (s.status === 'paraphrase') {
        cls  = 'compare-sent--paraphrase';
        icon = `<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24"
                   fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
                   <path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/>
                   <path d="M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>`;
        // matchedSpan이 있으면 실제 매칭된 구간만, 없으면 슬라이드 발화 전체
        const spokenDisplay = s.matchedSpan
          ? s.matchedSpan
          : (spokenBySlide[si] ?? []).join(' ').slice(0, 120);
        const truncated = spokenDisplay.length > 120;
        detail = `<div class="compare-spoken" id="compare-spoken-${si}-${sentIdx}" hidden>
          <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24"
               fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
          </svg>
          실제 발화: <em>${escapeHtml(spokenDisplay.slice(0, 120))}${truncated ? '…' : ''}</em>
        </div>`;
      } else {
        cls  = 'compare-sent--omit';
        icon = `<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24"
                   fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
                   <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
      }

      const paraphraseToggle = s.status === 'paraphrase'
        ? `<button class="compare-toggle" data-target="compare-spoken-${si}-${sentIdx}" aria-expanded="false">실제 발화 보기</button>`
        : '';

      return `
        <div class="compare-sent ${cls}" data-status="${s.status}">
          <span class="compare-icon" aria-label="${s.status === 'match' ? '일치' : s.status === 'paraphrase' ? '바꿔 말함' : '누락'}">${icon}</span>
          <div class="compare-sent-body">
            <span class="compare-sent-text">${escapeHtml(s.script)}</span>
            ${paraphraseToggle}
            ${detail}
          </div>
        </div>`;
    }).join('');

    const improvText = (res.improvisedWords ?? []).join(' ').trim();
    const improv = res.improvised
      ? `<div class="compare-improv">
          <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24"
               fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
          </svg>
          <span>즉흥 발언 감지</span>
          ${improvText ? `<blockquote class="compare-improv-quote">"${escapeHtml(improvText.slice(0, 100))}${improvText.length > 100 ? '…' : ''}"</blockquote>` : ''}
        </div>` : '';

    return `
      <div class="compare-slide" data-slide="${si}">
        <div class="compare-slide-header">${slideLabel}</div>
        ${rows}
        ${improv}
      </div>`;
  }).join('');
}

// ── Chart.js 게이지 ───────────────────────────────────────────────────────────

let scoreChart = null, timingChart = null;

function getTokenColor(varName) {
  return getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
}

function initScoreGauge(total) {
  const canvas = document.getElementById('score-gauge');
  if (!canvas || !window.Chart) return;

  const color  = total >= 75 ? getTokenColor('--c-success') : total >= 50 ? getTokenColor('--c-warning') : getTokenColor('--c-danger');
  const border = getTokenColor('--c-border');

  if (scoreChart) scoreChart.destroy();
  scoreChart = new Chart(canvas.getContext('2d'), {
    type: 'doughnut',
    data: {
      datasets: [{
        data: [total, 100 - total],
        backgroundColor: [color, border],
        borderWidth: 0,
        borderRadius: [4, 0],
      }],
    },
    options: {
      rotation: -135,
      circumference: 270,
      cutout: '78%',
      animation: {
        duration: 900,
        easing: 'easeOutQuart',
        onProgress(anim) {
          const el = document.getElementById('score-counter');
          if (el) el.textContent = Math.round(anim.currentStep / anim.numSteps * total);
        },
        onComplete() {
          const el = document.getElementById('score-counter');
          if (el) el.textContent = total;
        },
      },
      plugins: { legend: { display: false }, tooltip: { enabled: false } },
    },
  });
}

// ── Chart.js 타이밍 ───────────────────────────────────────────────────────────

function initTimingChart(slideTimingData, slides) {
  const canvas = document.getElementById('timing-chart');
  if (!canvas || !window.Chart || !slideTimingData.length) return;

  const labels  = slideTimingData.map((_, i) => `슬라이드 ${i + 1}`);
  const actuals = slideTimingData.map(s => Math.round(s.durationMs / 1000));
  const targets = slides.map(s => s.targetSeconds ?? 0);

  const accent   = getTokenColor('--c-accent');
  const warn     = getTokenColor('--c-warning');
  const surface2 = getTokenColor('--c-surface-raised');
  const text3    = getTokenColor('--c-text-3');
  const text1    = getTokenColor('--c-text-1');

  const barColors = actuals.map((a, i) => {
    if (!targets[i]) return accent;
    const ratio = a / targets[i];
    return ratio >= TIMING_RATIO_OVER || ratio <= TIMING_RATIO_UNDER ? warn : accent;
  });

  // 커스텀 플러그인: 각 막대 행에 목표 위치 세로선 직접 그리기
  const targetLinePlugin = {
    id: 'targetLine',
    afterDatasetsDraw(chart) {
      const { ctx, scales: { y: yScale, x: xScale } } = chart;
      const targetData = chart._targetData;
      if (!targetData?.length) return;
      const warnColor = getTokenColor('--c-warning');
      ctx.save();
      targetData.forEach((target, i) => {
        if (!target) return;
        const x       = xScale.getPixelForValue(target);
        const yCenter = yScale.getPixelForValue(i);
        ctx.beginPath();
        ctx.moveTo(x, yCenter - 14);
        ctx.lineTo(x, yCenter + 14);
        ctx.strokeStyle = warnColor;
        ctx.lineWidth   = 2.5;
        ctx.stroke();
      });
      ctx.restore();
    },
  };

  // 컨테이너 높이를 차트 생성 전에 설정 (Chart.js가 초기화 시 높이를 읽음)
  canvas.parentElement.style.height = `${Math.max(200, slideTimingData.length * 52 + 60)}px`;

  if (timingChart) timingChart.destroy();
  timingChart = new Chart(canvas.getContext('2d'), {
    type: 'bar',
    plugins: [targetLinePlugin],
    data: {
      labels,
      datasets: [{
        label: '실제 (초)',
        data:  actuals,
        backgroundColor: barColors,
        borderRadius: 4,
        barThickness: 22,
      }],
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 600 },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const target = targets[ctx.dataIndex];
              return target
                ? ` 실제 ${ctx.formattedValue}초 / 목표 ${target}초`
                : ` 실제 ${ctx.formattedValue}초`;
            },
          },
        },
      },
      scales: {
        x: {
          ticks: { color: text3 },
          grid:  { color: surface2 },
        },
        y: {
          ticks: { color: text1, font: { size: 13 } },
          grid:  { display: false },
        },
      },
    },
  });
  timingChart._targetData = targets;
  timingChart.resize();

  const beforePrintFn = () => { if (timingChart) timingChart.update({ duration: 0 }); };
  window.removeEventListener('beforeprint', canvas._beforePrintHandler);
  window.addEventListener('beforeprint', beforePrintFn);
  canvas._beforePrintHandler = beforePrintFn;
}

function destroyCharts() {
  const c = document.getElementById('timing-chart');
  if (c?._beforePrintHandler) window.removeEventListener('beforeprint', c._beforePrintHandler);
  if (scoreChart) { scoreChart.destroy(); scoreChart = null; }
  if (timingChart) { timingChart.destroy(); timingChart = null; }
}

// ── 테마 변경 감지 → 차트 갱신 ────────────────────────────────────────────────

let themeObserver = null;
function initThemeObserver() {
  themeObserver?.disconnect();
  themeObserver = new MutationObserver(() => {
    const root   = document.getElementById('report-root');
    const sess   = root?._session;
    if (!sess) return;
    const a      = sess.analysis;
    initScoreGauge(a.scores.total);
    initTimingChart(a.slideTimingData ?? [], sess.scriptSnapshot?.slides ?? []);
  });
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  // report-root에 session 참조 붙이기
  const root = document.getElementById('report-root');
  const id   = location.hash.split('/').pop();
  if (root) root._session = sessions.getById(id);
}

// ── 탭 내비게이션 ─────────────────────────────────────────────────────────────

function initTabNav() {
  const tabs = document.querySelectorAll('.report-tab');
  const secs = [...document.querySelectorAll('.report-section')];

  tabs.forEach(tab => {
    tab.addEventListener('click', e => {
      e.preventDefault();
      const target = document.getElementById(tab.dataset.sec);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  if (!secs.length || !tabs.length) return;

  const io = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        tabs.forEach(t => {
          const active = t.dataset.sec === entry.target.id;
          t.classList.toggle('is-active', active);
          if (active) t.setAttribute('aria-current', 'true');
          else t.removeAttribute('aria-current');
        });
      }
    });
  }, { rootMargin: '-20% 0px -70% 0px', threshold: 0 });

  secs.forEach(s => io.observe(s));
}

// ── 대본 비교 필터 + 토글 ────────────────────────────────────────────────────

function initScriptCompare() {
  document.querySelectorAll('.compare-filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.compare-filter-btn').forEach(b => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      const filter = btn.dataset.filter;
      document.querySelectorAll('.compare-sent').forEach(el => {
        const show = filter === 'all' || el.dataset.status === filter;
        el.style.display = show ? '' : 'none';
      });
    });
  });

  document.querySelectorAll('.compare-toggle').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.target);
      if (!target) return;
      const expanded = target.hidden;
      target.hidden = !expanded;
      btn.setAttribute('aria-expanded', String(expanded));
      btn.textContent = expanded ? '닫기' : '실제 발화 보기';
    });
  });
}

// ── 디버그 모드 ───────────────────────────────────────────────────────────────

function initDebugMode(session) {
  const reanalyzeBtn = document.getElementById('debug-reanalyze');
  const exportBtn    = document.getElementById('debug-export');

  reanalyzeBtn?.addEventListener('click', () => {
    if (!session.rawSession) { console.warn('[debug] rawSession 없음'); return; }
    const result = analyzeSession(
      session.rawSession,
      session.scriptSnapshot ?? {},
      session.settingsSnapshot ?? {},
    );
    console.log('[debug] 재분석 결과:', result);
  });

  exportBtn?.addEventListener('click', () => {
    if (!session.rawSession) { console.warn('[debug] rawSession 없음'); return; }
    const fixture = {
      rawSession:      session.rawSession,
      scriptSnapshot:  session.scriptSnapshot ?? {},
      settingsSnapshot: session.settingsSnapshot ?? {},
    };
    const blob = new Blob([JSON.stringify(fixture, null, 2)], { type: 'application/json' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = `fixture-${session.id ?? 'session'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });
}

// ── 헬퍼 ────────────────────────────────────────────────────────────────────

function getVerdict(score) {
  if (score >= 90) return '훌륭해요! 완성도 높은 발표예요.';
  if (score >= 75) return '잘 하고 있어요! 조금만 다듬으면 돼요.';
  if (score >= 60) return '연습이 도움이 됐어요. 다음엔 더 나아질 거예요.';
  return '한 번 더 연습해볼까요? 충분히 나아질 수 있어요.';
}

function countSentencesByStatus(slideMatchResults, status) {
  return (slideMatchResults ?? []).reduce((s, r) => s + r.sentences.filter(x => x.status === status).length, 0);
}

function sortObjAll(obj) {
  return Object.entries(obj).sort((a, b) => b[1] - a[1]);
}
