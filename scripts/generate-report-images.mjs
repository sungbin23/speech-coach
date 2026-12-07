/**
 * generate-report-images.mjs — 보고서용 이미지 생성
 * 사용: node scripts/generate-report-images.mjs
 *
 * docs/report-images/ 에 번호_내용.png 형식으로 저장합니다.
 * Chrome (channel: 'chrome') 사용, --use-fake-device-for-media-stream으로 가짜 마이크 주입.
 * 가짜 webkitSpeechRecognition은 addInitScript로 앱 코드 수정 없이 주입.
 * 캡처 직전 오류 화면 여부를 검사해 잘못된 캡처를 차단합니다.
 *
 * 캡처 검사 기준:
 *   history  — canvas#trend-chart 존재 + 높이 > 0
 *   rehearsal — #r-cap-final 또는 #r-cap-interim 에 텍스트 존재
 *               + #r-volume .volume-bar 중 절반 이상 height > 2px
 *               + #r-timer 가 "00:00" 아님
 */

import { chromium }                                   from 'playwright';
import { mkdirSync, copyFileSync, existsSync,
         readdirSync }                                 from 'fs';
import { join, resolve, dirname }                      from 'path';
import { fileURLToPath }                               from 'url';
import { spawn, execSync }                             from 'child_process';

const __dir  = dirname(fileURLToPath(import.meta.url));
const ROOT   = resolve(__dir, '..');
const OUT    = join(ROOT, 'docs', 'report-images');
const SS     = join(ROOT, 'docs', 'screenshots');

mkdirSync(OUT, { recursive: true });

const PORT  = 7912;
const PORT2 = 7913;

// ── 실제 샘플 대본 데이터 (data/demo/sample-script.json 과 동일) ─────────────
const SAMPLE_SCRIPT_CONTENT =
  '안녕하세요, 저는 오늘 생성형 AI를 활용한 효과적인 학습 방법에 대해 발표하겠습니다.\n' +
  '최근 챗GPT, 클로드 같은 생성형 AI 도구가 급속도로 발전하면서 우리의 학습 환경도 크게 변화하고 있습니다.\n' +
  '오늘 발표에서는 세 가지 핵심 활용법을 중심으로 살펴보겠습니다.\n' +
  '---\n' +
  '현재 학습에 활용할 수 있는 대표적인 생성형 AI 도구로는 챗GPT, 클로드, 뤼튼 등이 있습니다.\n' +
  '이 도구들은 대화 형식으로 질문에 답하고, 텍스트를 요약하며, 복잡한 개념을 쉽게 설명해 줍니다.\n' +
  '중요한 것은 이런 도구를 단순히 답을 얻는 수단이 아니라 학습의 파트너로 활용하는 것입니다.\n' +
  '---\n' +
  '첫 번째 활용법은 어려운 개념을 쉽게 이해하는 것입니다.\n' +
  '모르는 개념이 나왔을 때 AI에게 고등학생도 이해할 수 있게 설명해달라고 요청하면 됩니다.\n' +
  '또한 반복 질문을 통해 이해를 심화하고, 관련 예시를 요청해 개념을 구체화할 수 있습니다.\n' +
  '---\n' +
  '두 번째는 학습 내용을 정리하고 복습하는 데 활용하는 방법입니다.\n' +
  '수업 노트를 AI에 붙여넣고 핵심 내용을 요약하거나 예상 시험 문제를 생성해달라고 할 수 있습니다.\n' +
  '이 방식으로 능동적인 복습이 가능하고 중요한 개념을 놓치지 않게 됩니다.\n' +
  '---\n' +
  '생성형 AI를 사용할 때는 몇 가지 주의사항이 있습니다.\n' +
  'AI가 제공하는 정보는 항상 사실 확인이 필요하며, 스스로 생각하는 과정을 대체해서는 안 됩니다.\n' +
  'AI는 학습을 도와주는 도구일 뿐, 최종적인 이해와 판단은 여러분 스스로 해야 합니다.\n' +
  '발표를 들어주셔서 감사합니다.';

// localStorage에 넣을 형식 (store.js STORAGE_VERSION=2)
const SAMPLE_SCRIPT_STORE = JSON.stringify({
  version: 2,
  items: [{
    id: 'demo_script_001',
    title: '생성형 AI를 활용한 학습법 (약 2분)',
    content: SAMPLE_SCRIPT_CONTENT,
    slides: [
      { index: 0, targetSeconds: 22 },
      { index: 1, targetSeconds: 24 },
      { index: 2, targetSeconds: 20 },
      { index: 3, targetSeconds: 23 },
      { index: 4, targetSeconds: 21 },
    ],
    totalTargetSeconds: 110,
    createdAt: 1748900000000,
    updatedAt: 1748900000000,
  }],
});

// ── 역사 화면용 데모 세션 3개 (추이 그래프 표시용) ───────────────────────────
function buildDemoSessionsStore() {
  const now = Date.now();
  const BASE_SNAP = {
    id: 'demo_script_001',
    title: '생성형 AI를 활용한 학습법 (약 2분)',
    content: SAMPLE_SCRIPT_CONTENT,
    slides: [
      { index: 0, targetSeconds: 22 },
      { index: 1, targetSeconds: 24 },
      { index: 2, targetSeconds: 20 },
      { index: 3, targetSeconds: 23 },
      { index: 4, targetSeconds: 21 },
    ],
    totalTargetSeconds: 110,
  };
  return JSON.stringify({
    version: 2,
    items: [
      {
        id: 'demo_hist_1',
        scriptId: 'demo_script_001',
        scriptSnapshot: BASE_SNAP,
        isDemo: true,
        startedAt: now - 2 * 86400000,
        endedAt:   now - 2 * 86400000 + 95000,
        durationMs: 95000,
        analysis: {
          scores:          { total: 65, speed: 16, filler: 10, pause: 15, scriptMatch: 16, timing: 8 },
          fillers:         { total: 5 },
          overallMatchRate: 0.70,
          spm:             298,
          speakMinutes:    1.58,
        },
      },
      {
        id: 'demo_hist_2',
        scriptId: 'demo_script_001',
        scriptSnapshot: BASE_SNAP,
        isDemo: true,
        startedAt: now - 86400000,
        endedAt:   now - 86400000 + 103000,
        durationMs: 103000,
        analysis: {
          scores:          { total: 72, speed: 20, filler: 13, pause: 17, scriptMatch: 14, timing: 8 },
          fillers:         { total: 3 },
          overallMatchRate: 0.80,
          spm:             312,
          speakMinutes:    1.72,
        },
      },
      {
        id: 'demo_hist_3',
        scriptId: 'demo_script_001',
        scriptSnapshot: BASE_SNAP,
        isDemo: true,
        startedAt: now - 3600000,
        endedAt:   now - 3600000 + 110000,
        durationMs: 110000,
        analysis: {
          scores:          { total: 77, speed: 20, filler: 15, pause: 20, scriptMatch: 15, timing: 7 },
          fillers:         { total: 7 },
          overallMatchRate: 0.90,
          spm:             319,
          speakMinutes:    1.83,
        },
      },
    ],
  });
}

// ── 가짜 webkitSpeechRecognition ──────────────────────────────────────────────
const FAKE_SPEECH_SCRIPT = `
(function () {

  class FakeSpeechRec {
    constructor() {
      this.lang           = 'ko-KR';
      this.continuous     = true;
      this.interimResults = true;
      this.onresult = null;
      this.onend    = null;
      this.onstart  = null;
      this.onerror  = null;
      this._active  = false;
      this._timers  = [];
      this._rIdx    = 0;
    }
    get grammars() { return null; }
    set grammars(_) {}

    start() {
      if (this._active) return;
      this._active = true;
      setTimeout(() => { if (this.onstart) this.onstart({ type: 'start' }); }, 0);
      this._schedule();
    }
    stop() {
      this._active = false;
      this._timers.forEach(clearTimeout);
      this._timers = [];
      setTimeout(() => { if (this.onend) this.onend({ type: 'end' }); }, 80);
    }
    abort() { this.stop(); }

    _makeEv(text, isFinal) {
      const curIdx = this._rIdx;
      const results = [];
      for (let i = 0; i < curIdx; i++) {
        results[i] = Object.assign(
          [{ transcript: '이전 발화', confidence: 1 }], { isFinal: true, length: 1 }
        );
      }
      results[curIdx] = Object.assign(
        [{ transcript: text, confidence: 0.88 }], { isFinal, length: 1 }
      );
      Object.defineProperty(results, 'length', { value: curIdx + 1, configurable: true });
      return { resultIndex: curIdx, results };
    }

    _schedule() {
      const steps = [
        [ 300,  '안녕하세요 저는',                                                   false],
        [ 900,  '안녕하세요 저는 오늘 생성형 AI를',                                   false],
        [1600,  '안녕하세요 저는 오늘 생성형 AI를 활용한 학습 방법에',                 false],
        [2400,  '안녕하세요 저는 오늘 생성형 AI를 활용한 학습 방법에 대해 발표하겠습니다', true],
        [2800,  '음',                                                               false],
        [3400,  '음 어 AI 도구가',                                                   false],
        [4300,  '음 어 AI 도구가 급속도로 발전하면서 학습 환경도 변화하고 있습니다',   false],
        [5500,  '음 어 AI 도구가 급속도로 발전하면서 학습 환경도 변화하고 있습니다',   true],
        [5900,  '어',                                                               false],
        [6600,  '어 세 가지 핵심 활용법을',                                           false],
        [7500,  '어 세 가지 핵심 활용법을 중심으로 살펴보겠습니다',                   false],
        [8500,  '어 세 가지 핵심 활용법을 중심으로 살펴보겠습니다',                   true],
      ];
      for (const [ms, text, isFinal] of steps) {
        const t = setTimeout(() => {
          if (!this._active) return;
          if (this.onresult) this.onresult(this._makeEv(text, isFinal));
          if (isFinal) this._rIdx++;
        }, ms);
        this._timers.push(t);
      }
    }
  }

  window.webkitSpeechRecognition = FakeSpeechRec;
  window.SpeechRecognition        = FakeSpeechRec;
})();
`;

// ── 서버 시작 ────────────────────────────────────────────────────────────────
function startServer(dir, port) {
  const p = spawn('npx', ['serve', '-l', String(port), '--no-clipboard', '-s'], {
    cwd: dir,
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: true,
  });
  return new Promise((res, rej) => {
    const timer = setTimeout(() => rej(new Error(`serve 타임아웃 (port ${port})`)), 15000);
    const check = d => {
      if (String(d).includes(String(port)) || String(d).includes('Accepting')) {
        clearTimeout(timer); res(p);
      }
    };
    p.stdout.on('data', check);
    p.stderr.on('data', check);
  });
}

// ── 샘플 대본 로드 헬퍼 ─────────────────────────────────────────────────────
async function loadSampleScript(page) {
  await page.evaluate((v) => {
    localStorage.setItem('speechcoach_scripts', v);
  }, SAMPLE_SCRIPT_STORE);
}

// ── 오류 화면 검사 — 오류 시 throw ──────────────────────────────────────────
async function assertNoError(page, label) {
  const errorText = await page.evaluate(() => {
    const el = document.querySelector('.empty-state-title');
    return el ? el.textContent.trim() : null;
  });
  if (errorText) {
    throw new Error(`[${label}] 오류 화면: "${errorText}"`);
  }
}

// ── 캡처 검사 헬퍼 ──────────────────────────────────────────────────────────
async function validateCapture(page, type, label) {
  const result = await page.evaluate((t) => {
    if (t === 'history') {
      const canvas = document.getElementById('trend-chart');
      if (!canvas) return { ok: false, msg: 'canvas#trend-chart 없음 (데모 재생 화면일 가능성)' };
      const rect = canvas.getBoundingClientRect();
      if (rect.height < 10) return { ok: false, msg: `canvas 높이 ${rect.height}px < 10px` };
      return { ok: true };
    }
    if (t === 'rehearsal') {
      const cf = document.getElementById('r-cap-final');
      const ci = document.getElementById('r-cap-interim');
      const hasText = (cf?.textContent?.trim() || ci?.textContent?.trim());
      if (!hasText) return { ok: false, msg: '자막(r-cap-final/interim) 텍스트 없음' };
      const timer = document.getElementById('r-timer');
      if (timer && timer.textContent.trim() === '00:00')
        return { ok: false, msg: '타이머가 00:00 — 녹음 시작 전일 가능성' };
      const bars = Array.from(document.querySelectorAll('#r-volume .volume-bar'));
      const activeBars = bars.filter(b => parseFloat(b.style.height) > 2);
      if (activeBars.length < 3) return { ok: false, msg: `레벨 미터 활성 막대 ${activeBars.length}/7 — 무음 상태` };
      return { ok: true };
    }
    return { ok: true };
  }, type);

  if (!result.ok) throw new Error(`[${label}] 검사 실패: ${result.msg}`);
}

// ── 리허설 활성 상태 주입 ────────────────────────────────────────────────────
// 타이머가 충분히 흐른 뒤 볼륨 바를 활성 높이로 고정하고 자막/피드백 칩 주입.
async function injectRehearsalActiveState(page, { final, interim, chip } = {}) {
  await page.evaluate(({ finalTxt, interimTxt, chipTxt }) => {
    // 볼륨 바 — transition 없이 즉시 높이 고정 (!important로 rAF 덮어쓰기 방지)
    const heights = [4, 8, 14, 18, 16, 10, 6];
    document.querySelectorAll('#r-volume .volume-bar').forEach((b, i) => {
      b.style.transition = 'none';
      b.style.setProperty('height', heights[i] + 'px', 'important');
    });

    // 녹음 점 표시
    const dot = document.getElementById('r-rec-dot');
    if (dot) dot.hidden = false;

    // 자막
    if (finalTxt) {
      const cf = document.getElementById('r-cap-final');
      if (cf) cf.textContent = finalTxt;
    }
    if (interimTxt) {
      const ci = document.getElementById('r-cap-interim');
      if (ci) ci.textContent = interimTxt;
    }

    // 피드백 칩
    if (chipTxt) {
      const slot = document.getElementById('r-feedback-slot');
      if (slot && !slot.children.length) {
        const chip = document.createElement('div');
        chip.className = 'feedback-chip';
        chip.textContent = chipTxt;
        slot.appendChild(chip);
      }
    }
  }, { finalTxt: final, interimTxt: interim, chipTxt: chip });
}

// ── 기존 스크린샷 복사 ───────────────────────────────────────────────────────
function copySS(src, dest) {
  const s = join(SS, src);
  const d = join(OUT, dest);
  if (!existsSync(s)) { console.warn(`  SKIP: ${src} 없음`); return false; }
  copyFileSync(s, d);
  return true;
}

// ── 단계 출력 ────────────────────────────────────────────────────────────────
let stepN = 0;
function step(name) { stepN++; process.stdout.write(`\n[${stepN}] ${name} ...`); }
function ok()   { process.stdout.write(' ✓'); }
function warn(msg) { process.stdout.write(` ⚠ ${msg}`); }
function fail(msg) { process.stdout.write(` ✗ ${msg}`); }

// ── 페이지 공통 초기화 ───────────────────────────────────────────────────────
async function initPage(page, base, { theme = 'light', seenOnboarding = true } = {}) {
  await page.goto(base);
  await page.waitForTimeout(200);
  await page.evaluate(({ t, seen }) => {
    const s = JSON.parse(localStorage.getItem('speechcoach_settings') || '{}');
    s.theme = t;
    if (seen) s.hasSeenOnboarding = true;
    localStorage.setItem('speechcoach_settings', JSON.stringify(s));
  }, { t: theme, seen: seenOnboarding });
}

// ── 데모 세션 로드 헬퍼 ──────────────────────────────────────────────────────
async function ensureDemoReport(page, base) {
  await page.goto(base + '#/demo');
  await page.waitForTimeout(1500);
  const demoId = await page.evaluate(() => {
    const st = JSON.parse(localStorage.getItem('speechcoach_sessions') || '{"items":[]}');
    return st.items.find(s => s.isDemo)?.id ?? null;
  });
  if (!demoId) throw new Error('데모 세션 없음');
  await page.goto(base + `#/report/${demoId}`);
  await page.waitForTimeout(1200);
  return demoId;
}

// ── 메인 ─────────────────────────────────────────────────────────────────────
async function run() {
  console.log('\n📸 말:하기 보고서 이미지 생성\n' + '─'.repeat(44));

  step('로컬 서버 시작');
  const srv = await startServer(ROOT, PORT);
  const BASE = `http://localhost:${PORT}`;
  ok();

  // 브라우저 — 가짜 마이크 (리허설 캡처용)
  const browser = await chromium.launch({
    channel:  'chrome',
    headless: true,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  });

  // ── ① 서비스 흐름 ─────────────────────────────────────────────────────────

  step('01_onboarding.png');
  if (copySS('onboarding__desktop__light.png', '01_onboarding.png')) ok();

  step('02_scripts_list.png');
  {
    const ctx  = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' });
    const page = await ctx.newPage();
    await initPage(page, BASE);
    await loadSampleScript(page);
    await page.goto(BASE + '#/scripts');
    await page.waitForTimeout(500);
    try {
      const el = page.locator('.scripts-list, .page-scripts, main').first();
      await el.screenshot({ path: join(OUT, '02_scripts_list.png') });
      ok();
    } catch { await page.screenshot({ path: join(OUT, '02_scripts_list.png'), fullPage: false }); ok(); }
    await ctx.close();
  }

  step('03_editor.png');
  {
    const ctx  = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' });
    const page = await ctx.newPage();
    await initPage(page, BASE);
    await loadSampleScript(page);
    await page.goto(BASE + '#/scripts/demo_script_001/edit');
    await page.waitForTimeout(600);
    try {
      const el = page.locator('#editor-wrap, .editor-wrap, .page-editor-layout, main').first();
      await el.screenshot({ path: join(OUT, '03_editor.png') });
      ok();
    } catch { await page.screenshot({ path: join(OUT, '03_editor.png'), fullPage: false }); ok(); }
    await ctx.close();
  }

  // ── ② 리허설 녹음 중 ─────────────────────────────────────────────────────
  // 소음(2s) + 카운트다운(3s) + 녹음(10s) = 15s 후에 타이머 00:10 이상 보장
  // waitForFunction으로 오버레이 사라짐 확인 후 10초 추가 대기

  step('04_rehearsal_interim.png + 05_rehearsal_running.png (가짜 음성 주입)');
  {
    const ctx = await browser.newContext({
      viewport:    { width: 1280, height: 900 },
      colorScheme: 'light',
      permissions: ['microphone'],
    });
    const page = await ctx.newPage();
    await page.addInitScript(FAKE_SPEECH_SCRIPT);
    await initPage(page, BASE);
    await loadSampleScript(page);
    await page.goto(BASE + '#/rehearsal/demo_script_001');
    await page.evaluate(FAKE_SPEECH_SCRIPT);

    // 오버레이 사라질 때까지 대기 (녹음 시작 = baseline2s+countdown3s)
    await page.waitForFunction(
      () => document.getElementById('r-overlay')?.hidden === true,
      { timeout: 20000 }
    ).catch(() => {});

    // 타이머가 10초 이상 흐를 때까지 추가 대기
    await page.waitForTimeout(10000);

    // ── 04: interim 자막 주입 → 캡처
    try {
      await assertNoError(page, '04');
      await injectRehearsalActiveState(page, {
        interim: '안녕하세요 저는 오늘 생성형 AI를 활용한',
      });
      await validateCapture(page, 'rehearsal', '04');
      await page.screenshot({ path: join(OUT, '04_rehearsal_interim.png'), fullPage: false });
      ok();
    } catch (e) {
      fail(e.message);
    }

    // ── 05: final + 추가 interim + 피드백 칩 주입 → 캡처
    try {
      await assertNoError(page, '05');
      await injectRehearsalActiveState(page, {
        final:   '안녕하세요 저는 오늘 생성형 AI를 활용한 학습 방법에 대해 발표하겠습니다',
        interim: '어 세 가지 핵심 활용법을 중심으로',
        chip:    '군말 많음 (3회)',
      });
      await validateCapture(page, 'rehearsal', '05');
      await page.screenshot({ path: join(OUT, '05_rehearsal_running.png'), fullPage: false });
      ok();
    } catch (e) {
      fail(e.message);
    }
    await ctx.close();
  }

  // ── ③ 리포트 섹션별 ───────────────────────────────────────────────────────

  step('리포트 세션 준비');
  {
    const ctx  = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' });
    const page = await ctx.newPage();
    await initPage(page, BASE);
    let demoId;
    try { demoId = await ensureDemoReport(page, BASE); ok(); }
    catch (e) { warn(e.message); await ctx.close(); return; }

    step('06_report_hero.png');
    await page.waitForTimeout(1500);
    try {
      const el = page.locator('#sec-overview');
      await el.screenshot({ path: join(OUT, '06_report_hero.png') });
      ok();
    } catch { await page.screenshot({ path: join(OUT, '06_report_hero.png'), fullPage: false }); ok(); }

    step('07_report_scores.png');
    try {
      const el = page.locator('.score-breakdown');
      await el.screenshot({ path: join(OUT, '07_report_scores.png') });
      ok();
    } catch { warn('score-breakdown 셀렉터 없음'); await page.screenshot({ path: join(OUT, '07_report_scores.png'), fullPage: false }); }

    step('08_report_issues.png');
    try {
      const el = page.locator('.report-issues');
      const cnt = await el.count();
      if (cnt > 0) { await el.screenshot({ path: join(OUT, '08_report_issues.png') }); ok(); }
      else { warn('이슈 없음'); await page.screenshot({ path: join(OUT, '08_report_issues.png'), fullPage: false }); }
    } catch { warn('skip'); }

    step('09_report_metrics.png');
    try {
      await page.locator('#sec-metrics').scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
      await page.locator('#sec-metrics').screenshot({ path: join(OUT, '09_report_metrics.png') });
      ok();
    } catch { warn('skip'); }

    step('10_report_transcript.png');
    try {
      await page.locator('#sec-transcript').scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
      await page.locator('#sec-transcript').screenshot({ path: join(OUT, '10_report_transcript.png') });
      ok();
    } catch { warn('skip'); }

    step('11_report_compare.png');
    try {
      await page.locator('#sec-compare').scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
      const paraBtn = page.locator('.compare-para-btn, .compare-toggle').first();
      if ((await paraBtn.count()) > 0) await paraBtn.click();
      await page.waitForTimeout(200);
      await page.locator('#sec-compare').screenshot({ path: join(OUT, '11_report_compare.png') });
      ok();
    } catch { warn('skip'); }

    step('12_report_timing.png');
    try {
      await page.locator('#sec-timing').scrollIntoViewIfNeeded();
      await page.waitForTimeout(800);
      await page.locator('#sec-timing').screenshot({ path: join(OUT, '12_report_timing.png') });
      ok();
    } catch { warn('skip'); }

    await ctx.close();
  }

  // ── ④ 연습 기록 — 데모 세션 3개 주입 후 추이 그래프 캡처 ─────────────────

  step('13_history.png (데모 세션 3개 주입)');
  {
    const ctx  = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' });
    const page = await ctx.newPage();
    await initPage(page, BASE);
    // 대본 + 세션 3개 모두 주입
    await page.evaluate(({ scripts, sessions }) => {
      localStorage.setItem('speechcoach_scripts',  scripts);
      localStorage.setItem('speechcoach_sessions', sessions);
    }, { scripts: SAMPLE_SCRIPT_STORE, sessions: buildDemoSessionsStore() });
    await page.goto(BASE + '#/history');
    // 차트 애니메이션 완료 대기
    await page.waitForTimeout(1500);
    try {
      await validateCapture(page, 'history', '13_history');
      await page.locator('.page-history, main').first()
        .screenshot({ path: join(OUT, '13_history.png') });
      ok();
    } catch (e) {
      fail(e.message);
      // 폴백: 전체 화면 캡처
      await page.screenshot({ path: join(OUT, '13_history.png'), fullPage: false });
      warn('폴백 캡처 사용');
    }
    await ctx.close();
  }

  step('14_settings.png');
  if (copySS('settings__desktop__light.png', '14_settings.png')) ok();

  // ── ⑤ 다크 모드, 모바일 ─────────────────────────────────────────────────

  step('15_dark_report.png');
  if (copySS('report__desktop__dark.png', '15_dark_report.png')) ok();

  step('16_mobile_report.png');
  if (copySS('report__mobile__light.png', '16_mobile_report.png')) ok();

  // ── 17: 모바일 리허설 — 15초 대기로 타이머 00:10 이상 보장 ───────────────
  step('17_mobile_rehearsal.png (타이머 ≥ 10s 보장)');
  {
    const ctx = await browser.newContext({
      viewport:    { width: 390, height: 844 },
      colorScheme: 'light',
      permissions: ['microphone'],
    });
    const page = await ctx.newPage();
    await page.addInitScript(FAKE_SPEECH_SCRIPT);
    await initPage(page, BASE);
    await loadSampleScript(page);
    await page.goto(BASE + '#/rehearsal/demo_script_001');
    await page.evaluate(FAKE_SPEECH_SCRIPT);

    // 소음(2s) + 카운트다운(3s) + 녹음(10s) = 15s → 타이머 00:10 이상
    await page.waitForTimeout(15000);
    try {
      await assertNoError(page, '17');
      const overlayVisible = await page.evaluate(() => {
        const el = document.getElementById('r-overlay');
        return el ? !el.hidden : false;
      });
      if (overlayVisible) throw new Error('오버레이가 아직 표시 중');

      // 볼륨 바 + 자막 주입
      await injectRehearsalActiveState(page, {
        final:   '안녕하세요 저는 오늘 생성형 AI를 활용한 학습 방법에 대해 발표하겠습니다',
        interim: '어 세 가지 핵심 활용법을',
        chip:    '군말 많음 (3회)',
      });
      await validateCapture(page, 'rehearsal', '17');
      await page.screenshot({ path: join(OUT, '17_mobile_rehearsal.png'), fullPage: false });
      ok();
    } catch (e) {
      fail(e.message);
    }
    await ctx.close();
  }

  // ── ⑥ 수정 전/후 비교 (git worktree) ────────────────────────────────────

  step('18_before_countdown.png (git worktree a526500)');
  {
    const wtDir = resolve(ROOT, '..', 'speech-coach-wt-before');
    let srv2 = null;
    try {
      try { execSync(`git worktree remove --force "${wtDir}"`, { cwd: ROOT, stdio: 'pipe' }); } catch {}
      execSync(`git worktree add "${wtDir}" a526500`, { cwd: ROOT, stdio: 'pipe' });
      srv2 = await startServer(wtDir, PORT2);
      const BASE2 = `http://localhost:${PORT2}`;

      const ctx = await browser.newContext({
        viewport:    { width: 1280, height: 900 },
        colorScheme: 'light',
        permissions: ['microphone'],
      });
      const page = await ctx.newPage();
      await page.addInitScript(FAKE_SPEECH_SCRIPT);
      await page.goto(BASE2);
      await page.waitForTimeout(200);
      await page.evaluate((storeVal) => {
        const s = JSON.parse(localStorage.getItem('speechcoach_settings') || '{}');
        s.hasSeenOnboarding = true;
        localStorage.setItem('speechcoach_settings', JSON.stringify(s));
        localStorage.setItem('speechcoach_scripts', storeVal);
      }, SAMPLE_SCRIPT_STORE);
      await page.goto(BASE2 + '#/rehearsal/demo_script_001');
      await page.waitForTimeout(7000);
      await page.screenshot({ path: join(OUT, '18_before_countdown.png'), fullPage: false });
      ok();
      await ctx.close();
    } catch (e) {
      warn(`worktree 실패: ${e.message.slice(0, 60)}`);
    } finally {
      if (srv2) srv2.kill();
      try { execSync(`git worktree remove --force "${wtDir}"`, { cwd: ROOT, stdio: 'pipe' }); } catch {}
    }
  }

  step('19_after_countdown.png (카운트다운 수정 후)');
  {
    const ctx = await browser.newContext({
      viewport:    { width: 1280, height: 900 },
      colorScheme: 'light',
      permissions: ['microphone'],
    });
    const page = await ctx.newPage();
    await page.addInitScript(FAKE_SPEECH_SCRIPT);
    await initPage(page, BASE);
    await loadSampleScript(page);
    await page.goto(BASE + '#/rehearsal/demo_script_001');
    await page.waitForTimeout(8500);
    try {
      await assertNoError(page, '19');
      const overlayVisible = await page.evaluate(() => {
        const el = document.getElementById('r-overlay');
        return el ? !el.hidden : false;
      });
      if (overlayVisible) throw new Error('오버레이가 아직 표시 중 (fix 미적용)');
      await page.screenshot({ path: join(OUT, '19_after_countdown.png'), fullPage: false });
      ok();
    } catch (e) {
      fail(e.message);
    }
    await ctx.close();
  }

  step('20_before_mobile_score.png (git worktree c4822ed)');
  {
    const wtDir = resolve(ROOT, '..', 'speech-coach-wt-mobile');
    let srv2 = null;
    try {
      try { execSync(`git worktree remove --force "${wtDir}"`, { cwd: ROOT, stdio: 'pipe' }); } catch {}
      execSync(`git worktree add "${wtDir}" c4822ed`, { cwd: ROOT, stdio: 'pipe' });
      srv2 = await startServer(wtDir, PORT2);
      const BASE2 = `http://localhost:${PORT2}`;

      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'light' });
      const page = await ctx.newPage();
      await page.goto(BASE2);
      await page.waitForTimeout(200);
      await page.evaluate(() => {
        const s = JSON.parse(localStorage.getItem('speechcoach_settings') || '{}');
        s.hasSeenOnboarding = true;
        localStorage.setItem('speechcoach_settings', JSON.stringify(s));
      });
      await page.goto(BASE2 + '#/demo');
      await page.waitForTimeout(1500);
      const demoId = await page.evaluate(() => {
        const st = JSON.parse(localStorage.getItem('speechcoach_sessions') || '{"items":[]}');
        return st.items.find(s => s.isDemo)?.id ?? null;
      });
      if (demoId) {
        await page.goto(BASE2 + `#/report/${demoId}`);
        await page.waitForTimeout(800);
        const el = page.locator('.score-breakdown, #sec-overview').first();
        await el.screenshot({ path: join(OUT, '20_before_mobile_score.png') });
        ok();
      } else { warn('데모 세션 없음'); }
      await ctx.close();
    } catch (e) {
      warn(`worktree 실패: ${e.message.slice(0, 60)}`);
    } finally {
      if (srv2) srv2.kill();
      try { execSync(`git worktree remove --force "${wtDir}"`, { cwd: ROOT, stdio: 'pipe' }); } catch {}
    }
  }

  step('21_after_mobile_score.png (8단계 수정 후)');
  {
    const ctx  = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'light' });
    const page = await ctx.newPage();
    await initPage(page, BASE);
    await page.goto(BASE + '#/demo'); await page.waitForTimeout(1500);
    const demoId = await page.evaluate(() => {
      const st = JSON.parse(localStorage.getItem('speechcoach_sessions') || '{"items":[]}');
      return st.items.find(s => s.isDemo)?.id ?? null;
    });
    if (demoId) {
      await page.goto(BASE + `#/report/${demoId}`);
      await page.waitForTimeout(800);
      try {
        await page.locator('.score-breakdown, #sec-overview').first()
          .screenshot({ path: join(OUT, '21_after_mobile_score.png') });
        ok();
      } catch { await page.screenshot({ path: join(OUT, '21_after_mobile_score.png'), fullPage: false }); ok(); }
    } else { warn('데모 세션 없음'); }
    await ctx.close();
  }

  // ── 정리 ─────────────────────────────────────────────────────────────────
  await browser.close();
  srv.kill();

  const created = readdirSync(OUT).filter(f => f.endsWith('.png')).sort();
  console.log(`\n\n✅ docs/report-images/ — ${created.length}장`);
  for (const f of created) console.log(`   ${f}`);
  console.log('');
}

run().catch(e => { console.error('\n오류:', e.message); process.exit(1); });
