(() => {
  'use strict';
  // Geometry follows the existing msaiche SVG display, but this renderer takes
  // the raw hardware segment mask, including bit 7 (decimal point).
  const shapes = ['8,4 32,4 35,7 32,10 8,10 5,7','33,9 36,12 36,31 33,34 30,31 30,13','33,38 36,41 36,60 33,63 30,60 30,42','8,62 32,62 35,65 32,68 8,68 5,65','4,38 7,41 7,60 4,63 1,60 1,41','4,9 7,13 7,31 4,34 1,31 1,12','8,33 32,33 35,36 32,39 8,39 5,36'];
  const ns = 'http://www.w3.org/2000/svg', handles = new WeakMap();
  window.JzcfSevenSegment = {
    create() {
      const svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('viewBox', '0 0 40 72'); svg.setAttribute('preserveAspectRatio', 'none');
      svg.classList.add('machine-digit');
      const segments = shapes.map(points => { const p = document.createElementNS(ns, 'polygon'); p.setAttribute('points', points); p.classList.add('segment'); svg.append(p); return p; });
      const point = document.createElementNS(ns, 'circle'); point.setAttribute('cx', '38'); point.setAttribute('cy', '67'); point.setAttribute('r', '2'); point.classList.add('segment'); svg.append(point); segments.push(point);
      handles.set(svg, { segments, mask: -1 }); return svg;
    },
    update(svg, value) {
      const handle = handles.get(svg), mask = Number(value) & 255;
      if (handle.mask === mask) return;
      handle.mask = mask; svg.dataset.mask = String(mask);
      handle.segments.forEach((segment, bit) => segment.classList.toggle('on', !!(mask & (1 << bit))));
    },
  };
})();
