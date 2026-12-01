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

/** 라우터 시작 — DOMContentLoaded 이후에 호출 */
export function startRouter() {
  window.addEventListener('hashchange', handleRoute);
  handleRoute(); // 초기 URL 처리
}

// ─── 내부 ─────────────────────────────────────────────────────────────────────

/** 현재 해시에서 라우트 매칭 → 핸들러 호출 */
function handleRoute() {
  const hash   = window.location.hash || '#/';
  const path   = hash.startsWith('#') ? hash.slice(1) : hash;
  const main   = document.getElementById('app-main');
  if (!main) return;

  updateNavActive(path);

  const match = matchRoute(path);
  if (!match) {
    navigate('/');
    return;
  }

  // 페이드 전환
  main.classList.add('page-transitioning');
  // 최소 한 프레임 대기 후 렌더 (opacity: 0이 적용된 뒤 콘텐츠 교체)
  requestAnimationFrame(() => {
    setTimeout(() => {
      try {
        // 이전 페이지 정리 (이벤트 리스너 등)
        if (window._pageCleanup) { window._pageCleanup(); window._pageCleanup = null; }
        match.handler(main, match.params);
        // 첫 번째 뷰 렌더 성공 시 초기 로딩 타임아웃 해제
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
  });
}
