/**
 * index.js — 분석 엔진 진입점
 * rawSession + scriptSnapshot → AnalysisResult
 */

import { parseSlides }              from '../utils/scriptParser.js';
import { countSyllables }           from '../utils/korean.js';
import { calcSyllablesPerMinute, calcSlideSpeed } from './speedAnalyzer.js';
import { analyzeFillers }           from './fillerDetector.js';
import { detectPausesFromVolume }   from './pauseDetector.js';
import { compareSlide }             from './scriptMatcher.js';
import { calcTotalScore }           from './scorer.js';
import { generateCoaching }         from './coachingEngine.js';
import { estimateFillerCount }      from './estimatedFillerDetector.js';

/**
 * 세션 전체 분석 실행
 *
 * @param {import('./types.js').RawSession}      rawSession      - 세션 원시 데이터
 * @param {import('./types.js').ScriptSnapshot}  scriptSnapshot  - 대본 스냅샷
 * @param {Object} [settings]                                     - 사용자 설정
 * @param {number} [settings.pauseThresholdMs]   - 멈춤 최소 시간 override
 * @param {string[]} [settings.fillerInstant]    - 순간 군말 목록 override
 * @param {string[]} [settings.fillerHabit]      - 습관어 목록 override
 * @param {number} [settings.minSpm]             - 적정 속도 하한 override
 * @param {number} [settings.maxSpm]             - 적정 속도 상한 override
 * @returns {import('./types.js').AnalysisResult}
 */
export function analyzeSession(rawSession, scriptSnapshot, settings = {}) {
  const { durationMs, segments, volumeFrames, noiseBaseline, slideTimings } = rawSession;

  // ── 1. 멈춤 감지 ────────────────────────────────────────────────────────
  const pauses = detectPausesFromVolume(volumeFrames, noiseBaseline, {
    minPauseMs:    settings.pauseThresholdMs,
    durationMs,
  });
  const pauseMs      = pauses.reduce((s, p) => s + (p.endMs - p.startMs), 0);
  const speakMs      = Math.max(durationMs - pauseMs, 1000);
  const speakMinutes = speakMs / 60000;

  // ── 2. 발화 텍스트 추출 (final 세그먼트만) ──────────────────────────────
  const finalSegments = segments.filter(s => s.isFinal);
  const fullText      = finalSegments.map(s => s.text).join(' ');

  // ── 3. 대본 비교 (speed 보정 전에 먼저 계산) ─────────────────────────────
  const slideTexts       = parseSlides(scriptSnapshot.content);
  const spokenBySlideArr = slideTexts.map((_, i) =>
    finalSegments.filter(s => s.slideIndex === i).map(s => s.text).join(' ')
  );
  const slideMatchResults = slideTexts.map((slideText, i) =>
    compareSlide(slideText, spokenBySlideArr[i])
  );

  const overallMatchRate = slideMatchResults.length > 0
    ? slideMatchResults.reduce((s, r) => s + r.matchRate, 0) / slideMatchResults.length
    : 0;

  // ── 4. 말하기 속도 (대본 기준 보정) ─────────────────────────────────────
  // match/paraphrase 판정된 문장 → 대본 문장의 음절 수를 사용.
  // 인식 누락이 많아도 실제 발화 속도를 올바르게 반영.
  // 즉흥 발언 단어(1:1 정렬 후 미소비 발화) 음절도 포함. [정확도7]
  let correctedSyllables = 0;
  slideMatchResults.forEach((res) => {
    const matchedScriptSyls = res.sentences
      .filter(s => s.status === 'match' || s.status === 'paraphrase')
      .reduce((sum, s) => sum + countSyllables(s.script), 0);
    correctedSyllables += matchedScriptSyls;

    if (res.improvised && res.improvisedWords?.length > 0) {
      correctedSyllables += countSyllables(res.improvisedWords.join(' '));
    }
  });
  const spm = correctedSyllables > 0
    ? Math.round(correctedSyllables / speakMs * 60000)
    : calcSyllablesPerMinute(fullText, durationMs, pauses);
  const slideSpeedData = calcSlideSpeed(finalSegments, slideTimings, pauses);

  // ── 5. 군말 분석 (대본 오탐 방지) ───────────────────────────────────────
  // scriptBySlide를 넘겨 대본 단어는 초과분만 군말로 집계
  const scriptBySlide = {};
  slideTexts.forEach((text, i) => { scriptBySlide[i] = text; });
  const fillers = analyzeFillers(segments, { ...settings, scriptBySlide });

  // ── 6. 타이밍 ────────────────────────────────────────────────────────────
  // durationMs 형식 (신규) 과 startMs/endMs 형식 (구 fixture) 모두 호환
  const slideTimingData = slideTimings.map((st, i) => ({
    index:         st.index,
    durationMs:    st.durationMs ?? (st.endMs - st.startMs),
    targetSeconds: scriptSnapshot.slides?.[i]?.targetSeconds ?? 0,
  }));

  // ── 7. 점수 계산 ─────────────────────────────────────────────────────────
  const scores = calcTotalScore({
    spm,
    fillerCount:  fillers.total,
    speakMinutes,
    pauses,
    totalMs:      durationMs,
    matchRate:    overallMatchRate,
    slideTimings: slideTimingData,
    settings,
  });

  // ── 8. 코칭 조언 ─────────────────────────────────────────────────────────
  const coaching = generateCoaching({
    scores,
    spm,
    fillerPerMinute: speakMinutes > 0 ? fillers.total / speakMinutes : 0,
    pauses,
    matchRate:       overallMatchRate,
    slideTimingData,
  });

  // ── 9. 추정 군말 (실험, 설정으로 비활성화 가능) ─────────────────────────────
  const estEnabled = settings.estimatedFillerEnabled !== false; // default true
  const estimatedFillerCount = estEnabled
    ? estimateFillerCount(finalSegments, volumeFrames, noiseBaseline)
    : 0;

  return {
    scores,
    spm,
    slideSpeedData,
    fillers,
    pauses,
    slideMatchResults,
    overallMatchRate,
    slideTimingData,
    coaching,
    speakMinutes,
    estimatedFillerCount,
  };
}
