'use strict';
let _lastFocus = null;
const modalObserver = new MutationObserver(muts => {
  muts.forEach(m => {
    if (m.type !== 'attributes' || m.attributeName !== 'class') return;
    const el = m.target;
    if (!el.classList) return;
    if (!el.classList.contains('modal') && !el.classList.contains('share-pop') && !el.classList.contains('oauth-modal') && !el.classList.contains('cmd-overlay')) return;
    const isOpen = el.classList.contains('show');
    if (isOpen && !el._focusTrap){
      _lastFocus = document.activeElement;
      const focusables = el.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
      if (focusables.length){
        const first = focusables[0], last = focusables[focusables.length - 1];
        const handler = ev => {
          if (ev.key !== 'Tab') return;
          if (ev.shiftKey && document.activeElement === first){ ev.preventDefault(); last.focus(); }
          else if (!ev.shiftKey && document.activeElement === last){ ev.preventDefault(); first.focus(); }
        };
        el.addEventListener('keydown', handler);
        el._focusTrap = handler;
        setTimeout(() => { try { first.focus(); } catch(e){} }, 60);
      }
    } else if (!isOpen && el._focusTrap){
      el.removeEventListener('keydown', el._focusTrap);
      delete el._focusTrap;
      if (_lastFocus){ try { _lastFocus.focus(); } catch(e){} _lastFocus = null; }
    }
  });
});
document.querySelectorAll('.modal, .share-pop, .oauth-modal, .cmd-overlay').forEach(m => modalObserver.observe(m, { attributes:true, attributeFilter:['class'] }));

