/* Uppsala VascBio — site script. No dependencies. */
(function () {
  'use strict';

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ------------------------------------------------------------------
     Header: shadow once scrolled, mobile menu, active section
     ------------------------------------------------------------------ */
  var header = document.querySelector('.site-header');
  var toggle = document.querySelector('.nav-toggle');
  var menu = document.getElementById('menu');

  function onScroll() {
    if (header) header.classList.toggle('scrolled', window.scrollY > 8);
    markActive();
  }

  if (toggle && menu) {
    toggle.addEventListener('click', function () {
      var open = toggle.getAttribute('aria-expanded') === 'true';
      toggle.setAttribute('aria-expanded', String(!open));
      menu.classList.toggle('open', !open);
    });
    menu.addEventListener('click', function (e) {
      if (e.target.closest('a')) {
        toggle.setAttribute('aria-expanded', 'false');
        menu.classList.remove('open');
      }
    });
  }

  var links = Array.prototype.slice.call(document.querySelectorAll('#menu a[href^="#"]'));
  var sections = links
    .map(function (a) { return document.querySelector(a.getAttribute('href')); })
    .filter(Boolean);

  // The active section is the last one whose top has passed a line just under the header.
  function markActive() {
    var line = (header ? header.offsetHeight : 0) + 24;
    var current = null;
    sections.forEach(function (s) { if (s.getBoundingClientRect().top <= line) current = s; });
    links.forEach(function (a) {
      var on = current && a.getAttribute('href') === '#' + current.id;
      a.classList.toggle('active', !!on);
      if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
    });
  }

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', markActive);
  onScroll();

  /* ------------------------------------------------------------------
     Reveal on scroll
     ------------------------------------------------------------------ */
  var reveal = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && !reduceMotion) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    reveal.forEach(function (el) { io.observe(el); });
  } else {
    reveal.forEach(function (el) { el.classList.add('in'); });
  }

  /* ------------------------------------------------------------------
     Count-up figures
     ------------------------------------------------------------------ */
  var counters = document.querySelectorAll('[data-count]');
  function runCount(el) {
    var end = parseInt(el.getAttribute('data-count'), 10);
    if (reduceMotion || !end) { el.textContent = el.getAttribute('data-count'); return; }
    var t0 = null, dur = 1300;
    function step(ts) {
      if (!t0) t0 = ts;
      var k = Math.min(1, (ts - t0) / dur);
      k = 1 - Math.pow(1 - k, 3);
      el.textContent = Math.round(end * k);
      if (k < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  if ('IntersectionObserver' in window) {
    var co = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { runCount(en.target); co.unobserve(en.target); }
      });
    }, { threshold: 0.6 });
    counters.forEach(function (el) { co.observe(el); });
  }

  /* ------------------------------------------------------------------
     Group filter (by research theme)
     ------------------------------------------------------------------ */
  var chips = document.querySelectorAll('.filter [data-theme]');
  var cards = document.querySelectorAll('.group[data-themes]');
  chips.forEach(function (chip) {
    chip.addEventListener('click', function () {
      var theme = chip.getAttribute('data-theme');
      chips.forEach(function (c) { c.setAttribute('aria-pressed', String(c === chip)); });
      cards.forEach(function (card) {
        var show = theme === 'all' || card.getAttribute('data-themes').split(' ').indexOf(theme) >= 0;
        card.hidden = !show;
      });
    });
  });

  // Theme cards link to the filtered group list.
  document.querySelectorAll('[data-show-theme]').forEach(function (a) {
    a.addEventListener('click', function () {
      var chip = document.querySelector('.filter [data-theme="' + a.getAttribute('data-show-theme') + '"]');
      if (chip) chip.click();
    });
  });

  /* ------------------------------------------------------------------
     Group details dialog
     ------------------------------------------------------------------ */
  var dialog = document.getElementById('group-dialog');
  var dialogBody = dialog && dialog.querySelector('.dialog-body');
  function openGroup(id) {
    var tpl = document.getElementById('detail-' + id);
    if (!dialog || !tpl) return;
    dialogBody.innerHTML = '';
    dialogBody.appendChild(tpl.content.cloneNode(true));
    if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
    dialog.querySelector('.dialog-close').focus();
    if (history.replaceState) history.replaceState(null, '', '#group-' + id);
  }
  function closeGroup() {
    if (!dialog) return;
    if (dialog.open) dialog.close();
  }
  document.querySelectorAll('[data-group]').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      openGroup(btn.getAttribute('data-group'));
    });
  });
  if (dialog) {
    dialog.querySelector('.dialog-close').addEventListener('click', closeGroup);
    dialog.addEventListener('click', function (e) { if (e.target === dialog) closeGroup(); });
    dialog.addEventListener('close', function () {
      if (location.hash.indexOf('#group-') === 0 && history.replaceState) {
        history.replaceState(null, '', '#groups');
      }
    });
    var m = location.hash.match(/^#group-([\w-]+)$/);
    if (m) openGroup(m[1]);
  }

  /* ------------------------------------------------------------------
     News: show more
     ------------------------------------------------------------------ */
  var more = document.getElementById('news-more');
  if (more) {
    more.addEventListener('click', function () {
      document.querySelectorAll('.news-item.extra').forEach(function (el) { el.hidden = false; });
      more.hidden = true;
    });
  }

  /* ------------------------------------------------------------------
     Hero: a growing vascular network drawn on canvas like a multichannel
     fluorescence image: blood vessels (magenta), lymphatics with valves
     (gold) and mural cells wrapping the larger blood vessels (cyan).
     Each channel is drawn on its own layer and merged additively, so
     overlaps mix as in a microscope composite. A slow pulse travels
     outward once the network has grown.
     ------------------------------------------------------------------ */
  var canvas = document.getElementById('network');
  if (canvas && canvas.getContext) network(canvas);

  function network(canvas) {
    var ctx = canvas.getContext('2d');
    var base = document.createElement('canvas');
    var bctx = base.getContext('2d');
    var layer = document.createElement('canvas'); // one channel at a time
    var lctx = layer.getContext('2d');
    var W = 0, H = 0, DPR = 1, segs = [], maxT = 1;
    var start = 0, raf = 0, visible = true, grown = false;
    var GROW = 3600; // ms
    var seed = 7, seed2 = 11;
    function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
    function r(a, b) { return a + rnd() * (b - a); }
    // Separate stream for channel details, so the network keeps its shape.
    function rnd2() { seed2 = (seed2 * 16807) % 2147483647; return (seed2 - 1) / 2147483646; }
    function q(a, b) { return a + rnd2() * (b - a); }

    var COL = [
      { core: 'rgba(226, 78, 160, A)', glow: 'rgba(255, 170, 220, A)' },
      { core: 'rgba(240, 180, 60, A)', glow: 'rgba(255, 228, 150, A)' },
      { core: 'rgba(84, 196, 232, A)', glow: 'rgba(170, 230, 255, A)' }
    ];
    function col(kind, part, a) { return COL[kind][part].replace('A', a.toFixed(3)); }

    function build() {
      seed = 7; seed2 = 11;
      segs = [];
      var roots = [];
      var n = Math.max(3, Math.round(W / 380));
      var i;
      for (i = 0; i < n; i++) {
        roots.push({ x: W * (0.38 + 0.62 * (i + r(0.1, 0.9)) / n), y: H + 12, a: -Math.PI / 2 + r(-0.45, 0.45), w: r(6.5, 9), kind: 0 });
      }
      roots.push({ x: W + 12, y: H * r(0.25, 0.6), a: Math.PI + r(-0.3, 0.3), w: r(6, 8), kind: 0 });
      var m = Math.max(2, n - 1);
      for (i = 0; i < m; i++) {
        roots.push({ x: W * (0.42 + 0.58 * (i + r(0.1, 0.9)) / m), y: -12, a: Math.PI / 2 + r(-0.5, 0.5), w: r(3.5, 5), kind: 1 });
      }
      // Roughly every other blood vessel trunk is an artery, wrapped in mural cells.
      var stack = roots.map(function (p) {
        return { x: p.x, y: p.y, a: p.a, w: p.w, kind: p.kind, t: 0, m: !p.kind && rnd2() < 0.6, v: q(10, 50) };
      });
      var limit = Math.min(4200, Math.round(W * H / 260));
      while (stack.length && segs.length < limit) {
        var p = stack.shift();
        var len = r(12, 22);
        var a = p.a + r(-0.32, 0.32);
        var x2 = p.x + Math.cos(a) * len, y2 = p.y + Math.sin(a) * len;
        var seg = { x1: p.x, y1: p.y, x2: x2, y2: y2, a: a, w: p.w, kind: p.kind, t: p.t, m: p.m && p.w > 2.6, valve: false };
        // Collecting lymphatics carry a valve every few vessel diameters.
        var v = p.v - len;
        if (p.kind && p.w > 1.9 && v <= 0) { seg.valve = true; v = q(60, 105); }
        segs.push(seg);
        if (x2 < -30 || x2 > W + 30 || y2 < -30 || y2 > H + 30) continue;
        var w = p.w * (p.kind ? 0.982 : 0.986);
        if (w < 0.55) continue;
        var t = p.t + len;
        if (rnd() < (p.kind ? 0.10 : 0.085)) {
          var s = rnd() < 0.5 ? 1 : -1;
          stack.push({ x: x2, y: y2, a: a + s * r(0.55, 1.05), w: w * 0.7, kind: p.kind, t: t, m: seg.m && rnd2() < 0.5, v: q(20, 70) });
          stack.push({ x: x2, y: y2, a: a - s * r(0.08, 0.3), w: w * 0.88, kind: p.kind, t: t, m: seg.m, v: v });
        } else {
          stack.push({ x: x2, y: y2, a: a, w: w, kind: p.kind, t: t, m: seg.m, v: v });
        }
      }
      maxT = 1;
      segs.forEach(function (s) { if (s.t > maxT) maxT = s.t; });
    }

    function stroke(c, s, color, extra) {
      c.strokeStyle = color;
      c.lineWidth = s.w + (extra || 0);
      c.beginPath(); c.moveTo(s.x1, s.y1); c.lineTo(s.x2, s.y2); c.stroke();
    }

    // A lymphatic valve: the vessel widens into a sinus, and two leaflets
    // run from the wall towards the centre, pointing downstream (towards
    // the collecting trunk, i.e. back along the direction of growth).
    function valve(c, s) {
      var ux = Math.cos(s.a), uy = Math.sin(s.a), nx = -uy, ny = ux;
      var w = Math.max(s.w, 3.4), cx = s.x2 - ux * w * 0.4, cy = s.y2 - uy * w * 0.4;
      c.fillStyle = col(1, 'core', 0.42);
      c.beginPath();
      c.ellipse(cx, cy, w * 1.25, w * 0.95, s.a, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = col(1, 'glow', 0.95);
      c.lineWidth = Math.max(0.9, w * 0.26);
      c.lineCap = 'round';
      c.beginPath();
      for (var k = -1; k <= 1; k += 2) {
        c.moveTo(cx + ux * w * 0.75 + k * nx * w * 0.78, cy + uy * w * 0.75 + k * ny * w * 0.78);
        c.quadraticCurveTo(cx + k * nx * w * 0.55, cy + k * ny * w * 0.55,
          cx - ux * w * 0.55 + k * nx * w * 0.1, cy - uy * w * 0.55 + k * ny * w * 0.1);
      }
      c.stroke();
    }

    // Draw one channel onto the layer, then add it to the merged image.
    function channel(kind, limitT) {
      lctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      lctx.clearRect(0, 0, W, H);
      var i, s;
      if (kind === 2) {
        // Mural cells: rings around the vessel, slightly wider than it and
        // set a little off-centre, so they only partly overlap the vessel.
        lctx.lineCap = 'butt';
        for (i = 0; i < segs.length; i++) {
          s = segs[i];
          if (!s.m || s.t > limitT) continue;
          var off = s.w * 0.18, ox = -Math.sin(s.a) * off, oy = Math.cos(s.a) * off;
          lctx.setLineDash([1.7, 1.5]);
          lctx.lineDashOffset = -s.t;
          lctx.strokeStyle = col(2, 'core', 0.4 * Math.min(1, s.w / 5 + 0.3));
          lctx.lineWidth = s.w * 1.35;
          lctx.beginPath(); lctx.moveTo(s.x1 + ox, s.y1 + oy); lctx.lineTo(s.x2 + ox, s.y2 + oy); lctx.stroke();
        }
        lctx.setLineDash([]);
      } else {
        lctx.lineCap = 'round';
        var a0 = kind ? 0.5 : 0.62;
        for (i = 0; i < segs.length; i++) {
          s = segs[i];
          if (s.kind !== kind || s.t > limitT) continue;
          stroke(lctx, s, col(kind, 'core', a0 * (0.55 + 0.45 * Math.min(1, s.w / 4))));
        }
        if (kind === 1) {
          for (i = 0; i < segs.length; i++) {
            s = segs[i];
            if (s.valve && s.t + 20 <= limitT) valve(lctx, s);
          }
        }
      }
      bctx.drawImage(layer, 0, 0);
    }

    function drawBase(limitT) {
      bctx.setTransform(1, 0, 0, 1, 0, 0);
      bctx.globalCompositeOperation = 'source-over';
      bctx.clearRect(0, 0, base.width, base.height);
      bctx.globalCompositeOperation = 'lighter';
      channel(0, limitT);
      channel(2, limitT);
      channel(1, limitT);
      bctx.globalCompositeOperation = 'source-over';
    }

    function resize() {
      var rect = canvas.getBoundingClientRect();
      W = Math.max(1, Math.round(rect.width));
      H = Math.max(1, Math.round(rect.height));
      DPR = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = base.width = layer.width = W * DPR;
      canvas.height = base.height = layer.height = H * DPR;
      build();
      if (grown || reduceMotion) { grown = true; drawBase(Infinity); }
      paint(performance.now());
    }

    function paint(now) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      var el = now - start;
      if (!grown) {
        var k = Math.min(1, el / GROW);
        k = 1 - Math.pow(1 - k, 2.2);
        drawBase(k * maxT);
        if (k >= 1) grown = true;
      }
      ctx.drawImage(base, 0, 0);
      if (!grown || reduceMotion) return;
      // A soft pulse that travels from the roots outward.
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      ctx.lineCap = 'round';
      var period = 5200, band = 90;
      var phase = ((el - GROW) % period) / period * (maxT + band * 2) - band;
      for (var i = 0; i < segs.length; i++) {
        var s = segs[i];
        var d = Math.abs(s.t - phase);
        if (d > band) continue;
        var a = (1 - d / band);
        stroke(ctx, s, col(s.kind, 'glow', 0.55 * a * a), 0.6);
      }
    }

    function loop(now) {
      raf = 0;
      if (!visible || document.hidden) return;
      paint(now);
      if (!reduceMotion) raf = requestAnimationFrame(loop);
    }
    function kick() { if (!raf && visible && !document.hidden && !reduceMotion) raf = requestAnimationFrame(loop); }

    start = performance.now();
    resize();
    var rt = 0;
    window.addEventListener('resize', function () {
      clearTimeout(rt);
      rt = setTimeout(resize, 150);
    });
    document.addEventListener('visibilitychange', kick);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (en) { visible = en[0].isIntersecting; kick(); }).observe(canvas);
    }
    kick();
  }

  /* ------------------------------------------------------------------
     Timeline: a snake of rows (left to right, then right to left) joined
     by a line that turns at the ends. By default only the key events show.
     ------------------------------------------------------------------ */
  var tlWrap = document.querySelector('.tl-wrap');
  if (tlWrap) {
    var ol = tlWrap.querySelector('.tl');
    var items = Array.prototype.slice.call(ol.querySelectorAll('.tl-item'));
    var toggles = Array.prototype.slice.call(document.querySelectorAll('.tl-legend [data-tl]'));
    var more = document.querySelector('.tl-more');
    var expanded = false, pinned = null;

    var NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'tl-line');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = '<defs><linearGradient id="tl-grad" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="100"><stop offset="0" stop-color="#b02a78"/><stop offset="1" stop-color="#e0a325"/></linearGradient></defs><path d=""/>';
    tlWrap.insertBefore(svg, ol);
    var pathEl = svg.querySelector('path'), grad = svg.querySelector('linearGradient');

    var columns = function () {
      var pad = parseFloat(window.getComputedStyle(ol).paddingLeft) || 0;
      var inner = ol.clientWidth - 2 * pad, min = window.innerWidth <= 700 ? 120 : 176, gap = 16;
      return Math.max(2, Math.min(5, Math.floor((inner + gap) / (min + gap))));
    };

    // The line passes through every visible dot in order, and turns outside the cards at each end of a row.
    var draw = function () {
      var vis = items.filter(function (li) { return !li.hidden; });
      var wr = tlWrap.getBoundingClientRect();
      var W = tlWrap.clientWidth, H = tlWrap.clientHeight;
      svg.setAttribute('width', W); svg.setAttribute('height', H); svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      grad.setAttribute('y2', H);
      if (!vis.length) { pathEl.setAttribute('d', ''); return; }
      var pad = parseFloat(window.getComputedStyle(ol).paddingLeft) || 0;
      var xl = pad / 2, xr = W - pad / 2, R = Math.max(6, Math.min(14, pad / 2 - 2));
      var rows = [];
      vis.forEach(function (li) {
        var r = li.querySelector('.tl-mark i').getBoundingClientRect();
        var row = parseInt(li.style.gridRow, 10) - 1;
        (rows[row] = rows[row] || []).push({ x: r.left + r.width / 2 - wr.left, y: r.top + r.height / 2 - wr.top });
      });
      var d = '', n = rows.length;
      rows.forEach(function (pts, r) {
        var right = r % 2 === 0, y = pts[0].y;
        if (r === 0) d += 'M' + (pts[0].x - 18).toFixed(1) + ' ' + y.toFixed(1);
        if (r < n - 1) {
          var y2 = rows[r + 1][0].y, xe = right ? xr : xl, s = right ? 1 : 0, k = right ? -R : R;
          d += 'H' + (xe + k).toFixed(1) + 'A' + R + ' ' + R + ' 0 0 ' + s + ' ' + xe.toFixed(1) + ' ' + (y + R).toFixed(1) +
               'V' + (y2 - R).toFixed(1) + 'A' + R + ' ' + R + ' 0 0 ' + s + ' ' + (xe + k).toFixed(1) + ' ' + y2.toFixed(1);
        } else {
          d += 'H' + (pts[pts.length - 1].x + (right ? 18 : -18)).toFixed(1);
        }
      });
      pathEl.setAttribute('d', d);
    };

    var layout = function () {
      var on = {};
      toggles.forEach(function (b) { on[b.getAttribute('data-tl')] = b.getAttribute('aria-pressed') === 'true'; });
      var pool = items.filter(function (li) { return li.classList.contains('u') ? on.u !== false : on.f !== false; });
      var keys = pool.filter(function (li) { return li.classList.contains('key'); });
      var show = expanded || !keys.length ? pool : keys;
      items.forEach(function (li) { li.hidden = show.indexOf(li) < 0; });
      var cols = columns();
      ol.style.setProperty('--cols', cols);
      show.forEach(function (li, k) {
        var row = Math.floor(k / cols), c = k % cols;
        var col = row % 2 === 0 ? c + 1 : cols - c;
        li.style.gridRow = row + 1;
        li.style.gridColumn = col;
        li.classList.toggle('edge-l', col === 1);
        li.classList.toggle('edge-r', col === cols);
      });
      if (more) {
        more.hidden = keys.length >= pool.length || !keys.length;
        more.setAttribute('aria-expanded', String(expanded));
        more.textContent = expanded ? 'Show fewer events' : 'Show all ' + pool.length + ' events';
      }
      draw();
    };

    var setOn = function (li) { items.forEach(function (x) { x.classList.toggle('on', x === li); }); };
    items.forEach(function (li) {
      li.addEventListener('mouseenter', function () { if (!pinned) setOn(li); });
      li.addEventListener('mouseleave', function () { if (!pinned) setOn(null); });
      li.addEventListener('focusin', function () { setOn(li); });
      li.addEventListener('focusout', function (e) { if (!li.contains(e.relatedTarget) && pinned !== li) setOn(null); });
      li.addEventListener('click', function (e) {
        if (e.target.closest('a')) return;
        pinned = pinned === li ? null : li;
        setOn(pinned);
      });
    });
    document.addEventListener('click', function (e) { if (!e.target.closest('.tl-item')) { pinned = null; setOn(null); } });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { pinned = null; setOn(null); } });

    toggles.forEach(function (b) {
      b.addEventListener('click', function () {
        var pressed = b.getAttribute('aria-pressed') === 'true';
        // Keep at least one category on: switching off the last one shows the other.
        var others = toggles.filter(function (o) { return o !== b && o.getAttribute('aria-pressed') === 'true'; });
        if (pressed && !others.length) toggles.forEach(function (o) { if (o !== b) o.setAttribute('aria-pressed', 'true'); });
        b.setAttribute('aria-pressed', String(!pressed));
        pinned = null; setOn(null);
        layout();
      });
    });
    if (more) more.addEventListener('click', function () { expanded = !expanded; pinned = null; setOn(null); layout(); });

    var queued = false;
    var relayout = function () { if (queued) return; queued = true; window.requestAnimationFrame(function () { queued = false; layout(); }); };
    window.addEventListener('resize', relayout);
    if (window.ResizeObserver) new ResizeObserver(relayout).observe(ol);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(relayout);
    layout();
  }

  /* ------------------------------------------------------------------
     Invited speakers: pick a city on the map to see who visited from there
     ------------------------------------------------------------------ */
  (function () {
    var map = document.querySelector('.spk-map');
    var panel = document.getElementById('spk-panel');
    if (!map || !panel) return;
    var cities = Array.prototype.slice.call(map.querySelectorAll('.spk-city'));
    var rows = Array.prototype.slice.call(document.querySelectorAll('.spk-all li[data-city]'));
    var first = panel.innerHTML;
    function pick(c) {
      cities.forEach(function (x) { x.classList.toggle('on', x === c); });
      var id = c.getAttribute('data-city');
      var list = rows.filter(function (li) { return li.getAttribute('data-city') === id; });
      panel.innerHTML = '<h4>' + c.getAttribute('data-name') + '</h4><ul>' + list.map(function (li) {
        return '<li><b>' + li.querySelector('.n').innerHTML + '</b> <em>' + li.getAttribute('data-year') + '</em><span>' + li.querySelector('.a').innerHTML + '</span></li>';
      }).join('') + '</ul>';
    }
    cities.forEach(function (c) {
      c.addEventListener('mouseenter', function () { pick(c); });
      c.addEventListener('click', function () { pick(c); });
      c.addEventListener('focus', function () { pick(c); });
      c.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(c); } });
    });
    map.addEventListener('mouseleave', function () {
      if (!map.querySelector('.spk-city:focus')) { cities.forEach(function (x) { x.classList.remove('on'); }); panel.innerHTML = first; }
    });
  })();

  /* ------------------------------------------------------------------
     Speakers map: zoom buttons in the corner, drag to pan when zoomed in
     ------------------------------------------------------------------ */
  (function () {
    var fig = document.querySelector('.spk-map');
    var svg = fig && fig.querySelector(':scope > svg');
    var zin = fig && fig.querySelector('.spk-zoom [data-z="in"]');
    var zout = fig && fig.querySelector('.spk-zoom [data-z="out"]');
    var zreset = fig && fig.querySelector('.spk-zoom [data-z="reset"]');
    if (!svg || !zin || !zout || !zreset) return;
    var vb = svg.viewBox.baseVal, W = vb.width, H = vb.height;
    var MAX = 8, STEP = 1.7;
    var z = 1, cx = W / 2, cy = H / 2, anim = 0;

    function apply() {
      var w = W / z, h = H / z;
      cx = Math.max(w / 2, Math.min(W - w / 2, cx));
      cy = Math.max(h / 2, Math.min(H - h / 2, cy));
      svg.setAttribute('viewBox', (cx - w / 2).toFixed(2) + ' ' + (cy - h / 2).toFixed(2) + ' ' + w.toFixed(2) + ' ' + h.toFixed(2));
      svg.style.setProperty('--inv', (1 / z).toFixed(4));
      svg.classList.toggle('zoomed', z > 1.001);
      zin.disabled = z >= MAX - 0.001;
      zout.disabled = zreset.disabled = z <= 1.001;
    }
    function go(nz, ncx, ncy) {
      nz = Math.max(1, Math.min(MAX, nz));
      if (anim) window.cancelAnimationFrame(anim);
      if (reduceMotion) { z = nz; cx = ncx; cy = ncy; apply(); return; }
      var z0 = z, x0 = cx, y0 = cy, t0 = performance.now();
      (function step(t) {
        var k = Math.min(1, (t - t0) / 220), e = 1 - Math.pow(1 - k, 3);
        z = z0 + (nz - z0) * e; cx = x0 + (ncx - x0) * e; cy = y0 + (ncy - y0) * e;
        apply();
        if (k < 1) anim = window.requestAnimationFrame(step); else anim = 0;
      })(t0);
    }
    // "+" zooms towards the selected city, or from the whole map towards Uppsala; later steps keep the view
    zin.addEventListener('click', function () {
      var on = svg.querySelector('.spk-city.on circle.dot'), home = svg.querySelector('.spk-home circle');
      var t = on || (z <= 1.001 ? home : null);
      go(z * STEP, t ? parseFloat(t.getAttribute('cx')) : cx, t ? parseFloat(t.getAttribute('cy')) : cy);
    });
    svg.addEventListener('dblclick', function (e) {
      if (e.target.closest('.spk-city')) return;
      var r = svg.getBoundingClientRect(), w = W / z, h = H / z;
      go(z * STEP, cx - w / 2 + (e.clientX - r.left) / r.width * w, cy - h / 2 + (e.clientY - r.top) / r.height * h);
    });
    zout.addEventListener('click', function () { var nz = Math.max(1, z / STEP); go(nz, nz === 1 ? W / 2 : cx, nz === 1 ? H / 2 : cy); });
    zreset.addEventListener('click', function () { go(1, W / 2, H / 2); });

    // Scroll to zoom, anchored at the pointer. Fully zoomed out, scrolling down is left to the page so it never gets stuck here.
    svg.addEventListener('wheel', function (e) {
      var d = e.deltaY;
      if (e.deltaMode === 1) d *= 16; else if (e.deltaMode === 2) d *= 400;
      if (!d || (d > 0 && z <= 1.001)) return;
      e.preventDefault();
      if (anim) { window.cancelAnimationFrame(anim); anim = 0; }
      var nz = Math.max(1, Math.min(MAX, z * Math.exp(-d * (e.ctrlKey ? 0.01 : 0.0018))));
      var r = svg.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
      var w = W / z, h = H / z, px = cx - w / 2 + fx * w, py = cy - h / 2 + fy * h;
      var w2 = W / nz, h2 = H / nz;
      z = nz; cx = px - fx * w2 + w2 / 2; cy = py - fy * h2 + h2 / 2;
      if (z <= 1.001) { z = 1; cx = W / 2; cy = H / 2; }
      apply();
    }, { passive: false });

    // Drag to pan while zoomed in (a drag that starts on a dot is left to the dot)
    var drag = null;
    svg.addEventListener('pointerdown', function (e) {
      if (z <= 1.001 || e.target.closest('.spk-city')) return;
      drag = { x: e.clientX, y: e.clientY, cx: cx, cy: cy };
      svg.setPointerCapture(e.pointerId);
      svg.classList.add('dragging');
    });
    svg.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var r = svg.getBoundingClientRect(), s = (W / z) / r.width;
      cx = drag.cx - (e.clientX - drag.x) * s;
      cy = drag.cy - (e.clientY - drag.y) * s;
      apply();
    });
    var end = function () { drag = null; svg.classList.remove('dragging'); };
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);
    apply();
  })();

  /* ------------------------------------------------------------------
     Invited speakers list: a dropdown per year and a search box
     ------------------------------------------------------------------ */
  (function () {
    var box = document.querySelector('.spk-all');
    var q = box && box.querySelector('#spk-q');
    if (!q) return;
    var years = Array.prototype.slice.call(box.querySelectorAll('.spk-yr'));
    var items = Array.prototype.slice.call(box.querySelectorAll('li[data-year]'));
    var count = box.querySelector('.count'), empty = box.querySelector('.spk-empty');
    var plain = function (t) { return t.normalize ? t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase() : t.toLowerCase(); };
    var text = items.map(function (li) { return plain(li.textContent + ' ' + li.getAttribute('data-year')); });
    var rest = years.map(function (y) { return y.open; });
    var timer = 0;
    function apply() {
      var terms = plain(q.value).split(/\s+/).filter(Boolean), n = 0;
      items.forEach(function (li, i) {
        var show = terms.every(function (t) { return text[i].indexOf(t) > -1; });
        li.hidden = !show;
        if (show) n++;
      });
      years.forEach(function (y, i) {
        var any = y.querySelector('li:not([hidden])');
        y.hidden = !any;
        // while searching, every year with a match opens; clearing the search restores the default
        y.open = terms.length ? !!any : rest[i];
        var s = y.querySelector('summary small');
        if (s) s.textContent = '(' + y.querySelectorAll('li:not([hidden])').length + ')';
      });
      if (count) count.textContent = n + (n === 1 ? ' visit' : ' visits');
      if (empty) empty.hidden = n > 0;
    }
    q.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(apply, 120); });
  })();

  /* ------------------------------------------------------------------
     Publications dropdown: the list is fetched when the dropdown is first
     opened, then searched and filtered by group in the page
     ------------------------------------------------------------------ */
  (function () {
    var box = document.querySelector('.pubs-all[data-src]');
    if (!box) return;
    var body = box.querySelector('.pubs-body');
    var loaded = false;
    var plain = function (t) { return t.normalize ? t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase() : t.toLowerCase(); };

    function wire() {
      var sel = body.querySelector('select'), q = body.querySelector('#pubs-q');
      var items = Array.prototype.slice.call(body.querySelectorAll('li[data-groups]'));
      var heads = Array.prototype.slice.call(body.querySelectorAll('h4'));
      var count = body.querySelector('.count'), empty = body.querySelector('.pubs-empty');
      var text = items.map(function (li) { return plain(li.textContent); });
      var timer = 0;
      function apply() {
        var g = sel ? sel.value : '', terms = q ? plain(q.value).split(/\s+/).filter(Boolean) : [], n = 0;
        items.forEach(function (li, i) {
          var show = (!g || (' ' + li.getAttribute('data-groups') + ' ').indexOf(' ' + g + ' ') > -1) &&
            terms.every(function (t) { return text[i].indexOf(t) > -1; });
          li.hidden = !show;
          if (show) n++;
        });
        heads.forEach(function (h) {
          var ol = h.nextElementSibling;
          h.hidden = ol.hidden = !ol.querySelector('li:not([hidden])');
        });
        if (count) count.textContent = n + (n === 1 ? ' paper' : ' papers');
        if (empty) empty.hidden = n > 0;
      }
      if (sel) sel.addEventListener('change', apply);
      if (q) q.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(apply, 120); });
    }

    function load() {
      if (loaded) return;
      loaded = true;
      fetch(box.getAttribute('data-src'))
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); })
        .then(function (h) { body.innerHTML = h; wire(); })
        .catch(function () {
          loaded = false;
          body.innerHTML = '<p class="pubs-note">The list could not be loaded. Each group\'s own publications are in its profile above.</p>';
        });
    }
    box.addEventListener('toggle', function () { if (box.open) load(); });
    if (box.open) load();
  })();

  /* ------------------------------------------------------------------
     Downloads: say what is about to be downloaded and wait for a second click.
     Without JavaScript the buttons are ordinary links and download directly.
     ------------------------------------------------------------------ */
  (function () {
    var dlg = document.getElementById('download-dialog');
    if (!dlg || typeof dlg.showModal !== 'function') return;
    var target = null;
    Array.prototype.forEach.call(document.querySelectorAll('a[data-download]'), function (link) {
      link.addEventListener('click', function (e) {
        e.preventDefault();
        target = link;
        var size = link.getAttribute('data-size');
        // data-from names the source; an empty value leaves it out (files on this site)
        var from = link.getAttribute('data-from');
        document.getElementById('download-file').textContent =
          link.getAttribute('data-download') + (size ? ' (' + size + ')' : '') + ' will be downloaded' + (from ? ' from ' + from : '') + '.';
        var note = document.getElementById('download-note');
        note.textContent = link.getAttribute('data-note') || '';
        note.hidden = !note.textContent;
        dlg.showModal();
      });
    });
    document.getElementById('download-go').addEventListener('click', function () {
      dlg.close();
      if (target) {
        // keep the download attribute, so a PDF is saved rather than opened in the browser
        var a = document.createElement('a');
        a.href = target.href; a.download = target.getAttribute('download') || '';
        document.body.appendChild(a); a.click(); a.remove();
      }
      target = null;
    });
    document.getElementById('download-cancel').addEventListener('click', function () { target = null; dlg.close(); });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) { target = null; dlg.close(); } });
  })();

  /* Year in footer */
  var y = document.getElementById('year');
  if (y) y.textContent = new Date().getFullYear();
})();
