/**
 * fillerDetector.js — 군말 감지
 * 순간 군말(어·음 등)과 습관어(그니까·약간 등)를 단어 경계 기반으로 감지합니다.
 * resultIndex별 interim 최댓값으로 중복 집계를 방지합니다.
 */

import {
  SCORE_WEIGHTS,
  FILLER_ZERO_SCORE_PER_MIN,
  FILLER_INSTANT,
  FILLER_HABIT,
} from '../utils/constants.js';

/** 반복 음절을 하나로 압축 ("어어어" → "어", "으으음" → "으음") */
function collapseRepeats(word) {
  return word.replace(/(.)\1+/g, '$1');
}

/**
 * 텍스트에서 군말별 등장 횟수 집계 (내부 유틸)
 * @param {string[]} fillerList
 * @param {string}   text
 * @returns {Map<string, number>}
 */
function countFillersInText(fillerList, text) {
  if (!text) return new Map();
  const tokens = text
    .split(/\s+/)
    .map(t => t.replace(/[.,!?…·~\-:;"'()\[\]{}/\\]/g, '').trim())
    .filter(Boolean);

  const counts = new Map();
  for (const token of tokens) {
    const collapsed = collapseRepeats(token);
    for (const filler of fillerList) {
      if (token === filler || collapsed === filler) {
        counts.set(filler, (counts.get(filler) ?? 0) + 1);
        break; // 한 토큰은 하나의 군말로만 카운트
      }
    }
  }
  return counts;
}

/**
 * 텍스트에서 군말 감지 (단순 텍스트 버전)
 * - 단어 경계를 고려해 오탐 방지 ("어떻게"에서 "어" 미감지, "음악"에서 "음" 미감지)
 * - 반복형 감지 ("어어" → "어", "으으음" → "으음")
 *
 * @param {string[]} fillerList  - 감지할 군말 목록
 * @param {string}   text        - 검사할 텍스트
 * @returns {{ word: string, count: number }[]}
 */
export function detectFillers(fillerList, text) {
  const counts = countFillersInText(fillerList, text);
  return Array.from(counts.entries())
    .filter(([, c]) => c > 0)
    .map(([word, count]) => ({ word, count }));
}

/**
 * 세그먼트 배열에서 군말 분석 (resultIndex 중복 방지 적용)
 * @param {import('./types.js').Segment[]} segments
 * @param {Object} [settings]
 * @param {string[]} [settings.fillerInstant]
 * @param {string[]} [settings.fillerHabit]
 * @param {Object}  [settings.scriptBySlide]  slideIndex → 대본 텍스트. 대본에 있는 단어는 군말로 집계하지 않음.
 * @returns {{ events: Array, total: number, instants: Object, habits: Object }}
 */
export function analyzeFillers(segments, settings = {}) {
  const instantList   = settings.fillerInstant  ?? FILLER_INSTANT;
  const habitList     = settings.fillerHabit    ?? FILLER_HABIT;
  const fillerList    = [...instantList, ...habitList];
  const scriptBySlide = settings.scriptBySlide  ?? {};

  // resultIndex별 그룹핑
  const groups = new Map();
  for (const seg of segments) {
    if (!groups.has(seg.resultIndex)) groups.set(seg.resultIndex, []);
    groups.get(seg.resultIndex).push(seg);
  }

  const events = [];

  for (const [, group] of groups) {
    // 이 resultIndex의 모든 텍스트 수집 (interim + final)
    const allTexts = [];
    for (const seg of group) {
      if (seg.interimTexts?.length) allTexts.push(...seg.interimTexts);
      allTexts.push(seg.text);
    }

    // 기준 세그먼트: final이 있으면 final, 없으면 마지막 interim
    const refSeg = group.find(s => s.isFinal) ?? group[group.length - 1];

    // 해당 슬라이드 대본에서 군말별 등장 횟수: 발화횟수 - 대본횟수 (최소 0)
    const scriptTokenCounts = countFillersInText(
      fillerList,
      scriptBySlide[refSeg.slideIndex] ?? ''
    );

    // 군말별 최댓값 (중복 방지)
    const maxCounts = new Map();
    for (const text of allTexts) {
      for (const [word, count] of countFillersInText(fillerList, text)) {
        if (count > (maxCounts.get(word) ?? 0)) maxCounts.set(word, count);
      }
    }

    for (const [word, count] of maxCounts) {
      // 대본 속 횟수를 뺀 순수 초과분만 군말로 집계
      const scriptCount    = scriptTokenCounts.get(word) ?? 0;
      const effectiveCount = Math.max(0, count - scriptCount);
      for (let i = 0; i < effectiveCount; i++) {
        events.push({
          word,
          type:       instantList.includes(word) ? 'instant' : 'habit',
          slideIndex: refSeg.slideIndex,
          startMs:    refSeg.startMs,
        });
      }
    }
  }

  // 군말별 집계
  const instants = {};
  const habits   = {};
  for (const e of events) {
    if (e.type === 'instant') instants[e.word] = (instants[e.word] ?? 0) + 1;
    else                      habits[e.word]   = (habits[e.word]   ?? 0) + 1;
  }

  return { events, total: events.length, instants, habits };
}

/**
 * 군말 점수 계산 (최대 SCORE_WEIGHTS.filler점)
 * @param {number} totalFillerCount  - 총 군말 횟수
 * @param {number} totalSpeakMinutes - 순수 발화 시간 (분)
 * @returns {number} 점수
 */
export function calcFillerScore(totalFillerCount, totalSpeakMinutes) {
  const max    = SCORE_WEIGHTS.filler;
  const perMin = totalSpeakMinutes > 0 ? totalFillerCount / totalSpeakMinutes : 0;
  const ratio  = Math.min(perMin / FILLER_ZERO_SCORE_PER_MIN, 1);
  return Math.max(0, Math.round(max * (1 - ratio)));
}
