/**
 * generate-report-images.mjs — 보고서용 이미지 생성
 * 사용: node scripts/generate-report-images.mjs
 *
 * docs/report-images/ 에 번호_내용.png 형식으로 저장합니다.
 * Chrome (channel: 'chrome') 사용, --use-fake-device-for-media-stream으로 가짜 마이크 주입.
 * 가짜 webkitSpeechRecognition은 addInitScript로 앱 코드 수정 없이 주입.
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
const SS     = join(ROOT, 'docs', 'screenshots');   // 기존 스크린샷 소스

mkdirSync(OUT, { recursive: true });

const PORT  = 7912;
const PORT2 = 7913; // before/after 두 번째 서버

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

// ── 가짜 webkitSpeechRecognition (addInitScript 주입용) ──────────────────────
const FAKE_SPEECH_SCRIPT = `
(function () {
  if (window.__fakeSpeechInjected) return;
  window.__fakeSpeechInjected = true;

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
      // 대본 첫 문장을 interim→final 순서로 발화 시뮬레이션
      const steps = [
        [400,  '안녕하세요',                                            false],
        [1200, '안녕하세요 저는 오늘',                                   false],
        [2200, '안녕하세요 저는 오늘 생성형 AI를 활용한',                 false],
        [3200, '안녕하세요 저는 오늘 생성형 AI를 활용한 학습법에 대해 발표하겠습니다', true],
        [4800, '어',                                                     false],
        [5600, '어 먼저',                                                false],
        [6600, '어 먼저 현재 사용할 수 있는 AI 도구들을',                 false],
        [7800, '어 먼저 현재 사용할 수 있는 AI 도구들을 살펴보겠습니다', true],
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

// ── 가로 오버플로우 체크 ─────────────────────────────────────────────────────
async function checkOverflow(page) {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll('*'))
      .filter(el => {
        const cls = (el.className?.toString?.() ?? '').trim();
        if (cls.includes('visually-hidden')) return false;
        const s = window.getComputedStyle(el);
        if (s.visibility === 'hidden' || s.display === 'none') return false;
        return el.scrollWidth > el.clientWidth + 2;
      })
      .map(el => `${el.tagName.toLowerCase()}${el.id ? '#'+el.id : ''} (${el.scrollWidth}>${el.clientWidth})`)
  );
}

// ── 메인 ─────────────────────────────────────────────────────────────────────
async function run() {
  console.log('\n📸 말:하기 보고서 이미지 생성\n' + '─'.repeat(44));

  // 서버 시작
  step('로컬 서버 시작');
  const srv = await startServer(ROOT, PORT);
  const BASE = `http://localhost:${PORT}`;
  ok();

  // 브라우저 (가짜 마이크)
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
    // 샘플 대본 로드
    await page.evaluate(() => {
      const existing = JSON.parse(localStorage.getItem('speechcoach_scripts') || '{"version":2,"items":[]}');
      const hasDemo  = existing.items.some(s => s.id === 'demo_script_001');
      if (!hasDemo) {
        existing.items.push({
          id: 'demo_script_001', title: '생성형 AI를 활용한 학습법 (약 2분)',
          content: '슬라이드 1\n---\n슬라이드 2', totalTargetSeconds: 110,
          createdAt: Date.now() - 86400000,
        });
        localStorage.setItem('speechcoach_scripts', JSON.stringify(existing));
      }
    });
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
    await page.goto(BASE + '#/scripts/demo_script_001/edit');
    await page.waitForTimeout(600);
    try {
      const el = page.locator('#editor-wrap, .editor-wrap, .page-editor-layout, main').first();
      await el.screenshot({ path: join(OUT, '03_editor.png') });
      ok();
    } catch { await page.screenshot({ path: join(OUT, '03_editor.png'), fullPage: false }); ok(); }
    await ctx.close();
  }

  // ── ② 리허설 녹음 중 (가짜 webkitSpeechRecognition + 가짜 마이크) ─────────

  step('04_rehearsal_interim.png (가짜 음성 주입)');
  {
    const ctx  = await browser.newContext({
      viewport: { width: 1280, height: 900 }, colorScheme: 'light',
      permissions: ['microphone'],
    });
    const page = await ctx.newPage();
    await page.addInitScript(FAKE_SPEECH_SCRIPT);
    await initPage(page, BASE);
    await page.goto(BASE + '#/rehearsal/demo_script_001');
    // 소음 측정(2초) + 카운트다운(3초) + interim 등장(1.5초)
    await page.waitForTimeout(7000);
    await page.screenshot({ path: join(OUT, '04_rehearsal_interim.png'), fullPage: false });
    ok();
    // 조금 더 기다려 final + 두 번째 interim
    await page.waitForTimeout(2500);
    await page.screenshot({ path: join(OUT, '05_rehearsal_running.png'), fullPage: false });
    ok();
    await ctx.close();
  }
  step('05_rehearsal_running.png'); // already captured above, just log
  // (already written inside step 04 block)

  // ── ③ 리포트 섹션별 ───────────────────────────────────────────────────────

  step('리포트 세션 준비');
  {
    // 리포트 화면 공유용 컨텍스트
    const ctx  = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' });
    const page = await ctx.newPage();
    await initPage(page, BASE);
    let demoId;
    try { demoId = await ensureDemoReport(page, BASE); ok(); }
    catch (e) { warn(e.message); await ctx.close(); goto_fallback: { } }

    if (demoId) {
      // 06 hero + 점수 게이지 카운트업 대기
      step('06_report_hero.png');
      await page.waitForTimeout(1500); // 카운트업 완료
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
      } catch { warn('score-breakdown 셀렉터 없음, fullPage 대체'); await page.screenshot({ path: join(OUT, '07_report_scores.png'), fullPage: false }); }

      step('08_report_issues.png');
      try {
        const el = page.locator('.report-issues');
        const cnt = await el.count();
        if (cnt > 0) { await el.screenshot({ path: join(OUT, '08_report_issues.png') }); ok(); }
        else { warn('이슈 없음(데이터 조건)'); await page.screenshot({ path: join(OUT, '08_report_issues.png'), fullPage: false }); }
      } catch { warn('skip'); }

      step('09_report_metrics.png');
      try {
        await page.locator('#sec-metrics').scrollIntoViewIfNeeded();
        await page.waitForTimeout(400);
        const el = page.locator('#sec-metrics');
        await el.screenshot({ path: join(OUT, '09_report_metrics.png') });
        ok();
      } catch { warn('skip'); }

      step('10_report_transcript.png');
      try {
        await page.locator('#sec-transcript').scrollIntoViewIfNeeded();
        await page.waitForTimeout(400);
        const el = page.locator('#sec-transcript');
        await el.screenshot({ path: join(OUT, '10_report_transcript.png') });
        ok();
      } catch { warn('skip'); }

      step('11_report_compare.png');
      try {
        await page.locator('#sec-compare').scrollIntoViewIfNeeded();
        await page.waitForTimeout(400);
        // 바꿔말함 첫 번째 항목 클릭 (펼치기)
        const paraBtn = page.locator('.compare-para-btn, .compare-toggle').first();
        if ((await paraBtn.count()) > 0) await paraBtn.click();
        await page.waitForTimeout(200);
        const el = page.locator('#sec-compare');
        await el.screenshot({ path: join(OUT, '11_report_compare.png') });
        ok();
      } catch { warn('skip'); }

      step('12_report_timing.png');
      try {
        await page.locator('#sec-timing').scrollIntoViewIfNeeded();
        await page.waitForTimeout(800); // 차트 애니메이션 완료
        const el = page.locator('#sec-timing');
        await el.screenshot({ path: join(OUT, '12_report_timing.png') });
        ok();
      } catch { warn('skip'); }
    }
    await ctx.close();
  }

  // ── ④ 연습 기록 추이 그래프, 설정 화면 ──────────────────────────────────

  step('13_history.png');
  {
    const ctx  = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' });
    const page = await ctx.newPage();
    await initPage(page, BASE);
    // 데모 세션 먼저 생성
    await page.goto(BASE + '#/demo'); await page.waitForTimeout(1500);
    await page.goto(BASE + '#/history'); await page.waitForTimeout(600);
    // 데모 표시 토글 (숨겨져 있으면 표시)
    const showBtn = page.locator('.btn-link, [data-action="show-demo"]').first();
    if ((await showBtn.count()) > 0) await showBtn.click().catch(() => {});
    await page.waitForTimeout(300);
    try {
      const el = page.locator('.page-history, main').first();
      await el.screenshot({ path: join(OUT, '13_history.png') });
      ok();
    } catch { await page.screenshot({ path: join(OUT, '13_history.png'), fullPage: false }); ok(); }
    await ctx.close();
  }

  step('14_settings.png');
  if (copySS('settings__desktop__light.png', '14_settings.png')) ok();

  // ── ⑤ 다크 모드, 모바일 ─────────────────────────────────────────────────

  step('15_dark_report.png');
  if (copySS('report__desktop__dark.png', '15_dark_report.png')) ok();

  step('16_mobile_report.png');
  if (copySS('report__mobile__light.png', '16_mobile_report.png')) ok();

  step('17_mobile_rehearsal.png');
  if (copySS('rehearsal-no-mic__mobile__light.png', '17_mobile_rehearsal.png')) ok();

  // ── ⑥ 수정 전/후 비교 (git worktree) ────────────────────────────────────

  // 카운트다운 오버레이 버그: 0e822de 이전 커밋 = a526500
  step('18_before_countdown.png (git worktree a526500)');
  {
    const wtDir = resolve(ROOT, '..', 'speech-coach-wt-before');
    let srv2 = null;
    try {
      // 기존 worktree 정리
      try { execSync(`git worktree remove --force "${wtDir}"`, { cwd: ROOT, stdio: 'pipe' }); } catch {}
      execSync(`git worktree add "${wtDir}" a526500`, { cwd: ROOT, stdio: 'pipe' });
      srv2 = await startServer(wtDir, PORT2);
      const BASE2 = `http://localhost:${PORT2}`;

      const ctx = await browser.newContext({
        viewport:    { width: 1280, height: 900 }, colorScheme: 'light',
        permissions: ['microphone'],
      });
      const page = await ctx.newPage();
      await page.addInitScript(FAKE_SPEECH_SCRIPT);
      await page.goto(BASE2);
      await page.waitForTimeout(200);
      await page.evaluate(() => {
        const s = JSON.parse(localStorage.getItem('speechcoach_settings') || '{}');
        s.hasSeenOnboarding = true;
        localStorage.setItem('speechcoach_settings', JSON.stringify(s));
      });
      await page.evaluate(() => {
        const existing = JSON.parse(localStorage.getItem('speechcoach_scripts') || '{"version":2,"items":[]}');
        const hasDemo  = existing.items.some(s => s.id === 'demo_script_001');
        if (!hasDemo) {
          existing.items.push({ id:'demo_script_001', title:'테스트 대본', content:'슬라이드 1\n---\n슬라이드 2', totalTargetSeconds:110, createdAt:Date.now() });
          localStorage.setItem('speechcoach_scripts', JSON.stringify(existing));
        }
      });
      await page.goto(BASE2 + '#/rehearsal/demo_script_001');
      // 소음 측정 완료 + 카운트다운 도중 (3초 대기 — 오버레이가 사라지지 않는 버그)
      await page.waitForTimeout(5000);
      await page.screenshot({ path: join(OUT, '18_before_countdown.png'), fullPage: false });
      ok();
      await ctx.close();
    } catch (e) {
      warn(`worktree 실패: ${e.message.slice(0, 60)}`);
      // 폴백: rehearsal-no-mic 화면 복사
      if (existsSync(join(SS, 'onboarding__desktop__light.png'))) {
        copySS('onboarding__desktop__light.png', '18_before_countdown.png');
      }
    } finally {
      if (srv2) srv2.kill();
      try { execSync(`git worktree remove --force "${wtDir}"`, { cwd: ROOT, stdio: 'pipe' }); } catch {}
    }
  }

  step('19_after_countdown.png (카운트다운 수정 후)');
  {
    const ctx = await browser.newContext({
      viewport:    { width: 1280, height: 900 }, colorScheme: 'light',
      permissions: ['microphone'],
    });
    const page = await ctx.newPage();
    await page.addInitScript(FAKE_SPEECH_SCRIPT);
    await initPage(page, BASE);
    await page.evaluate(() => {
      const existing = JSON.parse(localStorage.getItem('speechcoach_scripts') || '{"version":2,"items":[]}');
      if (!existing.items.some(s => s.id === 'demo_script_001')) {
        existing.items.push({ id:'demo_script_001', title:'테스트 대본', content:'슬라이드 1\n---\n슬라이드 2', totalTargetSeconds:110, createdAt:Date.now() });
        localStorage.setItem('speechcoach_scripts', JSON.stringify(existing));
      }
    });
    await page.goto(BASE + '#/rehearsal/demo_script_001');
    // 카운트다운 완료 후 (8초) — 오버레이가 사라진 상태
    await page.waitForTimeout(8500);
    await page.screenshot({ path: join(OUT, '19_after_countdown.png'), fullPage: false });
    ok();
    await ctx.close();
  }

  // 모바일 점수 막대 겹침: 1a4221b 이전 = c4822ed
  step('20_before_mobile_score.png (git worktree c4822ed)');
  {
    const wtDir = resolve(ROOT, '..', 'speech-coach-wt-mobile');
    let srv2 = null;
    try {
      try { execSync(`git worktree remove --force "${wtDir}"`, { cwd: ROOT, stdio: 'pipe' }); } catch {}
      execSync(`git worktree add "${wtDir}" c4822ed`, { cwd: ROOT, stdio: 'pipe' });
      srv2 = await startServer(wtDir, PORT2);
      const BASE2 = `http://localhost:${PORT2}`;

      const ctx = await browser.newContext({
        viewport: { width: 390, height: 844 }, colorScheme: 'light',
      });
      const page = await ctx.newPage();
      await page.goto(BASE2);
      await page.waitForTimeout(200);
      await page.evaluate(() => {
        const s = JSON.parse(localStorage.getItem('speechcoach_settings') || '{}');
        s.hasSeenOnboarding = true;
        localStorage.setItem('speechcoach_settings', JSON.stringify(s));
      });
      // 데모 세션 실행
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
      copySS('report__mobile__light.png', '20_before_mobile_score.png');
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
        const el = page.locator('.score-breakdown, #sec-overview').first();
        await el.screenshot({ path: join(OUT, '21_after_mobile_score.png') });
        ok();
      } catch { await page.screenshot({ path: join(OUT, '21_after_mobile_score.png'), fullPage: false }); ok(); }
    } else { warn('데모 세션 없음'); }
    await ctx.close();
  }

  // ── ⑦ 실측 리포트 PDF → PNG 변환 시도 ───────────────────────────────────

  step('22_test_report_3.png (PDF 변환 시도)');
  {
    const pdfPath = join(ROOT, 'docs', 'test-reports', '3차_수정 후.pdf');
    if (!existsSync(pdfPath)) { warn('PDF 없음'); }
    else {
      try {
        // pdfjs-dist가 설치돼 있으면 변환, 없으면 스킵
        const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs').catch(() => null) ?? {};
        if (getDocument) {
          // PDF 로드 및 첫 페이지 PNG 변환은 Node.js canvas 필요 (생략)
          warn('pdfjs-dist 있음 — canvas 없어 변환 스킵, 링크 사용');
        } else {
          warn('pdfjs-dist 없음 — 링크 사용');
        }
      } catch { warn('변환 불가, 링크 사용'); }
    }
  }

  // ── 정리 ─────────────────────────────────────────────────────────────────
  await browser.close();
  srv.kill();

  // 생성된 파일 목록
  const created = readdirSync(OUT).filter(f => f.endsWith('.png')).sort();
  console.log(`\n\n✅ docs/report-images/ — ${created.length}장 생성`);
  for (const f of created) console.log(`   ${f}`);
  console.log('');
}

run().catch(e => { console.error('\n오류:', e.message); process.exit(1); });
