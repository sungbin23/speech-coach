/**
 * render-mermaid.mjs — README의 Mermaid 구조도를 PNG로 렌더링
 * 사용: node scripts/render-mermaid.mjs
 * 출력: docs/presentation/system-diagram.png
 * Playwright + Mermaid CDN 사용 (별도 설치 불필요)
 */

import { chromium }      from 'playwright';
import { writeFileSync, mkdirSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath }   from 'url';

const __dir = dirname(fileURLToPath(import.meta.url));
const OUT   = resolve(__dir, '..', 'docs', 'presentation', 'system-diagram.png');
mkdirSync(resolve(__dir, '..', 'docs', 'presentation'), { recursive: true });

const DIAGRAM = `flowchart LR
    MIC["마이크 입력"] --> SPEECH["Web Speech API\\n음성 인식"]
    MIC --> AUDIO["Web Audio API\\nRMS 음량 분석"]
    SPEECH --> RAW["rawSession\\nsegments + volumeFrames\\n+ slideTimings"]
    AUDIO --> RAW
    RAW --> ENGINE["analyzeSession\\n분석 엔진"]
    ENGINE --> SPEED["speedAnalyzer\\nSPM 대본 기준 보정"]
    ENGINE --> FILLER["fillerDetector\\n오탐 방지 · 대본 차감"]
    ENGINE --> PAUSE["pauseDetector\\n소음 보정 임계값"]
    ENGINE --> MATCH["scriptMatcher\\nLevenshtein + bigram Dice"]
    ENGINE --> TIMING["slideTiming\\n목표 대비 편차"]
    SPEED & FILLER & PAUSE & MATCH & TIMING --> SCORE["scorer.js\\n항목별 점수"]
    SCORE --> RESULT["AnalysisResult\\n종합 100점"]
    RESULT --> REPORT["결과 리포트\\n#/report/:id"]
    RESULT --> STORE["localStorage\\n세션 저장"]`;

const HTML = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { background: #fff; display: flex; justify-content: center; padding: 32px; }
  #diagram { max-width: 100%; }
  .mermaid { font-family: 'Pretendard', -apple-system, 'Noto Sans KR', sans-serif !important; }
</style>
<link rel="preconnect" href="https://cdn.jsdelivr.net">
<link href="https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/static/pretendard.css" rel="stylesheet">
</head>
<body>
<div id="diagram">
<div class="mermaid">
${DIAGRAM}
</div>
</div>
<script type="module">
  import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs';
  mermaid.initialize({
    startOnLoad: true,
    theme: 'default',
    themeVariables: {
      fontFamily: "'Pretendard', -apple-system, 'Noto Sans KR', sans-serif",
      fontSize: '17px',
      primaryColor: '#e8ecff',
      primaryBorderColor: '#3B5BFF',
      primaryTextColor: '#1a1a2e',
      lineColor: '#3B5BFF',
      edgeLabelBackground: '#fff',
    },
    flowchart: { curve: 'basis', padding: 20 },
  });
  window._mermaidDone = false;
  mermaid.init(undefined, '.mermaid').then(() => {
    window._mermaidDone = true;
  }).catch(() => {
    window._mermaidDone = true;
  });
</script>
</body>
</html>`;

async function run() {
  console.log('🔷 Mermaid 구조도 렌더링 시작...');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  // deviceScaleFactor: 2 → 2× 해상도로 캡처해 슬라이드에서 선명하게 표시
  const ctx     = await browser.newContext({ viewport: { width: 2400, height: 900 }, deviceScaleFactor: 2 });
  const page    = await ctx.newPage();

  await page.setContent(HTML, { waitUntil: 'domcontentloaded' });

  // Mermaid 렌더링 완료 대기
  await page.waitForFunction(() => window._mermaidDone === true, { timeout: 15000 })
    .catch(() => console.warn('  mermaid 대기 타임아웃, 계속 진행'));
  await page.waitForTimeout(500);

  // SVG 요소가 생성됐는지 확인
  const svgCount = await page.evaluate(() =>
    document.querySelectorAll('#diagram svg').length
  );
  if (!svgCount) throw new Error('Mermaid SVG 렌더링 실패');

  // diagram 요소 캡처
  const el = page.locator('#diagram');
  const buf = await el.screenshot({ type: 'png' });
  writeFileSync(OUT, buf);

  await browser.close();
  console.log(`✅ 저장: ${OUT}`);
}

run().catch(e => { console.error('오류:', e.message); process.exit(1); });
