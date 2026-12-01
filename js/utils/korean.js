/**
 * korean.js — 한글 텍스트 처리 유틸리티
 */

/** 한글 음절 수 반환 (가-힣 범위의 각 글자 = 1음절) */
export function countSyllables(text) {
  if (!text) return 0;
  let count = 0;
  for (const char of text) {
    const code = char.charCodeAt(0);
    // 한글 음절 유니코드 범위: 0xAC00 ~ 0xD7A3
    if (code >= 0xAC00 && code <= 0xD7A3) {
      count++;
    } else if (/[a-zA-Z]/.test(char)) {
      // 영문은 단어별로 대략적인 음절 추정 (1단어 = 평균 1.5음절, 단순화)
      // 실제로는 단어 경계에서만 카운트
    }
  }
  return count;
}

/** 텍스트 정규화: 공백·문장부호 제거, 소문자 변환 */
export function normalizeText(text) {
  if (!text) return '';
  return text
    .replace(/[\s\.,!?~·\-:;"'()\[\]{}\/\\]/g, '')
    .toLowerCase();
}

/** 텍스트를 문장 단위로 분리 (마침표·느낌표·물음표·줄바꿈 기준) */
export function splitIntoSentences(text) {
  if (!text) return [];
  return text
    .split(/(?<=[.!?])\s+|[\n\r]+/)
    .map(s => s.trim())
    .filter(s => s.length > 0);
}

/**
 * Levenshtein 거리 계산
 * 두 문자열이 얼마나 다른지 편집 거리로 반환합니다.
 * 길이 제한(LEVENSHTEIN_MAX_CHARS)을 초과하면 샘플링합니다.
 */
export function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, (_, i) => [i]);
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (a[i - 1] === b[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1];
      } else {
        dp[i][j] = 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
      }
    }
  }
  return dp[m][n];
}

/** 두 정규화된 문자열의 유사도 반환 (0.0 ~ 1.0) */
export function similarity(a, b) {
  const na = normalizeText(a);
  const nb = normalizeText(b);
  if (na === nb) return 1;
  if (!na.length && !nb.length) return 1;
  const maxLen = Math.max(na.length, nb.length);
  if (maxLen === 0) return 1;
  return 1 - levenshtein(na, nb) / maxLen;
}

/**
 * 글자 bigram Dice 계수 반환 (0.0 ~ 1.0)
 * 어순이 바뀌어도 공통 bigram이 많으면 높은 유사도를 반환합니다.
 * normalizeText() 적용 후 계산하므로 공백·문장부호 무관.
 */
export function bigramSimilarity(a, b) {
  const na = normalizeText(a);
  const nb = normalizeText(b);
  if (na === nb) return 1;
  if (na.length < 2 || nb.length < 2) return na === nb ? 1 : 0;

  function bgMap(s) {
    const m = new Map();
    for (let i = 0; i < s.length - 1; i++) {
      const bi = s[i] + s[i + 1];
      m.set(bi, (m.get(bi) ?? 0) + 1);
    }
    return m;
  }

  const ma = bgMap(na);
  const mb = bgMap(nb);
  let shared = 0;
  for (const [bi, ca] of ma) {
    const cb = mb.get(bi) ?? 0;
    shared += Math.min(ca, cb);
  }
  return (2 * shared) / ((na.length - 1) + (nb.length - 1));
}

/** HTML 특수문자 이스케이프 (XSS 방지) */
export function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** ms를 "MM:SS" 형식으로 변환 */
export function formatDuration(ms) {
  const totalSec = Math.floor(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

/** 초를 "N분 M초" 형식으로 변환 */
export function formatSeconds(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m === 0) return `${s}초`;
  if (s === 0) return `${m}분`;
  return `${m}분 ${s}초`;
}
