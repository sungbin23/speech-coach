/**
 * router.js — 해시 기반 SPA 라우터
 * #/path/:param 형태의 라우트를 지원합니다.
 * 화면 전환 시 150ms 페이드 아웃/인 애니메이션을 적용합니다.
 */

/** path 패턴 → 핸들러 맵 */
const routes = new Map();

/**
 * 라우트 등록
 * @param {string} pattern  - '/scripts', '/scripts/:id/edit' 등
 * @param {Function} handler - (container: HTMLElement, params: Object) => void
 */
export function registerRoute(pattern, handler) {
  routes.set(pattern, handler);
}

/** 프로그래매틱 내비게이션 */
export function navigate(path) {
  window.location.hash = path.startsWith('#') ? path : '#' + path;
}

/** 같은 경로여도 강제 재렌더 (hashchange가 발생하지 않는 경우 사용) */
export function refreshRoute() {
  const hash = window.location.hash || '#/';
  const path = hash.startsWith('#') ? hash.slice(1) : hash;
  const main = document.getElementById('app-main');
  if (main) renderRoute(hash, path, main);
}

/** 라우터 시작 — DOMContentLoaded 이후에 호출 */
export function startRouter() {
  window.addEventListener('hashchange', handleRoute);
  handleRoute(); // 초기 URL 처리
}

// ─── 내부 ─────────────────────────────────────────────────────────────────────

/** 현재 해시에서 라우트 매칭 → 핸들러 호출 */
function handleRoute() {
  const hash = window.location.hash || '#/';
  const path = hash.startsWith('#') ? hash.slice(1) : hash;
  const main = document.getElementById('app-main');
  if (!main) return;

  // 이탈 방지 가드: 편집기 등에서 미저장 내용이 있을 때 이동 전 확인
  // handleRoute가 hashchangeHandler보다 먼저 등록되므로 이 위치에서 처리해야 함
  if (typeof window._navGuard === 'function') {
    const guard    = window._navGuard;
    const prevHash = window._navGuardHash ?? '#/';
    // 임시 해제 (guard 내부에서 navigate 호출 시 무한루프 방지)
    window._navGuard     = null;
    window._navGuardHash = null;

    guard(path).then(proceed => {
      if (proceed) {
        renderRoute(hash, path, main);
      } else {
        // 이동 취소 → URL·nav 활성 상태 복원, 가드 재등록
        history.replaceState(null, '', prevHash);
        updateNavActive(prevHash.startsWith('#') ? prevHash.slice(1) : prevHash);
        window._navGuard     = guard;
        window._navGuardHash = prevHash;
      }
    });
    return; // 비동기 처리 중 — 렌더 없이 반환
  }

  renderRoute(hash, path, main);
}

/** 실제 렌더 실행 (nav guard 통과 후) */
function renderRoute(hash, path, main) {
  updateNavActive(path);

  const match = matchRoute(path);
  if (!match) {
    navigate('/');
    return;
  }

  // 페이드 전환
  main.classList.add('page-transitioning');
  requestAnimationFrame(() => {
    setTimeout(() => {
      try {
        if (window._pageCleanup) { window._pageCleanup(); window._pageCleanup = null; }
        match.handler(main, match.params);
        if (window._loadTimer) { clearTimeout(window._loadTimer); delete window._loadTimer; }
      } catch (e) {
        console.error('[router] 뷰 렌더 오류:', e);
        main.innerHTML = `<div class="page"><p class="text-danger">페이지를 불러오는 중 오류가 발생했습니다.</p></div>`;
      }
      main.classList.remove('page-transitioning');
    }, 100);
  });
}

/** path를 등록된 패턴과 매칭, { handler, params } 반환 */
function matchRoute(path) {
  // 빈 경로 → '/'
  const normalizedPath = path || '/';

  for (const [pattern, handler] of routes) {
    const params = matchPattern(pattern, normalizedPath);
    if (params !== null) return { handler, params };
  }
  return null;
}

/** 패턴과 실제 경로를 비교, 파라미터 추출 */
function matchPattern(pattern, path) {
  const patternParts = pattern.split('/').filter(Boolean);
  const pathParts    = path.split('/').filter(Boolean);

  // 루트 경로 특별 처리
  if (pattern === '/' && pathParts.length === 0) return {};

  if (patternParts.length !== pathParts.length) return null;

  const params = {};
  for (let i = 0; i < patternParts.length; i++) {
    if (patternParts[i].startsWith(':')) {
      params[patternParts[i].slice(1)] = decodeURIComponent(pathParts[i]);
    } else if (patternParts[i] !== pathParts[i]) {
      return null;
    }
  }
  return params;
}

/** 현재 경로에 맞게 nav 링크 활성 상태 업데이트 */
function updateNavActive(path) {
  document.querySelectorAll('.nav-link[data-route]').forEach(link => {
    const route = link.dataset.route;
    // 정확한 prefix 매칭 (예: /scripts → /scripts, /scripts/new 모두 활성)
    const isActive = route === '/'
      ? path === '/'
      : path === route || path.startsWith(route + '/');
    link.classList.toggle('active', isActive);
    if (isActive) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  });
}
