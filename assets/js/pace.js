/* Scroll pacing: normal speed inside a section, fast through the empty gap between sections,
   and a clear slow-down as a section's content comes into view, so arriving feels like an event.
   Mouse wheel and trackpad only. Keyboard, scrollbar, anchor links and touch scroll natively.
   With reduced motion the speed changes stay but the glide is dropped: each wheel step jumps. */
(function () {
  'use strict';

  var BOOST = 3.4;      // wheel multiplier in the middle of a gap
  var SLOW = 0.1;       // multiplier right where a section's content starts (arrival)
  var ARRIVE = 560;     // px of content over which the speed climbs back from SLOW to 1x
  var RAMP_OUT = 70;    // px after leaving a section's content to reach full gap speed
  var RAMP_IN = 340;    // px before the next section over which the gap speed brakes to SLOW
  var TAU = 85;         // ms, smoothing time constant of the glide
  var FOCUS = 0.55;     // the speed is judged at this fraction of the viewport height

  if (!window.requestAnimationFrame || !window.matchMedia) return;
  var rm = window.matchMedia('(prefers-reduced-motion: reduce)');

  var scroller = document.scrollingElement || document.documentElement;
  var target = 0, current = 0, lastSet = 0, running = false, last = 0;

  function sections() {
    var list = document.querySelectorAll('main > section, body > footer, main ~ footer');
    return Array.prototype.slice.call(list);
  }

  // Content blocks [top, bottom] in page coordinates: each section minus its padding.
  // The hero and the footer are all content, so they contribute no padding of their own.
  function blocks() {
    var y = window.pageYOffset, out = [];
    sections().forEach(function (el) {
      var r = el.getBoundingClientRect();
      var cs = window.getComputedStyle(el);
      var solid = el.classList.contains('hero') || el.tagName === 'FOOTER';
      out.push([
        r.top + y + (solid ? 0 : parseFloat(cs.paddingTop) || 0),
        r.bottom + y - (solid ? 0 : parseFloat(cs.paddingBottom) || 0)
      ]);
    });
    return out;
  }

  function smooth(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }
  function mix(a, b, t) { return a + (b - a) * t; }

  // Speed multiplier at page position pos, for scrolling direction dir (+1 down, -1 up).
  function multiplier(pos, dir) {
    var focus = pos + window.innerHeight * FOCUS, b = blocks();
    for (var i = 0; i < b.length; i++) {
      // inside a section's content: slowest where it starts (in the direction of travel)
      if (focus >= b[i][0] && focus <= b[i][1]) {
        var d = dir > 0 ? focus - b[i][0] : b[i][1] - focus;
        return mix(SLOW, 1, smooth(d / ARRIVE));
      }
      // in the gap before the next section
      if (i + 1 < b.length && focus > b[i][1] && focus < b[i + 1][0]) {
        var g0 = b[i][1], g1 = b[i + 1][0];
        var leave = dir > 0 ? focus - g0 : g1 - focus;
        var arrive = dir > 0 ? g1 - focus : focus - g0;
        var m = mix(SLOW, BOOST, smooth(arrive / Math.min(RAMP_IN, (g1 - g0) * 0.6)));
        return mix(1, m, smooth(leave / RAMP_OUT));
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
    // each step is scaled by the speed at the place it lands from, so a fast flick brakes too
    target = Math.max(0, Math.min(max, target + dy * multiplier(target, dy > 0 ? 1 : -1)));
    if (rm.matches) { window.scrollTo({ top: target, left: 0, behavior: 'instant' }); lastSet = window.pageYOffset; running = false; return; }
    if (!running) { running = true; last = performance.now(); window.requestAnimationFrame(frame); }
  }

  window.addEventListener('wheel', onWheel, { passive: false });
  ['keydown', 'pointerdown', 'touchstart'].forEach(function (t) {
    window.addEventListener(t, stop, { passive: true });
  });
})();
