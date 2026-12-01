/**
 * fillerDetector.js — 군말 감지
 * 순간 군말(어·음 등)과 습관어(그니까·약간 등)를 단어 경계 기반으로 감지합니다.
 * 3단계에서 완성됩니다.
 */

import { SCORE_WEIGHTS, FILLER_ZERO_SCORE_PER_MIN } from '../utils/constants.js';

/**
 * 텍스트에서 군말 감지
 * - 단어 경계를 고려해 오탐 방지 ("그래서"에서 "그" 미감지, "어떻게"에서 "어" 미감지)
 * - resultIndex별 interim/final 최댓값 반영으로 중복 방지
 *
 * @param {string[]} fillerList  - 감지할 군말 목록
 * @param {string}   text        - 검사할 텍스트
 * @returns {{ word: string, count: number }[]}
 */
export function detectFillers(fillerList, text) {
  // TODO(3단계): 구현
  // 단어 경계 정규식: /(^|[\s,\.!?])군말($|[\s,\.!?])/g
  return [];
}

/**
 * 군말 점수 계산 (최대 SCORE_WEIGHTS.filler점)
 * @param {number} totalFillerCount - 총 군말 횟수
 * @param {number} totalSpeakMinutes - 순수 발화 시간 (분)
 * @returns {number} 점수
 */
export function calcFillerScore(totalFillerCount, totalSpeakMinutes) {
  // TODO(3단계): 구현
  const max       = SCORE_WEIGHTS.filler;
  const perMin    = totalSpeakMinutes > 0 ? totalFillerCount / totalSpeakMinutes : 0;
  const ratio     = Math.min(perMin / FILLER_ZERO_SCORE_PER_MIN, 1);
  return Math.round(max * (1 - ratio));
}
