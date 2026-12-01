/**
 * modal.js — 모달 다이얼로그 유틸리티
 */

/**
 * 확인/취소 모달을 표시합니다.
 * @param {{ title: string, message: string, confirmLabel?: string, cancelLabel?: string, isDanger?: boolean }} opts
 * @returns {Promise<boolean>} 확인 → true, 취소/ESC → false
 */
export function showConfirm(opts) {
  return new Promise(resolve => {
    const container = document.getElementById('modal-container');
    if (!container) { resolve(false); return; }

    const confirmClass = opts.isDanger ? 'btn-danger' : 'btn-primary';
    const backdrop     = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', opts.title);

    backdrop.innerHTML = `
      <div class="modal" role="document">
        <div class="modal-header">
          <span class="modal-title">${opts.title}</span>
        </div>
        <div class="modal-body">
          <p style="font-size:var(--text-sm);color:var(--c-text-2);line-height:var(--lh-normal);margin:0">
            ${opts.message}
          </p>
        </div>
        <div class="modal-footer">
          <button class="btn btn-secondary" data-action="cancel">
            ${opts.cancelLabel ?? '취소'}
          </button>
          <button class="btn ${confirmClass}" data-action="confirm">
            ${opts.confirmLabel ?? '확인'}
          </button>
        </div>
      </div>
    `;

    function close(result) {
      document.removeEventListener('keydown', onKey);
      backdrop.remove();
      resolve(result);
    }

    backdrop.addEventListener('click', e => {
      const action = e.target.closest('[data-action]')?.dataset.action;
      if (action === 'confirm')                       close(true);
      else if (action === 'cancel' || e.target === backdrop) close(false);
    });

    function onKey(e) { if (e.key === 'Escape') close(false); }
    document.addEventListener('keydown', onKey);

    container.appendChild(backdrop);
    backdrop.querySelector('[data-action="confirm"]')?.focus();
  });
}
