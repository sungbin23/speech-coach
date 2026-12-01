/**
 * coachingEngine.js — 개선 조언 생성
 * 분석 결과를 바탕으로 한국어 코칭 톤의 개선 조언 최대 3개를 반환합니다.
 */

import { SPEED_SPM_MIN, SPEED_SPM_MAX } from '../utils/constants.js';

/**
 * @typedef {Object} CoachingTip
 * @property {'speed'|'filler'|'pause'|'script'|'timing'} area - 개선 영역
 * @property {string} message - 코칭 메시지
 * @property {'high'|'medium'|'low'} priority - 우선순위
 */

/**
 * 분석 결과에서 개선 조언 생성 (최대 3개, 점수 낮은 순)
 *
 * @param {Object} params
 * @param {{ speed:number, filler:number, pause:number, scriptMatch:number, timing:number }} params.scores
 * @param {number}  params.spm              - 분당 음절 수
 * @param {number}  params.fillerPerMinute  - 분당 군말 횟수
 * @param {Array}   params.pauses           - 감지된 멈춤 목록
 * @param {number}  params.matchRate        - 대본 충실도 (0~1)
 * @param {Array}   params.slideTimingData  - [{index, durationMs, targetSeconds}]
 * @returns {CoachingTip[]}
 */
export function generateCoaching({
  scores,
  spm,
  fillerPerMinute,
  pauses,
  matchRate,
  slideTimingData = [],
}) {
  const tips = [];

  // ── 말하기 속도 ───────────────────────────────────────────────────────────
  if (spm > 0 && spm < SPEED_SPM_MIN) {
    const deficit = SPEED_SPM_MIN - spm;
    tips.push({
      area:     'speed',
      priority: deficit > 60 ? 'high' : 'medium',
      message:  `말하는 속도가 조금 느립니다 (분당 ${spm}음절). `
              + `분당 ${SPEED_SPM_MIN}~${SPEED_SPM_MAX}음절을 목표로 `
              + `조금 더 빠르게 말해보세요.`,
      score:    scores.speed,
    });
  } else if (spm > SPEED_SPM_MAX) {
    const excess = spm - SPEED_SPM_MAX;
    tips.push({
      area:     'speed',
      priority: excess > 60 ? 'high' : 'medium',
      message:  `말하는 속도가 빠릅니다 (분당 ${spm}음절). `
              + `청중이 내용을 소화할 수 있도록 조금 천천히, `
              + `강조할 부분에서는 특히 속도를 줄여보세요.`,
      score:    scores.speed,
    });
  }

  // ── 군말 ─────────────────────────────────────────────────────────────────
  if (fillerPerMinute > 1) {
    const isHigh = fillerPerMinute >= 3;
    tips.push({
      area:     'filler',
      priority: isHigh ? 'high' : 'medium',
      message:  `군말이 분당 ${fillerPerMinute.toFixed(1)}회 감지됐습니다. `
              + (isHigh
                  ? `'어', '음', '그니까' 같은 표현이 반복되면 집중도가 떨어집니다. `
                    + `말 사이 짧은 침묵을 의도적으로 활용해보세요.`
                  : `군말 대신 잠깐 멈추는 연습을 해보세요. 침묵도 발표의 일부입니다.`),
      score:    scores.filler,
    });
  }

  // ── 멈춤 ─────────────────────────────────────────────────────────────────
  if (pauses.length >= 3) {
    const avgSec = pauses.length
      ? Math.round(pauses.reduce((s, p) => s + (p.endMs - p.startMs), 0) / pauses.length / 100) / 10
      : 0;
    tips.push({
      area:     'pause',
      priority: pauses.length >= 5 ? 'high' : 'medium',
      message:  `2초 이상의 멈춤이 ${pauses.length}회(평균 ${avgSec}초) 발생했습니다. `
              + `다음 슬라이드 전환 전 대사를 미리 익혀두면 긴 공백을 줄일 수 있습니다.`,
      score:    scores.pause,
    });
  }

  // ── 대본 충실도 ───────────────────────────────────────────────────────────
  if (matchRate < 0.7) {
    tips.push({
      area:     'script',
      priority: matchRate < 0.5 ? 'high' : 'medium',
      message:  `대본 준수율이 ${Math.round(matchRate * 100)}%입니다. `
              + `핵심 문장을 미리 암기하고, 완전히 외우기 어렵다면 `
              + `첫 단어와 마지막 문장만이라도 정확히 말하는 연습을 해보세요.`,
      score:    scores.scriptMatch,
    });
  }

  // ── 시간 준수 ─────────────────────────────────────────────────────────────
  const overSlides = slideTimingData.filter(s => {
    if (s.targetSeconds <= 0) return false;
    return (s.durationMs / 1000) / s.targetSeconds > 1.3;
  });
  if (overSlides.length >= 1) {
    tips.push({
      area:     'timing',
      priority: overSlides.length >= 2 ? 'high' : 'low',
      message:  `${overSlides.length}개 슬라이드에서 목표 시간의 130% 이상 소요됐습니다. `
              + `각 슬라이드 발표를 타이머를 켜고 연습해 시간 감각을 익혀보세요.`,
      score:    scores.timing,
    });
  }

  // 점수 낮은 순으로 정렬 후 상위 3개 반환
  return tips
    .sort((a, b) => a.score - b.score)
    .slice(0, 3)
    .map(({ area, priority, message }) => ({ area, priority, message }));
}
