/**
 * pauseDetector.js — 멈춤 구간 감지 및 점수 계산
 * volumeFrames의 RMS 값을 분석해 의미 있는 멈춤 구간을 추출합니다.
 */

import {
  SCORE_WEIGHTS,
  PAUSE_THRESHOLD_MS,
  NOISE_FLOOR_RMS,
  NOISE_THRESHOLD_MULTIPLIER,
} from '../utils/constants.js';

/**
 * 음량 프레임에서 멈춤 구간 감지
 * - threshold = max(noiseBaseline × 1.5, NOISE_FLOOR_RMS)
 * - 세션 시작 첫 500ms / 종료 마지막 500ms 내 구간은 제외 (마이크 웜업·종료 침묵)
 *
 * @param {import('./types.js').VolumeFrame[]} volumeFrames
 * @param {number} noiseBaseline  - 배경 소음 평균 RMS (세션 시작 전 측정)
 * @param {Object} [options]
 * @param {number} [options.minPauseMs=2000]      - 멈춤으로 인정할 최소 시간 (ms)
 * @param {number} [options.edgeExcludeMs=500]    - 시작·종료 가장자리 제외 범위 (ms)
 * @param {number} [options.durationMs]           - 세션 총 시간 (ms, 종료 가장자리 계산용)
 * @returns {{ startMs: number, endMs: number }[]}
 */
export function detectPausesFromVolume(volumeFrames, noiseBaseline, options = {}) {
  if (!volumeFrames?.length) return [];

  const threshold    = Math.max(noiseBaseline * NOISE_THRESHOLD_MULTIPLIER, NOISE_FLOOR_RMS);
  const minPauseMs   = options.minPauseMs   ?? PAUSE_THRESHOLD_MS;
  const edgeMs       = options.edgeExcludeMs ?? 500;
  const lastFrame    = volumeFrames[volumeFrames.length - 1];
  const totalMs      = options.durationMs   ?? (lastFrame.t + 100);

  const pauses = [];
  let silenceStart = null;

  for (const { t, rms } of volumeFrames) {
    if (rms < threshold) {
      if (silenceStart === null) silenceStart = t;
    } else if (silenceStart !== null) {
      const duration = t - silenceStart;
      // 최소 시간 충족 & 가장자리 제외
      if (
        duration >= minPauseMs &&
        silenceStart >= edgeMs &&
        t <= totalMs - edgeMs
      ) {
        pauses.push({ startMs: silenceStart, endMs: t });
      }
      silenceStart = null;
    }
  }

  // 마지막 프레임 이후까지 침묵이 이어지는 경우 (종료 가장자리 — 제외)
  // silenceStart !== null이면 세션 끝까지 침묵 → 발화 종료로 간주, 집계하지 않음

  return pauses;
}

/**
 * 멈춤 목록에서 통계 계산
 * @param {Array}  pauses   - [{startMs, endMs}]
 * @param {number} totalMs  - 총 경과 시간 (ms)
 * @returns {{ count: number, totalMs: number, avgMs: number }}
 */
export function summarizePauses(pauses, totalMs) {
  const total = pauses.reduce((s, p) => s + (p.endMs - p.startMs), 0);
  return {
    count:   pauses.length,
    totalMs: total,
    avgMs:   pauses.length ? Math.round(total / pauses.length) : 0,
  };
}

/**
 * 멈춤 점수 계산 (최대 SCORE_WEIGHTS.pause점)
 * - 멈춤 횟수당 2점 감점 (최대 절반), 멈춤 시간 비율로 추가 감점
 *
 * @param {Array}  pauses
 * @param {number} totalMs
 * @returns {number} 점수
 */
export function calcPauseScore(pauses, totalMs) {
  const max = SCORE_WEIGHTS.pause;
  if (!pauses.length) return max;

  const { count, totalMs: pauseMs } = summarizePauses(pauses, totalMs);
  const countPenalty = Math.min(count * 2, max / 2);
  const ratioPenalty = totalMs > 0 ? (pauseMs / totalMs) * max : 0;
  return Math.max(0, Math.round(max - countPenalty - ratioPenalty));
}
