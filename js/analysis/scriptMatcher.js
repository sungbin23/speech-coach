/**
 * scriptMatcher.js — 대본 비교
 * 슬라이드 대본을 문장 단위로 나눠 발화 텍스트와 유사도를 계산합니다.
 * 슬라이딩 윈도우(±30%)를 사용해 단어 순서 변경·생략·추가를 허용합니다.
 * 판정: 일치(≥0.8) / 바꿔말함(0.5~0.8) / 누락(<0.5) / 즉흥 발언
 */

import { splitIntoSentences, similarity, bigramSimilarity, countSyllables } from '../utils/korean.js';
import {
  MATCH_RATE_MATCH,
  MATCH_RATE_PARTIAL,
  SCORE_WEIGHTS,
  LEVENSHTEIN_MAX_CHARS,
} from '../utils/constants.js';

/**
 * 하나의 대본 문장에 대해 발화 텍스트에서 가장 유사한 구간의 유사도 반환
 * 슬라이딩 윈도우 (단어 단위, 스텝 최적화)
 *
 * @param {string}   scriptSent  - 대본 문장
 * @param {string[]} spokenWords - 발화 텍스트를 공백으로 분리한 배열
 * @returns {number} 최고 유사도 (0.0 ~ 1.0)
 */
/**
 * @returns {{ sim: number, span: string }}
 *   sim  — 최고 유사도 (0.0 ~ 1.0)
 *   span — 최고 유사도를 낸 발화 구간 텍스트 (paraphrase 표시에 사용)
 */
function slidingWindowSimilarity(scriptSent, spokenWords) {
  if (!spokenWords.length) return { sim: 0, span: '' };

  const sentWords   = scriptSent.split(/\s+/).filter(Boolean);
  const targetCount = sentWords.length;
  const minCount    = Math.max(1, Math.floor(targetCount * 0.7));
  const maxCount    = Math.ceil(targetCount * 1.3);

  // 두 지표의 최댓값: 순서 무관 bigram Dice + 순서 의존 Levenshtein
  function hybridSim(sent, windowStr) {
    return Math.max(
      similarity(sent, windowStr),
      bigramSimilarity(sent, windowStr),
    );
  }

  if (spokenWords.length < minCount) {
    // 발화가 짧을 때: 전체 발화 텍스트와 직접 비교
    const full = spokenWords.join(' ').slice(0, LEVENSHTEIN_MAX_CHARS);
    return { sim: hybridSim(scriptSent.slice(0, LEVENSHTEIN_MAX_CHARS), full), span: full };
  }

  // 슬라이딩 스텝: 짧은 문장은 촘촘히, 긴 문장은 성기게
  const step = Math.max(1, Math.floor(minCount / 3));
  let bestSim  = 0;
  let bestSpan = '';

  const truncSent = scriptSent.slice(0, LEVENSHTEIN_MAX_CHARS);

  for (let start = 0; start <= spokenWords.length - minCount; start += step) {
    // targetCount, minCount, maxCount + 실제 가용 길이를 모두 시도
    const availCount = spokenWords.length - start;
    const tryCounts = [...new Set([targetCount, minCount, maxCount, availCount])]
      .filter(c => c >= minCount && c <= maxCount && c <= availCount);
    for (const count of tryCounts) {
      const window = spokenWords.slice(start, start + count).join(' ').slice(0, LEVENSHTEIN_MAX_CHARS);
      const sim = hybridSim(truncSent, window);
      if (sim > bestSim) { bestSim = sim; bestSpan = window; }
      if (bestSim >= MATCH_RATE_MATCH) return { sim: bestSim, span: bestSpan }; // 조기 종료
    }
    if (bestSim >= MATCH_RATE_MATCH) break;
  }

  return { sim: bestSim, span: bestSpan };
}

/**
 * 슬라이드 텍스트와 발화 텍스트를 비교해 문장별 결과 반환
 *
 * @param {string} scriptText  - 대본 원문 (슬라이드 1개 분량)
 * @param {string} spokenText  - 인식된 텍스트
 * @returns {{ sentences: Array, matchRate: number, improvised: boolean }}
 */
export function compareSlide(scriptText, spokenText) {
  const scriptSents = splitIntoSentences(scriptText || '');
  if (!scriptSents.length) {
    return { sentences: [], matchRate: 0, improvised: false };
  }

  const spokenWords = (spokenText || '').trim().split(/\s+/).filter(Boolean);

  const sentences = scriptSents.map(sent => {
    if (!sent.trim()) return { script: sent, status: 'omit', sim: 0, matchedSpan: '' };

    const { sim, span } = slidingWindowSimilarity(sent, spokenWords);

    let status;
    if (sim >= MATCH_RATE_MATCH)        status = 'match';
    else if (sim >= MATCH_RATE_PARTIAL) status = 'paraphrase';
    else                                status = 'omit';

    return { script: sent, status, sim, matchedSpan: span };
  });

  // 일치=1.0, 바꿔말함=0.6, 누락=0으로 가중 평균
  const matchScore = sentences.reduce((sum, r) => {
    if (r.status === 'match')     return sum + 1;
    if (r.status === 'paraphrase') return sum + 0.6;
    return sum;
  }, 0);
  const matchRate = sentences.length > 0 ? matchScore / sentences.length : 0;

  // 즉흥 발언 감지: 발화 음절이 매칭된 대본 음절의 1.3배를 초과하면 improvised 존재
  const matchedSyls = sentences
    .filter(r => r.status === 'match' || r.status === 'paraphrase')
    .reduce((sum, r) => sum + countSyllables(r.script), 0);
  const spokenSyls = countSyllables(spokenText || '');
  const improvised = spokenSyls > matchedSyls * 1.3 + 10;

  return { sentences, matchRate, improvised };
}

/**
 * 대본 충실도 점수 계산 (최대 SCORE_WEIGHTS.scriptMatch점)
 * @param {number} matchRate - 평균 유사도 (0.0 ~ 1.0)
 * @returns {number} 점수
 */
export function calcScriptMatchScore(matchRate) {
  return Math.max(0, Math.round(SCORE_WEIGHTS.scriptMatch * matchRate));
}
