import { startMemberGameplayClock } from './member-static-playtime.js?v=mu1';

// The outer MU page owns the clock; its same-origin iframe only supplies native state.
export function muGameplayActive(root) {
  try {
    if (root.querySelector('dialog[open]')) return false;
    const frame = root.querySelector('iframe');
    if (!frame || frame.hidden || frame.closest('[hidden]')) return false;
    const child = frame.contentDocument, core = frame.contentWindow?.Module;
    if (!child || child.hidden || child.querySelector('dialog[open],#muKeys.on,#muInfoModal.open')) return false;
    return typeof core?._mu_mobile === 'function' && core._mu_mobile(0) === 1;
  } catch { return false; }
}

if (typeof window !== 'undefined' && !window.__muMemberClockStarted) {
  window.__muMemberClockStarted = true;
  // Bind to the account which opened this world. Switching accounts requires reopening MU.
  const owner = window.muMemberId || null;
  startMemberGameplayClock(() => muGameplayActive(document), () => owner);
}
