/**
 * onboarding.js — 온보딩 화면
 * 처음 방문한 사용자에게 앱 사용법을 3단계로 안내합니다.
 */

import { settings } from '../store.js';
import { navigate } from '../router.js';

export function renderOnboarding(container) {
  document.body.classList.remove('rehearsal-mode');

  container.innerHTML = `
    <div class="page page-onboarding">
      <div class="onboarding-hero">
        <div class="onboarding-logo" aria-label="말:하기">
          <span class="logo-mark">말</span><span class="logo-sep">:</span><span class="logo-text">하기</span>
        </div>
        <h1>발표, 혼자서도<br>잘할 수 있어요</h1>
        <p>녹음 한 번으로 말하기 속도·군말·대본 일치율을<br>분석해 드립니다.</p>
      </div>

      <div class="onboarding-steps" role="list">
        <div class="onboarding-step" role="listitem">
          <div class="step-number" aria-hidden="true">1</div>
          <div>
            <h3>대본 준비</h3>
            <p>발표 대본을 슬라이드 단위로 입력하세요. <code>---</code>으로 슬라이드를 나눌 수 있어요.</p>
          </div>
        </div>
        <div class="onboarding-step" role="listitem">
          <div class="step-number" aria-hidden="true">2</div>
          <div>
            <h3>연습 시작</h3>
            <p>마이크 버튼을 누르고 발표를 시작하세요. 실시간으로 자막이 표시돼요.</p>
          </div>
        </div>
        <div class="onboarding-step" role="listitem">
          <div class="step-number" aria-hidden="true">3</div>
          <div>
            <h3>결과 분석</h3>
            <p>말하기 속도, 군말, 시간 배분을 한눈에 확인하고 개선점을 파악하세요.</p>
          </div>
        </div>
      </div>

      <div class="onboarding-notice" role="note">
        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24"
             fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
             aria-hidden="true">
          <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
          <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
        </svg>
        <p>음성 인식(Web Speech API)은 Chrome 브라우저에서만 지원하며, 음성 데이터가 Google 서버로 전송됩니다. 민감한 내용의 발표에는 주의해 주세요.</p>
      </div>

      <div class="onboarding-actions">
        <button class="btn btn-primary btn-lg" id="onboarding-start">시작하기</button>
        <a href="#/scripts" class="btn btn-ghost" id="onboarding-skip">건너뛰기</a>
      </div>
    </div>
  `;

  document.getElementById('onboarding-start')?.addEventListener('click', () => {
    settings.set({ hasSeenOnboarding: true });
    navigate('/scripts');
  });

  // 건너뛰기도 플래그 세팅
  document.getElementById('onboarding-skip')?.addEventListener('click', () => {
    settings.set({ hasSeenOnboarding: true });
  });
}
