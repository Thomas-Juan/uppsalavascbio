/* Scroll pacing: normal speed inside a section, faster through the empty gap between sections.
   Mouse wheel and trackpad only. Keyboard, scrollbar, anchor links and touch scroll natively.
   With reduced motion the speed change stays but the glide is dropped: each wheel step jumps. */
(function () {
  'use strict';

  var BOOST = 2.6;      // wheel multiplier in the middle of a gap
  var RAMP = 110;       // px over which the speed eases from 1x to BOOST at a gap edge
  var TAU = 85;         // ms, smoothing time constant of the glide

  if (!window.requestAnimationFrame || !window.matchMedia) return;
  var rm = window.matchMedia('(prefers-reduced-motion: reduce)');

  var scroller = document.scrollingElement || document.documentElement;
  var target = 0, current = 0, lastSet = 0, running = false, last = 0;

  function sections() {
    var list = document.querySelectorAll('main > section, body > footer, main ~ footer');
    return Array.prototype.slice.call(list);
  }

  // Gaps = padding at the top/bottom of a section, i.e. the stretch with no content in it.
  // The hero and the footer are all content, so they contribute no padding of their own.
  function gaps() {
    var y = window.pageYOffset, out = [], prev = null;
    sections().forEach(function (el) {
      var r = el.getBoundingClientRect();
      var cs = window.getComputedStyle(el);
      var solid = el.classList.contains('hero') || el.tagName === 'FOOTER';
      var top = r.top + y, bottom = r.bottom + y;
      var cTop = top + (solid ? 0 : parseFloat(cs.paddingTop) || 0);
      var cBottom = bottom - (solid ? 0 : parseFloat(cs.paddingBottom) || 0);
      if (prev !== null && cTop - prev > 40) out.push([prev, cTop]);
      prev = cBottom;
    });
    return out;
  }

  function smooth(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }

  // Speed multiplier at the current position: judged at the middle of the viewport.
  function multiplier() {
    var focus = window.pageYOffset + window.innerHeight * 0.5, g = gaps();
    for (var i = 0; i < g.length; i++) {
      if (focus > g[i][0] && focus < g[i][1]) {
        var depth = Math.min(focus - g[i][0], g[i][1] - focus);
        return 1 + (BOOST - 1) * smooth(depth / Math.min(RAMP, (g[i][1] - g[i][0]) / 2));
      }
    }
    return 1;
  }

  function scrollsVertically(el) {
    for (; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
      var oy = window.getComputedStyle(el).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 1) return true;
    }
    return false;
  }

  function stop() { running = false; }

  function frame(now) {
    if (!running) return;
    if (Math.abs(window.pageYOffset - lastSet) > 2) { stop(); return; } // moved by something else
    var dt = Math.min(64, now - last); last = now;
    var k = 1 - Math.exp(-dt / TAU);
    current += (target - current) * k;
    if (Math.abs(target - current) < 0.4) current = target;
    lastSet = current;
    window.scrollTo({ top: current, left: 0, behavior: 'instant' });
    lastSet = window.pageYOffset;
    if (current === target) { stop(); return; }
    window.requestAnimationFrame(frame);
  }

  function onWheel(e) {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    if (document.querySelector('dialog[open]')) return;
    if (scrollsVertically(e.target)) return;

    var dy = e.deltaY;
    if (e.deltaMode === 1) dy *= 16; else if (e.deltaMode === 2) dy *= window.innerHeight;
    if (!dy) return;

    var max = Math.max(0, scroller.scrollHeight - window.innerHeight);
    if (!running) { current = target = window.pageYOffset; lastSet = current; }
    if ((dy < 0 && target <= 0) || (dy > 0 && target >= max)) return; // at an end: let it be

    e.preventDefault();
    target = Math.max(0, Math.min(max, target + dy * multiplier()));
    if (rm.matches) { window.scrollTo({ top: target, left: 0, behavior: 'instant' }); lastSet = window.pageYOffset; running = false; return; }
    if (!running) { running = true; last = performance.now(); window.requestAnimationFrame(frame); }
  }

  window.addEventListener('wheel', onWheel, { passive: false });
  ['keydown', 'pointerdown', 'touchstart'].forEach(function (t) {
    window.addEventListener(t, stop, { passive: true });
  });
})();
