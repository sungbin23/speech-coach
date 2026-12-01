/**
 * recognizer.js — webkitSpeechRecognition 래퍼
 * continuous + interimResults 모드, onend 시 자동 재시작.
 * resultIndex가 세션마다 초기화되는 문제를 오프셋으로 해결해 전역 고유 segmentId 보장.
 */

const LANG          = 'ko-KR';
const RESTART_DELAY = 200; // ms

export class SpeechRecognizer {
  _rec            = null;
  _isRecording    = false;
  _isPaused       = false;
  _offset         = 0;    // 세션 간 누적된 final count
  _lastFinalIdx   = -1;   // 현 세션의 최고 final localIndex
  _interimStore   = new Map(); // gid → { interimTexts: string[], startMs: number }
  _sessionStartMs = 0;    // start() 호출 시각
  _getSlideIndex  = () => 0;

  restartCount = 0;

  /** @type {((seg: import('../analysis/types.js').Segment) => void) | null} */
  onSegment  = null;
  /** @type {((text: string, gid: number) => void) | null} */
  onInterim  = null;
  /** @type {((type: string) => void) | null} */
  onError    = null;
  /** @type {(() => void) | null} */
  onRestart  = null;

  get isSupported() {
    return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  get isRecording() { return this._isRecording; }
  get isPaused()    { return this._isPaused; }

  /**
   * 녹음 시작
   * @param {() => number} getSlideIndex - 현재 슬라이드 인덱스 반환 함수
   */
  start(getSlideIndex = () => 0) {
    if (!this.isSupported) { this.onError?.('not-supported'); return; }
    this._getSlideIndex  = getSlideIndex;
    this._isRecording    = true;
    this._isPaused       = false;
    this._sessionStartMs = Date.now();
    this._startSession();
  }

  stop() {
    this._isRecording = false;
    this._isPaused    = false;
    this._rec?.stop();
  }

  pause() {
    if (!this._isRecording) return;
    this._isPaused = true;
    this._rec?.stop();
  }

  resume() {
    if (!this._isPaused) return;
    this._isPaused = false;
    this._startSession();
  }

  _startSession() {
    const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    const rec = new Rec();
    rec.lang            = LANG;
    rec.continuous      = true;
    rec.interimResults  = true;
    rec.maxAlternatives = 1;

    this._lastFinalIdx = -1;

    rec.onresult = (e) => {
      const wallMs = Date.now();
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const gid    = this._offset + i;
        const result = e.results[i];
        const text   = result[0].transcript.trim();
        if (!text) continue;

        if (!this._interimStore.has(gid)) {
          // 첫 interim이 도착한 순간의 슬라이드 인덱스와 시각을 기록.
          // final 도착 시에는 슬라이드가 이미 넘어간 경우가 있으므로
          // "발화 시작 시점" 기준으로 slideIndex를 확정한다.
          this._interimStore.set(gid, {
            interimTexts: [],
            startMs:    wallMs - this._sessionStartMs,
            slideIndex: this._getSlideIndex(),
          });
        }
        const store = this._interimStore.get(gid);

        if (result.isFinal) {
          this._lastFinalIdx = Math.max(this._lastFinalIdx, i);
          this.onSegment?.({
            resultIndex:  gid,
            isFinal:      true,
            text,
            interimTexts: store.interimTexts,
            slideIndex:   store.slideIndex,
            startMs:      store.startMs,
            endMs:        wallMs - this._sessionStartMs,
          });
          this._interimStore.delete(gid);
        } else {
          if (!store.interimTexts.includes(text)) store.interimTexts.push(text);
          this.onInterim?.(text, gid);
        }
      }
    };

    rec.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      this.onError?.(e.error);
    };

    rec.onend = () => {
      this._offset += this._lastFinalIdx + 1;
      this._interimStore.clear();

      if (this._isRecording && !this._isPaused) {
        this.restartCount++;
        this.onRestart?.();
        setTimeout(() => {
          if (this._isRecording && !this._isPaused) this._startSession();
        }, RESTART_DELAY);
      }
    };

    this._rec = rec;
    try { rec.start(); } catch { this.onError?.('start-failed'); }
  }
}
