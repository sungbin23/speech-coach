/**
 * record-demo.mjs — 데모 재생 → 리포트 스크롤 GIF 녹화 (10–15초, 2MB 이하 목표)
 *
 * 사전 준비:
 *   1) ffmpeg가 PATH에 있어야 합니다 (GIF 변환).
 *      없으면 webm 파일만 생성됩니다.
 *   2) Chrome(데스크톱)이 설치되어 있어야 합니다.
 *
 * 사용:
 *   node scripts/record-demo.mjs
 *   node scripts/record-demo.mjs --url=https://sungbin23.github.io/speech-coach/
 *
 * 출력: docs/demo.gif (또는 docs/demo.webm)
 */

import { chromium }              from 'playwright';
import { spawn, execFileSync }   from 'child_process';
import { mkdirSync, existsSync, renameSync } from 'fs';
import { join, resolve }         from 'path';

const args       = process.argv.slice(2);
const BASE_URL   = args.find(a => a.startsWith('--url='))?.split('=')[1] ?? null;
const SERVER_PORT = 7790;
const OUT_DIR    = 'docs';
const OUT_WEBM   = join(OUT_DIR, 'demo.webm');
const OUT_GIF    = join(OUT_DIR, 'demo.gif');

mkdirSync(OUT_DIR, { recursive: true });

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

function hasFfmpeg() {
  try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); return true; }
  catch { return false; }
}

async function run() {
  let serverProc = null;
  let url = BASE_URL;

  if (!url) {
    console.log('로컬 서버 시작 중…');
    serverProc = await startServer();
    url = `http://localhost:${SERVER_PORT}`;
    console.log(`서버 시작됨 → ${url}`);
    await new Promise(r => setTimeout(r, 2000));
  }

  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const ctx = await browser.newContext({
    viewport:    { width: 1280, height: 720 },
    colorScheme: 'dark',
    recordVideo: {
      dir: OUT_DIR,
      size: { width: 1280, height: 720 },
    },
  });
  const page = await ctx.newPage();

  // 초기 세팅: 온보딩 스킵, 다크 테마
  await page.goto(url);
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('speechcoach_settings') || '{}');
    s.hasSeenOnboarding = true;
    s.theme = 'dark';
    localStorage.setItem('speechcoach_settings', JSON.stringify(s));
    localStorage.removeItem('speechcoach_sessions');
  });

  // 1) 대본 목록 화면 (1초)
  await page.goto(url + '#/scripts');
  await page.waitForTimeout(1000);

  // 2) 데모 재생 화면으로 이동 (1.5초 대기 — 타이틀 표시)
  await page.goto(url + '#/demo');
  await page.waitForTimeout(1500);

  // 3) 4× 속도로 빠르게 넘어가기 — 4× 버튼 클릭
  try {
    await page.click('text=4×');
    await page.waitForTimeout(400);
  } catch {}

  // 4) 데모가 끝날 때까지 최대 7초 대기 (또는 리포트 URL로 전환 감지)
  let reportUrl = null;
  for (let i = 0; i < 35; i++) {
    await page.waitForTimeout(200);
    const href = page.url();
    if (href.includes('#/report/')) { reportUrl = href; break; }
  }

  // 5) 리포트 화면 — 상단부터 타이밍 차트까지 천천히 스크롤 (5초)
  if (reportUrl) {
    await page.waitForTimeout(500);
    // 점수 게이지 카운트업 대기
    await page.waitForTimeout(800);
    // 느린 스크롤 (5회, 각 300px씩)
    for (let s = 0; s < 5; s++) {
      await page.evaluate(() => window.scrollBy({ top: 320, behavior: 'smooth' }));
      await page.waitForTimeout(600);
    }
    await page.waitForTimeout(500);
  }

  // 녹화 종료
  const videoPath = await page.video()?.path();
  await ctx.close();
  await browser.close();
  if (serverProc) serverProc.kill();

  if (!videoPath) {
    console.error('비디오 경로를 찾지 못했습니다.');
    process.exit(1);
  }

  // webm → docs/demo.webm 이동
  renameSync(videoPath, OUT_WEBM);
  console.log(`webm 저장됨: ${OUT_WEBM}`);

  // ffmpeg로 GIF 변환 (팔레트 최적화, 10fps, 최대 2MB 목표)
  if (hasFfmpeg()) {
    const palette = join(OUT_DIR, 'demo_palette.png');
    try {
      // 1단계: 팔레트 생성
      execFileSync('ffmpeg', [
        '-y', '-i', OUT_WEBM,
        '-vf', 'fps=10,scale=960:-1:flags=lanczos,palettegen=max_colors=128',
        palette,
      ], { stdio: 'inherit' });
      // 2단계: GIF 생성
      execFileSync('ffmpeg', [
        '-y', '-i', OUT_WEBM, '-i', palette,
        '-lavfi', 'fps=10,scale=960:-1:flags=lanczos[x];[x][1:v]paletteuse=dither=bayer',
        '-loop', '0',
        OUT_GIF,
      ], { stdio: 'inherit' });
      // 팔레트 파일 정리
      try { execFileSync('ffmpeg', ['-y'], {}); } catch {}
      import('fs').then(({ unlinkSync }) => { try { unlinkSync(palette); } catch {} });
      const { statSync } = await import('fs');
      const sizeMB = statSync(OUT_GIF).size / (1024 * 1024);
      console.log(`GIF 저장됨: ${OUT_GIF} (${sizeMB.toFixed(1)}MB)`);
      if (sizeMB > 2) {
        console.warn('경고: GIF 크기가 2MB를 초과합니다. 더 짧게 편집하거나 --url 옵션으로 배포 URL을 사용해보세요.');
      }
    } catch (e) {
      console.error('ffmpeg 변환 실패:', e.message);
      console.log('webm 파일을 수동으로 변환하거나 온라인 도구(ezgif.com)를 사용하세요.');
    }
  } else {
    console.log('ffmpeg를 찾을 수 없습니다. docs/demo.webm 파일을 수동으로 GIF로 변환하세요.');
    console.log('  온라인: https://ezgif.com/video-to-gif');
    console.log('  ffmpeg 설치: https://ffmpeg.org/download.html');
  }
}

run().catch(e => { console.error(e); process.exit(1); });
