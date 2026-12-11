(() => {
  'use strict';
  if (!window.UcgArcadeInterfaceLock) {
    const installed = new WeakMap();
    const editable = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';
    function install(doc = document) {
      let released = false;
      const root = doc.documentElement;
      const existing = installed.get(doc);
      if (existing) { existing.count++; return release; }
      const handlers = [];
      const previous = root.classList.contains('ucg-arcade-interface-lock');
      root.classList.add('ucg-arcade-interface-lock');
      let viewport = doc.querySelector('meta[name="viewport"]');
      const originalViewport = viewport?.getAttribute('content') ?? null;
      const createdViewport = !viewport;
      if (!viewport) { viewport = doc.createElement('meta'); viewport.name = 'viewport'; doc.head.append(viewport); }
      const viewportParts = (originalViewport || 'width=device-width,initial-scale=1').split(',').filter(part => !/^\s*(?:maximum-scale|minimum-scale|user-scalable)\s*=/i.test(part));
      viewport.setAttribute('content', [...viewportParts, 'maximum-scale=1', 'user-scalable=no'].join(','));
      const on = (name, handler, target = doc) => {
        target.addEventListener(name, handler, { capture: true, passive: false });
        handlers.push([name, handler, target]);
      };
      const element = event => event.target?.nodeType === 1 ? event.target : event.target?.parentElement;
      const settingsKeys = new Set(['Tab','F2','F3','F4','F6','F7','F8','F9','F10','F11','F12','Backquote']);
      for (const name of ['keydown','keyup']) on(name, event => {
        if (!settingsKeys.has(event.code)) return;
        if (event.code !== 'Tab' && event.cancelable) event.preventDefault();
        event.stopImmediatePropagation();
      }, doc.defaultView || doc);
      const protectFrame = frame => { try { if (frame.contentDocument) window.UcgArcadeInterfaceLock.install(frame.contentDocument); } catch {} };
      for (const frame of doc.querySelectorAll?.('iframe') || []) protectFrame(frame);
      on('load', event => { if (element(event)?.tagName === 'IFRAME') protectFrame(element(event)); });
      const block = event => {
        if (element(event)?.closest(editable)) return;
        if (event.cancelable) event.preventDefault();
      };
      for (const name of ['selectstart', 'dragstart', 'contextmenu', 'gesturestart', 'gesturechange']) on(name, block);
      on('dblclick', event => {
        if (element(event)?.closest(editable)) return;
        block(event);
        // Keep real double-click controls, such as the coin pool's +100 action.
        if (!element(event)?.closest('button, a, [role="button"]')) event.stopImmediatePropagation();
      });
      installed.set(doc, { count: 1, handlers, previous, viewport, originalViewport, createdViewport });
      return release;
      function release() {
        if (released) return;
        released = true;
        const entry = installed.get(doc);
        if (!entry || --entry.count > 0) return;
        for (const [name, handler, target] of entry.handlers) target.removeEventListener(name, handler, true);
        if (!entry.previous) root.classList.remove('ucg-arcade-interface-lock');
        if (entry.createdViewport) entry.viewport.remove();
        else if (entry.originalViewport === null) entry.viewport.removeAttribute('content');
        else entry.viewport.setAttribute('content', entry.originalViewport);
        installed.delete(doc);
      }
    }
    window.UcgArcadeInterfaceLock = { install };
  }
  if (document.currentScript?.dataset.manual !== 'true') window.UcgArcadeInterfaceLock.install(document);
})();
