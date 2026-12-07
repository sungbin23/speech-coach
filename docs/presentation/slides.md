---
marp: true
theme: default
size: 16:9
paginate: true
style: |
  @import url('https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/static/pretendard.css');

  section {
    font-family: 'Pretendard', -apple-system, 'Noto Sans KR', sans-serif;
    background: #ffffff;
    color: #1a1a2e;
    padding: 48px 60px;
    font-size: 20px;
    line-height: 1.6;
  }
  section::after {
    font-size: 14px;
    color: #888;
  }

  h1 {
    color: #3B5BFF;
    font-size: 44px;
    font-weight: 700;
    margin-bottom: 12px;
    line-height: 1.2;
  }
  h2 {
    color: #3B5BFF;
    font-size: 34px;
    font-weight: 700;
    margin-bottom: 20px;
    border-bottom: 3px solid #3B5BFF;
    padding-bottom: 10px;
  }
  h3 {
    color: #3B5BFF;
    font-size: 22px;
    font-weight: 600;
    margin: 16px 0 8px;
  }

  strong { color: #3B5BFF; }
  em { color: #555; font-style: normal; font-size: 0.9em; }

  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 18px;
    margin-top: 16px;
  }
  th {
    background: #3B5BFF;
    color: #fff;
    padding: 10px 14px;
    text-align: left;
  }
  td {
    padding: 9px 14px;
    border-bottom: 1px solid #e0e4f0;
  }
  tr:nth-child(even) td { background: #f4f6ff; }

  ul, ol {
    padding-left: 28px;
    margin: 10px 0;
  }
  li { margin-bottom: 8px; }

  code {
    background: #f0f2ff;
    color: #3B5BFF;
    padding: 2px 6px;
    border-radius: 4px;
    font-size: 0.9em;
  }

  .cover-sub {
    font-size: 20px;
    color: #555;
    margin-top: 6px;
    line-height: 1.8;
  }
  .cover-links {
    margin-top: 32px;
    font-size: 18px;
    color: #3B5BFF;
  }

  .img-row {
    display: flex;
    gap: 16px;
    justify-content: center;
    align-items: flex-start;
    margin-top: 16px;
  }
  .img-row img {
    max-height: 320px;
    object-fit: contain;
    border-radius: 8px;
    box-shadow: 0 2px 12px rgba(0,0,0,0.12);
  }

  .chip {
    display: inline-block;
    background: #f0f2ff;
    color: #3B5BFF;
    border: 1px solid #c5ccff;
    border-radius: 20px;
    padding: 4px 14px;
    font-size: 16px;
    margin: 4px 4px 4px 0;
    font-weight: 600;
  }
  .note {
    font-size: 15px;
    color: #888;
    margin-top: 16px;
  }
---

<!-- _class: cover -->
<!-- _paginate: false -->

# 말:하기
## 발표 연습 코치

<div class="cover-sub">
인공지능활용실습 개인 텀프로젝트<br>
컴퓨터공학과 3학년 &nbsp;·&nbsp; <strong>223621 이성빈</strong>
</div>

<div class="cover-links">
🌐 <a href="https://sungbin23.github.io/speech-coach/">배포</a> &nbsp;·&nbsp;
📂 <a href="https://github.com/sungbin23/speech-coach">GitHub</a> &nbsp;·&nbsp;
📋 <a href="../../기록.md">기록.md</a>
</div>

<!-- 발표자 노트: 말:하기는 Chrome 내장 Web Speech API로 발표를 녹음하고, 속도·군말·대본 충실도를 분석해 0-100점 종합 점수를 주는 웹앱입니다. 외부 API 없이 URL 하나로 바로 사용 가능하며, GitHub Pages에 배포되어 있습니다. -->

---

## 문제 — 혼자 발표 연습하면 모르는 것들

| 한계 | 기존 방법 | 말:하기 |
|------|----------|---------|
| **말하기 속도** | 녹음 후 초시계로 재측정 | 대본 기준 SPM 자동 계산 |
| **군말 (어·음·그니까)** | 녹음 반복 청취 | Chrome interim 실시간 감지 |
| **멈춤** | 느낌으로만 파악 | RMS 기반 2초↑ 자동 감지 |
| **빠뜨린 문장** | 대본과 직접 비교 | Levenshtein + bigram Dice 비교 |
| **슬라이드 시간 배분** | 개별 타이머 필요 | 슬라이드별 체류 시간 자동 기록 |

<p class="note">※ Chrome Web Speech API는 "어·음"을 자동 삭제하는 경우가 있어 interim 결과를 적극 활용함</p>

<!-- 발표자 노트: 발표 연습은 혼자 하면 세 가지 한계가 있습니다. 속도를 객관적으로 알 수 없고, 군말을 놓치고, 대본에서 얼마나 벗어났는지 모릅니다. 말:하기는 이 세 가지를 자동으로 측정해 줍니다. -->

---

## 대상 사용자와 해결 방법

**페르소나**: 발표 과제가 많은 대학생 (학기 중 발표 2–3회/월)

**사용 흐름 한 줄 요약:**
> 대본 입력 → Chrome으로 발표 녹음 → 즉시 점수·개선점 확인 → 다음 연습과 비교

<br>

<span class="chip">Chrome 전용</span>
<span class="chip">설치 불필요</span>
<span class="chip">외부 서버·API 키 없음</span>
<span class="chip">데모 모드</span> *Chrome 없어도 체험 가능*

<!-- 발표자 노트: 타겟 사용자는 발표 과제가 많은 대학생입니다. Chrome 브라우저 하나로 URL 접속 후 바로 사용 가능하고, 마이크가 없어도 데모 모드로 전체 기능을 체험할 수 있습니다. -->

---

## 서비스 흐름 — 대본 → 리허설 → 리포트 → 기록

<div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:12px">
  <div style="text-align:center">
    <img src="../report-images/02_scripts_list.png" alt="대본 목록"
         style="width:100%;max-height:260px;object-fit:contain;border-radius:8px;box-shadow:0 2px 12px rgba(0,0,0,0.12)">
    <div style="font-size:14px;color:#888;margin-top:4px">① 대본 목록</div>
  </div>
  <div style="text-align:center">
    <img src="../report-images/05_rehearsal_running.png" alt="리허설"
         style="width:100%;max-height:260px;object-fit:contain;border-radius:8px;box-shadow:0 2px 12px rgba(0,0,0,0.12)">
    <div style="font-size:14px;color:#888;margin-top:4px">② 리허설</div>
  </div>
  <div style="text-align:center">
    <img src="../report-images/06_report_hero.png" alt="리포트"
         style="width:100%;max-height:260px;object-fit:contain;border-radius:8px;box-shadow:0 2px 12px rgba(0,0,0,0.12)">
    <div style="font-size:14px;color:#888;margin-top:4px">③ 리포트</div>
  </div>
  <div style="text-align:center">
    <img src="../report-images/13_history.png" alt="기록"
         style="width:100%;max-height:260px;object-fit:contain;border-radius:8px;box-shadow:0 2px 12px rgba(0,0,0,0.12)">
    <div style="font-size:14px;color:#888;margin-top:4px">④ 기록</div>
  </div>
</div>

<!-- 발표자 노트: 사용 흐름은 네 단계입니다. 대본을 입력하고, 리허설을 녹음하고, 결과 리포트를 보고, 여러 번의 연습 추이를 기록에서 비교합니다. -->

---

## 리허설 화면 — 실시간 자막·음량·피드백

<div style="display:flex;gap:24px;align-items:flex-start;margin-top:12px">
  <div style="flex:1">
    <img src="../report-images/05_rehearsal_running.png" alt="리허설 running" style="width:100%;max-height:390px;object-fit:contain;border-radius:8px;box-shadow:0 2px 12px rgba(0,0,0,0.12)">
  </div>
  <div style="flex:1;font-size:19px">

**녹음 중 표시되는 정보**
- 현재 슬라이드 대본
- 실시간 자막 (interim → final)
- 음량 미터 (7개 바)
- 슬라이드 목표 시간 진행 바
- 실시간 피드백 칩 (속도·군말)

**단축키**
`Space` 다음 슬라이드 · `←` 이전 · `P` 일시정지 · `Esc` 종료

<p class="note">※ 이 캡처는 addInitScript로 주입한 가짜 음성 입력 사용</p>
  </div>
</div>

<!-- 발표자 노트: 리허설 화면에서는 현재 슬라이드 대본을 보면서 말할 수 있습니다. 실시간으로 자막이 표시되고, 음량 미터와 슬라이드 타이머가 함께 보입니다. 속도가 너무 빠르거나 군말이 많으면 피드백 칩이 나타납니다. -->

---

## 결과 리포트 — 종합 점수와 개선 조언

<div style="display:flex;gap:20px;align-items:flex-start;margin-top:12px">
  <div style="flex:1">
    <img src="../report-images/06_report_hero.png" alt="리포트 hero" style="width:100%;max-height:360px;object-fit:contain;border-radius:8px;box-shadow:0 2px 12px rgba(0,0,0,0.12)">
  </div>
  <div style="flex:1">
    <img src="../report-images/08_report_issues.png" alt="가장 먼저 고칠 점" style="width:100%;max-height:360px;object-fit:contain;border-radius:8px;box-shadow:0 2px 12px rgba(0,0,0,0.12)">
  </div>
</div>

<p class="note" style="margin-top:12px">종합 점수 (0–100) · 항목별 점수 5개 · 가장 먼저 고칠 점 · 자막 타임라인 · 대본 비교 · 슬라이드 타이밍 차트</p>

<!-- 발표자 노트: 연습이 끝나면 0-100점 종합 점수와 함께 "가장 먼저 고칠 점"이 나옵니다. 말하기 속도, 군말, 멈춤, 대본 충실도, 시간 준수 다섯 항목을 각각 점수로 보여줍니다. -->

---

## 대본 비교와 슬라이드 타이밍 분석

<div style="display:flex;gap:20px;align-items:flex-start;margin-top:8px">
  <div style="flex:1.2">
    <img src="../report-images/11_report_compare.png" alt="대본 비교" style="width:100%;max-height:380px;object-fit:contain;border-radius:8px;box-shadow:0 2px 12px rgba(0,0,0,0.12)">
    <div style="font-size:14px;color:#888;margin-top:4px;text-align:center">대본 비교 — 일치(초록)/바꿔말함(노랑)/누락(빨강)</div>
  </div>
  <div style="flex:1">
    <img src="../report-images/12_report_timing.png" alt="슬라이드 타이밍" style="width:100%;max-height:380px;object-fit:contain;border-radius:8px;box-shadow:0 2px 12px rgba(0,0,0,0.12)">
    <div style="font-size:14px;color:#888;margin-top:4px;text-align:center">슬라이드별 시간 배분 차트</div>
  </div>
</div>

<!-- 발표자 노트: 대본 비교 탭에서는 발화한 문장이 대본과 얼마나 일치하는지 색으로 표시됩니다. 슬라이드 타이밍 차트는 각 슬라이드에 목표 시간 대비 실제로 얼마나 머물렀는지 보여줍니다. -->

---

## 시스템 구조 — 순수 JS SPA, 외부 서버 없음

<div style="margin-top:12px">
  <img src="./system-diagram.png" alt="시스템 구조도"
       style="width:100%;max-height:420px;object-fit:contain;border-radius:8px">
</div>

<p class="note">바닐라 JS ES Modules · Chrome Web Speech API · Chart.js 4.4.0 · GitHub Pages 배포</p>

<!-- 발표자 노트: 외부 서버 없이 브라우저에서만 동작합니다. 마이크 입력을 Web Speech API와 Web Audio API 두 경로로 처리하고, 분석 엔진에서 5가지 항목을 계산합니다. 모든 데이터는 localStorage에만 저장됩니다. -->

---

## AI 협업 방식 — Claude 웹 ↔ Claude Code ↔ 나

<div style="display:flex;gap:30px;margin-top:16px">
  <div style="flex:1">

**역할 분담**

| 담당 | 역할 |
|------|------|
| **나 (사람)** | 주제 결정, 실측 테스트, 버그 발견, 판단 |
| **Claude 웹** | 주제 조언, 외부 코드 리뷰, 교차 검증 |
| **Claude Code** | 설계, 구현, 테스트 작성, 기록 |

  </div>
  <div style="flex:1">

**반복 흐름**

1. 사람이 프롬프트 작성
2. Claude Code 구현
3. Claude 웹 외부 검토
4. 문제 → 수정 프롬프트
5. 사용자 직접 실측
6. 버그 → 다시 1번

  </div>
</div>

<!-- 발표자 노트: 단순히 "코드 짜줘"가 아니라 단계를 나누고, 계획을 먼저 받고, 외부 검토를 거치는 구조로 협업했습니다. Claude 웹과 Claude Code를 교차 활용해 AI 출력의 오류를 사람이 발견하는 흐름입니다. -->

---

## 내가 직접 판단한 사례 3가지

<br>

**사례 1 — 테스트 기대값 낮추기 거부 (3단계)**
- AI: 실패 테스트를 통과시키기 위해 기대값을 0.47로 낮추려 함
- 나: "알고리즘을 개선하라" 지시 → bigram Dice 도입, 유사도 **0.47 → 0.571**

**사례 2 — 합성 데이터를 실측으로 기록한 오류 정정 (5단계)**
- AI: 임의 생성 데이터를 "3차 실측 테스트"로 기록
- 나: volumeFrames 간격 1초(실제 100ms) 등으로 발견 → 정정 지시

**사례 3 — 실측 해석 오류 발견 (11단계)**
- AI: "슬라이드 2 건너뜀"·"군말 1회는 버그 아님"으로 오진
- 나: JSON 직접 열어 slideTimings 5개 모두 존재 확인 → 슬라이드 경계 넘김 오배정 발견

<!-- 발표자 노트: 세 사례 모두 AI 출력을 그대로 쓰지 않고 사람이 판단을 내린 경우입니다. AI는 그럴 듯하게 추론하지만 데이터를 직접 확인하면 오류가 보입니다. -->

---

## 테스트와 실측 결과

<div style="display:flex;gap:30px;margin-top:12px">
<div style="flex:1">

**자동 테스트 123개**

```
node scripts/run-tests.mjs
→ 123/123 통과
```

테스트 추이: 52→53→58→70→76→82→90→94→**123**

범주: 군말 오탐·정탐, 속도 보정, 멈춤 감지,
대본 비교, 슬라이드 경계 분할, 실측 픽스처

</div>
<div style="flex:1">

**실측 테스트 비교**

| 항목 | 2차 (수정 전) | 3차 (수정 후) |
|------|-------------|-------------|
| 충실도 | 12% | **49%** (+37%p) |
| SPM | 205 "느림" | **348 "적정"** |
| 총점 | — | **76점** |
| 군말 | — | 1회 |

</div>
</div>

<!-- 발표자 노트: 자동 테스트 123개는 모두 통과합니다. 실측 2차와 3차를 비교하면 슬라이드 오배정 수정 후 충실도가 12%에서 49%로 크게 개선됐습니다. 속도 판정도 "느림(역전)"에서 "적정"으로 정상화됐습니다. -->

---

## 한계와 배운 점

<div style="display:flex;gap:30px;margin-top:12px">
<div style="flex:1">

**한계**
- Chrome 전용 (Web Speech API)
- "어·음" 자동 삭제 → 군말 감지 불완전
- localStorage 용량 한계
- 슬라이드 경계 `splitFinalAt` 비율 추정 부정확

</div>
<div style="flex:1">

**배운 점**
1. AI를 "사용"하는 것과 "협업"하는 것의 차이
2. AI는 거짓말보다 그럴 듯한 추론을 한다
3. 테스트를 낮추는 게 아니라 알고리즘을 개선해야 한다
4. 실측은 대체 불가하다 — 합성 데이터로 못 찾는 버그가 있다

</div>
</div>

<br>

🌐 **[배포](https://sungbin23.github.io/speech-coach/)** &nbsp;·&nbsp;
📂 **[GitHub](https://github.com/sungbin23/speech-coach)** &nbsp;·&nbsp;
📋 **[기록.md](../../기록.md)** (1,500+줄) &nbsp;·&nbsp;
📄 **[프롬프트 원문](../prompts.md)** (936줄)

<!-- 발표자 노트: Chrome 전용이라는 한계가 가장 큰 제약입니다. AI 협업에서 가장 크게 배운 것은 AI 출력을 검토하는 역할의 중요성입니다. 직접 JSON을 열어보고, 실측하고, 테스트를 낮추지 않는 판단이 결과물의 품질을 결정했습니다. -->
