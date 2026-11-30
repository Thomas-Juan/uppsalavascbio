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
     Timeline: arrow buttons and drag to scroll
     ------------------------------------------------------------------ */
  var tl = document.querySelector('.tl-scroll');
  if (tl) {
    var prev = document.querySelector('.tl-prev'), next = document.querySelector('.tl-next');
    var updateNav = function () {
      if (!prev || !next) return;
      prev.disabled = tl.scrollLeft < 4;
      next.disabled = tl.scrollLeft > tl.scrollWidth - tl.clientWidth - 4;
    };
    var by = function (dir) { tl.scrollBy({ left: dir * Math.max(352, tl.clientWidth * 0.6), behavior: reduceMotion ? 'auto' : 'smooth' }); };
    if (prev) prev.addEventListener('click', function () { by(-1); });
    if (next) next.addEventListener('click', function () { by(1); });
    tl.addEventListener('scroll', updateNav, { passive: true });
    window.addEventListener('resize', updateNav);
    updateNav();
    var detail = document.querySelector('.tl-detail');
    var items = Array.prototype.slice.call(tl.querySelectorAll('.tl-item'));
    var show = function (li) {
      if (!detail || !li) return;
      items.forEach(function (x) { x.classList.toggle('on', x === li); });
      detail.classList.toggle('u', li.classList.contains('u'));
      detail.innerHTML = '<span class="when">' + li.querySelector('.tl-mark b').textContent + ' · ' + li.querySelector('.tl-tag').textContent +
        '</span><b>' + li.querySelector('h3').innerHTML + '.</b> ' + li.querySelector('p').innerHTML;
    };
    items.forEach(function (li) {
      li.addEventListener('mouseenter', function () { show(li); });
      li.querySelector('.tl-card').addEventListener('focus', function () { show(li); });
      li.addEventListener('click', function () { show(li); });
    });
    show(items[items.length - 1]);

    // Show or hide the Uppsala and field events. Visible events alternate
    // above and below the axis whatever the filter.
    var toggles = Array.prototype.slice.call(document.querySelectorAll('.tl-legend [data-tl]'));
    var layout = function () {
      var on = {};
      toggles.forEach(function (b) { on[b.getAttribute('data-tl')] = b.getAttribute('aria-pressed') === 'true'; });
      var k = 0, last = null, current = null;
      items.forEach(function (li) {
        var vis = li.classList.contains('u') ? on.u !== false : on.f !== false;
        li.hidden = !vis;
        if (!vis) return;
        li.classList.toggle('down', k++ % 2 === 1);
        last = li;
        if (li.classList.contains('on')) current = li;
      });
      if (!current) show(last);
      updateNav();
    };
    toggles.forEach(function (b) {
      b.addEventListener('click', function () {
        var pressed = b.getAttribute('aria-pressed') === 'true';
        // Keep at least one category on: switching off the last one shows the other.
        var others = toggles.filter(function (o) { return o !== b && o.getAttribute('aria-pressed') === 'true'; });
        if (pressed && !others.length) toggles.forEach(function (o) { if (o !== b) o.setAttribute('aria-pressed', 'true'); });
        b.setAttribute('aria-pressed', String(!pressed));
        layout();
      });
    });
    layout();

    var down = false, x0 = 0, s0 = 0, moved = false;
    tl.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'mouse') return; down = true; moved = false; x0 = e.clientX; s0 = tl.scrollLeft; });
    window.addEventListener('pointermove', function (e) {
      if (!down) return;
      if (Math.abs(e.clientX - x0) > 4) { moved = true; tl.classList.add('dragging'); }
      tl.scrollLeft = s0 - (e.clientX - x0);
    });
    window.addEventListener('pointerup', function () { down = false; tl.classList.remove('dragging'); });
    tl.addEventListener('click', function (e) { if (moved) { e.preventDefault(); moved = false; } }, true);
  }

  /* Year in footer */
  var y = document.getElementById('year');
  if (y) y.textContent = new Date().getFullYear();
})();
