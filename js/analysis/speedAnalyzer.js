/**
 * speedAnalyzer.js — 말하기 속도 분석
 * 한글 음절 수 ÷ 순수 발화 시간(ms) → 분당 음절 수(SPM)를 계산합니다.
 */

import { countSyllables } from '../utils/korean.js';
import {
  SCORE_WEIGHTS,
  SPEED_SPM_MIN,
  SPEED_SPM_MAX,
} from '../utils/constants.js';

/**
 * 분당 음절 수 계산
 * @param {string}   text          - 전체 인식 텍스트
 * @param {number}   totalMs       - 총 경과 시간 (ms)
 * @param {Array}    pauses        - [{startMs, endMs}] 멈춤 구간 목록
 * @returns {number} 분당 음절 수
 */
export function calcSyllablesPerMinute(text, totalMs, pauses = []) {
  const syllables = countSyllables(text);
  const pauseMs   = pauses.reduce((sum, p) => sum + (p.endMs - p.startMs), 0);
  const speakMs   = Math.max(totalMs - pauseMs, 1000);
  return Math.round(syllables / speakMs * 60000);
}

/**
 * 슬라이드별 SPM 계산
 * @param {import('./types.js').Segment[]} finalSegments - isFinal=true 세그먼트만
 * @param {import('./types.js').SlideTiming[]} slideTimings
 * @param {Array} pauses - 전체 멈춤 목록
 * @returns {{ index: number, spm: number, syllables: number }[]}
 */
export function calcSlideSpeed(finalSegments, slideTimings, pauses = []) {
  return slideTimings.map(st => {
    const segs       = finalSegments.filter(s => s.slideIndex === st.index);
    const text       = segs.map(s => s.text).join(' ');
    const durationMs = st.durationMs ?? (st.endMs - st.startMs);
    // 절대 시각이 있는 구형 형식만 멈춤 필터링 가능
    const slidePauses = st.startMs !== undefined
      ? pauses.filter(p => p.startMs >= st.startMs && p.endMs <= st.endMs)
      : [];
    return {
      index:     st.index,
      spm:       calcSyllablesPerMinute(text, durationMs, slidePauses),
      syllables: countSyllables(text),
    };
  });
}

/**
 * 속도 점수 계산 (최대 SCORE_WEIGHTS.speed점)
 * @param {number} spm - 분당 음절 수
 * @param {{ minSpm?: number, maxSpm?: number }} [settings] - 사용자 설정으로 범위 override
 * @returns {number} 점수
 */
export function calcSpeedScore(spm, settings = {}) {
  const min = settings.minSpm ?? SPEED_SPM_MIN;
  const max = settings.maxSpm ?? SPEED_SPM_MAX;
  const scoreMax = SCORE_WEIGHTS.speed;
  if (spm >= min && spm <= max) return scoreMax;
  const dist = Math.min(Math.abs(spm - min), Math.abs(spm - max));
  // 5 SPM당 1점 감점: SPM 100(적정 하한에서 150 이탈)에서 0점
  return Math.max(0, scoreMax - Math.round(dist / 5));
}
