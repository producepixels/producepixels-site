(function () {
  var still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var small = matchMedia('(max-width: 600px)').matches;
  var box = document.querySelector('dialog');
  function play(v) { var p = v.play(); if (p) p.catch(function () {}); }

  /* Clips are 4K. Phones, slow connections and devices that can't decode 4K get 1080p */
  var net = navigator.connection || {};
  var light = small || !!net.saveData || /2g|3g/.test(net.effectiveType || '');
  var av1 = false, main = null, stalled = 0, front = null, running = !still, inView = true, wall = [];
  function file(base, hasAv1) { return base + (light ? '-sm' : hasAv1 && av1 ? '-av1' : '') + '.mp4'; }
  function ask(codec) {
    return navigator.mediaCapabilities.decodingInfo({ type: 'file', video: {
      contentType: 'video/mp4; codecs="' + codec + '"', width: 3840, height: 2160, bitrate: 24000000, framerate: 60
    } }).catch(function () { return {}; });
  }
  var checked = light || !navigator.mediaCapabilities ? Promise.resolve()
    : Promise.all([ask('avc1.640034'), ask('av01.0.13M.10')]).then(function (r) {
      if (r[0].supported === false || (r[0].smooth === false && !r[0].powerEfficient)) light = true;
      av1 = !!(r[1].supported && r[1].powerEfficient);
    });
  function onScreen(v) { main = v; stalled = 0; }
  /* An AV1 copy that fails to open falls back to H.264 */
  document.addEventListener('error', function (e) {
    var v = e.target;
    if (v.tagName === 'VIDEO' && /-av1\.mp4$/.test(v.src)) { av1 = false; v.src = v.src.replace('-av1.mp4', '.mp4'); play(v); }
  }, true);
  setInterval(function () {
    if (light || !main || main.paused || document.hidden || main.readyState >= 3) return;
    if (++stalled < (main.currentTime > 0 ? 6 : 14)) return;
    light = true;
    var t = main.currentTime;
    main.src = main.src.replace(/(-av1)?\.mp4$/, '-sm.mp4');
    main.currentTime = t;
    play(main);
  }, 500);
  /* Nothing plays behind the open viewer */
  function hold(on) {
    if (front) { if (on || !running || !inView) front.pause(); else play(front); }
    wall.forEach(function (v) { if (on || !v.seen) v.pause(); else play(v); });
  }

  /* Home: click a clip and it cuts in on the next beat */
  var screen = document.querySelector('.screen');
  if (screen) {
    var clips = [].slice.call(document.querySelectorAll('.clip'));
    var vids = [].slice.call(screen.querySelectorAll('video'));
    var label = document.getElementById('now');
    var pause = document.getElementById('pause');
    var show = document.querySelector('.show');
    var root = document.documentElement;
    var live = clips[0], back = vids[1], next = null;
    front = vids[0];

    var src = function (c) {
      var base = '/media/loops/' + c.dataset.clip;
      return small ? base + '-ph.mp4' : file(base, 'av1' in c.dataset);
    };
    var beat = function (c) { return 60 / Number(c.dataset.bpm); };
    var setPause = function () { pause.textContent = running ? 'Pause' : 'Play'; };

    var cut = function () {
      var old = front;
      front = back; back = old;
      front.classList.add('on'); back.classList.remove('on'); back.pause();
      live.setAttribute('aria-pressed', 'false');
      live.querySelector('.bar').style.transform = '';
      live = next; next = null;
      live.classList.remove('armed');
      live.setAttribute('aria-pressed', 'true');
      root.style.setProperty('--live', live.dataset.color);
      root.style.setProperty('--on', live.dataset.on);
      document.body.toggleAttribute('data-dark', live.dataset.on === '#ffffff');
      label.textContent = live.dataset.note;
      onScreen(front);
      if (running) play(front);
    };

    var launch = function (c) {
      if (c === live && !next) return;
      if (next) next.classList.remove('armed');
      if (c === live) { next = null; return; }
      next = c;
      c.classList.add('armed');
      back.poster = '/media/loops/' + c.dataset.clip + '.webp';
      back.src = src(c);
      back.load();
      if (!light) setTimeout(function () {
        if (next !== c || light || back.readyState >= 3) return;
        light = true;
        back.src = src(c);
        back.load();
      }, 8000);
    };

    var last = 0;
    var tick = function () {
      var t = front.currentTime, b = beat(live);
      var onBeat = Math.floor(t / b) !== Math.floor(last / b);
      last = t;
      if (next && (back.readyState >= 3) && (onBeat || front.paused)) { cut(); last = 0; }
      if (front.duration) live.querySelector('.bar').style.transform = 'scaleX(' + front.currentTime / front.duration + ')';
      requestAnimationFrame(tick);
    };

    clips.forEach(function (c) { c.addEventListener('click', function () { launch(c); }); });
    document.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
      var n = Number(e.key);
      if (n >= 1 && n <= clips.length) launch(clips[n - 1]);
    });
    pause.addEventListener('click', function () {
      running = !running;
      if (running) play(front); else front.pause();
      setPause();
    });
    new IntersectionObserver(function (en) {
      inView = en[0].isIntersecting;
      if (!running || !front.src) return;
      if (inView) play(front); else front.pause();
    }).observe(show);

    checked.then(function () {
      front.src = src(live);
      onScreen(front);
      if (running) play(front);
    });
    setPause();
    requestAnimationFrame(tick);
  }

  /* Loops on the wall play only while they are in view */
  wall = [].slice.call(document.querySelectorAll('video[data-src]'));
  if (wall.length && !still) {
    var seen = new IntersectionObserver(function (list) {
      list.forEach(function (e) {
        var v = e.target;
        v.seen = e.isIntersecting;
        if (box && box.open) return;
        if (v.seen) { if (!v.src) v.src = v.dataset.src; play(v); } else v.pause();
      });
    }, { rootMargin: '80px' });
    wall.forEach(function (v) { seen.observe(v); });
  }

  /* Viewer */
  var pieces = [].slice.call(document.querySelectorAll('.piece'));
  if (box && pieces.length && box.showModal) {
    var view = box.querySelector('.view'), text = box.querySelector('p'), at = 0;
    var open = function (i) {
      at = (i + pieces.length) % pieces.length;
      var a = pieces[at], m;
      if (/\.mp4$/.test(a.getAttribute('href'))) {
        m = document.createElement('video');
        m.muted = true; m.loop = true; m.playsInline = true; m.controls = still;
        m.poster = a.getAttribute('href').replace('.mp4', '.webp');
      } else { m = document.createElement('img'); m.alt = a.querySelector('[data-alt], img').getAttribute('alt') || ''; }
      m.src = m.play ? file(a.getAttribute('href').replace('.mp4', ''), 'av1' in a.dataset) : a.getAttribute('href');
      view.replaceChildren(m);
      if (m.play && !still) play(m);
      var cap = a.parentNode.querySelector('figcaption');
      text.innerHTML = cap ? cap.innerHTML : '';
      if (!box.open) { box.showModal(); hold(true); }
      onScreen(m.play ? m : null);
    };
    pieces.forEach(function (a, i) {
      a.addEventListener('click', function (e) {
        if (e.ctrlKey || e.metaKey || e.shiftKey) return;
        e.preventDefault(); open(i);
      });
    });
    box.querySelector('[data-prev]').addEventListener('click', function () { open(at - 1); });
    box.querySelector('[data-next]').addEventListener('click', function () { open(at + 1); });
    box.querySelector('[data-close]').addEventListener('click', function () { box.close(); });
    box.addEventListener('click', function (e) { if (e.target === view) box.close(); });
    box.addEventListener('close', function () { view.replaceChildren(); onScreen(front); hold(false); pieces[at].focus(); });
    box.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') open(at - 1);
      if (e.key === 'ArrowRight') open(at + 1);
    });
  }

  /* Contact: links can pick the subject */
  var about = document.getElementById('about');
  if (about && /[?&]about=pack/.test(location.search)) about.value = 'Loop pack news';
})();
