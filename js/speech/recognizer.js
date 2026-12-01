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
  _lastFinalEndMs = 0;    // 마지막 final 세그먼트의 endMs (startMs 보정용)
  _interimStore   = new Map(); // gid → { interimTexts, startMs, slideIndex }
  _sessionStartMs = 0;    // start() 호출 시각
  _getSlideIndex  = () => 0;
  _onStopResolve  = null; // stop() Promise 리졸버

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

  /**
   * 녹음 중지 — Promise를 반환하며 onend(최대 2초 타임아웃) 시 resolve됩니다.
   * 아직 final이 되지 않은 interim은 synthetic final로 emit됩니다.
   * @returns {Promise<void>}
   */
  stop() {
    this._isRecording = false;
    this._isPaused    = false;
    if (!this._rec) return Promise.resolve();

    return new Promise(resolve => {
      const timer = setTimeout(() => {
        this._onStopResolve = null;
        resolve();
      }, 2000);
      this._onStopResolve = () => {
        clearTimeout(timer);
        resolve();
      };
      this._rec.stop();
    });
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
          // 직전 final의 endMs보다 앞서는 경우 보정 (팬텀 cleanup 후 재등장 등)
          let startMs = wallMs - this._sessionStartMs;
          if (startMs < this._lastFinalEndMs) startMs = this._lastFinalEndMs;
          this._interimStore.set(gid, {
            interimTexts: [],
            startMs,
            slideIndex: this._getSlideIndex(),
          });
        }
        const store = this._interimStore.get(gid);

        if (result.isFinal) {
          this._lastFinalIdx = Math.max(this._lastFinalIdx, i);
          const endMs = wallMs - this._sessionStartMs;
          this._lastFinalEndMs = endMs;
          this.onSegment?.({
            resultIndex:  gid,
            isFinal:      true,
            text,
            interimTexts: store.interimTexts,
            slideIndex:   store.slideIndex,
            startMs:      store.startMs,
            endMs,
          });
          this._interimStore.delete(gid);
        } else {
          if (!store.interimTexts.includes(text)) store.interimTexts.push(text);
          this.onInterim?.(text, gid);
        }
      }

      // 팬텀 interim 정리: Chrome이 results[i]를 잠깐 만들었다 삭제하는 경우
      // e.results.length 이상인 로컬 인덱스의 store 항목을 제거한다.
      for (const [gid] of this._interimStore) {
        if (gid - this._offset >= e.results.length) {
          this._interimStore.delete(gid);
        }
      }
    };

    rec.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      this.onError?.(e.error);
    };

    rec.onend = () => {
      this._offset += this._lastFinalIdx + 1;

      const stopResolve = this._onStopResolve;
      this._onStopResolve = null;

      if (stopResolve) {
        // 의도적 종료: 남은 interim을 synthetic final로 emit
        for (const [, store] of this._interimStore) {
          const text = store.interimTexts.at?.(-1) ?? store.interimTexts[store.interimTexts.length - 1] ?? '';
          if (text) {
            this.onSegment?.({
              resultIndex:  -1, // synthetic
              isFinal:      true,
              text,
              interimTexts: store.interimTexts,
              slideIndex:   store.slideIndex,
              startMs:      store.startMs,
              endMs:        store.startMs + 1000,
            });
          }
        }
        this._interimStore.clear();
        stopResolve();
      } else {
        this._interimStore.clear();
        if (this._isRecording && !this._isPaused) {
          this.restartCount++;
          this.onRestart?.();
          setTimeout(() => {
            if (this._isRecording && !this._isPaused) this._startSession();
          }, RESTART_DELAY);
        }
      }
    };

    this._rec = rec;
    try { rec.start(); } catch { this.onError?.('start-failed'); }
  }
}
