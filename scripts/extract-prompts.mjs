/**
 * Claude Code 세션 JSONL에서 사용자 프롬프트를 추출합니다.
 * 출력: docs/prompts.md
 * 사용: node scripts/extract-prompts.mjs
 */

import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';

const PROJECT_ID = 'C--Users-BIN-Desktop-speech-coach';
const SESSION_DIR = join(homedir(), '.claude', 'projects', PROJECT_ID);

// 개인정보 마스킹: 경로 사용자명, 이메일
function redact(text) {
  return text
    .replace(/C:\\Users\\BIN\\/gi, 'C:\\Users\\[USER]\\')
    .replace(/C:\\\\Users\\\\BIN\\\\/gi, 'C:\\\\Users\\\\[USER]\\\\')
    .replace(/\/home\/[a-zA-Z0-9_-]+\//g, '/home/[USER]/')
    .replace(/[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g, '[EMAIL]')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/g, 'Bearer [TOKEN]')
    .replace(/sk-[A-Za-z0-9]{20,}/g, '[API_KEY]');
}

// 슬래시 커맨드 패턴
const SLASH_CMD_RE = /<command-name>|<command-message>|<local-command-caveat>/;

// 세션 이어받기 메시지 (Claude Code가 자동 삽입하는 컨텍스트 요약)
const SESSION_CONT_RE = /^This session is being continued from a previous conversation/i;

// 무시할 짧은 응답
const SHORT_OK_RE = /^(ㅇ+|ㅇㅋ|네|응|ㅎ+|ㅋ+|ok|yes|no|y|n|고마워|감사|좋아)$/i;

function extractText(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .filter(b => b.type === 'text')
      .map(b => b.text || '')
      .join('\n');
  }
  return '';
}

function collectMessages() {
  const files = readdirSync(SESSION_DIR)
    .filter(f => f.endsWith('.jsonl'))
    .map(f => join(SESSION_DIR, f));

  const msgs = [];

  for (const file of files) {
    const lines = readFileSync(file, 'utf8').split('\n').filter(Boolean);
    for (const line of lines) {
      let obj;
      try { obj = JSON.parse(line); } catch { continue; }

      if (obj.type !== 'user') continue;
      if (obj.isMeta) continue;
      if (!obj.message || obj.message.role !== 'user') continue;

      const raw = extractText(obj.message.content);
      if (!raw.trim()) continue;

      // 시스템 주입 메시지 (HTML 태그로 시작하는 것)
      if (SLASH_CMD_RE.test(raw)) continue;
      if (raw.trim().startsWith('<')) continue;
      // 세션 이어받기 자동 삽입 메시지
      if (SESSION_CONT_RE.test(raw.trim())) continue;

      const text = redact(raw.trim());

      // 너무 짧은 응답 제외
      if (SHORT_OK_RE.test(text)) continue;
      if (text.length < 15) continue;

      msgs.push({
        timestamp: obj.timestamp,
        sessionId: obj.sessionId,
        text,
      });
    }
  }

  // 중복 제거: 동일 텍스트(앞 80자)가 같으면 첫 번째만 유지
  const seen = new Set();
  const unique = msgs.filter(m => {
    const key = m.text.slice(0, 80).replace(/\s+/g, ' ');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  // 시간순 정렬
  unique.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  return unique;
}

// 단계 매핑 (UTC 타임스탬프 기준; KST = UTC+9)
// 커밋 시각(KST)에서 역산한 UTC 경계값 사용
function assignStage(ts) {
  const d = ts.slice(0, 10);
  const hm = parseInt(ts.slice(11, 13), 10) * 60 + parseInt(ts.slice(14, 16), 10);

  if (d === '2026-12-01') {
    if (hm < 5 * 60)                   return '0단계';        // <13:00 KST
    if (hm < 6 * 60 + 20)              return '1단계';        // 13:00-15:20 KST
    if (hm < 6 * 60 + 28)              return '2단계';        // 15:20-15:28 KST
    if (hm < 10 * 60 + 50)             return '3단계';        // 15:28-19:50 KST
    if (hm < 15 * 60 + 50)             return '4단계';        // 19:50-00:50 KST+1
    return '5단계';                                            // 00:50 KST+1 ~
  }
  if (d === '2026-12-02') {
    if (hm < 2 * 60 + 20)              return '6단계';        // 11:20 KST
    if (hm < 2 * 60 + 45)              return '7단계';        // 11:45 KST
    if (hm < 9 * 60 + 50)              return '8단계';        // 18:50 KST
    if (hm < 11 * 60)                  return '9단계';        // 20:00 KST
    return '문서작업';
  }
  return '문서작업';
}

function formatDate(ts) {
  // JSONL timestamps are UTC; convert to KST (+9h)
  const kstMs = new Date(ts).getTime() + 9 * 60 * 60 * 1000;
  const kst   = new Date(kstMs).toISOString();
  return kst.slice(0, 10) + ' ' + kst.slice(11, 19) + ' KST';
}

function buildMarkdown(msgs) {
  const groups = {};
  for (const m of msgs) {
    const stage = assignStage(m.timestamp);
    if (!groups[stage]) groups[stage] = [];
    groups[stage].push(m);
  }

  const stageOrder = [
    '0단계', '1단계', '2단계', '3단계', '4단계',
    '5단계', '5단계-외부리뷰', '6단계', '7단계', '8단계', '9단계', '문서작업'
  ];

  const stageLabel = {
    '0단계': '0단계: 계획',
    '1단계': '1단계: 프로젝트 셋업',
    '2단계': '2단계: 대본 관리',
    '3단계': '3단계: 분석 엔진',
    '4단계': '4단계: 데모 모드 + 결과 리포트',
    '5단계': '5단계: 실시간 음성 인식 리허설 + 실측 반영',
    '5단계-외부리뷰': '5단계: 외부 코드 리뷰 반영',
    '6단계': '6단계: 연습 기록 추이 및 설정 마무리',
    '7단계': '7단계: 접근성·반응형·배포',
    '8단계': '8단계: UI/UX 전면 점검',
    '9단계': '9단계: 데모 데이터 정합성·차트 기준 통일',
    '문서작업': '문서 작업',
  };

  const commitMap = {
    '0단계': '— (Claude 웹에서 설계)',
    '1단계': '`243694d` feat: 프로젝트 셋업 및 디자인 시스템\n`aec6c40` fix: reportView 문법 오류 수정 및 시작 실패 처리 추가',
    '2단계': '`d256f72` feat: 대본 관리 (목록·편집기·슬라이드 파싱)\n`8fd8f8c` fix: 이탈 방지 가드',
    '3단계': '`9f1aec8` feat: 분석 엔진 및 테스트\n`3534f9e` fix: 대본 비교 판정 보정',
    '4단계': '`56c3a22` feat: 데모 모드 및 결과 리포트\n`5311651` fix: 리포트 지표 정확도 및 표시 개선',
    '5단계': '`7e3e86e` feat: 실시간 음성 인식 리허설\n`22595ad` fix: 실측 테스트 반영',
    '5단계-외부리뷰': '`d28ad6b` fix: 외부 리뷰 반영\n`829240e` docs: 합성 데이터 정정',
    '6단계': '`ab9f8b3` feat: 연습 기록 추이 및 설정 마무리',
    '7단계': '`c4822ed` chore: 접근성·반응형 점검, 배포 및 README 정리',
    '8단계': '`1a4221b` fix: UI/UX 전면 점검 및 스크린샷 자동화',
    '9단계': '`a526500` fix: 데모 데이터 정합성 및 차트 기준 통일',
    '문서작업': '`2e2af65`, `8463867` docs: 문서 정리',
  };

  let md = `# 프롬프트 원문

> Claude Code 세션 JSONL에서 추출한 실제 사용자 프롬프트 원문입니다.
> 개인정보(이메일, 경로 사용자명, 토큰)는 \`[EMAIL]\`, \`[USER]\`, \`[TOKEN]\`으로 치환했습니다.
>
> **제외 기준**: \`/login\`, \`/clear\` 등 슬래시 커맨드, "ㅇㅇ"·"네" 등 15자 미만의 단순 응답, 시스템 주입 메시지.

---

`;

  let n = 1;
  for (const stage of stageOrder) {
    const items = groups[stage];
    if (!items || items.length === 0) continue;

    md += `## [${stageLabel[stage]}]\n\n`;
    md += `> 결과 커밋: ${commitMap[stage] || '—'}\n\n`;

    for (const item of items) {
      md += `### 프롬프트 ${n} (${formatDate(item.timestamp)})\n\n`;
      md += '```\n' + item.text + '\n```\n\n';
      n++;
    }
  }

  md += `---

## 제외 기준

- \`/login\`, \`/clear\`, \`/help\` 등 슬래시 커맨드
- "ㅇㅇ", "네", "응" 등 15자 미만의 단순 확인 응답
- Claude Code가 자동 삽입하는 시스템 메시지 (tool result 등)
- 도구 실행 결과 콘텐츠
`;

  return md;
}

const msgs = collectMessages();
console.log(`추출된 메시지 수: ${msgs.length}`);

const md = buildMarkdown(msgs);

if (!existsSync('docs')) mkdirSync('docs', { recursive: true });
writeFileSync('docs/prompts.md', md, 'utf8');
console.log('docs/prompts.md 생성 완료');

// 미리보기 (처음 5개)
msgs.slice(0, 5).forEach((m, i) => {
  console.log(`\n[${i+1}] ${m.timestamp}`);
  console.log(m.text.slice(0, 200));
});
