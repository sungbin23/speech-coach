/**
 * audioAnalyzer.js — getUserMedia + AnalyserNode 래퍼
 * 100ms 간격으로 RMS를 측정해 volumeFrames 배열에 기록.
 * measureBaseline()으로 소음 기준선을 측정합니다.
 */

const FRAME_INTERVAL = 100; // ms
const FFT_SIZE       = 2048;

export class AudioAnalyzer {
  _context      = null;
  _analyser     = null;
  _source       = null;
  _stream       = null;
  _timerId      = null;
  _startMs      = 0;
  _volumeFrames = [];

  baseline = 0;

  /** @type {((rms: number) => void) | null} */
  onRMS   = null;
  /** @type {((msg: string) => void) | null} */
  onError = null;

  /**
   * getUserMedia로 마이크를 획득하고 AudioContext를 초기화합니다.
   * @returns {Promise<void>}
   */
  async init() {
    try {
      this._stream   = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      this._context  = new (window.AudioContext || window.webkitAudioContext)();
      this._analyser = this._context.createAnalyser();
      this._analyser.fftSize = FFT_SIZE;
      this._source   = this._context.createMediaStreamSource(this._stream);
      this._source.connect(this._analyser);
    } catch (err) {
      const msg = err.name === 'NotAllowedError' ? 'mic-denied'
                : err.name === 'NotFoundError'   ? 'mic-not-found'
                : 'mic-error';
      this.onError?.(msg);
      throw err;
    }
  }

  _readRMS() {
    if (!this._analyser) return 0;
    const buf = new Float32Array(this._analyser.fftSize);
    this._analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    return Math.sqrt(sum / buf.length);
  }

  /**
   * 소음 기준선을 측정합니다.
   * @param {number} durationMs
   * @param {(progress: number) => void} [onProgress] - 0~1
   * @returns {Promise<number>} baseline RMS
   */
  measureBaseline(durationMs = 2000, onProgress) {
    return new Promise((resolve) => {
      const samples = [];
      const start   = Date.now();
      const id = setInterval(() => {
        samples.push(this._readRMS());
        const p = Math.min(1, (Date.now() - start) / durationMs);
        onProgress?.(p);
        if (p >= 1) {
          clearInterval(id);
          this.baseline = samples.length
            ? samples.reduce((a, b) => a + b, 0) / samples.length
            : 0;
          resolve(this.baseline);
        }
      }, FRAME_INTERVAL);
    });
  }

  /**
   * RMS 측정을 시작합니다. volumeFrames에 기록됩니다.
   * start() 는 한 번만 호출하세요. 일시정지/재개는 pause()/resume()을 사용합니다.
   * @param {number} sessionStartMs - 세션 시작 시각(Date.now())
   */
  start(sessionStartMs) {
    this._startMs     = sessionStartMs;
    this._volumeFrames = [];
    this._beginInterval();
  }

  /** 간격을 멈춥니다. volumeFrames는 유지됩니다. */
  pause() { this._stopInterval(); }

  /** 간격을 재개합니다. */
  resume() { this._beginInterval(); }

  /** 간격을 멈춥니다 (alias for pause). */
  stop() { this._stopInterval(); }

  _beginInterval() {
    this._stopInterval();
    this._timerId = setInterval(() => {
      const rms = this._readRMS();
      const t   = Date.now() - this._startMs;
      this._volumeFrames.push({ t, rms });
      this.onRMS?.(rms);
    }, FRAME_INTERVAL);
  }

  _stopInterval() {
    if (this._timerId) { clearInterval(this._timerId); this._timerId = null; }
  }

  getVolumeFrames() { return this._volumeFrames; }
  getBaseline()     { return this.baseline; }

  /** 모든 리소스를 해제합니다. */
  release() {
    this._stopInterval();
    this._stream?.getTracks().forEach(t => t.stop());
    this._context?.close().catch(() => {});
    this._stream   = null;
    this._context  = null;
    this._analyser = null;
    this._source   = null;
  }
}
