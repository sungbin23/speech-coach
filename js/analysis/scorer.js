/**
 * scorer.js — 종합 점수 계산
 * 항목별 점수를 모아 최종 100점 점수를 반환합니다.
 * 3단계에서 완성됩니다.
 */

import { SCORE_WEIGHTS }         from '../utils/constants.js';
import { calcSpeedScore }        from './speedAnalyzer.js';
import { calcFillerScore }       from './fillerDetector.js';
import { calcPauseScore }        from './pauseDetector.js';
import { calcScriptMatchScore }  from './scriptMatcher.js';

/**
 * 슬라이드별 타이밍 점수 계산 (최대 SCORE_WEIGHTS.timing점)
 * @param {Array} slideTimings - [{ durationMs, targetSeconds }]
 * @returns {number} 점수
 */
export function calcTimingScore(slideTimings) {
  // TODO(3단계): 구현
  if (!slideTimings.length) return SCORE_WEIGHTS.timing;
  const errors = slideTimings.map(s => {
    const ratio = s.targetSeconds > 0 ? (s.durationMs / 1000) / s.targetSeconds : 1;
    return Math.abs(ratio - 1);
  });
  const avg = errors.reduce((a, b) => a + b, 0) / errors.length;
  return Math.round(SCORE_WEIGHTS.timing * Math.max(0, 1 - avg));
}

/**
 * 종합 점수 계산
 * @param {Object} params
 * @returns {{ total, speed, filler, pause, scriptMatch, timing }}
 */
export function calcTotalScore({
  spm,
  fillerCount,
  speakMinutes,
  pauses,
  totalMs,
  matchRate,
  slideTimings,
}) {
  // TODO(3단계): 구현
  const speed       = calcSpeedScore(spm);
  const filler      = calcFillerScore(fillerCount, speakMinutes);
  const pause       = calcPauseScore(pauses, totalMs);
  const scriptMatch = calcScriptMatchScore(matchRate);
  const timing      = calcTimingScore(slideTimings);
  const total       = speed + filler + pause + scriptMatch + timing;

  return { total, speed, filler, pause, scriptMatch, timing };
}
