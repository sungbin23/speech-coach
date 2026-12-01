/**
 * speedAnalyzer.js — 말하기 속도 분석
 * 한글 음절 수 ÷ 순수 발화 시간(ms) → 분당 음절 수(SPM)를 계산합니다.
 * 3단계에서 완성됩니다.
 */

import { countSyllables } from '../utils/korean.js';
import { SCORE_WEIGHTS, SPEED_SPM_MIN, SPEED_SPM_MAX, SPEED_SPM_IDEAL } from '../utils/constants.js';

/**
 * 분당 음절 수 계산
 * @param {string}   text          - 전체 인식 텍스트
 * @param {number}   totalMs       - 총 경과 시간 (ms)
 * @param {Array}    pauses        - [{startMs, endMs}] 멈춤 구간 목록
 * @returns {number} 분당 음절 수
 */
export function calcSyllablesPerMinute(text, totalMs, pauses = []) {
  // TODO(3단계): 구현
  const syllables = countSyllables(text);
  const pauseMs   = pauses.reduce((sum, p) => sum + (p.endMs - p.startMs), 0);
  const speakMs   = Math.max(totalMs - pauseMs, 1000);
  return Math.round(syllables / speakMs * 60000);
}

/**
 * 속도 점수 계산 (최대 SCORE_WEIGHTS.speed점)
 * @param {number} spm - 분당 음절 수
 * @returns {number} 점수
 */
export function calcSpeedScore(spm) {
  // TODO(3단계): 구현
  const max = SCORE_WEIGHTS.speed;
  if (spm >= SPEED_SPM_MIN && spm <= SPEED_SPM_MAX) return max;
  const dist = Math.min(
    Math.abs(spm - SPEED_SPM_MIN),
    Math.abs(spm - SPEED_SPM_MAX)
  );
  return Math.max(0, max - Math.round(dist / 20));
}
