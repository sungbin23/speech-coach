/**
 * rehearsalView.js — 실시간 음성 인식 리허설 화면
 * 마이크 권한 → 소음 측정 → 카운트다운 → 녹음 → 분석 → 리포트
 */

import { scripts, sessions, settings as appSettings, generateId } from '../store.js';
import { analyzeSession }                from '../analysis/index.js';
import { navigate }                      from '../router.js';
import { escapeHtml, formatDuration, countSyllables } from '../utils/korean.js';
import { showConfirm }                   from './modal.js';
import { showToast }                     from './toast.js';
import { SpeechRecognizer }              from '../speech/recognizer.js';
import { AudioAnalyzer }                 from '../speech/audioAnalyzer.js';
import { NOISE_BASELINE_DURATION_MS, COUNTDOWN_SECONDS,
         FILLER_INSTANT, FILLER_HABIT }  from '../utils/constants.js';

const isDebug        = new URLSearchParams(location.search).get('debug') === '1';
const MIN_DURATION   = 10_000;  // 최소 세션 시간 (ms)
const FB_WINDOW      = 20_000;  // 실시간 피드백 계산 윈도우 (ms)
const FB_INTERVAL    = 2_000;   // 피드백 갱신 주기 (ms)
const SILENCE_MIN_S  = 3;       // 무음 표시 최소 시간 (초)

const FILLER_SET = new Set([...FILLER_INSTANT, ...FILLER_HABIT]);

export async function renderRehearsal(container, params) {
  document.body.classList.add('rehearsal-mode');

  const scriptId = params?.scriptId;
  const script   = scripts.getById(scriptId);

  if (!script) {
    document.body.classList.remove('rehearsal-mode');
    container.innerHTML = `
      <div class="page"><div class="empty-state">
        <div class="empty-state-icon">
          <svg xmlns="http://www.w3.org/2000/svg" width="52" height="52" viewBox="0 0 24 24"
               fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round">
            <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/>
            <line x1="12" y1="16" x2="12.01" y2="16"/>
          </svg>
        </div>
        <h3 class="empty-state-title">대본을 찾을 수 없어요</h3>
        <p class="empty-state-desc">삭제되었거나 잘못된 주소일 수 있어요.</p>
        <a href="#/scripts" class="btn btn-primary">대본 목록으로</a>
      </div></div>`;
    return;
  }

  if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
    document.body.classList.remove('rehearsal-mode');
    container.innerHTML = `
      <div class="page"><div class="empty-state">
        <div class="empty-state-icon">
          <svg xmlns="http://www.w3.org/2000/svg" width="52" height="52" viewBox="0 0 24 24"
               fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round">
            <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
            <path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/>
            <line x1="8" y1="23" x2="16" y2="23"/>
          </svg>
        </div>
        <h3 class="empty-state-title">Chrome에서만 사용할 수 있어요</h3>
        <p class="empty-state-desc">음성 인식은 Chrome 브라우저에서만 지원됩니다.<br>Chrome으로 접속해 주세요.</p>
        <div class="mic-error-actions">
          <a href="#/demo" class="btn btn-secondary">데모로 체험하기</a>
          <a href="#/scripts" class="btn btn-primary">돌아가기</a>
        </div>
      </div></div>`;
    return;
  }

  const slides       = script.content.split(/^[ \t]*---[ \t]*$/m).map(s => s.trim());
  const slideTargets = script.slides?.map(s => s.targetSeconds ?? 60) ?? slides.map(() => 60);

  // ── 상태 ───────────────────────────────────────────────────────────────────
  let curSlide       = 0;
  let sessionStartMs = 0;    // Date.now() when recording starts (wall clock)
  let slideStartMs   = 0;    // Date.now() when current slide's current visit started
  let isPaused       = false;
  let done           = false;
  let isSilent       = false;
  let silenceStartWall = 0;  // Date.now() when silence began
  let currentRms     = 0;
  let lastFbWall     = 0;
  let noSpeechCount  = 0;
  let debugLog       = [];

  // ── 활성 시계 (일시정지 제외) [치명3] ───────────────────────────────────────
  let totalPauseMs   = 0;    // 누적 일시정지 시간 (ms)
  let pauseStartWall = 0;    // 가장 최근 일시정지 시작 시각 (wall clock)

  function getActiveMs() {
    if (!sessionStartMs) return 0;
    const wallElapsed   = Date.now() - sessionStartMs;
    const currentPause  = (isPaused && pauseStartWall) ? Date.now() - pauseStartWall : 0;
    return wallElapsed - totalPauseMs - currentPause;
  }

  // ── 슬라이드 방문 기록 [치명4] ─────────────────────────────────────────────
  // visitsBySlide[i] = [{startMs, endMs}] (활성 시계 기준)
  let visitsBySlide  = [];   // 초기화는 녹음 시작 시

  const recognizer  = new SpeechRecognizer();
  const analyzer    = new AudioAnalyzer();

  // ── 세그먼트 버퍼 ─────────────────────────────────────────────────────────
  let segments = [];

  // ── HTML 렌더 ─────────────────────────────────────────────────────────────
  container.innerHTML = `
    <div class="rehearsal-view" id="rehearsal-root">

      <div class="rehearsal-overlay" id="r-overlay">
        <div id="r-overlay-content"></div>
      </div>

      <header class="rehearsal-hud">
        <div class="hud-left">
          <div class="hud-slide-info" aria-live="polite">
            슬라이드&thinsp;<span id="r-slide-n">1</span>&thinsp;/&thinsp;${slides.length}
          </div>
          <div class="slide-target-track" title="현 슬라이드 목표 시간">
            <div class="slide-target-fill" id="r-target-bar" style="width:0%"></div>
          </div>
        </div>
        <div class="hud-center">
          <div class="hud-timer" id="r-timer">00:00</div>
          <div class="recording-dot" id="r-rec-dot" aria-label="녹음 중" hidden></div>
        </div>
        <div class="hud-actions">
          <button class="btn btn-ghost btn-sm" id="r-btn-pause" title="일시정지 (P)" aria-pressed="false">
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24"
                 fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
              <rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>
            </svg>
            일시정지
          </button>
          <button class="btn btn-ghost btn-sm" id="r-btn-exit" title="종료 (Esc)">
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24"
                 fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
            종료
          </button>
        </div>
      </header>

      <main class="rehearsal-main">
        <div class="script-panel">
          <p class="script-panel-text" id="r-script">${escapeHtml(slides[0] ?? '')}</p>
          <div class="silence-indicator" id="r-silence" hidden>
            ⏸ <span id="r-silence-s">0</span>초째 멈춤
          </div>
        </div>
        <div class="caption-panel" aria-live="assertive" aria-atomic="false">
          <span class="caption-final"  id="r-cap-final"></span>
          <span class="caption-interim" id="r-cap-interim"></span>
        </div>
      </main>

      <footer class="rehearsal-footer">
        <div class="volume-meter" aria-hidden="true">
          <div class="volume-bars" id="r-volume">
            ${Array.from({length: 7}, () => '<div class="volume-bar"></div>').join('')}
          </div>
        </div>
        <div class="slide-nav">
          <button class="btn btn-ghost btn-sm" id="r-btn-prev" title="이전 슬라이드 (←)">
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24"
                 fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
              <line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>
            </svg>
            이전
          </button>
          <button class="btn btn-ghost btn-sm" id="r-btn-next" title="다음 슬라이드 (Space)">
            다음
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24"
                 fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
              <line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>
            </svg>
          </button>
        </div>
        <div class="shortcut-hints">
          <span><kbd>Space</kbd> 다음</span>
          <span><kbd>←</kbd> 이전</span>
          <span><kbd>P</kbd> 일시정지</span>
          <span><kbd>Esc</kbd> 종료</span>
        </div>
      </footer>

      <div id="r-feedback-slot" aria-live="polite" aria-atomic="true"></div>
      ${isDebug ? '<div class="debug-panel" id="r-debug">DEBUG</div>' : ''}
    </div>`;

  // ── 오버레이 헬퍼 ─────────────────────────────────────────────────────────
  const overlayEl      = document.getElementById('r-overlay');
  const overlayContent = document.getElementById('r-overlay-content');

  function showOverlay(html) {
    overlayContent.innerHTML = html;
    overlayEl.hidden = false;
  }
  function hideOverlay() { overlayEl.hidden = true; }

  showOverlay(`
    <div class="overlay-title">마이크 준비 중…</div>
    <div class="spinner"></div>`);

  // ── 단축키 ────────────────────────────────────────────────────────────────
  function onKeyDown(e) {
    if (done) return;
    if (e.target.closest('button, input, textarea')) return;
    if (e.code === 'Space') {
      e.preventDefault();
      if (sessionStartMs && !isPaused) {
        if (curSlide < slides.length - 1) goToSlide(curSlide + 1);
        else finishSession();
      }
    } else if (e.code === 'ArrowLeft') {
      if (sessionStartMs && !isPaused) goToSlide(curSlide - 1);
    } else if (e.code === 'KeyP') {
      if (sessionStartMs) togglePause();
    } else if (e.code === 'Escape') {
      exitConfirm();
    }
  }
  document.addEventListener('keydown', onKeyDown);

  // ── 버튼 이벤트 ──────────────────────────────────────────────────────────
  document.getElementById('r-btn-pause')?.addEventListener('click', togglePause);
  document.getElementById('r-btn-exit')?.addEventListener('click', () => exitConfirm());
  document.getElementById('r-btn-prev')?.addEventListener('click', () => {
    if (sessionStartMs && !isPaused) goToSlide(curSlide - 1);
  });
  document.getElementById('r-btn-next')?.addEventListener('click', () => {
    if (!sessionStartMs || isPaused) return;
    if (curSlide < slides.length - 1) goToSlide(curSlide + 1);
    else finishSession();
  });

  // ── 탭 이동 감지 ─────────────────────────────────────────────────────────
  function onVisibility() {
    if (!document.hidden && sessionStartMs && !isPaused) {
      showToast('탭을 이동하면 음성 인식이 중단될 수 있어요.', 'info');
    }
  }
  document.addEventListener('visibilitychange', onVisibility);

  // ── beforeunload ─────────────────────────────────────────────────────────
  function onBeforeUnload(e) { e.preventDefault(); e.returnValue = ''; }

  // ── cleanup ───────────────────────────────────────────────────────────────
  window._pageCleanup = () => {
    done = true;
    document.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('beforeunload', onBeforeUnload);
    recognizer.stop();
    analyzer.release();
    document.body.classList.remove('rehearsal-mode');
  };

  // ── 슬라이드 이동 [치명4] ─────────────────────────────────────────────────
  function goToSlide(idx) {
    const clamped = Math.max(0, Math.min(slides.length - 1, idx));
    if (clamped === curSlide) return;

    // 슬라이드 전환 전에 진행 중인 interim 스냅샷 저장 → final 도착 시 텍스트 분할 배정
    if (sessionStartMs) recognizer.markSlideBoundary(clamped);

    const activeNow = getActiveMs();

    // 현재 슬라이드 방문 종료
    const curVisits = visitsBySlide[curSlide];
    if (curVisits?.length > 0) {
      const lastVisit = curVisits[curVisits.length - 1];
      if (lastVisit && lastVisit.endMs === undefined) lastVisit.endMs = activeNow;
    }

    curSlide     = clamped;
    slideStartMs = Date.now();

    // 새 슬라이드 방문 시작 (재방문이면 배열에 추가)
    if (!visitsBySlide[curSlide]) visitsBySlide[curSlide] = [];
    visitsBySlide[curSlide].push({ startMs: activeNow });

    const se = document.getElementById('r-script');
    if (se) se.textContent = slides[curSlide] ?? '';
    const ne = document.getElementById('r-slide-n');
    if (ne) ne.textContent = curSlide + 1;

    const tb = document.getElementById('r-target-bar');
    if (tb) { tb.style.width = '0%'; tb.classList.remove('overtime'); }

    const cf = document.getElementById('r-cap-final');
    const ci = document.getElementById('r-cap-interim');
    if (cf) cf.textContent = '';
    if (ci) ci.textContent = '';
  }

  // ── 일시정지 토글 [치명3] ────────────────────────────────────────────────
  function togglePause() {
    if (!sessionStartMs || done) return;
    isPaused = !isPaused;
    const btn = document.getElementById('r-btn-pause');

    if (isPaused) {
      pauseStartWall = Date.now();
      recognizer.pause();
      analyzer.pause();
      btn?.setAttribute('aria-pressed', 'true');
      showOverlay(`
        <div class="overlay-title">⏸ 일시정지</div>
        <div class="overlay-desc">준비가 되면 재개하세요</div>
        <button class="btn btn-primary" id="r-overlay-resume">재개</button>`);
      document.getElementById('r-overlay-resume')?.addEventListener('click', togglePause);
    } else {
      if (pauseStartWall) {
        totalPauseMs  += Date.now() - pauseStartWall;
        pauseStartWall = 0;
      }
      recognizer.resume();
      analyzer.resume();
      btn?.setAttribute('aria-pressed', 'false');
      hideOverlay();
    }
  }

  // ── 세션 종료 [치명2 await, 치명3,4,5, 정확도9] ───────────────────────────
  async function finishSession() {
    if (done) return;
    done = true;
    window.removeEventListener('beforeunload', onBeforeUnload);

    // [치명2] stop()이 Promise를 반환하므로 마지막 발화까지 기다림
    await recognizer.stop();
    analyzer.stop();

    const activeNow = getActiveMs();

    // 현재 슬라이드 방문 종료
    const curVisits = visitsBySlide[curSlide];
    if (curVisits?.length > 0) {
      const lastVisit = curVisits[curVisits.length - 1];
      if (lastVisit && lastVisit.endMs === undefined) lastVisit.endMs = activeNow;
    }

    const durationMs = activeNow; // [치명3] 활성 시간만 사용

    const hasSpoken = segments.some(s => s.isFinal && s.text.length > 0);
    if (durationMs < MIN_DURATION || !hasSpoken) {
      showToast('연습이 너무 짧아 저장되지 않았어요.', 'info');
      navigate('/scripts');
      return;
    }

    showOverlay(`
      <div class="overlay-title">분석 중…</div>
      <div class="spinner"></div>`);

    // [치명4] visitsBySlide → {index, durationMs} (방문 시간 합산)
    const rawSlideTimings = Array.from({ length: slides.length }, (_, i) => ({
      index:      i,
      durationMs: (visitsBySlide[i] ?? []).reduce(
        (sum, v) => sum + ((v.endMs ?? activeNow) - v.startMs), 0
      ),
    }));

    const rawSession = {
      durationMs,
      segments,
      volumeFrames:  analyzer.getVolumeFrames(),
      noiseBaseline: analyzer.getBaseline(),
      slideTimings:  rawSlideTimings,
    };

    const scriptSnapshot = {
      title:              script.title,
      content:            script.content,
      slides:             script.slides,
      totalTargetSeconds: slideTargets.reduce((a, b) => a + b, 0),
    };

    // [치명5] 사용자 설정 읽기 및 analyzeSession에 전달
    const userSettings  = appSettings.get();
    const settingsSnapshot = {
      speed:           userSettings.speed,
      pause:           userSettings.pause,
      fillers:         userSettings.fillers,
      estimatedFiller: userSettings.estimatedFiller,
    };
    const analysisSettings = {
      minSpm:                  settingsSnapshot.speed.minSpm,
      maxSpm:                  settingsSnapshot.speed.maxSpm,
      pauseThresholdMs:        settingsSnapshot.pause.thresholdMs,
      fillerInstant:           [...settingsSnapshot.fillers.instant, ...(settingsSnapshot.fillers.custom ?? [])],
      fillerHabit:             settingsSnapshot.fillers.habit,
      estimatedFillerEnabled:  settingsSnapshot.estimatedFiller?.enabled !== false,
    };

    const analysis   = analyzeSession(rawSession, scriptSnapshot, analysisSettings);
    const transcript = segments
      .filter(s => s.isFinal)
      .map(s => ({
        slideIndex: s.slideIndex,
        startMs:    s.startMs,
        endMs:      s.endMs ?? s.startMs + 2000,
        text:       s.text,
      }));

    // [정확도9] rawSession(volumeFrames 소수 3자리 반올림) + settingsSnapshot 함께 저장
    const rawSessionForStorage = {
      ...rawSession,
      volumeFrames: rawSession.volumeFrames.map(f => ({
        t:   f.t,
        rms: parseFloat(f.rms.toFixed(3)),
      })),
    };

    const now       = Date.now();
    const sessionId = generateId('ses');
    sessions.save({
      id:             sessionId,
      scriptId:       script.id,
      isDemo:         false,
      scriptSnapshot,
      startedAt:      now - durationMs,
      endedAt:        now,
      durationMs,
      analysis,
      transcript,
      rawSession:     rawSessionForStorage,
      settingsSnapshot,
    });

    navigate(`/report/${sessionId}`);
  }

  // ── 종료 확인 ─────────────────────────────────────────────────────────────
  async function exitConfirm() {
    if (done) return;
    const wasRecording = !!sessionStartMs && !isPaused;
    if (wasRecording) { recognizer.pause(); analyzer.pause(); }

    const confirmed = await showConfirm({
      title:        '연습을 중단할까요?',
      message:      sessionStartMs
        ? '지금까지의 연습은 저장되지 않아요.'
        : '연습을 취소하고 돌아가시겠어요?',
      confirmLabel: '나가기',
      cancelLabel:  '계속',
      isDanger:     true,
    });

    if (confirmed) {
      done = true;
      window.removeEventListener('beforeunload', onBeforeUnload);
      recognizer.stop();
      analyzer.release();
      navigate('/scripts');
    } else {
      if (wasRecording) { recognizer.resume(); analyzer.resume(); }
    }
  }

  // ── rAF tick ──────────────────────────────────────────────────────────────
  function tick() {
    if (done) return;
    const wallNow  = Date.now();
    const activeMs = getActiveMs();

    if (sessionStartMs) {
      // 타이머 (활성 시간 표시) [치명3]
      const te = document.getElementById('r-timer');
      if (te) te.textContent = formatDuration(activeMs);

      // 슬라이드 목표 시간 바
      const slideElapsedMs = wallNow - slideStartMs;
      const targetMs       = (slideTargets[curSlide] ?? 60) * 1000;
      const pct            = Math.min(130, (slideElapsedMs / targetMs) * 100);
      const tb = document.getElementById('r-target-bar');
      if (tb) {
        tb.style.width = pct + '%';
        tb.classList.toggle('overtime', slideElapsedMs > targetMs);
      }

      // 무음 표시
      const silSec = (isSilent && silenceStartWall)
        ? Math.floor((wallNow - silenceStartWall) / 1000)
        : 0;
      const silEl  = document.getElementById('r-silence');
      const silSEl = document.getElementById('r-silence-s');
      if (silEl && silSEl) {
        const show = silSec >= SILENCE_MIN_S;
        silEl.hidden = !show;
        if (show) silSEl.textContent = silSec;
      }

      // 실시간 피드백 (2초마다, 녹음 중일 때만)
      if (!isPaused && wallNow - lastFbWall >= FB_INTERVAL) {
        lastFbWall = wallNow;
        updateFeedback(activeMs);
      }
    }

    // 음량 바 (항상 업데이트)
    updateVolumeBars();

    if (isDebug) updateDebug();

    requestAnimationFrame(tick);
  }

  function updateVolumeBars() {
    const bars = document.querySelectorAll('#r-volume .volume-bar');
    if (!bars.length) return;
    const threshold = Math.max(analyzer.getBaseline() * 1.5, 0.01);
    const vol = Math.min(1, currentRms / (threshold * 4));
    bars.forEach((b, i) => {
      const need = (i + 1) / 7;
      const h    = 2 + Math.floor((vol >= need ? 1 : vol / need) * 18);
      b.style.height = h + 'px';
    });
  }

  // ── 실시간 피드백 ─────────────────────────────────────────────────────────
  function updateFeedback(elapsedMs) {
    const windowStart = elapsedMs - FB_WINDOW;
    const recentSegs  = segments.filter(
      s => s.isFinal && (s.endMs ?? s.startMs) >= windowStart
    );
    if (!recentSegs.length) return;

    const recentText  = recentSegs.map(s => s.text).join(' ');
    const sylls       = countSyllables(recentText);
    const windowSec   = Math.min(elapsedMs, FB_WINDOW) / 1000;
    const spm         = windowSec > 0 ? Math.round(sylls / windowSec * 60) : 0;
    const fillerCount = recentText.split(/\s+/).filter(w => FILLER_SET.has(w)).length;

    const chips = [];
    if (spm > 0 && spm < 200)  chips.push(`속도 느림 (${spm}음절/분)`);
    else if (spm > 420)        chips.push(`속도 빠름 (${spm}음절/분)`);
    if (fillerCount >= 3)      chips.push(`군말 많음 (${fillerCount}회)`);
    if (!chips.length) return;

    const slot = document.getElementById('r-feedback-slot');
    if (!slot) return;
    const chip = document.createElement('div');
    chip.className   = 'feedback-chip';
    chip.textContent = chips[0];
    slot.innerHTML   = '';
    slot.appendChild(chip);
    setTimeout(() => { chip.remove?.(); }, 3000);
  }

  // ── 디버그 패널 ──────────────────────────────────────────────────────────
  function updateDebug() {
    const panel = document.getElementById('r-debug');
    if (!panel) return;
    panel.innerHTML = [
      `재시작: ${recognizer.restartCount}회`,
      `RMS: ${currentRms.toFixed(4)} / 기준: ${analyzer.getBaseline().toFixed(4)}`,
      `세그먼트: ${segments.length}개 (final: ${segments.filter(s => s.isFinal).length})`,
      `경과(활성): ${sessionStartMs ? (getActiveMs()/1000).toFixed(1) + 's' : '-'}`,
      ...debugLog.slice(-4),
    ].join('<br>');
  }

  // ── Recognizer 이벤트 ─────────────────────────────────────────────────────
  recognizer.onSegment = (seg) => {
    segments.push(seg);
    const cf = document.getElementById('r-cap-final');
    if (cf) cf.textContent = seg.text;
    const ci = document.getElementById('r-cap-interim');
    if (ci) ci.textContent = '';
    if (isDebug) debugLog.push(`[final] ${seg.text.slice(0, 25)}`);
  };

  recognizer.onInterim = (text) => {
    const ci = document.getElementById('r-cap-interim');
    if (ci) ci.textContent = text;
  };

  recognizer.onError = (type) => {
    if (type === 'network') {
      noSpeechCount++;
      if (noSpeechCount >= 3) {
        showToast('음성 인식에 반복적인 문제가 발생하고 있어요.', 'error');
      } else {
        showToast('음성 인식 연결에 문제가 생겼어요. 자동으로 재시도합니다.', 'info');
      }
    }
    if (isDebug) debugLog.push(`[error] ${type}`);
  };

  recognizer.onRestart = () => {
    if (isDebug) debugLog.push(`[restart] #${recognizer.restartCount}`);
  };

  // ── 오디오 분석기 이벤트 ─────────────────────────────────────────────────
  analyzer.onRMS = (rms) => {
    currentRms = rms;
    const threshold = Math.max(analyzer.getBaseline() * 1.5, 0.01);
    const nowSilent  = rms < threshold;
    if (nowSilent && !isSilent) {
      silenceStartWall = Date.now();
    } else if (!nowSilent) {
      silenceStartWall = 0;
    }
    isSilent = nowSilent;
  };

  analyzer.onError = (msg) => {
    done = true;
    document.body.classList.remove('rehearsal-mode');
    container.innerHTML = `
      <div class="page"><div class="empty-state">
        <div class="empty-state-icon">
          <svg xmlns="http://www.w3.org/2000/svg" width="52" height="52" viewBox="0 0 24 24"
               fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round">
            <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
            <path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/>
            <line x1="8" y1="23" x2="16" y2="23"/>
          </svg>
        </div>
        <h3 class="empty-state-title">${msg === 'mic-denied' ? '마이크 권한이 없어요' : '마이크를 찾을 수 없어요'}</h3>
        <p class="empty-state-desc">${msg === 'mic-denied'
          ? 'Chrome 주소창 왼쪽 🔒 아이콘 → <strong>마이크</strong> → <strong>허용</strong>으로 변경 후 새로고침해 주세요.'
          : '마이크가 연결되어 있는지 확인해 주세요.'}</p>
        <div class="mic-error-actions">
          <a href="#/demo" class="btn btn-secondary">데모로 체험하기</a>
          <a href="#/scripts" class="btn btn-primary">돌아가기</a>
        </div>
      </div></div>`;
  };

  // ── 초기화 순서 ───────────────────────────────────────────────────────────
  try {
    // 1. 마이크 초기화
    await analyzer.init();
    if (done) return;

    // 2. 소음 측정
    showOverlay(`
      <div class="overlay-title">조용히 기다려 주세요</div>
      <div class="overlay-desc">소음 환경을 측정하고 있어요 (${NOISE_BASELINE_DURATION_MS / 1000}초)</div>
      <div class="overlay-progress-track">
        <div class="overlay-progress-fill" id="r-baseline-bar" style="width:0%"></div>
      </div>`);

    await analyzer.measureBaseline(NOISE_BASELINE_DURATION_MS, (p) => {
      const bar = document.getElementById('r-baseline-bar');
      if (bar) bar.style.width = (p * 100) + '%';
    });
    if (done) return;

    // 3. 카운트다운
    for (let i = COUNTDOWN_SECONDS; i >= 1; i--) {
      showOverlay(`
        <div class="countdown-number">${i}</div>
        <div class="countdown-label">준비하세요</div>`);
      await delay(1000);
      if (done) return;
    }

    // 4. 녹음 시작
    hideOverlay();
    window.addEventListener('beforeunload', onBeforeUnload);

    sessionStartMs = Date.now();
    slideStartMs   = sessionStartMs;

    // 슬라이드 방문 초기화: 슬라이드 0 첫 방문 시작
    visitsBySlide = Array.from({ length: slides.length }, () => []);
    visitsBySlide[0].push({ startMs: 0 });

    const dot = document.getElementById('r-rec-dot');
    if (dot) dot.hidden = false;

    recognizer.start(() => curSlide);
    analyzer.start(sessionStartMs);
    requestAnimationFrame(tick);

  } catch {
    // analyzer.onError 가 이미 UI 처리
  }
}

function delay(ms) {
  return new Promise(r => setTimeout(r, ms));
}
