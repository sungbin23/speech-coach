/**
 * generate-demo-sessions.mjs — 데모 기록 추이용 사전 연산 세션 2개 생성
 *
 * sample-session.json을 기반으로 군말이 더 많고 대본 누락이 있는 1·2회차를 생성.
 * 출력: data/demo/demo-sessions.json  (3회차는 demoPlayer가 실시간으로 생성)
 *
 * 사용: node scripts/generate-demo-sessions.mjs
 */

import { readFileSync, writeFileSync } from 'fs';
import { analyzeSession } from '../js/analysis/index.js';

const baseSession = JSON.parse(readFileSync('./data/demo/sample-session.json', 'utf-8'));
const baseScript  = JSON.parse(readFileSync('./data/demo/sample-script.json', 'utf-8'));
const scriptSnap  = { content: baseScript.content, slides: baseScript.slides };

function cloneDeep(o) { return JSON.parse(JSON.stringify(o)); }
function pre(text, prefix) { return prefix + ' ' + text; }
function suf(text, suffix) { return text + ' ' + suffix; }

// ── Session 1: 군말 많음, slide 2 대본 누락 1개, 멈춤 4회 ──────────────────
const raw1 = cloneDeep(baseSession);

raw1.segments = raw1.segments
  .map((seg, i) => {
    if (!seg.isFinal) return seg;
    if (i === 0)  return { ...seg, text: pre(seg.text, '어 그니까') };   // +1 instant +1 habit
    if (i === 1)  return { ...seg, text: pre(seg.text, '어') };           // +1 instant
    if (i === 3)  return { ...seg, text: suf(seg.text, '약간') };         // +1 habit
    if (i === 4)  return { ...seg, text: pre(seg.text, '음 그니까') };    // +1 instant +1 habit
    if (i === 6)  return { ...seg, text: pre(seg.text, '어 음') };        // +2 instant
    if (i === 11) return { ...seg, text: pre(seg.text, '어 약간') };      // +1 instant +1 habit
    if (i === 12) return { ...seg, text: pre(seg.text, '어 그니까') };    // +1 instant +1 habit
    return seg;
  })
  .filter((_, i) => i !== 7); // slide 2 "또한 반복 질문" 세그먼트 제거 → omit 추가

// 멈춤 한 번 더 (t=35000-38000)
raw1.volumeFrames = raw1.volumeFrames.map(f =>
  f.t >= 35000 && f.t <= 38000 ? { ...f, rms: 0.004 } : f
);

raw1.durationMs  = 143000;
raw1.slideTimings = [
  { index: 0, startMs: 0,       durationMs: 24000 },
  { index: 1, startMs: 24000,   durationMs: 29000 },
  { index: 2, startMs: 56000,   durationMs: 31000 },
  { index: 3, startMs: 90000,   durationMs: 28000 },
  { index: 4, startMs: 121000,  durationMs: 22000 },
];

// ── Session 2: 군말 moderate, 멈춤 3회 ────────────────────────────────────
const raw2 = cloneDeep(baseSession);

raw2.segments = raw2.segments.map((seg, i) => {
  if (!seg.isFinal) return seg;
  if (i === 1)  return { ...seg, text: pre(seg.text, '어') };     // +1 instant
  if (i === 3)  return { ...seg, text: suf(seg.text, '약간') };   // +1 habit
  if (i === 6)  return { ...seg, text: pre(seg.text, '음') };     // +1 instant
  if (i === 12) return { ...seg, text: pre(seg.text, '어') };     // +1 instant
  return seg;
});

raw2.durationMs  = 134000;
raw2.slideTimings = [
  { index: 0, startMs: 0,       durationMs: 23000 },
  { index: 1, startMs: 23000,   durationMs: 27000 },
  { index: 2, startMs: 52000,   durationMs: 30000 },
  { index: 3, startMs: 85000,   durationMs: 25000 },
  { index: 4, startMs: 113000,  durationMs: 21000 },
];

// ── 분석 실행 ──────────────────────────────────────────────────────────────
const analysis1 = analyzeSession(raw1, scriptSnap);
const analysis2 = analyzeSession(raw2, scriptSnap);
const analysis3 = analyzeSession(baseSession, scriptSnap); // 3회차 기준

const s1 = analysis1.scores.total, s2 = analysis2.scores.total, s3 = analysis3.scores.total;
const f1 = analysis1.fillers.total, f2 = analysis2.fillers.total, f3 = analysis3.fillers.total;

console.log(`1회차: score=${s1}, fillers=${f1}`);
console.log(`2회차: score=${s2}, fillers=${f2}`);
console.log(`3회차(데모): score=${s3}, fillers=${f3}`);

let ok = true;
if (s1 >= s2) { console.warn(`⚠  score1(${s1}) >= score2(${s2})`); ok = false; }
if (s2 >= s3) { console.warn(`⚠  score2(${s2}) >= score3(${s3})`); ok = false; }
if (f1 <= f2) { console.warn(`⚠  fill1(${f1}) <= fill2(${f2})`);  ok = false; }
if (f2 <= f3) { console.warn(`⚠  fill2(${f2}) <= fill3(${f3})`);  ok = false; }
if (ok) console.log('✓  추이 검증 통과 (score 상승, 군말 감소)');

// ── 출력 ───────────────────────────────────────────────────────────────────
function makeTranscript(segs) {
  return segs.filter(s => s.isFinal).map(s => ({
    slideIndex: s.slideIndex,
    startMs: s.startMs,
    endMs: s.endMs ?? s.startMs + 2000,
    text: s.text,
  }));
}

const snap = {
  title: baseScript.title,
  content: baseScript.content,
  slides: baseScript.slides,
  totalTargetSeconds: baseScript.totalTargetSeconds,
};

const session1 = {
  id: 'demo_session_1',
  scriptId: 'demo_script_001',
  isDemo: true,
  scriptSnapshot: snap,
  startedAt: new Date('2026-12-01T05:00:00Z').getTime(),
  endedAt:   new Date('2026-12-01T05:00:00Z').getTime() + raw1.durationMs,
  durationMs: raw1.durationMs,
  analysis: analysis1,
  transcript: makeTranscript(raw1.segments),
};

const session2 = {
  id: 'demo_session_2',
  scriptId: 'demo_script_001',
  isDemo: true,
  scriptSnapshot: snap,
  startedAt: new Date('2026-12-02T02:00:00Z').getTime(),
  endedAt:   new Date('2026-12-02T02:00:00Z').getTime() + raw2.durationMs,
  durationMs: raw2.durationMs,
  analysis: analysis2,
  transcript: makeTranscript(raw2.segments),
};

writeFileSync('./data/demo/demo-sessions.json', JSON.stringify([session1, session2], null, 2));
console.log('✓  data/demo/demo-sessions.json 생성 완료');
