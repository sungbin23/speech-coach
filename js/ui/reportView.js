/**
 * reportView.js — 결과 리포트 화면
 * 4단계에서 Chart.js 그래프와 분석 결과 렌더링이 완성됩니다.
 */

import { sessions } from '../store.js';
import { escapeHtml, formatDuration, formatSeconds } from '../utils/korean.js';

export function renderReport(container, params) {
  document.body.classList.remove('rehearsal-mode');

  const id      = params?.id;
  const session = sessions.getById(id);

  if (!session) {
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
          <p class="empty-state-desc">삭제되었거나 잘못된 주소일 수 있어요.</p>
          <a href="#/history" class="btn btn-primary">기록 목록으로</a>
        </div>
      </div>
    `;
    return;
  }

  const score   = session.analysis?.score;
  const total   = score?.total ?? 0;
  const verdict = getVerdict(total);
  const title   = session.scriptSnapshot?.title ?? session.scriptTitle ?? '알 수 없는 대본';

  container.innerHTML = `
    <div class="page page-report">
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">연습 결과</h1>
          <p class="page-subtitle">${escapeHtml(title)} · ${new Date(session.startedAt).toLocaleDateString('ko-KR')}</p>
        </div>
        <div class="page-header-actions report-actions">
          <a href="#/rehearsal/${session.scriptId}" class="btn btn-primary">다시 연습</a>
          <button class="btn btn-secondary" onclick="window.print()">인쇄 / PDF</button>
        </div>
      </div>

      <!-- 점수 섹션 (4단계에서 Chart.js 게이지로 교체) -->
      <div class="score-section">
        <div class="score-gauge-wrap">
          <canvas id="score-canvas" width="160" height="160" aria-label="종합 점수 ${total}점"></canvas>
          <div class="score-gauge-label">
            <span class="score-gauge-number" id="score-number">0</span>
            <span class="score-gauge-unit">/ 100</span>
          </div>
        </div>
        <div class="score-summary">
          <p class="score-verdict">${verdict.msg}</p>
          <div class="score-tips">
            ${renderTips(session)}
          </div>
        </div>
      </div>

      <!-- 지표 카드 -->
      <div class="metric-grid">
        ${renderMetrics(session)}
      </div>

      <!-- 나머지 섹션은 4단계에서 완성 -->
      <div class="report-section">
        <h2 class="report-section-title">자막 타임라인</h2>
        <div class="transcript-timeline text-2">
          ${renderTranscriptPlaceholder(session)}
        </div>
      </div>

      <div class="report-section">
        <h2 class="report-section-title">대본 비교</h2>
        <div class="script-compare">
          <p class="text-sm text-3">대본 비교는 4단계에서 구현됩니다.</p>
        </div>
      </div>
    </div>
  `;

  // 간단한 점수 카운트업 애니메이션
  animateScore(total);
  drawScoreGauge(total);
}

function getVerdict(score) {
  if (score >= 90) return { msg: '훌륭해요! 완성도 높은 발표예요 🎉' };
  if (score >= 75) return { msg: '잘 하고 있어요! 조금만 다듬으면 돼요' };
  if (score >= 60) return { msg: '연습이 도움이 됐어요. 다음엔 더 나아질 거예요' };
  return { msg: '한 번 더 연습해볼까요? 충분히 나아질 수 있어요' };
}

function renderTips(session) {
  const tips = [];
  const a = session.analysis;
  if (!a) return '<p class="text-sm text-3">분석 데이터가 없어요.</p>';

  if (a.fillerCount > 5)    tips.push(`군말이 ${a.fillerCount}회 감지됐어요. 가장 많이 쓴 표현을 의식해 보세요.`);
  if (a.syllablesPerMinute > 350) tips.push('말하기 속도가 조금 빠른 편이에요. 천천히 또박또박 말해보세요.');
  if (a.syllablesPerMinute < 250) tips.push('말하기 속도가 조금 느린 편이에요. 조금 더 활기차게 말해보세요.');
  if (a.scriptMatchRate < 0.7)    tips.push('대본에서 빠진 부분이 있어요. 다시 한번 연습해보세요.');
  if (tips.length === 0) tips.push('모든 항목이 양호해요!');

  return tips.slice(0, 3).map((t, i) => `
    <div class="score-tip">
      <span class="score-tip-num" aria-hidden="true">${i + 1}</span>
      <span>${escapeHtml(t)}</span>
    </div>
  `).join('');
}

function renderMetrics(session) {
  const a   = session.analysis ?? {};
  const dur = session.totalDuration ? formatDuration(session.totalDuration * 1000) : '—';

  const metrics = [
    { label: '분당 음절',    value: a.syllablesPerMinute != null ? `${a.syllablesPerMinute}` : '—', sub: '음절/분' },
    { label: '군말',         value: a.fillerCount        != null ? `${a.fillerCount}회`        : '—', sub: '감지됨' },
    { label: '멈춤',         value: a.pauseCount         != null ? `${a.pauseCount}회`         : '—', sub: '2초 이상' },
    { label: '대본 일치율',  value: a.scriptMatchRate    != null ? `${Math.round(a.scriptMatchRate * 100)}%` : '—', sub: '' },
    { label: '총 소요 시간', value: dur, sub: '' },
  ];

  return metrics.map(m => `
    <div class="metric-card">
      <p class="metric-card-label">${escapeHtml(m.label)}</p>
      <p class="metric-card-value">${escapeHtml(m.value || '—')}</p>
      ${m.sub ? `<p class="metric-card-sub">${escapeHtml(m.sub)}</p>` : ''}
    </div>
  `).join('');
}

function renderTranscriptPlaceholder(session) {
  if (!session.transcript?.length) return '<p class="text-sm text-3">자막 데이터가 없어요.</p>';
  const text = session.transcript.map(t => t.text).join(' ');
  return `<p>${escapeHtml(text.slice(0, 400))}${text.length > 400 ? '…' : ''}</p>`;
}

function animateScore(target) {
  const el = document.getElementById('score-number');
  if (!el) return;
  let current = 0;
  const step = target / 40;
  const timer = setInterval(() => {
    current = Math.min(current + step, target);
    el.textContent = Math.round(current);
    if (current >= target) clearInterval(timer);
  }, 20);
}

/** Canvas로 간단한 원형 게이지 그리기 (4단계에서 Chart.js로 교체) */
function drawScoreGauge(score) {
  const canvas = document.getElementById('score-canvas');
  if (!canvas) return;
  const ctx    = canvas.getContext('2d');
  const cx = 80, cy = 80, r = 64;
  const start  = -Math.PI * 0.75;
  const end    = start + (Math.PI * 1.5) * (score / 100);

  // 배경 호
  ctx.beginPath();
  ctx.arc(cx, cy, r, -Math.PI * 0.75, Math.PI * 0.75);
  ctx.strokeStyle = getComputedStyle(document.documentElement)
    .getPropertyValue('--c-border').trim() || '#2A2D3A';
  ctx.lineWidth = 10;
  ctx.lineCap   = 'round';
  ctx.stroke();

  // 점수 호
  const color = score >= 75 ? '#4ADE80' : score >= 50 ? '#FBBF24' : '#F87171';
  ctx.beginPath();
  ctx.arc(cx, cy, r, start, end);
  ctx.strokeStyle = color;
  ctx.lineWidth   = 10;
  ctx.lineCap     = 'round';
  ctx.stroke();
}
