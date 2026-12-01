/**
 * recognizer.js — Web Speech API 래퍼
 * webkitSpeechRecognition을 사용해 한국어 음성 인식을 처리합니다.
 * 인식이 중단되면 자동으로 재시작해 사용자에게 끊김이 보이지 않게 합니다.
 * 5단계에서 완성됩니다.
 */

// TODO(5단계): 구현
// - continuous, interimResults 모드
// - onend에서 isRecording 플래그 확인 후 자동 재시작
// - resultIndex별 interim/final 버퍼 관리 (군말 중복 계산 방지)

export class SpeechRecognizer {
  constructor() {
    this._recognition = null;
    this._isRecording = false;
    this.onInterim    = null; // (text: string, resultIndex: number) => void
    this.onFinal      = null; // (text: string, resultIndex: number) => void
    this.onError      = null; // (error: string) => void
  }

  get isSupported() {
    return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  start() { /* TODO */ }
  stop()  { /* TODO */ }
  pause() { /* TODO */ }
  resume(){ /* TODO */ }
}
