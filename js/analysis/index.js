/**
 * index.js — 분석 엔진 진입점
 * rawSession + scriptSnapshot → AnalysisResult
 */

import { parseSlides }              from '../utils/scriptParser.js';
import { calcSyllablesPerMinute, calcSlideSpeed } from './speedAnalyzer.js';
import { analyzeFillers }           from './fillerDetector.js';
import { detectPausesFromVolume }   from './pauseDetector.js';
import { compareSlide }             from './scriptMatcher.js';
import { calcTotalScore }           from './scorer.js';
import { generateCoaching }         from './coachingEngine.js';

/**
 * 세션 전체 분석 실행
 *
 * @param {import('./types.js').RawSession}      rawSession      - 세션 원시 데이터
 * @param {import('./types.js').ScriptSnapshot}  scriptSnapshot  - 대본 스냅샷
 * @param {Object} [settings]                                     - 사용자 설정
 * @param {number} [settings.pauseThresholdMs]   - 멈춤 최소 시간 override
 * @param {string[]} [settings.fillerInstant]    - 순간 군말 목록 override
 * @param {string[]} [settings.fillerHabit]      - 습관어 목록 override
 * @returns {import('./types.js').AnalysisResult}
 */
export function analyzeSession(rawSession, scriptSnapshot, settings = {}) {
  const { durationMs, segments, volumeFrames, noiseBaseline, slideTimings } = rawSession;

  // ── 1. 멈춤 감지 ────────────────────────────────────────────────────────
  const pauses = detectPausesFromVolume(volumeFrames, noiseBaseline, {
    minPauseMs:    settings.pauseThresholdMs,
    durationMs,
  });

  // ── 2. 발화 텍스트 추출 (final 세그먼트만) ──────────────────────────────
  const finalSegments = segments.filter(s => s.isFinal);
  const fullText      = finalSegments.map(s => s.text).join(' ');

  // ── 3. 말하기 속도 ────────────────────────────────────────────────────────
  const spm           = calcSyllablesPerMinute(fullText, durationMs, pauses);
  const slideSpeedData = calcSlideSpeed(finalSegments, slideTimings, pauses);

  // ── 4. 군말 분석 ─────────────────────────────────────────────────────────
  const fillers    = analyzeFillers(segments, settings);
  const pauseMs    = pauses.reduce((s, p) => s + (p.endMs - p.startMs), 0);
  const speakMs    = Math.max(durationMs - pauseMs, 1000);
  const speakMinutes = speakMs / 60000;

  // ── 5. 대본 비교 ─────────────────────────────────────────────────────────
  const slideTexts        = parseSlides(scriptSnapshot.content);
  const slideMatchResults = slideTexts.map((slideText, i) => {
    const segs      = finalSegments.filter(s => s.slideIndex === i);
    const spokenText = segs.map(s => s.text).join(' ');
    return compareSlide(slideText, spokenText);
  });

  const overallMatchRate = slideMatchResults.length > 0
    ? slideMatchResults.reduce((s, r) => s + r.matchRate, 0) / slideMatchResults.length
    : 0;

  // ── 6. 타이밍 ────────────────────────────────────────────────────────────
  const slideTimingData = slideTimings.map((st, i) => ({
    index:         st.index,
    durationMs:    st.endMs - st.startMs,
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
  };
}
