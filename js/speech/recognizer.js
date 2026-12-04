/**
 * recognizer.js — webkitSpeechRecognition 래퍼
 * continuous + interimResults 모드, onend 시 자동 재시작.
 * resultIndex가 세션마다 초기화되는 문제를 오프셋으로 해결해 전역 고유 segmentId 보장.
 */

const LANG          = 'ko-KR';
const RESTART_DELAY = 200; // ms

/**
 * final 텍스트를 슬라이드 전환 시점에 맞춰 어절 단위로 분할.
 * 1) 전환 시점 interim 스냅샷의 정규화 글자 수 비율로 어절 경계를 찾는다.
 *    (interim이 STT 보정으로 수정되어도 글자 수 비율은 크게 달라지지 않음)
 * 2) 위치를 찾지 못하면 (splitMs - startMs) / (endMs - startMs) 시간 비율로 대체.
 * @param {string} finalText
 * @param {string} snapText 전환 시점 interim 스냅샷
 * @param {{startMs:number, splitMs:number, endMs:number}} times
 * @returns {number|null} words[] 분할 위치 (1 이상, wordCount 미만); 불가면 null
 */
export function splitFinalAt(finalText, snapText, { startMs, splitMs, endMs }) {
  const words = finalText.split(/\s+/).filter(Boolean);
  if (words.length <= 1) return null;

  const norm  = s => s.replace(/[^가-힣a-zA-Z0-9]/g, '');
  const wNorm = words.map(w => norm(w).length);
  const total = wNorm.reduce((a, b) => a + b, 0);
  if (total === 0) return null;

  if (snapText) {
    const snapLen = norm(snapText).length;
    const target  = Math.min(0.95, snapLen / total);
    if (target >= 0.05) {
      let cum = 0;
      for (let i = 0; i < words.length; i++) {
        cum += wNorm[i];
        if (cum / total >= target * 0.9) {
          const idx = i + 1;
          if (idx > 0 && idx < words.length) return idx;
          break;
        }
      }
    }
  }

  // 텍스트 비율 실패 시 시간 비율 대체
  const dur = endMs - startMs;
  if (dur > 0) {
    const ratio = Math.min(0.95, Math.max(0.05, (splitMs - startMs) / dur));
    const idx   = Math.round(words.length * ratio);
    if (idx > 0 && idx < words.length) return idx;
  }

  return null;
}

export class SpeechRecognizer {
  _rec            = null;
  _isRecording    = false;
  _isPaused       = false;
  _offset         = 0;    // 세션 간 누적된 final count
  _lastFinalIdx   = -1;   // 현 세션의 최고 final localIndex
  _lastFinalEndMs = 0;    // 마지막 final 세그먼트의 endMs (startMs 보정용)
  // gid → { interimTexts, interimTimeline, pendingSplits, startMs, slideIndex }
  _interimStore   = new Map();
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

  /**
   * 슬라이드 전환 시점의 interim 스냅샷을 기록.
   * 이후 final 도착 시 splitFinalAt으로 텍스트를 분할해 슬라이드별로 올바르게 배정함.
   *
   * 접근 방식 비교:
   *  A) recognition.stop() 후 재시작: 전환 시 ~200-400ms 발화 유실 가능
   *  B) 텍스트 분할 (이 방식): 단어 유실 없음; interim 스냅샷 길이 비율로 경계를 찾음
   *  → B 선택: 단어 유실이 없고 STT 보정 오차도 정규화로 흡수 가능
   *
   * @param {number} newSlideIndex 전환 대상 슬라이드 인덱스
   */
  markSlideBoundary(newSlideIndex) {
    if (!this._isRecording || this._isPaused) return;
    const splitMs = Date.now() - this._sessionStartMs;
    for (const [, store] of this._interimStore) {
      const lastInterim = store.interimTexts[store.interimTexts.length - 1] ?? '';
      const fromSlide   = store.pendingSplits.length > 0
        ? store.pendingSplits[store.pendingSplits.length - 1].toSlide
        : store.slideIndex;
      store.pendingSplits.push({ fromSlide, toSlide: newSlideIndex, snapText: lastInterim, splitMs });
    }
  }

  /**
   * pendingSplits에 따라 final 텍스트를 슬라이드별로 분할 발행.
   * pendingSplits이 없으면 단일 세그먼트로 발행.
   */
  _emitSegments(gid, store, text, endMs) {
    if (!store.pendingSplits || store.pendingSplits.length === 0) {
      this.onSegment?.({
        resultIndex:     gid,
        isFinal:         true,
        text,
        interimTexts:    store.interimTexts,
        interimTimeline: store.interimTimeline,
        slideIndex:      store.slideIndex,
        startMs:         store.startMs,
        endMs,
      });
      return;
    }

    const words    = text.split(/\s+/).filter(Boolean);
    let startWord  = 0;
    let segStartMs = store.startMs;

    for (const split of store.pendingSplits) {
      const remaining = words.slice(startWord).join(' ');
      const idx = splitFinalAt(remaining, split.snapText, {
        startMs: segStartMs,
        splitMs: split.splitMs,
        endMs,
      });
      if (idx !== null && idx > 0) {
        const before = words.slice(startWord, startWord + idx).join(' ');
        if (before) {
          this.onSegment?.({
            resultIndex:     gid,
            isFinal:         true,
            text:            before,
            interimTexts:    store.interimTexts,
            interimTimeline: store.interimTimeline,
            slideIndex:      split.fromSlide,
            startMs:         segStartMs,
            endMs:           split.splitMs,
          });
        }
        startWord  += idx;
        segStartMs  = split.splitMs;
      }
    }

    const lastText  = words.slice(startWord).join(' ');
    const lastSlide = store.pendingSplits[store.pendingSplits.length - 1].toSlide;
    if (lastText) {
      this.onSegment?.({
        resultIndex:     gid,
        isFinal:         true,
        text:            lastText,
        interimTexts:    store.interimTexts,
        interimTimeline: store.interimTimeline,
        slideIndex:      lastSlide,
        startMs:         segStartMs,
        endMs,
      });
    }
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
          let startMs = wallMs - this._sessionStartMs;
          if (startMs < this._lastFinalEndMs) startMs = this._lastFinalEndMs;
          this._interimStore.set(gid, {
            interimTexts:    [],
            interimTimeline: [],
            pendingSplits:   [],
            startMs,
            slideIndex: this._getSlideIndex(),
          });
        }
        const store = this._interimStore.get(gid);

        if (result.isFinal) {
          this._lastFinalIdx = Math.max(this._lastFinalIdx, i);
          const endMs = wallMs - this._sessionStartMs;
          this._lastFinalEndMs = endMs;
          this._emitSegments(gid, store, text, endMs);
          this._interimStore.delete(gid);
        } else {
          if (!store.interimTexts.includes(text)) {
            store.interimTexts.push(text);
            store.interimTimeline.push({ t: wallMs - this._sessionStartMs, text });
          }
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
        for (const [gid, store] of this._interimStore) {
          const text = store.interimTexts.at?.(-1) ?? store.interimTexts[store.interimTexts.length - 1] ?? '';
          if (text) {
            const endMs = Date.now() - this._sessionStartMs;
            this._emitSegments(gid, store, text, endMs);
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
