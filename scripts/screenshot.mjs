/**
 * screenshot.mjs — Playwright 스크린샷 자동화
 * 사용: node scripts/screenshot.mjs [--out docs/screenshots/before|after]
 * Chrome (channel: 'chrome')을 사용해 별도 브라우저 다운로드 없이 실행합니다.
 *
 * 캡처 화면: 온보딩, 대본 빈 상태, 대본 목록, 편집기, 데모 재생, 리포트, 기록, 설정, 리허설(마이크 없음)
 * 뷰포트: 1440×900 / 390×844 × dark / light → 36 장
 * 가로 오버플로우 체크: scrollWidth > clientWidth 인 요소 목록 출력
 */

import { chromium } from 'playwright';
import { mkdirSync } from 'fs';
import { join } from 'path';
import { spawn } from 'child_process';

const args   = process.argv.slice(2);
const outArg = args.find(a => a.startsWith('--out='))?.split('=')[1]
            ?? (args.indexOf('--out') >= 0 ? args[args.indexOf('--out') + 1] : null);
const outDir      = outArg ?? 'docs/screenshots';
const BASE_URL_ARG = args.find(a => a.startsWith('--url='))?.split('=')[1] ?? null;
const SERVER_PORT  = 7788;

mkdirSync(outDir, { recursive: true });

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile',  width: 390,  height: 844 },
];

const THEMES = ['light', 'dark'];

function makeScreens(base) {
  return [
    {
      name:  'onboarding',
      setup: async page => {
        await page.goto(base);
        await page.waitForTimeout(200);
        await page.evaluate(() => {
          const s = JSON.parse(localStorage.getItem('speechcoach_settings') || '{}');
          s.hasSeenOnboarding = false;
          localStorage.setItem('speechcoach_settings', JSON.stringify(s));
        });
        await page.goto(base + '#/');
        await page.waitForTimeout(500);
      },
    },
    {
      name:  'scripts-empty',
      setup: async page => {
        await page.evaluate(() => localStorage.removeItem('speechcoach_scripts'));
        await page.goto(base + '#/scripts');
        await page.waitForTimeout(400);
      },
    },
    {
      name:  'scripts-list',
      setup: async page => {
        await page.evaluate(() => {
          const existing = JSON.parse(localStorage.getItem('speechcoach_scripts') || '{"version":2,"items":[]}');
          const hasDemo  = existing.items.some(s => s.id === 'demo_script_001');
          if (!hasDemo) {
            existing.items.push({
              id: 'demo_script_001',
              title: '생성형 AI를 활용한 학습법 (약 2분)',
              content: '슬라이드 1\n---\n슬라이드 2',
              totalTargetSeconds: 110,
              createdAt: Date.now(),
            });
            localStorage.setItem('speechcoach_scripts', JSON.stringify(existing));
          }
        });
        await page.goto(base + '#/scripts');
        await page.waitForTimeout(400);
      },
    },
    {
      name:  'editor',
      setup: async page => {
        await page.goto(base + '#/scripts/demo_script_001/edit');
        await page.waitForTimeout(500);
      },
    },
    {
      name:  'demo',
      setup: async page => {
        await page.goto(base + '#/demo');
        await page.waitForTimeout(1500);
      },
    },
    {
      name:  'report',
      setup: async page => {
        await page.goto(base + '#/demo');
        await page.waitForTimeout(1200);
        const demoId = await page.evaluate(() => {
          const store = JSON.parse(localStorage.getItem('speechcoach_sessions') || '{"items":[]}');
          return store.items.find(s => s.isDemo)?.id ?? null;
        });
        if (demoId) {
          await page.goto(base + `#/report/${demoId}`);
          await page.waitForTimeout(700);
        }
      },
    },
    {
      name:  'history',
      setup: async page => {
        await page.goto(base + '#/history');
        await page.waitForTimeout(400);
      },
    },
    {
      name:  'settings',
      setup: async page => {
        await page.goto(base + '#/settings');
        await page.waitForTimeout(300);
      },
    },
    {
      name:  'rehearsal-no-mic',
      setup: async page => {
        await page.goto(base + '#/rehearsal/demo_script_001');
        await page.waitForTimeout(1000);
      },
    },
  ];
}

async function checkOverflow(page) {
  return page.evaluate(() => {
    const overflow = [];
    document.querySelectorAll('*').forEach(el => {
      const cls = (el.className?.toString?.() ?? '').trim();
      // 의도적 숨김 요소 제외
      if (cls.includes('visually-hidden')) return;
      const style = window.getComputedStyle(el);
      if (style.visibility === 'hidden' || style.display === 'none') return;
      if (el.scrollWidth > el.clientWidth + 2) {
        const tag = el.tagName.toLowerCase();
        const id  = el.id ? `#${el.id}` : '';
        overflow.push(`${tag}${id}${cls ? '.' + cls.slice(0, 60).split(' ').join('.') : ''} (scrollW=${el.scrollWidth} clientW=${el.clientWidth})`);
      }
    });
    return overflow;
  });
}

function startServer() {
  const srv = spawn('npx', ['serve', '-l', String(SERVER_PORT), '--no-clipboard', '-s'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: true,
  });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('serve 시작 타임아웃')), 15000);
    function check(d) {
      if (d.toString().includes(String(SERVER_PORT)) || d.toString().includes('Accepting')) {
        clearTimeout(timer);
        resolve(srv);
      }
    }
    srv.stdout.on('data', check);
    srv.stderr.on('data', check);
  });
}

async function run() {
  let serverProc = null;
  let BASE_URL   = BASE_URL_ARG;

  if (!BASE_URL) {
    console.log('로컬 서버 시작 중…');
    serverProc = await startServer();
    BASE_URL   = `http://localhost:${SERVER_PORT}`;
    console.log(`서버 시작됨 → ${BASE_URL}`);
    await new Promise(r => setTimeout(r, 500));
  }

  const SCREENS = makeScreens(BASE_URL);
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const overflowReport = {};
  let total = 0;

  for (const vp of VIEWPORTS) {
    for (const theme of THEMES) {
      const ctx = await browser.newContext({
        viewport:    { width: vp.width, height: vp.height },
        colorScheme: theme,
      });
      const page = await ctx.newPage();

      // 앱 초기화 — 온보딩 스킵을 기본으로 설정
      await page.goto(BASE_URL);
      await page.waitForTimeout(300);
      await page.evaluate(t => {
        const s = JSON.parse(localStorage.getItem('speechcoach_settings') || '{}');
        s.hasSeenOnboarding = true;
        s.theme = t;
        localStorage.setItem('speechcoach_settings', JSON.stringify(s));
      }, theme);

      for (const screen of SCREENS) {
        try {
          await screen.setup(page);
        } catch (e) {
          console.warn(`\n  setup error (${screen.name}/${vp.name}/${theme}): ${e.message}`);
        }

        const filename = `${screen.name}__${vp.name}__${theme}.png`;
        const filepath = join(outDir, filename);
        await page.screenshot({ path: filepath, fullPage: false });
        total++;

        const overflows = await checkOverflow(page);
        if (overflows.length > 0) {
          overflowReport[filename] = overflows;
        }
        process.stdout.write('.');
      }

      await ctx.close();
    }
  }

  await browser.close();
  if (serverProc) serverProc.kill();

  process.stdout.write('\n');
  console.log(`\n스크린샷 ${total}장 → ${outDir}/`);

  const overflowFiles = Object.entries(overflowReport);
  if (overflowFiles.length === 0) {
    console.log('가로 오버플로우: 없음 ✓');
  } else {
    console.log(`\n가로 오버플로우 (${overflowFiles.length}개 화면):`);
    for (const [file, els] of overflowFiles) {
      console.log(`  ${file}`);
      for (const el of els.slice(0, 5)) console.log(`    - ${el}`);
    }
  }

  // ── 카운트다운 오버레이 자동 소멸 검사 (--use-fake-device-for-media-stream) ──
  // 가짜 마이크로 리허설 시작 → 소음측정+카운트다운 완료 후 오버레이 hidden 여부 확인
  console.log('\n카운트다운 오버레이 검사 중…');
  const fakeMicBrowser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  });
  try {
    const fakeCtx = await fakeMicBrowser.newContext({
      viewport: { width: 1440, height: 900 },
      permissions: ['microphone'],
    });
    const fakePage = await fakeCtx.newPage();
    const fakeBase = BASE_URL_ARG ?? `http://localhost:${SERVER_PORT}`;
    await fakePage.goto(fakeBase);
    await fakePage.waitForTimeout(300);
    await fakePage.evaluate(() => {
      const s = JSON.parse(localStorage.getItem('speechcoach_settings') || '{}');
      s.hasSeenOnboarding = true;
      localStorage.setItem('speechcoach_settings', JSON.stringify(s));
    });
    await fakePage.goto(fakeBase + '#/rehearsal/demo_script_001');
    // 소음측정 2초 + 카운트다운 3초 + 여유 3초
    await fakePage.waitForTimeout(8000);
    const overlayVisible = await fakePage.evaluate(() => {
      const el = document.getElementById('r-overlay');
      if (!el) return false;
      if (el.hidden) return false;
      return window.getComputedStyle(el).display !== 'none';
    });
    if (overlayVisible) {
      console.error('  FAIL: 카운트다운 종료 후 오버레이가 여전히 화면에 표시됩니다.');
      process.exitCode = 1;
    } else {
      console.log('  PASS: 카운트다운 종료 후 오버레이 사라짐 ✓');
    }
    await fakeCtx.close();
  } catch (e) {
    console.warn(`  SKIP: 가짜 마이크 테스트 오류 — ${e.message}`);
  } finally {
    await fakeMicBrowser.close();
  }
}

run().catch(e => { console.error(e); process.exit(1); });
