/**
 * audioAnalyzer.js — Web Audio API 래퍼
 * AnalyserNode로 마이크 RMS를 계산하고 멈춤 구간을 감지합니다.
 * 5단계에서 완성됩니다.
 */

// TODO(5단계): 구현
// - getUserMedia로 마이크 스트림 획득
// - AnalyserNode(fftSize 2048) → Float32Array → RMS 계산
// - 소음 기준선 측정 (NOISE_BASELINE_DURATION_MS 동안 평균 RMS)
// - RMS < threshold인 구간이 PAUSE_THRESHOLD_MS 이상 → 멈춤 이벤트 발화

export class AudioAnalyzer {
  constructor() {
    this._context   = null;
    this._analyser  = null;
    this._source    = null;
    this.onRMS      = null; // (rms: number) => void
    this.onPause    = null; // (startMs: number) => void
    this.onResume   = null; // (endMs: number) => void
    this.baseline   = null;
  }

  async measureBaseline(durationMs) { /* TODO */ }
  async start(stream)               { /* TODO */ }
  stop()                            { /* TODO */ }
}
