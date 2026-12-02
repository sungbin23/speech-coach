/**
 * scriptMatcher.js — 대본 비교
 * 슬라이드 대본을 문장 단위로 나눠 발화 텍스트와 유사도를 계산합니다.
 * 1:1 순차 정렬로 사용된 발화 단어를 소비하며, 남은 발화 = 즉흥 발언.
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
 * 하나의 대본 문장에 대해 발화 단어 배열에서 가장 유사한 구간의 위치·유사도 반환
 * 슬라이딩 윈도우 (단어 단위, 스텝 최적화)
 *
 * @param {string}   scriptSent  - 대본 문장
 * @param {string[]} spokenWords - 발화 텍스트를 공백으로 분리한 배열
 * @returns {{ sim: number, span: string, startPos: number, endPos: number }}
 */
function slidingWindowSimilarity(scriptSent, spokenWords) {
  if (!spokenWords.length) return { sim: 0, span: '', startPos: 0, endPos: 0 };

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
    return { sim: hybridSim(scriptSent.slice(0, LEVENSHTEIN_MAX_CHARS), full), span: full, startPos: 0, endPos: spokenWords.length };
  }

  // 슬라이딩 스텝: 짧은 문장은 촘촘히, 긴 문장은 성기게
  const step = Math.max(1, Math.floor(minCount / 3));
  let bestSim    = 0;
  let bestSpan   = '';
  let bestStart  = 0;
  let bestEndPos = spokenWords.length;

  const truncSent = scriptSent.slice(0, LEVENSHTEIN_MAX_CHARS);

  for (let start = 0; start <= spokenWords.length - minCount; start += step) {
    // targetCount, minCount, maxCount + 실제 가용 길이를 모두 시도
    const availCount = spokenWords.length - start;
    const tryCounts = [...new Set([targetCount, minCount, maxCount, availCount])]
      .filter(c => c >= minCount && c <= maxCount && c <= availCount);
    for (const count of tryCounts) {
      const window = spokenWords.slice(start, start + count).join(' ').slice(0, LEVENSHTEIN_MAX_CHARS);
      const sim = hybridSim(truncSent, window);
      if (sim > bestSim) {
        bestSim    = sim;
        bestSpan   = window;
        bestStart  = start;
        bestEndPos = start + count;
      }
      if (bestSim >= MATCH_RATE_MATCH) return { sim: bestSim, span: bestSpan, startPos: bestStart, endPos: bestEndPos }; // 조기 종료
    }
    if (bestSim >= MATCH_RATE_MATCH) break;
  }

  return { sim: bestSim, span: bestSpan, startPos: bestStart, endPos: bestEndPos };
}

/**
 * 슬라이드 텍스트와 발화 텍스트를 비교해 문장별 결과 반환 (1:1 순차 정렬)
 *
 * @param {string} scriptText  - 대본 원문 (슬라이드 1개 분량)
 * @param {string} spokenText  - 인식된 텍스트
 * @returns {{ sentences: Array, matchRate: number, improvised: boolean, improvisedWords: string[] }}
 */
export function compareSlide(scriptText, spokenText) {
  const scriptSents = splitIntoSentences(scriptText || '');
  if (!scriptSents.length) {
    return { sentences: [], matchRate: 0, improvised: false, improvisedWords: [] };
  }

  const allSpokenWords = (spokenText || '').trim().split(/\s+/).filter(Boolean);

  // 1:1 순차 정렬: 각 대본 문장은 이전 매칭 끝 위치 이후에서만 탐색.
  // 매칭 창 이전 단어들(= 매칭 안 된 발화)을 별도로 수집한다.
  let position     = 0;
  const skippedWords = []; // 매칭 창 앞에 있던 미소비 발화 단어들

  const sentences = scriptSents.map(sent => {
    if (!sent.trim()) return { script: sent, status: 'omit', sim: 0, matchedSpan: '' };

    const remainingWords = allSpokenWords.slice(position);
    const { sim, span, startPos, endPos } = slidingWindowSimilarity(sent, remainingWords);

    let status;
    if (sim >= MATCH_RATE_MATCH)        status = 'match';
    else if (sim >= MATCH_RATE_PARTIAL) status = 'paraphrase';
    else                                status = 'omit';

    if (status !== 'omit' && endPos > 0) {
      // 매칭 창 앞의 단어들은 사용되지 않은 발화
      skippedWords.push(...remainingWords.slice(0, startPos));
      position += endPos;
    }

    return { script: sent, status, sim, matchedSpan: span };
  });

  // 모든 매칭 후 남은 단어 = 즉흥 발언 후보 (trailing only, 보수적)
  const trailingWords    = allSpokenWords.slice(position);
  const improvisedWords  = [...skippedWords, ...trailingWords];

  // 일치=1.0, 바꿔말함=0.6, 누락=0으로 가중 평균
  const matchScore = sentences.reduce((sum, r) => {
    if (r.status === 'match')      return sum + 1;
    if (r.status === 'paraphrase') return sum + 0.6;
    return sum;
  }, 0);
  const matchRate = sentences.length > 0 ? matchScore / sentences.length : 0;

  // 즉흥 발언 감지: 마지막 매칭 이후 남은 단어가 5어절 이상일 때만 감지
  // (scattered skip words는 제외 — 연속된 trailing block만 카운트)
  const improvised = trailingWords.length >= 5;

  return { sentences, matchRate, improvised, improvisedWords };
}

/**
 * 대본 충실도 점수 계산 (최대 SCORE_WEIGHTS.scriptMatch점)
 * @param {number} matchRate - 평균 유사도 (0.0 ~ 1.0)
 * @returns {number} 점수
 */
export function calcScriptMatchScore(matchRate) {
  return Math.max(0, Math.round(SCORE_WEIGHTS.scriptMatch * matchRate));
}
