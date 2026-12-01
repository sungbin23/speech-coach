/**
 * scorer.js — 종합 점수 계산
 * 항목별 점수를 모아 최종 100점 점수를 반환합니다.
 * 합계는 반드시 0 ~ 100 범위로 클램핑됩니다.
 */

import { SCORE_WEIGHTS }         from '../utils/constants.js';
import { calcSpeedScore }        from './speedAnalyzer.js';
import { calcFillerScore }       from './fillerDetector.js';
import { calcPauseScore }        from './pauseDetector.js';
import { calcScriptMatchScore }  from './scriptMatcher.js';

/**
 * 슬라이드별 타이밍 점수 계산 (최대 SCORE_WEIGHTS.timing점)
 * 목표 시간 대비 실제 시간 비율의 평균 편차로 감점합니다.
 *
 * @param {{ durationMs: number, targetSeconds: number }[]} slideTimings
 * @returns {number} 점수
 */
export function calcTimingScore(slideTimings) {
  const max = SCORE_WEIGHTS.timing;
  if (!slideTimings.length) return max;

  const errors = slideTimings.map(s => {
    if (s.targetSeconds <= 0) return 0; // 목표 시간 없음 → 오차 없음
    const ratio = (s.durationMs / 1000) / s.targetSeconds;
    return Math.abs(ratio - 1);
  });

  const avg = errors.reduce((a, b) => a + b, 0) / errors.length;
  return Math.max(0, Math.round(max * Math.max(0, 1 - avg)));
}

/**
 * 종합 점수 계산
 * @param {Object} params
 * @param {number}  params.spm           - 분당 음절 수
 * @param {number}  params.fillerCount   - 총 군말 횟수
 * @param {number}  params.speakMinutes  - 순수 발화 시간 (분)
 * @param {Array}   params.pauses        - [{startMs, endMs}]
 * @param {number}  params.totalMs       - 총 세션 시간 (ms)
 * @param {number}  params.matchRate     - 대본 충실도 (0.0 ~ 1.0)
 * @param {Array}   params.slideTimings  - [{durationMs, targetSeconds}]
 * @param {Object}  [params.settings]    - 사용자 설정 (속도 범위 등)
 * @returns {{ total: number, speed: number, filler: number, pause: number, scriptMatch: number, timing: number }}
 */
export function calcTotalScore({
  spm,
  fillerCount,
  speakMinutes,
  pauses,
  totalMs,
  matchRate,
  slideTimings,
  settings = {},
}) {
  const speed       = calcSpeedScore(spm, settings);
  const filler      = calcFillerScore(fillerCount, speakMinutes);
  const pause       = calcPauseScore(pauses, totalMs);
  const scriptMatch = calcScriptMatchScore(matchRate);
  const timing      = calcTimingScore(slideTimings);

  const sum   = speed + filler + pause + scriptMatch + timing;
  const total = Math.max(0, Math.min(100, sum));

  return { total, speed, filler, pause, scriptMatch, timing };
}
