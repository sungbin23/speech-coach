/**
 * constants.js — 앱 전역 상수
 * 모든 매직넘버, 임계값, 가중치는 여기에서 관리합니다.
 * UI와 분석 엔진 양쪽에서 임포트해 사용합니다.
 */

// ─── 말하기 속도 ─────────────────────────────────────────────────────────────
/** 분당 음절 수 적정 범위 하한 (임시 기본값 — 설정에서 조정 가능) */
export const SPEED_SPM_MIN = 250;
/** 분당 음절 수 적정 범위 상한 (임시 기본값 — 설정에서 조정 가능) */
export const SPEED_SPM_MAX = 350;
/** 적정 범위 중앙값 (만점 기준) */
export const SPEED_SPM_IDEAL = 300;

// ─── 군말 ─────────────────────────────────────────────────────────────────────
/** 순간 군말: 짧고 반사적인 소리 */
export const FILLER_INSTANT = ['어', '음', '으음', '아'];
/** 습관어: 의미 없이 반복되는 표현 */
export const FILLER_HABIT   = ['그니까', '그러니까', '그니깐', '근까', '그러니깐', '약간', '뭔가', '이제', '사실', '진짜'];

// ─── 멈춤 ─────────────────────────────────────────────────────────────────────
/** 멈춤으로 판정하는 최소 무음 시간 (ms, 임시 기본값) */
export const PAUSE_THRESHOLD_MS = 2000;
/** 시작 전 소음 기준선 측정 시간 (ms) */
export const NOISE_BASELINE_DURATION_MS = 2000;
/** 멈춤 임계값 = noiseBaseline × 이 배율 */
export const NOISE_THRESHOLD_MULTIPLIER = 1.5;
/** 소음 기준선이 없을 때 사용하는 절대 최솟값 (RMS) */
export const NOISE_FLOOR_RMS = 0.01;

// ─── 대본 비교 ───────────────────────────────────────────────────────────────
/** 일치로 판정하는 유사도 하한 */
export const MATCH_RATE_MATCH   = 0.8;
/** 바꿔 말함으로 판정하는 유사도 하한 */
export const MATCH_RATE_PARTIAL = 0.5;
/** Levenshtein 최대 처리 문자 수 (초과 시 샘플링) */
export const LEVENSHTEIN_MAX_CHARS = 500;

// ─── 점수 가중치 (합계 = 100) ────────────────────────────────────────────────
export const SCORE_WEIGHTS = {
  speed:       20,
  filler:      20,
  pause:       20,
  scriptMatch: 25,
  timing:      15,
};

// ─── 군말 점수 계산 ───────────────────────────────────────────────────────────
/** 분당 군말 횟수가 이 값 이상이면 0점 */
export const FILLER_ZERO_SCORE_PER_MIN = 5;

// ─── 카운트다운 / UI ──────────────────────────────────────────────────────────
export const COUNTDOWN_SECONDS = 3;
export const NOISE_MEASURE_SECONDS = 2;
/** 실시간 피드백 칩 표시 시간 (ms) */
export const FEEDBACK_CHIP_DURATION_MS = 3000;

// ─── 추정 군말 (소리 기반, 실험 기능) ────────────────────────────────────────
/**
 * 목소리 에너지는 있는데 인식 글자가 늘지 않은 구간의 최소 지속 시간 (ms).
 * 이보다 짧으면 단어 사이 자연스러운 숨 고름으로 간주.
 */
export const EST_FILLER_MIN_MS  = 400;
/**
 * 추정 군말로 판정하는 최대 지속 시간 (ms).
 * 이보다 길면 의도적인 멈춤(pause)으로 간주해 군말로 세지 않고 초기화.
 */
export const EST_FILLER_MAX_MS  = 1500;
/** 목소리 에너지 판단 시 소음 기준선에 곱하는 여유 배율 */
export const EST_FILLER_RMS_MULT = 1.8;

// ─── 슬라이드 타이밍 초과·부족 판정 임계값 ──────────────────────────────────────
/** 목표 대비 실제 비율이 이 값 이상이면 "초과" (차트 주의 색 + 카드 경고) */
export const TIMING_RATIO_OVER  = 1.3;
/** 목표 대비 실제 비율이 이 값 이하이면 "부족" (차트 주의 색 + 카드 경고) */
export const TIMING_RATIO_UNDER = 0.7;

// ─── localStorage ─────────────────────────────────────────────────────────────
export const STORAGE_VERSION = 2;
export const STORAGE_KEYS = {
  SCRIPTS:  'speechcoach_scripts',
  SESSIONS: 'speechcoach_sessions',
  SETTINGS: 'speechcoach_settings',
};
