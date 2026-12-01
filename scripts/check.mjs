/**
 * check.mjs — 커밋 전 JS 파일 검사 스크립트
 * 실행: node scripts/check.mjs
 *
 * 1) js/ 아래 모든 .js 파일에 `node --check` 실행 → 문법 오류 감지
 * 2) 각 파일의 import 경로가 실제로 존재하는지 확인
 * 오류가 하나라도 있으면 exit code 1로 종료합니다.
 */

import { execSync }                    from 'child_process';
import { readdirSync, statSync,
         readFileSync, existsSync }    from 'fs';
import { resolve, dirname, join,
         extname }                     from 'path';
import { fileURLToPath }               from 'url';

const PROJECT_ROOT = resolve(fileURLToPath(import.meta.url), '../..');
const JS_DIR       = join(PROJECT_ROOT, 'js');

// ── 파일 열거 ──────────────────────────────────────────────────────────────────
function collectJs(dir) {
  const results = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      results.push(...collectJs(full));
    } else if (extname(entry) === '.js') {
      results.push(full);
    }
  }
  return results;
}

// ── 문법 검사 ──────────────────────────────────────────────────────────────────
function checkSyntax(file) {
  try {
    execSync(`node --check "${file}"`, { stdio: 'pipe' });
    return null; // 오류 없음
  } catch (e) {
    // stderr에 오류 메시지 포함
    return (e.stderr?.toString() || e.message).trim();
  }
}

// ── import 경로 존재 확인 ──────────────────────────────────────────────────────
// 'from' 뒤의 상대 경로(./ 또는 ../)만 검사하고, 확장자가 없으면 .js 추가
const IMPORT_RE = /from\s+['"](\.[^'"]+)['"]/g;

function checkImports(file) {
  const errors = [];
  const src    = readFileSync(file, 'utf8');
  const dir    = dirname(file);
  let match;
  IMPORT_RE.lastIndex = 0;
  while ((match = IMPORT_RE.exec(src)) !== null) {
    let importPath = match[1];
    // 확장자가 없으면 .js 추가
    if (!extname(importPath)) importPath += '.js';
    const resolved = resolve(dir, importPath);
    if (!existsSync(resolved)) {
      errors.push(`  import 경로 없음: '${match[1]}' → ${resolved}`);
    }
  }
  return errors;
}

// ── 메인 ──────────────────────────────────────────────────────────────────────
const files  = collectJs(JS_DIR);
let   passed = 0;
let   failed = 0;

const RED   = '\x1b[31m';
const GREEN = '\x1b[32m';
const RESET = '\x1b[0m';
const BOLD  = '\x1b[1m';

console.log(`\n${BOLD}말:하기 JS 파일 검사${RESET} (${files.length}개 파일)\n`);

for (const file of files) {
  const relPath     = file.replace(PROJECT_ROOT + '\\', '').replace(PROJECT_ROOT + '/', '');
  const syntaxError = checkSyntax(file);
  const importErrors = checkImports(file);
  const hasError    = syntaxError || importErrors.length > 0;

  if (hasError) {
    failed++;
    console.log(`${RED}✗${RESET} ${relPath}`);
    if (syntaxError) {
      // 첫 번째 줄만 출력 (파일 경로 중복 제거)
      const msg = syntaxError.split('\n').find(l => l.includes('SyntaxError') || l.includes('error')) || syntaxError.split('\n')[0];
      console.log(`  ${RED}문법 오류:${RESET} ${msg}`);
    }
    importErrors.forEach(e => console.log(`  ${RED}${e}${RESET}`));
  } else {
    passed++;
    console.log(`${GREEN}✓${RESET} ${relPath}`);
  }
}

console.log(`\n${BOLD}결과: ${passed}/${files.length} 통과${failed > 0 ? ` | ${RED}${failed}개 오류${RESET}` : ''}${RESET}\n`);

if (failed > 0) {
  process.exit(1);
}
