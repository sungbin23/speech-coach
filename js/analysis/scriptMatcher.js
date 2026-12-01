/**
 * scriptMatcher.js — 대본 비교
 * 슬라이드를 문장 단위로 나눠 인식 텍스트와 유사도를 계산합니다.
 * 일치(≥0.8) / 바꿔 말함(0.5~0.8) / 누락(<0.5), 즉흥 발언을 구분합니다.
 * 3단계에서 완성됩니다.
 */

import { splitIntoSentences, similarity } from '../utils/korean.js';
import { MATCH_RATE_MATCH, MATCH_RATE_PARTIAL, SCORE_WEIGHTS } from '../utils/constants.js';

/**
 * 슬라이드 텍스트와 인식 텍스트를 비교해 문장별 결과 반환
 * @param {string} scriptText   - 대본 원문
 * @param {string} spokenText   - 인식된 텍스트
 * @returns {{ sentences: Array, matchRate: number }}
 */
export function compareSlide(scriptText, spokenText) {
  // TODO(3단계): 구현
  // 1. splitIntoSentences(scriptText) → 대본 문장 목록
  // 2. 각 문장에 대해 spokenText에서 가장 유사한 구간 탐색
  // 3. 유사도로 일치/바꿔말함/누락 판정
  // 4. spokenText 중 어떤 대본 문장에도 매칭 안 된 구간 → 즉흥 발언
  return { sentences: [], matchRate: 0 };
}

/**
 * 대본 충실도 점수 계산 (최대 SCORE_WEIGHTS.scriptMatch점)
 * @param {number} matchRate - 평균 유사도 (0.0 ~ 1.0)
 * @returns {number} 점수
 */
export function calcScriptMatchScore(matchRate) {
  return Math.round(SCORE_WEIGHTS.scriptMatch * matchRate);
}
