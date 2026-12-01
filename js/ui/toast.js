/**
 * toast.js — 토스트 알림 유틸리티
 */

const ICONS = {
  success: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true">
      <polyline points="20 6 9 17 4 12"/></svg>`,
  error: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`,
  info: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/>
      <line x1="12" y1="8" x2="12.01" y2="8"/></svg>`,
};

/**
 * @param {string} message
 * @param {'success'|'error'|'info'} [type='info']
 * @param {{ duration?: number, action?: { label: string, fn: Function } }} [opts]
 */
export function showToast(message, type = 'info', opts = {}) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const duration = opts.duration ?? (type === 'error' ? 5000 : 3000);
  const toast    = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.setAttribute('role', 'status');

  toast.innerHTML = `
    <span class="toast-icon">${ICONS[type] ?? ICONS.info}</span>
    <span style="flex:1;font-size:var(--text-sm)">${message}</span>
    ${opts.action
      ? `<button class="btn btn-ghost btn-sm toast-action"
           style="padding:4px var(--sp-2);flex-shrink:0;white-space:nowrap">
           ${opts.action.label}
         </button>`
      : ''}
  `;

  if (opts.action) {
    toast.querySelector('.toast-action').addEventListener('click', () => {
      opts.action.fn();
      dismiss(toast);
    });
  }

  toast.addEventListener('click', e => {
    if (!e.target.closest('.toast-action')) {
      clearTimeout(timer);
      dismiss(toast);
    }
  });

  container.appendChild(toast);
  const timer = setTimeout(() => dismiss(toast), duration);
}

function dismiss(toast) {
  if (toast.classList.contains('exiting')) return;
  toast.classList.add('exiting');
  toast.addEventListener('animationend', () => toast.remove(), { once: true });
}
