/**
 * pauseDetector.js — 멈춤 구간 처리
 * AudioAnalyzer에서 감지된 멈춤 이벤트를 집계하고 점수를 계산합니다.
 * 3단계에서 완성됩니다.
 */

import { SCORE_WEIGHTS } from '../utils/constants.js';

/**
 * 멈춤 목록에서 통계 계산
 * @param {Array}  pauses   - [{startMs, endMs}]
 * @param {number} totalMs  - 총 경과 시간 (ms)
 * @returns {{ count, totalMs, avgMs }}
 */
export function summarizePauses(pauses, totalMs) {
  // TODO(3단계): 구현
  const total = pauses.reduce((s, p) => s + (p.endMs - p.startMs), 0);
  return { count: pauses.length, totalMs: total, avgMs: pauses.length ? total / pauses.length : 0 };
}

/**
 * 멈춤 점수 계산 (최대 SCORE_WEIGHTS.pause점)
 * @param {Array}  pauses
 * @param {number} totalMs
 * @returns {number} 점수
 */
export function calcPauseScore(pauses, totalMs) {
  // TODO(3단계): 구현
  const max   = SCORE_WEIGHTS.pause;
  const ratio = totalMs > 0 ? summarizePauses(pauses, totalMs).totalMs / totalMs : 0;
  return Math.round(max * Math.max(0, 1 - ratio * 3));
}
