(function () {
  'use strict';
  window.GBA_COMBO_POSITION = {
    attach: function (controls, buttons, releaseKeys) {
      var editing = false, drag = null, queued = 0, selected = null, areaHeight = controls.offsetHeight;
      var functionBar = document.querySelector('.function-bar');
      var scaleStatus = document.getElementById('key-scale-status');
      var toolbar = document.querySelector('.combo-position-toolbar');
      var storageKey = 'arcade-wof-combo-positions';
      var positions = {};
      try { positions = JSON.parse(localStorage.getItem(storageKey) || '{}') || {}; } catch (error) {}
      var keyStorage = 'arcade-wof-control-positions';
      var keyPositions = {};
      try { keyPositions = JSON.parse(localStorage.getItem(keyStorage) || '{}') || {}; } catch (error) {}
      var keys = Array.prototype.slice.call(controls.querySelectorAll('.dpad, .action-buttons button, .system-buttons button:not([data-action="mid-join"])'));
      keys.push(functionBar, controls.querySelector('[data-action="mid-join"]'));
      var movable = keys.concat(buttons);
      var modernTransforms = 'translate' in controls.style && 'scale' in controls.style;
      var transforms = new Map();
      function transformState(element) {
        if (!transforms.has(element)) transforms.set(element, { x: 0, y: 0, scale: 1, base: 'none' });
        return transforms.get(element);
      }
      function renderTransform(element) {
        var state = transformState(element);
        if (modernTransforms) {
          element.style.translate = state.x || state.y ? state.x + 'px ' + state.y + 'px' : '';
          element.style.scale = state.scale === 1 ? '' : state.scale;
        } else {
          element.style.transform = state.x || state.y || state.scale !== 1
            ? 'translate(' + state.x + 'px,' + state.y + 'px) scale(' + state.scale + ')' + (state.base === 'none' ? '' : ' ' + state.base)
            : '';
        }
      }
      function resetTransform(element, scale) {
        element.style.transform = '';
        transforms.set(element, { x: 0, y: 0, scale: scale || 1, base: getComputedStyle(element).transform || 'none' });
        renderTransform(element);
      }
      function setScale(element, scale) {
        transformState(element).scale = scale;
        renderTransform(element);
      }
      movable.forEach(function (element) { element.classList.add('positionable-key'); });

      function mode() {
        return document.body.classList.contains('manual-landscape') ? 'rotated' : (innerWidth > innerHeight ? 'landscape' : 'portrait');
      }
      function point(x, y) {
        var rect = controls.getBoundingClientRect();
        if (document.body.classList.contains('manual-landscape')) {
          return { x: (y - rect.top) / rect.height * controls.offsetWidth, y: (rect.right - x) / rect.width * controls.offsetHeight };
        }
        return { x: (x - rect.left) / rect.width * controls.offsetWidth, y: (y - rect.top) / rect.height * controls.offsetHeight };
      }
      function box(element) {
        var rect = element.getBoundingClientRect();
        var a = point(rect.left, rect.top), b = point(rect.right, rect.bottom);
        return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y), round: element.classList.contains('action') };
      }
      function obstacles(button, skipCombos) {
        return Array.prototype.slice.call(document.querySelectorAll('.screen-frame'))
          .concat((skipCombos ? keys : movable).filter(function (other) { return other !== button && !other.hidden; }))
          .filter(function (element) { return element.getBoundingClientRect().width > 0; }).map(box);
      }
      function fits(button, x, y, blocked, size) {
        var w = size.w, h = size.h, gap = button.classList.contains('arcade-round-combo') ? 15 : 3;
        return x >= gap && y >= gap && x + w <= controls.offsetWidth - gap && y + h <= areaHeight - gap && !blocked.some(function (rect) {
          if (button.classList.contains('arcade-round-combo') && rect.round) {
            var dx=x+w/2-rect.x-rect.w/2,dy=y+h/2-rect.y-rect.h/2;
            var radius=Math.max(w,h)/2+Math.max(rect.w,rect.h)/2+gap;
            return dx*dx+dy*dy<radius*radius;
          }
          return x < rect.x + rect.w + gap && x + w + gap > rect.x && y < rect.y + rect.h + gap && y + h + gap > rect.y;
        });
      }
      function place(button, x, y) {
        if (buttons.indexOf(button) !== -1) {
          button.style.left = x + 'px'; button.style.top = y + 'px';
          return;
        }
        // Translate in the parent's scale while retaining each key's original layout.
        var current = box(button), parent = button.parentElement;
        var parentBox = box(parent);
        var sx = parentBox.w / parent.offsetWidth, sy = parentBox.h / parent.offsetHeight;
        if (!sx || !sy) return;
        var state = transformState(button);
        state.x += (x - current.x) / sx;
        state.y += (y - current.y) / sy;
        renderTransform(button);
      }
      function nearest(button, desired, blocked) {
        var size = box(button);
        if (fits(button, desired.x, desired.y, blocked, size)) return desired;
        var best = null, distance = Infinity;
        var maxX = controls.offsetWidth - size.w - 3, maxY = areaHeight - size.h - 3;
        var xs = [3, maxX, Math.max(3, Math.min(maxX, desired.x))];
        var ys = [3, maxY, Math.max(3, Math.min(maxY, desired.y))];
        blocked.forEach(function (rect) {
          xs.push(rect.x - size.w - 3, rect.x + rect.w + 3);
          ys.push(rect.y - size.h - 3, rect.y + rect.h + 3);
        });
        for (var gx = 6; gx <= maxX; gx += 8) xs.push(gx);
        for (var gy = 6; gy <= maxY; gy += 8) ys.push(gy);
        ys.forEach(function (y) {
          xs.forEach(function (x) {
            var d = Math.pow(x - desired.x, 2) + Math.pow(y - desired.y, 2);
            if (d < distance && fits(button, x, y, blocked, size)) { best = { x: x, y: y }; distance = d; }
          });
        });
        return best;
      }
      function save() {
        positions[mode()] = buttons.map(function (button) {
          return button.hidden ? null : normalized(button);
        });
        var previous = keyPositions[mode()] || [];
        keyPositions[mode()] = keys.map(function (button, index) { return previous[index] ? normalized(button) : null; });
        try {
          localStorage.setItem(storageKey, JSON.stringify(positions));
          localStorage.setItem(keyStorage, JSON.stringify(keyPositions));
        } catch (error) {}
      }
      function normalized(button) {
        var rect = box(button);
        return { x: rect.x / controls.offsetWidth, y: rect.y / controls.offsetHeight, scale: transformState(button).scale };
      }
      function centerToolbar() {
        var rect = document.querySelector('.screen-ratio').getBoundingClientRect();
        toolbar.style.left = (rect.left + rect.width / 2) + 'px';
        toolbar.style.top = (rect.top + rect.height / 2) + 'px';
      }
      function refresh() {
        if (!controls.offsetWidth || !controls.offsetHeight) return;
        var shell = box(document.querySelector('.console-shell'));
        areaHeight = Math.max(controls.offsetHeight, shell.y + shell.h - 12);
        controls.style.setProperty('--gba-control-height', areaHeight + 'px');
        keys.forEach(function (button, index) {
          var saved = keyPositions[mode()] && keyPositions[mode()][index];
          resetTransform(button, saved && saved.scale);
        });
        keys.forEach(function (button, index) {
          var saved = keyPositions[mode()] && keyPositions[mode()][index];
          if (!saved || !Number.isFinite(saved.x) || !Number.isFinite(saved.y)) return;
          var desired = { x: saved.x * controls.offsetWidth, y: saved.y * controls.offsetHeight };
          place(button, desired.x, desired.y);
        });
        keys.forEach(function (button, index) {
          if (!keyPositions[mode()] || !keyPositions[mode()][index]) return;
          var target = nearest(button, box(button), obstacles(button, true));
          if (target) place(button, target.x, target.y);
        });
        var start = getComputedStyle(document.querySelector('[data-key="3"]'));
        buttons.forEach(function (button, index) {
          if (!button.classList.contains('arcade-round-combo')) ['background', 'border', 'borderRadius', 'boxShadow', 'color'].forEach(function (property) { button.style[property] = start[property]; });
          if (button.hidden) return;
          var saved = positions[mode()] && positions[mode()][index];
          resetTransform(button, saved && saved.scale);
          var desired = saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)
            ? { x: saved.x * controls.offsetWidth, y: saved.y * controls.offsetHeight }
            : { x: controls.offsetWidth * (index === 1 ? .1 : .65), y: index === 0 ? 76 : 6 };
          if(index===0&&!saved&&button.classList.contains('arcade-round-combo')){
            var punch=box(document.querySelector('.action.a')),jump=box(document.querySelector('.action.b')),combo=box(button);
            var punchCenter = punch.x + punch.w / 2;
            var jumpCenter = jump.x + jump.w / 2;
            var comboRadius = Math.max(combo.w, combo.h) / 2;
            var buttonRadius = Math.max(punch.w, punch.h, jump.w, jump.h) / 2;
            var clearance = comboRadius + buttonRadius + 16;
            var rise = Math.sqrt(Math.max(0, clearance ** 2 - ((punchCenter - jumpCenter) / 2) ** 2));
            var portrait = matchMedia('(orientation: portrait) and (max-width: 999px)').matches &&
              !document.body.matches('.manual-landscape, .web-desktop');
            desired = {
              x: (punchCenter + jumpCenter - combo.w) / 2,
              y: portrait ? Math.min(punch.y, jump.y) - combo.h - 10 : Math.min(punch.y + punch.h / 2, jump.y + jump.h / 2) - combo.h / 2 - Math.max(rise + 12, combo.h / 2 + buttonRadius + 10)
            };
          }
          var target = nearest(button, desired, obstacles(button));
          if (target) place(button, target.x, target.y);
        });
        centerToolbar();
      }
      function scheduleRefresh() {
        cancelAnimationFrame(queued);
        queued = requestAnimationFrame(refresh);
      }
      function finishDrag(event) {
        if (!drag || event.pointerId !== drag.pointer) return;
        var button = drag.button;
        var desired = box(button);
        var target = nearest(button, desired, obstacles(button)) || drag.original;
        place(button, target.x, target.y);
        button.classList.remove('is-dragging');
        remember(button);
        drag = null;
      }
      function remember(button) {
        var saved = buttons.indexOf(button) !== -1 ? positions : keyPositions;
        var index = buttons.indexOf(button) !== -1 ? buttons.indexOf(button) : keys.indexOf(button);
        if (!Array.isArray(saved[mode()])) saved[mode()] = [];
        saved[mode()][index] = normalized(button);
      }
      function select(button) {
        if (selected) selected.classList.remove('is-selected');
        selected = button;
        if (selected) selected.classList.add('is-selected');
        scaleStatus.textContent = selected ? (selected === functionBar ? '功能区' : selected.classList.contains('dpad') ? '十字键' : selected.textContent.trim()) + ' ' + Math.round((transformState(selected).scale) * 100) + '%' : '先点选要缩放的按键';
      }
      function resizeSelected(delta) {
        if (!selected) return;
        var original = box(selected), oldScale = transformState(selected).scale;
        setScale(selected, Math.max(.6, Math.min(1.5, Math.round((oldScale + delta) * 10) / 10)));
        var target = nearest(selected, original, obstacles(selected));
        if (target) { place(selected, target.x, target.y); remember(selected); }
        else setScale(selected, oldScale);
        select(selected);
      }
      document.querySelector('[data-action="shrink-control"]').addEventListener('click', function () { resizeSelected(-.1); });
      document.querySelector('[data-action="grow-control"]').addEventListener('click', function () { resizeSelected(.1); });
      movable.forEach(function (button) {
        button.addEventListener('pointerdown', function (event) {
          if (!editing) return;
          event.preventDefault(); event.stopImmediatePropagation();
          if (drag) return;
          select(button);
          var local = point(event.clientX, event.clientY);
          var original = box(button);
          drag = { pointer: event.pointerId, button: button, original: original, dx: local.x - original.x, dy: local.y - original.y };
          button.setPointerCapture(event.pointerId);
          button.classList.add('is-dragging');
        }, true);
        button.addEventListener('pointermove', function (event) {
          if (!drag || drag.pointer !== event.pointerId || drag.button !== button) return;
          event.preventDefault();
          var local = point(event.clientX, event.clientY);
          var size = box(button);
          place(button, Math.max(3, Math.min(controls.offsetWidth - size.w - 3, local.x - drag.dx)), Math.max(3, Math.min(areaHeight - size.h - 3, local.y - drag.dy)));
        });
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (name) { button.addEventListener(name, finishDrag); });
      });
      // Prevent gameplay input while the user is arranging keys.
      controls.addEventListener('pointerdown', function (event) {
        if (editing && !event.target.closest('.positionable-key')) { event.preventDefault(); event.stopImmediatePropagation(); }
      }, true);
      functionBar.addEventListener('click', function (event) {
        if (editing) { event.preventDefault(); event.stopImmediatePropagation(); }
      }, true);
      window.addEventListener('keydown', function (event) {
        if (editing && event.key !== 'Tab' && !toolbar.contains(event.target)) { event.preventDefault(); event.stopImmediatePropagation(); }
      }, true);
      document.querySelector('[data-action="confirm-combo-position"]').addEventListener('click', function () {
        if (drag) finishDrag({ pointerId: drag.pointer });
        editing = false; controls.classList.remove('is-positioning'); functionBar.classList.remove('is-positioning'); select(null); toolbar.hidden = true; releaseKeys(); save();
      });
      document.querySelector('[data-action="reset-control-positions"]').addEventListener('click', function () {
        if (drag) finishDrag({ pointerId: drag.pointer });
        delete positions[mode()];
        delete keyPositions[mode()];
        buttons.forEach(function (button, index) {
          place(button, controls.offsetWidth * (index === 1 ? .1 : .65), index === 0 ? 76 : 6);
        });
        releaseKeys();
        refresh();
        select(null);
      });
      window.addEventListener('resize', scheduleRefresh);
      window.addEventListener('gba-visible-viewport-change', scheduleRefresh);
      new MutationObserver(scheduleRefresh).observe(document.body, { attributes: true, attributeFilter: ['class'] });
      new MutationObserver(scheduleRefresh).observe(document.querySelector('.console-shell'), { attributes: true, attributeFilter: ['style'] });
      scheduleRefresh();
      return {
        refresh: scheduleRefresh,
        start: function () { releaseKeys(); refresh(); editing = true; controls.classList.add('is-positioning'); functionBar.classList.add('is-positioning'); select(null); toolbar.hidden = false; }
      };
    }
  };
})();
