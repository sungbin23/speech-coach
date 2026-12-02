/**
 * estimatedFillerDetector.js — 소리 기반 추정 군말 감지 (실험 기능)
 *
 * 판단 기준:
 *   "목소리 에너지는 있는데(임계값 이상) EST_FILLER_MIN_MS~EST_FILLER_MAX_MS 동안
 *    인식 글자가 늘지 않은 구간"을 추정 군말로 계산.
 *
 * 한계 및 주의사항:
 * - volumeFrames는 100ms 해상도라 50ms 이하 오차 발생 가능.
 * - segment endMs가 없는 경우 startMs + 2000ms로 가정 → 길게 말한 세그먼트에서 오탐 가능.
 * - 짧은 단어 사이 숨 고름, 발음 준비 시간도 오탐될 수 있음.
 * - 점수 계산에 반영하지 않고 "추정 군말 N회 (실험)" 표시에만 사용.
 *
 * 정확도 테스트 방법 (사용자 직접 검증):
 * 1. 리허설 URL에 ?debug=1 추가 후 연습 시작
 * 2. 의도적으로 "어..." "음..." 발음 2-3회
 * 3. 리포트 하단 "추정 군말" 카드에 표시 횟수 확인
 * 4. 같은 발화를 "어..." 없이 연습 → 추정 군말 0회 확인
 * 5. 긴 멈춤(3초 이상) 후 발화 → 멈춤 카드에만 표시, 추정 군말 미증가 확인
 */

import { EST_FILLER_MIN_MS, EST_FILLER_MAX_MS, EST_FILLER_RMS_MULT,
         NOISE_FLOOR_RMS } from '../utils/constants.js';

/**
 * volumeFrames와 finalSegments 타이밍을 비교해 추정 군말 횟수를 계산.
 * segments의 startMs~endMs 범위를 "인식된 발화 구간"으로 설정하고,
 * 그 사이에서 목소리 에너지가 EST_FILLER_MIN_MS~EST_FILLER_MAX_MS 동안 지속되는
 * 구간을 추정 군말로 셈.
 *
 * @param {import('./types.js').Segment[]}     segments      - 음성 인식 세그먼트 (final)
 * @param {import('./types.js').VolumeFrame[]} volumeFrames  - 음량 프레임 (100ms 간격)
 * @param {number}                             noiseBaseline - 소음 기준선 RMS
 * @returns {number} 추정 군말 횟수
 */
export function estimateFillerCount(segments, volumeFrames, noiseBaseline) {
  if (!volumeFrames?.length) return 0;

  const threshold = Math.max(noiseBaseline * EST_FILLER_RMS_MULT, NOISE_FLOOR_RMS * 1.5);

  // final 세그먼트 커버리지: [startMs, endMs) 범위 집합
  const covered = segments
    .filter(s => s.isFinal)
    .map(s => ({ start: s.startMs, end: s.endMs ?? s.startMs + 2000 }));

  function isCovered(t) {
    return covered.some(c => t >= c.start && t < c.end);
  }

  let count = 0;
  let voiceStartMs = null;  // 미인식 목소리 구간 시작

  for (const frame of volumeFrames) {
    const hasEnergy  = frame.rms > threshold;
    const inSpeech   = isCovered(frame.t);

    if (hasEnergy && !inSpeech) {
      if (voiceStartMs === null) voiceStartMs = frame.t;
      const duration = frame.t - voiceStartMs;
      if (duration > EST_FILLER_MAX_MS) {
        // 너무 길면 의도적 멈춤 — 군말 아님, 구간 초기화
        voiceStartMs = null;
      }
    } else {
      if (voiceStartMs !== null) {
        const duration = frame.t - voiceStartMs;
        if (duration >= EST_FILLER_MIN_MS) count++;
        voiceStartMs = null;
      }
    }
  }

  return count;
}
