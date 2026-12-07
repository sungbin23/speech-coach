/**
 * capture-slides.mjs — Marp HTML 슬라이드를 페이지별 PNG로 캡처
 * 출력: docs/presentation/slide-previews/slide_NN.png
 */

import { chromium } from 'playwright';
import { writeFileSync, mkdirSync, readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dir = dirname(fileURLToPath(import.meta.url));
const SLIDES_HTML = resolve(__dir, '..', 'docs', 'presentation', 'slides-preview.html');
const OUT_DIR     = resolve(__dir, '..', 'docs', 'presentation', 'slide-previews');
mkdirSync(OUT_DIR, { recursive: true });

async function run() {
  console.log('🎬 슬라이드 페이지별 캡처 시작...');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();

  await page.goto('file:///' + SLIDES_HTML.replace(/\\/g, '/'), { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);

  // Bespoke 슬라이드 개수 확인
  const slideCount = await page.evaluate(() =>
    document.querySelectorAll('section').length
  );
  console.log(`  슬라이드 수: ${slideCount}`);

  // 첫 슬라이드 캡처 (이미 활성화됨)
  await page.waitForTimeout(500);
  const outPath0 = resolve(OUT_DIR, 'slide_01.png');
  const buf0 = await page.screenshot({ type: 'png' });
  writeFileSync(outPath0, buf0);
  console.log('  slide 01 ✓');

  // 키보드 ArrowRight로 순차 이동 후 캡처
  for (let i = 1; i < slideCount; i++) {
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(400);
    const outPath = resolve(OUT_DIR, `slide_${String(i + 1).padStart(2, '0')}.png`);
    const buf = await page.screenshot({ type: 'png' });
    writeFileSync(outPath, buf);
    console.log(`  slide ${String(i + 1).padStart(2, '0')} ✓`);
  }

  await browser.close();
  console.log(`\n✅ ${slideCount}장 저장: ${OUT_DIR}`);
}

run().catch(e => { console.error('오류:', e.message); process.exit(1); });
