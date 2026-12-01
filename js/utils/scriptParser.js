/**
 * scriptParser.js — 대본 파싱 및 슬라이드 계산 유틸리티
 * 순수 함수만 포함. UI·DOM에 의존하지 않습니다.
 */

import { countSyllables }  from './korean.js';
import { SPEED_SPM_IDEAL } from './constants.js';

/**
 * 대본 텍스트를 슬라이드 배열로 파싱합니다.
 * '---'만 있는 줄(앞뒤 공백 허용)로 구분하며, 연속된 구분자와 맨 앞/뒤 구분자도 처리합니다.
 * @param {string} content
 * @returns {string[]} 슬라이드 텍스트 배열
 */
export function parseSlides(content) {
  if (!content) return [''];
  return content.split(/^[ \t]*---[ \t]*$/m).map(s => s.trim());
}

/**
 * 슬라이드 배열에서 각 슬라이드 메타데이터를 계산합니다.
 * @param {string[]} slides
 * @param {number} [spm=SPEED_SPM_IDEAL]
 * @returns {{ text: string, syllables: number, estimatedSecs: number, firstLine: string }[]}
 */
export function calcSlideMeta(slides, spm = SPEED_SPM_IDEAL) {
  return slides.map(text => {
    const syllables     = countSyllables(text);
    const estimatedSecs = spm > 0 ? Math.round(syllables / spm * 60) : 0;
    const firstLine     = text.split('\n').find(l => l.trim()) ?? '';
    return { text, syllables, estimatedSecs, firstLine };
  });
}

/**
 * 전체 목표 시간을 슬라이드별 음절 수 비율로 배분합니다.
 * 반올림 오차를 보정해 합계가 totalSecs와 정확히 일치합니다.
 * @param {number} totalSecs
 * @param {number[]} syllablesPerSlide
 * @returns {number[]}
 */
export function autoDistribute(totalSecs, syllablesPerSlide) {
  const n = syllablesPerSlide.length;
  if (n === 0) return [];

  const total = syllablesPerSlide.reduce((a, b) => a + b, 0);

  if (total === 0) {
    const base = Math.floor(totalSecs / n);
    const rem  = totalSecs - base * n;
    return syllablesPerSlide.map((_, i) => base + (i < rem ? 1 : 0));
  }

  const raw    = syllablesPerSlide.map(s => (s / total) * totalSecs);
  const floors = raw.map(Math.floor);
  let   rem    = totalSecs - floors.reduce((a, b) => a + b, 0);

  raw
    .map((r, i) => ({ i, f: r - floors[i] }))
    .sort((a, b) => b.f - a.f)
    .forEach(({ i }) => { if (rem > 0) { floors[i]++; rem--; } });

  return floors;
}

/**
 * 초를 "M:SS" 포맷으로 변환합니다.
 * @param {number} secs
 * @returns {string}
 */
export function secsToMinSec(secs) {
  const s = Math.max(0, Math.round(secs));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
