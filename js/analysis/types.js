/**
 * types.js — rawSession 타입 정의 (JSDoc)
 * 분석 엔진의 입력 형식을 명세합니다.
 */

/**
 * 음성 인식 세그먼트 (resultIndex 단위)
 * @typedef {Object} Segment
 * @property {number}   resultIndex   - Web Speech API resultIndex (같은 발화 묶음)
 * @property {string}   text          - 최종(또는 최신 interim) 인식 텍스트
 * @property {boolean}  isFinal       - 최종 결과 여부 (false = interim)
 * @property {number}   startMs       - 세그먼트 시작 시각 (ms, 세션 기준)
 * @property {number}   endMs         - 세그먼트 종료 시각 (ms, 세션 기준)
 * @property {number}   slideIndex    - 발화 시점의 현재 슬라이드 인덱스
 * @property {string[]} interimTexts  - 이 resultIndex에 도착한 interim 텍스트 목록 (시간순)
 * @property {Array<{t:number,text:string}>} [interimTimeline] - interim 도착 타임라인 [{t:ms, text}] (신규 녹음 전용)
 */

/**
 * 음량 프레임 (100ms 간격 샘플링)
 * @typedef {Object} VolumeFrame
 * @property {number} t   - 측정 시각 (ms, 세션 기준)
 * @property {number} rms - RMS 음량 (0.0 ~ 1.0)
 */

/**
 * 슬라이드 타이밍 기록
 * @typedef {Object} SlideTiming
 * @property {number}  index      - 슬라이드 인덱스
 * @property {number}  [durationMs] - 활성 발표 시간 합산 (ms) — 신규 형식
 * @property {number}  [startMs]  - 슬라이드 시작 시각 (ms) — 구형 형식
 * @property {number}  [endMs]    - 슬라이드 종료 시각 (ms) — 구형 형식
 */

/**
 * 세션 원시 데이터 — 분석 엔진의 최상위 입력
 * @typedef {Object} RawSession
 * @property {number}        durationMs      - 총 세션 시간 (ms)
 * @property {Segment[]}     segments        - 음성 인식 세그먼트 목록 (interim 포함)
 * @property {VolumeFrame[]} volumeFrames    - 음량 프레임 목록 (100ms 간격)
 * @property {number}        noiseBaseline   - 세션 시작 전 측정된 배경 소음 평균 RMS
 * @property {SlideTiming[]} slideTimings    - 슬라이드별 실제 발표 타이밍
 */

/**
 * 대본 스냅샷 — 분석 시점의 대본 사본
 * @typedef {Object} ScriptSnapshot
 * @property {string} title              - 대본 제목
 * @property {string} content            - 전체 대본 텍스트 (--- 구분자 포함)
 * @property {{ index: number, targetSeconds: number }[]} slides - 슬라이드별 목표 시간
 * @property {number} totalTargetSeconds - 전체 목표 시간 (초)
 */

/**
 * analyzeSession 반환값
 * @typedef {Object} AnalysisResult
 * @property {{ total:number, speed:number, filler:number, pause:number, scriptMatch:number, timing:number }} scores
 * @property {number}   spm                - 전체 분당 음절 수
 * @property {Array}    slideSpeedData     - 슬라이드별 SPM
 * @property {Object}   fillers            - 군말 분석 결과
 * @property {Array}    pauses             - 감지된 멈춤 목록
 * @property {Array}    slideMatchResults  - 슬라이드별 대본 비교 결과
 * @property {number}   overallMatchRate   - 전체 대본 충실도
 * @property {Array}    slideTimingData    - 슬라이드별 타이밍 데이터
 * @property {Array}    coaching           - 개선 조언 목록 (최대 3개)
 * @property {number}   speakMinutes       - 순수 발화 시간 (분)
 */
