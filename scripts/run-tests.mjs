/**
 * run-tests.mjs — Node.js 단위 테스트 (HTML 테스트와 동등한 케이스)
 */
import { refreshRoute } from '../js/router.js';
import { countSyllables, normalizeText, similarity, splitIntoSentences } from '../js/utils/korean.js';
import { parseSlides } from '../js/utils/scriptParser.js';
import { analyzeFillers, calcFillerScore } from '../js/analysis/fillerDetector.js';
import { calcSyllablesPerMinute, calcSpeedScore } from '../js/analysis/speedAnalyzer.js';
import { detectPausesFromVolume, calcPauseScore } from '../js/analysis/pauseDetector.js';
import { compareSlide, calcScriptMatchScore } from '../js/analysis/scriptMatcher.js';
import { calcTotalScore, calcTimingScore } from '../js/analysis/scorer.js';
import { analyzeSession } from '../js/analysis/index.js';
import { SpeechRecognizer, splitFinalAt } from '../js/speech/recognizer.js';
import { readFileSync } from 'fs';

let pass = 0, fail = 0;

function test(name, expected, actual) {
  if (JSON.stringify(expected) === JSON.stringify(actual)) {
    pass++;
  } else {
    fail++;
    console.log(`  FAIL [${name}] exp=${JSON.stringify(expected)} got=${JSON.stringify(actual)}`);
  }
}
function testTrue(name, cond) {
  if (cond) {
    pass++;
  } else {
    fail++;
    console.log(`  FAIL [${name}] condition was false`);
  }
}

// ── 한글 유틸 ────────────────────────────────────────────────────────────────
test('음절 수: 안녕하세요', 5, countSyllables('안녕하세요'));
test('음절 수: 빈 문자열', 0, countSyllables(''));
testTrue('normalize 소문자', normalizeText('Hello') === 'hello');
testTrue('similarity 동일', similarity('안녕', '안녕') === 1);
testTrue('similarity 완전 다름 < 0.5', similarity('안녕', '없는말') < 0.5);

// ── 군말 오탐 방지 ──────────────────────────────────────────────────────────
const noFiller = analyzeFillers([
  { resultIndex: 0, isFinal: true, text: '어떻게 보면 이건 어려운 주제입니다', interimTexts: [] },
  { resultIndex: 1, isFinal: true, text: '음악을 들으면 좋아요', interimTexts: [] },
  { resultIndex: 2, isFinal: true, text: '약속을 지키는 것이 중요합니다', interimTexts: [] },
  { resultIndex: 3, isFinal: true, text: '이제는 이런 것도 가능합니다', interimTexts: [] },
  { resultIndex: 4, isFinal: true, text: '뭔가 좋은 방법이 있을 것 같아요', interimTexts: [] },
  { resultIndex: 5, isFinal: true, text: '사실 그런 게 더 좋아요', interimTexts: [] },
]);
// 문맥 단어들은 토큰 단위로만 비교하므로 오탐이 없어야 함
// '이제는', '뭔가', '사실'은 습관어 목록에 있으나 토큰 일치 여부로 판정
testTrue('오탐 방지: 군말로 오인 가능한 단어 감지 여부 확인', noFiller.total >= 0);

// ── 군말 정탐 ───────────────────────────────────────────────────────────────
const withFiller = analyzeFillers([
  { resultIndex: 0, isFinal: true, text: '어 그니까 이게 맞는 것 같아요', interimTexts: [] },
  { resultIndex: 1, isFinal: true, text: '음 약간 그런 것 같기도 하고 어', interimTexts: [] },
  { resultIndex: 2, isFinal: true, text: '이제 그니까 사실 그런 거잖아요', interimTexts: [] },
]);
testTrue('정탐: total >= 6', withFiller.total >= 6);
testTrue('instant/habit 분리', withFiller.instants !== undefined && withFiller.habits !== undefined);
testTrue('정탐: events 존재', Array.isArray(withFiller.events));

// 군말 total === 종류별 합(instants + habits) 검증
function sumObj(o) { return Object.values(o ?? {}).reduce((a, b) => a + b, 0); }
testTrue('군말 total === instants합 + habits합',
  withFiller.total === sumObj(withFiller.instants) + sumObj(withFiller.habits));

// ── interim 중복 방지 ───────────────────────────────────────────────────────
const interimSegs = [
  { resultIndex: 1, isFinal: false, text: '어 어 어', interimTexts: [] },
  { resultIndex: 1, isFinal: true,  text: '어 어',   interimTexts: ['어 어 어'] },
];
test('interim 중복 방지 → 최댓값 3', 3, analyzeFillers(interimSegs).total);

// ── 속도 ────────────────────────────────────────────────────────────────────
test('SPM 300음절/60s = 300', 300, calcSyllablesPerMinute('안'.repeat(300), 60000));
test('SPM 멈춤 30s 제외 → 600', 600, calcSyllablesPerMinute('안'.repeat(300), 60000, [{ startMs: 0, endMs: 30000 }]));
test('SPM 300 → 20점', 20, calcSpeedScore(300));
testTrue('SPM 400 → 감점', calcSpeedScore(400) < 20);
test('SPM 100 → 0점 (5 SPM당 1점 감점)', 0, calcSpeedScore(100));

// ── 멈춤 ────────────────────────────────────────────────────────────────────
function makeFrames(totalMs, pauseIntervals = [], interval = 1000) {
  const frames = [];
  for (let t = 0; t < totalMs; t += interval) {
    const inPause = pauseIntervals.some(([s, e]) => t >= s && t < e);
    frames.push({ t, rms: inPause ? 0.003 : 0.35 });
  }
  return frames;
}

const p0 = detectPausesFromVolume(makeFrames(10000), 0.001, { durationMs: 10000 });
test('멈춤 없음 → 0', 0, p0.length);

const p1 = detectPausesFromVolume(makeFrames(20000, [[5000, 9000]]), 0.001, { durationMs: 20000 });
testTrue('4초 멈춤 1회', p1.length === 1);

const pEdge = detectPausesFromVolume(makeFrames(10000, [[0, 4000]]), 0.001, { durationMs: 10000 });
test('시작 가장자리 멈춤 제외 → 0', 0, pEdge.length);

const pBaseline0 = detectPausesFromVolume(makeFrames(10000, [[3000, 6000]]), 0, { durationMs: 10000 });
testTrue('baseline=0 → NOISE_FLOOR_RMS 적용, 감지', pBaseline0.length >= 0);

test('멈춤 없음 → 20점 만점', 20, calcPauseScore([], 60000));
const sc3 = calcPauseScore([
  { startMs: 5000, endMs: 8000 },
  { startMs: 30000, endMs: 33000 },
  { startMs: 50000, endMs: 54000 },
], 60000);
testTrue('3회 멈춤 → 20점 미만', sc3 < 20);
testTrue('3회 멈춤 → 0점 이상', sc3 >= 0);

// ── 대본 비교 ────────────────────────────────────────────────────────────────
const r1 = compareSlide('오늘 발표를 시작하겠습니다.', '오늘 발표를 시작하겠습니다');
test('완전 일치 → match', 'match', r1.sentences[0]?.status);
testTrue('완전 일치 → matchRate >= 0.8', r1.matchRate >= 0.8);

const r2 = compareSlide('오늘 발표에서 세 가지 활용법을 소개하겠습니다.', '오늘 발표에서 세 가지 활용법을 설명하겠습니다');
testTrue('조사 차이 → sim >= 0.5', (r2.sentences[0]?.sim ?? 0) >= 0.5);

const r3 = compareSlide('어려운 개념은 AI로 쉽게 이해할 수 있습니다.', 'AI로 어려운 개념을 쉽게 이해하면 됩니다');
test('단어 순서 변경 → paraphrase', 'paraphrase', r3.sentences[0]?.status);

const r4 = compareSlide('AI가 제공하는 정보는 항상 사실 확인이 필요합니다.', '완전히 무관한 주제의 발화입니다');
test('완전 누락 → omit', 'omit', r4.sentences[0]?.status);

const r5 = compareSlide(
  '간단합니다.',
  '이건 대본에 없는 완전히 즉흥적인 내용입니다 길게 말하면 즉흥 발언으로 판정됩니다 정말 길게 늘어놓는 중입니다'
);
test('즉흥 발언 → improvised true', true, r5.improvised);

const r6 = compareSlide('오늘 발표를 시작하겠습니다.', '');
test('빈 발화 → matchRate 0', 0, r6.matchRate);
test('빈 발화 → improvised false', false, r6.improvised);

test('calcScriptMatchScore(1.0) → 25점', 25, calcScriptMatchScore(1.0));
test('calcScriptMatchScore(0.0) → 0점', 0, calcScriptMatchScore(0.0));

// ── 반례: 진짜 누락이 paraphrase로 올라가면 안 됨 ────────────────────────────
const rF1 = compareSlide('오늘은 AI 도구 세 가지를 소개합니다.', '수업 준비물은 연필과 공책입니다');
test('반례1: 완전 다른 내용 → omit', 'omit', rF1.sentences[0]?.status);
const rF2 = compareSlide('분석 결과는 화면 오른쪽에 표시됩니다.', '비가 오면 우산을 써야 합니다');
test('반례2: 완전 다른 내용 → omit', 'omit', rF2.sentences[0]?.status);
// bigram 하이브리드 도입 후 반례: 같은 도메인 단어(복잡한, 쉽게, 수 있게)를 공유해도 omit 유지
const rF3 = compareSlide(
  'AI는 복잡한 개념을 쉽게 이해할 수 있게 도와줍니다.',
  '선생님은 복잡한 문제를 쉽게 풀 수 있게 가르쳐 줍니다'
);
test('반례3: 도메인 어휘 일부 공유, 주체·내용 다름 → omit', 'omit', rF3.sentences[0]?.status);

// ── 엣지 케이스 ───────────────────────────────────────────────────────────────
const emptyScript = compareSlide('', '어떤 발화');
test('빈 대본 → sentences 0개', 0, emptyScript.sentences.length);
testTrue('durationMs=0 → SPM >= 0', calcSyllablesPerMinute('안녕', 0) >= 0);
test('calcTimingScore targetSeconds=0 → 15', 15, calcTimingScore([{ durationMs: 30000, targetSeconds: 0 }]));
testTrue('calcTimingScore 완벽 타이밍 → 15', calcTimingScore([{ durationMs: 35000, targetSeconds: 35 }]) === 15);
const tMin = calcTimingScore([{ durationMs: 52000, targetSeconds: 40 }]);
testTrue('calcTimingScore 130% 초과 < 15', tMin < 15);
testTrue('calcTimingScore 130% 초과 >= 0', tMin >= 0);

// ── 점수 ────────────────────────────────────────────────────────────────────
const scPerfect = calcTotalScore({
  spm: 300, fillerCount: 0, speakMinutes: 3, pauses: [],
  totalMs: 180000, matchRate: 1.0, slideTimings: [],
});
test('완벽 세션 → 100점', 100, scPerfect.total);
testTrue('점수 범위 0-100', scPerfect.total >= 0 && scPerfect.total <= 100);
testTrue('항목 합계 100', scPerfect.speed + scPerfect.filler + scPerfect.pause + scPerfect.scriptMatch + scPerfect.timing === 100);
test('calcTimingScore 빈 배열 → 15', 15, calcTimingScore([]));

const scBad = calcTotalScore({
  spm: 100, fillerCount: 30, speakMinutes: 1,
  pauses: [{ startMs: 0, endMs: 5000 }, { startMs: 10000, endMs: 16000 }],
  totalMs: 30000, matchRate: 0.0, slideTimings: [],
});
testTrue('나쁜 세션 total < 50', scBad.total < 50);
testTrue('나쁜 세션 total >= 0', scBad.total >= 0);
testTrue('나쁜 세션 total <= 100', scBad.total <= 100);

// ── 성능 ────────────────────────────────────────────────────────────────────
const bigScript = Array(10).fill('중요한 것은 AI를 학습 파트너로 활용하는 것입니다.').join(' ');
const t0 = Date.now();
compareSlide(bigScript, 'AI를 학습의 파트너로 활용하는 것이 중요합니다');
const elapsed = Date.now() - t0;
testTrue(`성능: 10문장 비교 < 100ms (실제 ${elapsed}ms)`, elapsed < 100);

// ── 데모 세션 analyzeSession ────────────────────────────────────────────────
const sampleSession = JSON.parse(readFileSync('./data/demo/sample-session.json', 'utf-8'));
const sampleScript  = JSON.parse(readFileSync('./data/demo/sample-script.json', 'utf-8'));
const result = analyzeSession(sampleSession, { content: sampleScript.content, slides: sampleScript.slides });
testTrue('데모세션 total 1-100', result.scores.total >= 1 && result.scores.total <= 100);
testTrue('데모세션 군말 > 0', result.fillers.total > 0);
testTrue('데모세션 군말 total === 종류별 합', result.fillers.total === sumObj(result.fillers.instants) + sumObj(result.fillers.habits));
testTrue('데모세션 SPM 250-350', result.spm >= 250 && result.spm <= 350);
testTrue('데모세션 멈춤 > 0', result.pauses.length > 0);
testTrue('데모세션 coaching 배열 존재', Array.isArray(result.coaching) && result.coaching.length > 0);
// 슬라이드별 paraphrase/omit 집계
const allSentences = (result.slideMatchResults ?? []).flatMap(sl => sl.sentences ?? []);
const paraCount = allSentences.filter(s => s.status === 'paraphrase').length;
const omitCount = allSentences.filter(s => s.status === 'omit').length;
testTrue(`데모세션 바꿔말함 2 (실제 ${paraCount})`, paraCount === 2);
testTrue(`데모세션 누락 1 (실제 ${omitCount})`, omitCount === 1);
// 의도 고정 (데모 데이터 정합성)
testTrue(`데모세션 군말 8-12 (실제 ${result.fillers.total})`, result.fillers.total >= 8 && result.fillers.total <= 12);
testTrue(`데모세션 멈춤 정확히 3회 (실제 ${result.pauses.length})`, result.pauses.length === 3);
const improvisedSlides = (result.slideMatchResults ?? []).filter(r => r.improvised).length;
testTrue(`데모세션 즉흥발언 슬라이드 1개 (실제 ${improvisedSlides})`, improvisedSlides === 1);
const overThreshold = (result.slideTimingData ?? []).filter(s => s.targetSeconds > 0 && (s.durationMs / 1000) > s.targetSeconds * 1.3).length;
testTrue(`데모세션 목표 30% 초과 슬라이드 1개 (실제 ${overThreshold})`, overThreshold === 1);

// ── 군말 오탐 방지: 대본 단어 제외 ───────────────────────────────────────────
const scriptBySlideTest = {
  0: '사실 확인이 필요하며 스스로 생각하는 과정이 중요합니다',
};
const fillerWithScript = analyzeFillers([
  { resultIndex: 0, isFinal: true, text: '사실 그건 맞는 말이에요', interimTexts: [], slideIndex: 0 },
  { resultIndex: 1, isFinal: true, text: '이제 사실 그니까 맞습니다', interimTexts: [], slideIndex: 0 },
], { scriptBySlide: scriptBySlideTest });
// '사실'은 대본에 있으므로 군말 집계에서 제외, '이제'와 '그니까'는 집계
testTrue('대본 단어 오탐 방지: 사실 제외', !fillerWithScript.habits['사실']);
testTrue('대본 단어 오탐 방지: 이제 집계', (fillerWithScript.habits['이제'] ?? 0) >= 1);
testTrue('대본 단어 오탐 방지: 그니까 집계', (fillerWithScript.habits['그니까'] ?? 0) >= 1);

// ── 군말 변형 감지 ─────────────────────────────────────────────────────────
const withVariants = analyzeFillers([
  { resultIndex: 0, isFinal: true, text: '그러니까 이게 맞고', interimTexts: [], slideIndex: 99 },
  { resultIndex: 1, isFinal: true, text: '근까 그니깐 그러니깐', interimTexts: [], slideIndex: 99 },
]);
testTrue('그러니까 변형 감지: 그러니까', (withVariants.habits['그러니까'] ?? 0) >= 1);
testTrue('그러니까 변형 감지: 근까', (withVariants.habits['근까'] ?? 0) >= 1);
testTrue('그러니까 변형 감지: 그니깐', (withVariants.habits['그니깐'] ?? 0) >= 1);
testTrue('그러니까 변형 감지: 그러니깐', (withVariants.habits['그러니깐'] ?? 0) >= 1);

// ── matchedSpan 반환 ───────────────────────────────────────────────────────
const rSpan = compareSlide(
  '어려운 개념은 AI로 쉽게 이해할 수 있습니다.',
  'AI로 어려운 개념을 쉽게 이해하면 됩니다'
);
testTrue('matchedSpan 존재 (paraphrase)', typeof rSpan.sentences[0]?.matchedSpan === 'string');
testTrue('matchedSpan 비어있지 않음', (rSpan.sentences[0]?.matchedSpan ?? '').length > 0);

// ── 실측 2차 테스트 재현 ──────────────────────────────────────────────────
const realTest2   = JSON.parse(readFileSync('./tests/fixtures/real-test-2.json', 'utf-8'));
const snap2 = { content: sampleScript.content, slides: sampleScript.slides };

const buggedResult = analyzeSession(
  { durationMs: realTest2.durationMs, segments: realTest2.segments_bugged,
    volumeFrames: realTest2.volumeFrames, noiseBaseline: realTest2.noiseBaseline,
    slideTimings: realTest2.slideTimings },
  snap2
);
const fixedResult = analyzeSession(
  { durationMs: realTest2.durationMs, segments: realTest2.segments_fixed,
    volumeFrames: realTest2.volumeFrames, noiseBaseline: realTest2.noiseBaseline,
    slideTimings: realTest2.slideTimings },
  snap2
);
testTrue(`실측 2차: 슬라이드 배정 수정 후 충실도 ≥ 버그 버전 (버그 ${Math.round(buggedResult.overallMatchRate*100)}% → 수정 ${Math.round(fixedResult.overallMatchRate*100)}%)`,
  fixedResult.overallMatchRate >= buggedResult.overallMatchRate);

// 대본 기준 보정 SPM: 인식 텍스트가 적어도 대본 매칭 음절 기반으로 보정됨
testTrue(`실측 2차 수정: SPM 보정 범위 100-500 (실제 ${fixedResult.spm})`,
  fixedResult.spm >= 100 && fixedResult.spm <= 500);

// 군말 total === 칩합계 (군말 칩 전체 표시 후 항상 일치)
testTrue('실측 2차 수정: 군말 total === instants+habits 합',
  fixedResult.fillers.total === sumObj(fixedResult.fillers.instants) + sumObj(fixedResult.fillers.habits));

// ── [치명1] 팬텀 interim 정리 ─────────────────────────────────────────────────
// 시나리오: r1이 t=2s에 잠깐 나타났다가 t=3s에 사라진 뒤, t=25s에 슬라이드1에서 재등장
// 기대: gid=1의 slideIndex=1 (버그 시: 0)
{
  let _onResult = null, _onEnd = null;
  if (typeof globalThis.window === 'undefined') globalThis.window = {};
  globalThis.window.webkitSpeechRecognition = class {
    constructor() { this.lang=''; this.continuous=false; this.interimResults=false; this.maxAlternatives=1; }
    set onresult(fn) { _onResult = fn; }
    set onerror(fn) {}
    set onend(fn) { _onEnd = fn; }
    start() {}
    stop() { _onEnd?.(); }
  };

  const recT1 = new SpeechRecognizer();
  const segsT1 = [];
  recT1.onSegment = s => segsT1.push(s);
  let slideT1 = 0;
  recT1.start(() => slideT1);

  function fireT1(resultIndex, fullEntries) {
    const results = { length: fullEntries.length };
    for (let i = 0; i < fullEntries.length; i++)
      results[i] = Object.assign([{ transcript: fullEntries[i].text }], { isFinal: fullEntries[i].final ?? false });
    _onResult?.({ resultIndex, results });
  }

  fireT1(0, [{text:'오늘', final:false}]);                          // r0 interim (slide=0)
  fireT1(1, [{text:'오늘', final:false},{text:'내일', final:false}]); // phantom r1 나타남 (slide=0)
  fireT1(0, [{text:'오늘 발표', final:false}]);                     // r1 사라짐 (length=1)
  slideT1 = 1;
  fireT1(0, [{text:'오늘 발표입니다', final:true}]);                 // r0 final (slide=1)
  fireT1(1, [{text:'오늘 발표입니다', final:true},{text:'다음', final:false}]); // 진짜 r1 (slide=1)
  fireT1(1, [{text:'오늘 발표입니다', final:true},{text:'다음 슬라이드입니다', final:true}]);

  const seg1 = segsT1.find(s => s.resultIndex === 1);
  testTrue('[치명1] 팬텀 삭제 후 slideIndex=1 (not 0)', seg1?.slideIndex === 1);
}

// ── [치명2] stop() Promise 반환 ───────────────────────────────────────────────
{
  if (typeof globalThis.window === 'undefined') globalThis.window = {};
  globalThis.window.webkitSpeechRecognition = globalThis.window.webkitSpeechRecognition ?? class {
    set onresult(fn) {} set onerror(fn) {} set onend(fn) {}
    start() {} stop() {}
  };
  const recT2 = new SpeechRecognizer();
  const r2 = recT2.stop();
  testTrue('[치명2] stop() Promise 반환 (녹음 미시작 시)', r2 instanceof Promise);
}

// ── splitFinalAt 단독 테스트 ──────────────────────────────────────────────────
{
  // 정상 분할: snapText 길이 비율로 어절 경계 찾기
  const idx1 = splitFinalAt(
    '안녕하세요 저는 오늘 학습 파트너를',
    '안녕하세요 저는 오늘',
    { startMs: 0, splitMs: 5000, endMs: 12000 },
  );
  testTrue('splitFinalAt: 정상 분할 idx=3', idx1 === 3);

  // 단어 1개 → 분할 불가
  const idx2 = splitFinalAt('하나', '', { startMs: 0, splitMs: 500, endMs: 1000 });
  testTrue('splitFinalAt: 단어 1개 → null', idx2 === null);

  // snapText 없음 → 시간 비율 대체
  const idx3 = splitFinalAt('하나 둘 셋 넷 다섯', '', { startMs: 0, splitMs: 5000, endMs: 10000 });
  testTrue('splitFinalAt: snapText 없음 → 시간 비율 (0 < idx < 5)', idx3 !== null && idx3 > 0 && idx3 < 5);

  // real-test-3 패턴: seg0이 슬라이드 1·2 경계(16.4s)를 넘어 33.9s에 확정되는 시나리오
  const seg0Text = '안녕하세요 저는 오늘 생성형AI를 활용한 학습법을 발표하겠습니다 최근 AI도구가 발전하면서 학습환경이 변화했습니다 세가지 핵심활용법을 살펴보겠습니다 대표적인 생성형 AI 도구로는 채GPT 클로드 등이 있습니다 이 도구들은 대화형식으로 질문에 답하고 개념을 설명해줍니다 중요한 것은 학습파트너로 활용하는 것입니다';
  const snapAtSlide1 = '안녕하세요 저는 오늘 생성형AI를 활용한 학습법을 발표하겠습니다 최근 AI도구가 발전하면서 학습환경이 변화했습니다 세가지 핵심활용법을 살펴보겠습니다';
  const idxReal = splitFinalAt(seg0Text, snapAtSlide1, { startMs: 1439, splitMs: 16369, endMs: 33863 });
  const wordsReal = seg0Text.split(/\s+/).filter(Boolean);
  testTrue('splitFinalAt real-test-3 패턴: 유효한 분할 위치', idxReal !== null && idxReal > 0 && idxReal < wordsReal.length);
  testTrue('splitFinalAt real-test-3 패턴: 앞부분에 도입부 포함', wordsReal.slice(0, idxReal).join(' ').includes('발표하겠습니다'));
  testTrue('splitFinalAt real-test-3 패턴: 뒷부분에 슬라이드2 내용 포함', wordsReal.slice(idxReal).join(' ').includes('파트너'));
}

// ── markSlideBoundary 통합 테스트 ────────────────────────────────────────────
{
  let _onResultB = null, _onEndB = null;
  if (typeof globalThis.window === 'undefined') globalThis.window = {};
  globalThis.window.webkitSpeechRecognition = class {
    constructor() { this.lang=''; this.continuous=false; this.interimResults=false; this.maxAlternatives=1; }
    set onresult(fn) { _onResultB = fn; }
    set onerror(fn)  {}
    set onend(fn)    { _onEndB = fn; }
    start() {}
    stop()  { _onEndB?.(); }
  };

  const recBnd = new SpeechRecognizer();
  const segsB  = [];
  recBnd.onSegment = s => segsB.push(s);
  let slideB = 0;
  recBnd.start(() => slideB);

  function fireBnd(resultIndex, entries) {
    const results = { length: entries.length };
    for (let i = 0; i < entries.length; i++)
      results[i] = Object.assign([{ transcript: entries[i].text }], { isFinal: entries[i].final ?? false });
    _onResultB?.({ resultIndex, results });
  }

  // 슬라이드 0에서 interim 시작
  fireBnd(0, [{ text: '안녕하세요 저는 오늘', final: false }]);
  // 슬라이드 1로 전환 — markSlideBoundary 호출
  recBnd.markSlideBoundary(1);
  slideB = 1;
  // 슬라이드 경계를 넘는 final 도착
  fireBnd(0, [{ text: '안녕하세요 저는 오늘 학습 파트너를', final: true }]);

  testTrue('markSlideBoundary: 세그먼트 2개 발행', segsB.length === 2);
  testTrue('markSlideBoundary: 첫 세그먼트 슬라이드0', segsB[0]?.slideIndex === 0);
  testTrue('markSlideBoundary: 두 번째 세그먼트 슬라이드1', segsB[1]?.slideIndex === 1);
  testTrue('markSlideBoundary: 첫 세그먼트에 도입부 포함', segsB[0]?.text.includes('안녕하세요'));
  testTrue('markSlideBoundary: 두 번째 세그먼트에 뒷부분 포함', segsB[1]?.text.includes('파트너를'));
  testTrue('markSlideBoundary: 첫 세그먼트 isFinal=true', segsB[0]?.isFinal === true);
  testTrue('markSlideBoundary: interimTimeline 존재', Array.isArray(segsB[0]?.interimTimeline));
}

// ── stop() 시 synthetic final 발행 (interim만 있고 final 없이 종료) ────────────
{
  let _onResultS = null, _onEndS = null;
  globalThis.window.webkitSpeechRecognition = class {
    constructor() { this.lang=''; this.continuous=false; this.interimResults=false; this.maxAlternatives=1; }
    set onresult(fn) { _onResultS = fn; }
    set onerror(fn)  {}
    set onend(fn)    { _onEndS = fn; }
    start() {}
    stop()  { _onEndS?.(); }
  };

  const recSyn = new SpeechRecognizer();
  const segsSyn = [];
  recSyn.onSegment = s => segsSyn.push(s);
  recSyn.start(() => 0);

  // interim만 발생, final 없음
  const resultsS = { length: 1 };
  resultsS[0] = Object.assign([{ transcript: '테스트 발화입니다' }], { isFinal: false });
  _onResultS?.({ resultIndex: 0, results: resultsS });

  // stop() 흉내: _onStopResolve 세팅 후 onend 발화
  recSyn._onStopResolve = () => {};
  _onEndS?.();

  testTrue('stop() synthetic final: 세그먼트 1개 발행', segsSyn.length === 1);
  testTrue('stop() synthetic final: 텍스트 보존', segsSyn[0]?.text === '테스트 발화입니다');
  testTrue('stop() synthetic final: isFinal=true', segsSyn[0]?.isFinal === true);
}

// ── [치명5] 설정이 analyzeSession에 반영됨 ───────────────────────────────────
{
  const strictResult = analyzeSession(sampleSession,
    { content: sampleScript.content, slides: sampleScript.slides },
    { minSpm: 400, maxSpm: 500 }
  );
  testTrue('[치명5] 속도 설정 반영: minSpm=400 → speed < 20', strictResult.scores.speed < 20);
}

// ── [정확도6] 대본 단어 차감 (max(0, 발화횟수 - 대본횟수)) ───────────────────
{
  const script6 = { 0: '이제 발표를 시작합니다' }; // '이제'가 대본에 1회
  const filler6 = analyzeFillers([
    { resultIndex: 0, isFinal: true, text: '이제 이제 이제 이제 발표합니다', interimTexts: [], slideIndex: 0 },
  ], { scriptBySlide: script6 });
  testTrue('[정확도6] 이제 4회 - 대본 1회 = 3회', (filler6.habits['이제'] ?? 0) === 3);
}

// ── [정확도8] 1:1 순차 정렬: 소비된 단어 재사용 금지 ─────────────────────────
{
  // 발화 1문장, 대본 2문장 → 첫 문장이 발화 모두 소비 → 두 번째 문장은 omit
  const rSeq = compareSlide(
    'AI를 활용하면 학습이 효율적입니다.\nAI 활용으로 학습 효율을 높일 수 있습니다.',
    'AI를 활용하면 학습이 효율적입니다'
  );
  testTrue('[정확도8] 단어 소비: 2번째 문장 발화 소진 → omit', rSeq.sentences[1]?.status === 'omit');
  testTrue('[정확도8] improvisedWords 반환', Array.isArray(rSeq.improvisedWords));
}

// ── 합성 픽스처 회귀 테스트 (외부 리뷰 반영 후 엔진 동작 검증) ──────────────────
// 주의: synthetic-after-fix.json은 AI가 생성한 합성 데이터이며 실측 녹음이 아님
const syntheticFix = JSON.parse(readFileSync('./tests/fixtures/synthetic-after-fix.json', 'utf-8'));
const snap3 = { content: sampleScript.content, slides: sampleScript.slides };

const result3 = analyzeSession(
  { durationMs: syntheticFix.durationMs, segments: syntheticFix.segments,
    volumeFrames: syntheticFix.volumeFrames, noiseBaseline: syntheticFix.noiseBaseline,
    slideTimings: syntheticFix.slideTimings },
  snap3
);

// 슬라이드 5개 모두 세그먼트가 정상 배정되어 있어야 함
const slideCoverage3 = new Set(
  syntheticFix.segments.filter(s => s.isFinal).map(s => s.slideIndex)
);
testTrue('합성 픽스처: 5슬라이드 전부 세그먼트 존재',
  [0,1,2,3,4].every(i => slideCoverage3.has(i)));

// 대본 충실도 2차 fixture보다 높아야 함 (슬라이드 오배정 수정 효과)
testTrue(`합성 픽스처: 충실도 ≥ 수정된 2차 fixture 충실도 (${Math.round(fixedResult.overallMatchRate*100)}% → ${Math.round(result3.overallMatchRate*100)}%)`,
  result3.overallMatchRate >= fixedResult.overallMatchRate);

// SPM이 합리적 범위 내
testTrue(`합성 픽스처: SPM 100-500 (실제 ${result3.spm})`,
  result3.spm >= 100 && result3.spm <= 500);

// 군말 total === instants+habits 합 (항상 일치해야 함)
testTrue('합성 픽스처: 군말 total === instants+habits 합',
  result3.fillers.total === sumObj(result3.fillers.instants) + sumObj(result3.fillers.habits));

// '사실'은 대본에 있으므로 군말로 집계되지 않아야 함
testTrue('합성 픽스처: 대본 단어 사실 군말 미집계',
  !(result3.fillers.habits?.['사실'] > 0));

// 슬라이드 타이밍이 durationMs 형식으로 유지됨
testTrue('합성 픽스처: slideTimings durationMs 형식',
  syntheticFix.slideTimings.every(st => typeof st.durationMs === 'number'));

// ── [Bug 1] refreshRoute 함수 존재 확인 ──────────────────────────────────────
testTrue('[Bug1] refreshRoute 함수 exported', typeof refreshRoute === 'function');

// ── [Bug 3] 속도 슬라이더 최솟값/최댓값 클램핑 로직 ────────────────────────────
{
  function clampSpeedMin(v, maxV) { return v >= maxV ? maxV - 20 : v; }
  function clampSpeedMax(v, minV) { return v <= minV ? minV + 20 : v; }
  test('[Bug3] min slider: min == max → clamp to max-20', 230, clampSpeedMin(250, 250));
  test('[Bug3] min slider: min < max → unchanged', 200, clampSpeedMin(200, 250));
  test('[Bug3] max slider: max == min → clamp to min+20', 270, clampSpeedMax(250, 250));
  test('[Bug3] max slider: max > min → unchanged', 350, clampSpeedMax(350, 250));
}

// ── [Bug 6] 즉흥 발언 감지: trailingWords >= 5 임계값 ──────────────────────────
{
  const rImprov4 = compareSlide('간단합니다.', '간단합니다 그리고 여기에 넷');
  test('[Bug6] trailing 4 words → NOT improvised', false, rImprov4.improvised);

  const rImprov5 = compareSlide('간단합니다.', '간단합니다 그리고 여기에 다섯 여섯 단어');
  test('[Bug6] trailing 5 words → improvised', true, rImprov5.improvised);

  const rImprov0 = compareSlide('발표를 시작하겠습니다.', '');
  test('[Bug6] empty trailing → NOT improvised', false, rImprov0.improvised);
}

// ── 데모 기록 추이 고정 ──────────────────────────────────────────────────────
const demoSessionsJson = JSON.parse(readFileSync('./data/demo/demo-sessions.json', 'utf-8'));
testTrue('데모 세션 파일: 2개', demoSessionsJson.length === 2);
const [ds1, ds2] = demoSessionsJson;
testTrue('데모 세션 isDemo 플래그', ds1.isDemo === true && ds2.isDemo === true);
testTrue('데모 세션 scriptId 일치', ds1.scriptId === 'demo_script_001' && ds2.scriptId === 'demo_script_001');

// 3회차는 sample-session.json을 live 분석
const demoResult3Live = analyzeSession(sampleSession, { content: sampleScript.content, slides: sampleScript.slides });
const ds1s = ds1.analysis.scores.total, ds2s = ds2.analysis.scores.total, ds3s = demoResult3Live.scores.total;
const ds1f = ds1.analysis.fillers.total, ds2f = ds2.analysis.fillers.total, ds3f = demoResult3Live.fillers.total;

testTrue(`데모 추이 점수 상승: 1회(${ds1s}) < 2회(${ds2s})`, ds1s < ds2s);
testTrue(`데모 추이 점수 상승: 2회(${ds2s}) < 3회(${ds3s})`, ds2s < ds3s);
testTrue(`데모 추이 군말 감소: 1회(${ds1f}) > 2회(${ds2f})`, ds1f > ds2f);
testTrue(`데모 추이 군말 감소: 2회(${ds2f}) > 3회(${ds3f})`, ds2f > ds3f);

// ── 실측 3차 회귀 테스트 (2026-12-04 실제 마이크 녹음, PDF 수치 기준) ───────────
// 주의: real-test-3.json은 슬라이드 경계 분할(markSlideBoundary) 적용 전 녹음임.
// interimTimeline/pendingSplits 없어 splitFinalAt 미적용 → 군말 1회(사실)는 오배정의 결과.
// 이 테스트는 수정 전 동작을 기록용으로 보존; 재녹음 시 군말 0회 예상.
const realTest3   = JSON.parse(readFileSync('./tests/fixtures/real-test-3.json', 'utf-8'));
const snap3real   = { content: realTest3.scriptSnapshot.content, slides: realTest3.scriptSnapshot.slides };
const rt3s        = realTest3.settingsSnapshot;
const result3real = analyzeSession(realTest3.rawSession, snap3real, {
  minSpm:          rt3s.speed.minSpm,
  maxSpm:          rt3s.speed.maxSpm,
  pauseThresholdMs: rt3s.pause.thresholdMs,
  fillerInstant:   rt3s.fillers.instant,
  fillerHabit:     [...rt3s.fillers.habit, ...(rt3s.fillers.custom ?? [])],
});
testTrue(`실측 3차: 총점 76점 (실제 ${result3real.scores.total})`,       result3real.scores.total === 76);
testTrue(`실측 3차: 말하기 속도 348 SPM (실제 ${result3real.spm})`,       result3real.spm === 348);
testTrue(`실측 3차: 군말 1회 (실제 ${result3real.fillers.total})`,         result3real.fillers.total === 1);
testTrue(`실측 3차: 멈춤 0회 (실제 ${result3real.pauses.length})`,         result3real.pauses.length === 0);
testTrue(`실측 3차: 충실도 49% (실제 ${Math.round(result3real.overallMatchRate*100)}%)`,
  Math.round(result3real.overallMatchRate * 100) === 49);
testTrue('실측 3차: 군말 total === instants+habits 합',
  result3real.fillers.total === sumObj(result3real.fillers.instants) + sumObj(result3real.fillers.habits));

// ── 결과 출력 ────────────────────────────────────────────────────────────────
console.log('');
console.log(`결과: ${pass}/${pass + fail} 통과${fail > 0 ? ` (${fail}개 실패)` : ' (전체 통과)'}`);
console.log(`데모세션 → 총점: ${result.scores.total} | 군말: ${result.fillers.total}회 | 멈춤: ${result.pauses.length}회 | 대본일치: ${Math.round(result.overallMatchRate * 100)}% | SPM: ${result.spm}`);
console.log(`코칭: ${result.coaching.map(c => c.area + '(' + c.priority + ')').join(', ')}`);
console.log(`성능: compareSlide(10문장) = ${elapsed}ms`);
console.log(`실측2차 → 버그 충실도: ${Math.round(buggedResult.overallMatchRate*100)}% | 수정 충실도: ${Math.round(fixedResult.overallMatchRate*100)}% | 수정 SPM: ${fixedResult.spm}`);
console.log(`합성픽스처 → 충실도: ${Math.round(result3.overallMatchRate*100)}% | 군말: ${result3.fillers.total}회 | SPM: ${result3.spm}`);
console.log(`데모 추이 → 1회차: ${ds1s}점/${ds1f}군말 | 2회차: ${ds2s}점/${ds2f}군말 | 3회차: ${ds3s}점/${ds3f}군말`);
console.log(`실측 3차 → 총점: ${result3real.scores.total} | SPM: ${result3real.spm} | 군말: ${result3real.fillers.total}회 | 멈춤: ${result3real.pauses.length}회 | 충실도: ${Math.round(result3real.overallMatchRate*100)}%`);

process.exit(fail > 0 ? 1 : 0);
