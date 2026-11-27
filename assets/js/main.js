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
     Hero: a growing vascular network (blood vessels in red, lymphatics
     in teal) drawn on canvas, with a slow pulse travelling outward.
     ------------------------------------------------------------------ */
  var canvas = document.getElementById('network');
  if (canvas && canvas.getContext) network(canvas);

  function network(canvas) {
    var ctx = canvas.getContext('2d');
    var base = document.createElement('canvas');
    var bctx = base.getContext('2d');
    var W = 0, H = 0, DPR = 1, segs = [], maxT = 1;
    var start = 0, raf = 0, visible = true, grown = false;
    var GROW = 3600; // ms
    var seed = 7;
    function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
    function r(a, b) { return a + rnd() * (b - a); }

    var COL = [
      { core: 'rgba(226, 78, 160, A)', glow: 'rgba(255, 170, 220, A)' },
      { core: 'rgba(240, 180, 60, A)', glow: 'rgba(255, 228, 150, A)' }
    ];
    function col(kind, part, a) { return COL[kind][part].replace('A', a.toFixed(3)); }

    function build() {
      seed = 7;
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
      var stack = roots.map(function (p) { return { x: p.x, y: p.y, a: p.a, w: p.w, kind: p.kind, t: 0 }; });
      var limit = Math.min(4200, Math.round(W * H / 260));
      while (stack.length && segs.length < limit) {
        var p = stack.shift();
        var len = r(12, 22);
        var a = p.a + r(-0.32, 0.32);
        var x2 = p.x + Math.cos(a) * len, y2 = p.y + Math.sin(a) * len;
        segs.push({ x1: p.x, y1: p.y, x2: x2, y2: y2, w: p.w, kind: p.kind, t: p.t });
        if (x2 < -30 || x2 > W + 30 || y2 < -30 || y2 > H + 30) continue;
        var w = p.w * (p.kind ? 0.982 : 0.986);
        if (w < 0.55) continue;
        var t = p.t + len;
        if (rnd() < (p.kind ? 0.10 : 0.085)) {
          var s = rnd() < 0.5 ? 1 : -1;
          stack.push({ x: x2, y: y2, a: a + s * r(0.55, 1.05), w: w * 0.7, kind: p.kind, t: t });
          stack.push({ x: x2, y: y2, a: a - s * r(0.08, 0.3), w: w * 0.88, kind: p.kind, t: t });
        } else {
          stack.push({ x: x2, y: y2, a: a, w: w, kind: p.kind, t: t });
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

    function drawBase(limitT) {
      bctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      bctx.clearRect(0, 0, W, H);
      bctx.lineCap = 'round';
      for (var i = 0; i < segs.length; i++) {
        var s = segs[i];
        if (s.t > limitT) continue;
        var a = s.kind ? 0.5 : 0.62;
        stroke(bctx, s, col(s.kind, 'core', a * (0.55 + 0.45 * Math.min(1, s.w / 4))));
      }
    }

    function resize() {
      var rect = canvas.getBoundingClientRect();
      W = Math.max(1, Math.round(rect.width));
      H = Math.max(1, Math.round(rect.height));
      DPR = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = base.width = W * DPR;
      canvas.height = base.height = H * DPR;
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
