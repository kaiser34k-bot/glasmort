/* Glasmort — version téléphone.
   Ajoute une manette tactile à l'écran. Le jeu la voit comme une vraie manette (index 0),
   donc toute la logique de jeu d'origine reste intacte. */
(() => {
  const Q = new URLSearchParams(location.search);
  const TOUCH = Q.has('touch') || matchMedia('(pointer:coarse)').matches || ('ontouchstart' in window && navigator.maxTouchPoints > 0);
  window.GM_TOUCH = TOUCH;
  document.documentElement.classList.toggle('touch', TOUCH);
  if (!TOUCH) return;

  /* ---------- manette virtuelle ---------- */
  const N = 17, now = () => performance.now();
  const held = new Array(N).fill(0), until = new Array(N).fill(0);
  const axes = [0, 0, 0, 0];
  const pad = {
    index: 0, id: 'Manette tactile (Glasmort)', connected: true, mapping: 'standard', axes,
    buttons: Array.from({ length: N }, () => ({ pressed: false, touched: false, value: 0 })),
    timestamp: 0
  };
  function refresh() {
    const t = now();
    for (let i = 0; i < N; i++) { const on = held[i] > 0 || t < until[i]; const b = pad.buttons[i]; b.pressed = b.touched = on; b.value = on ? 1 : 0; }
    pad.timestamp = t; return pad;
  }
  const realGP = navigator.getGamepads ? navigator.getGamepads.bind(navigator) : () => [];
  navigator.getGamepads = () => {
    const out = [refresh()];
    for (const g of realGP()) if (g && g.index > 0) out[g.index] = g;
    return out;
  };
  // un appui très court doit durer au moins 3 images, sinon le jeu ne le voit pas
  const press = i => { held[i]++; until[i] = now() + 70; };
  const release = i => { held[i] = Math.max(0, held[i] - 1); };
  const tap = i => { until[i] = now() + 90; };

  /* ---------- le joueur local utilise la manette tactile ---------- */
  const fixList = list => Array.isArray(list) ? list.map(s => s && s.local && s.dev === 'kbm' ? Object.assign({}, s, { dev: 0 }) : s) : list;
  const _begin = window.beginGame;
  if (typeof _begin === 'function') window.beginGame = function (list, ...r) { return _begin.call(this, fixList(list), ...r); };

  /* regard au doigt : ajouté après la lecture normale des entrées */
  let lookX = 0, lookY = 0;
  const _poll = window.pollInputs;
  window.pollInputs = function (dt) {
    _poll.call(this, dt);
    try {
      const p = localPlayers().find(q => q.dev === 0);
      if (p && (lookX || lookY)) {
        const k = .0042 * SENS() * (1 - (p.aimK || 0) * .45) * (SET.touchSens || 1);
        p.inp.lx += lookX * k; p.inp.ly += lookY * k * .9 * (SET.invY ? -1 : 1);
      }
    } catch (e) { }
    lookX = lookY = 0;
  };

  /* ---------- premier lancement sur téléphone : style rétro + graphismes légers ---------- */
  try {
    if (!store.get('glasmort-mobile1')) {
      SET.pixel = 'leger';          // pixels rétro, encore lisibles sur un petit écran
      gfxPreset('basse'); SET.g.dyn = 1; SET.g.fps = 0;   // la résolution baisse toute seule si le téléphone rame
      store.set('zv34-set3', SET); store.set('glasmort-mobile1', 1);
      applyFilter(); gfxApplyAll();
    }
  } catch (e) { console.warn('glasmort mobile: réglages', e); }

  /* ---------- interface ---------- */
  const el = (tag, cls, html, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; (parent || document.body).appendChild(e); return e; };
  const root = el('div', '', null); root.id = 'tc';
  const lookZone = el('div', 'tc-look', null, root);
  const stickZone = el('div', 'tc-stickzone', null, root);
  const base = el('div', 'tc-base', '<div class="tc-knob"></div>', root), knob = base.firstChild;

  // [bouton manette, libellé, classe de position, mode] mode: hold | tap | look (maintenir + viser au doigt)
  const BTNS = [
    [7, 'FEU', 'b-fire', 'look'],
    [6, 'VISER', 'b-aim', 'hold'],
    [0, 'SAUT', 'b-jump', 'tap'],
    [1, 'ACCR.', 'b-crouch', 'tap'],
    [2, 'ACTION<small>recharger</small>', 'b-use', 'hold'],
    [3, 'ARME', 'b-swap', 'tap'],
    [5, 'GRENADE', 'b-nade', 'tap'],
    [11, 'MACHETTE', 'b-melee', 'tap'],
    [10, 'COURIR', 'b-sprint', 'tap'],
    [12, 'PILONS', 'b-ham', 'tap'],
    [13, 'BOUCLIER', 'b-sh', 'tap'],
    [4, 'VUE', 'b-view', 'tap'],
    [8, 'CARNET', 'b-notes', 'hold'],
    [9, '❚❚', 'b-pause', 'tap']
  ];
  const btnEls = {};
  for (const [i, label, cls, mode] of BTNS) {
    const b = el('div', 'tc-btn ' + cls, '<span>' + label + '</span>', root);
    btnEls[cls] = b;
    let id = null, lx = 0, ly = 0;
    b.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation(); if (id !== null) return;
      id = e.pointerId; try { b.setPointerCapture(id); } catch (_) { }
      b.classList.add('on'); lx = e.clientX; ly = e.clientY;
      if (mode === 'tap') tap(i); else press(i);
      if (navigator.vibrate) try { navigator.vibrate(8); } catch (_) { }
    });
    b.addEventListener('pointermove', e => {
      if (e.pointerId !== id || mode !== 'look') return;
      lookX += e.clientX - lx; lookY += e.clientY - ly; lx = e.clientX; ly = e.clientY;
    });
    const up = e => { if (e.pointerId !== id) return; id = null; b.classList.remove('on'); if (mode !== 'tap') release(i); };
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
  }

  /* joystick flottant (moitié gauche) */
  const R = 56; let sId = null, sx = 0, sy = 0, sprintPulsed = false;
  stickZone.addEventListener('pointerdown', e => {
    e.preventDefault(); if (sId !== null) return;
    sId = e.pointerId; try { stickZone.setPointerCapture(sId); } catch (_) { }
    sx = e.clientX; sy = e.clientY; base.style.left = sx + 'px'; base.style.top = sy + 'px'; base.classList.add('on'); moveStick(e);
  });
  function moveStick(e) {
    let dx = e.clientX - sx, dy = e.clientY - sy; const d = Math.hypot(dx, dy);
    // pousser au-delà du cercle : on court (et la base suit le doigt)
    if (d > R * 1.35) { const f = (d - R * 1.35) / d; sx += dx * f; sy += dy * f; base.style.left = sx + 'px'; base.style.top = sy + 'px'; dx = e.clientX - sx; dy = e.clientY - sy; }
    const m = Math.min(1, Math.hypot(dx, dy) / R), a = Math.atan2(dy, dx);
    axes[0] = Math.cos(a) * m; axes[1] = Math.sin(a) * m;
    knob.style.transform = `translate(${Math.cos(a) * m * R}px,${Math.sin(a) * m * R}px)`;
    const far = Math.hypot(e.clientX - sx, e.clientY - sy) > R * 1.2 && dy < 0;
    if (far && !sprintPulsed) { tap(10); sprintPulsed = true; base.classList.add('run'); }
    if (m < .4 && sprintPulsed) { sprintPulsed = false; base.classList.remove('run'); }
  }
  stickZone.addEventListener('pointermove', e => { if (e.pointerId === sId) moveStick(e); });
  const stickUp = e => { if (e.pointerId !== sId) return; sId = null; axes[0] = axes[1] = 0; knob.style.transform = ''; base.classList.remove('on', 'run'); sprintPulsed = false; };
  stickZone.addEventListener('pointerup', stickUp); stickZone.addEventListener('pointercancel', stickUp);

  /* regard : glisser n'importe où sur la moitié droite */
  const looks = new Map();
  lookZone.addEventListener('pointerdown', e => { e.preventDefault(); looks.set(e.pointerId, [e.clientX, e.clientY]); try { lookZone.setPointerCapture(e.pointerId); } catch (_) { } });
  lookZone.addEventListener('pointermove', e => { const l = looks.get(e.pointerId); if (!l) return; lookX += e.clientX - l[0]; lookY += e.clientY - l[1]; l[0] = e.clientX; l[1] = e.clientY; });
  const lookUp = e => looks.delete(e.pointerId);
  lookZone.addEventListener('pointerup', lookUp); lookZone.addEventListener('pointercancel', lookUp);

  /* passer la cinématique (maintenir) */
  const skip = el('div', 'tc-skip', 'MAINTENIR POUR PASSER ▶▶', null);
  skip.addEventListener('pointerdown', e => { e.preventDefault(); press(8); skip.classList.add('on'); });
  const skipUp = () => { if (skip.classList.contains('on')) { release(8); skip.classList.remove('on'); } };
  skip.addEventListener('pointerup', skipUp); skip.addEventListener('pointercancel', skipUp); skip.addEventListener('pointerleave', skipUp);

  /* aucun geste du navigateur (zoom, défilement, menu) pendant la partie */
  for (const t of [root, skip]) {
    t.addEventListener('contextmenu', e => e.preventDefault());
    t.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
  }
  document.addEventListener('gesturestart', e => e.preventDefault());
  document.addEventListener('dblclick', e => e.preventDefault(), { passive: false });

  /* afficher / cacher selon l'état du jeu */
  let lastMode = '';
  function resetAll() { held.fill(0); until.fill(0); axes[0] = axes[1] = 0; sId = null; looks.clear(); knob.style.transform = ''; base.classList.remove('on', 'run'); root.querySelectorAll('.on').forEach(b => b.classList.remove('on')); }
  function tick() {
    const m = (typeof game !== 'undefined' && game.mode) || '';
    const play = m === 'play', cine = m === 'cine';
    if (m !== lastMode) { if (!play) resetAll(); root.classList.toggle('show', play); lastMode = m; }
    skip.classList.toggle('show', cine);
    if (play) {
      try {
        const p = localPlayers().find(q => q.dev === 0);
        if (p) {
          btnEls['b-ham'].hidden = !p.hammer;
          btnEls['b-sh'].hidden = !p.shield;
        }
      } catch (e) { }
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  /* ---------- plein écran + paysage au premier toucher ---------- */
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone || !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  function goFull() {
    if (standalone || document.fullscreenElement) return;
    const d = document.documentElement, r = d.requestFullscreen || d.webkitRequestFullscreen;
    if (!r) return;
    try { const pr = r.call(d, { navigationUI: 'hide' }); if (pr && pr.then) pr.then(() => { try { screen.orientation.lock('landscape').catch(() => { }); } catch (_) { } }).catch(() => { }); } catch (_) { }
  }
  addEventListener('pointerup', function once(e) { if (SET.fullTouch === false) return; goFull(); }, { capture: true });
  try { screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => { }); } catch (_) { }

  /* ---------- message « tourne ton téléphone » ---------- */
  el('div', 'tc-rotate', '<div><div class="tc-phone"></div><b>Tourne ton téléphone</b><span>Glasmort se joue à l’horizontale</span></div>');
})();

/* ---------- installation (PWA) ---------- */
(() => {
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { }));
  }
  let deferred = null;
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone || !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; showBtn(); });
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let btn = null;
  function showBtn() {
    if (standalone || btn || !window.GM_TOUCH) return;
    const nav = document.querySelector('#title .menu'); if (!nav) return;
    btn = document.createElement('button'); btn.id = 'bInstall'; btn.textContent = 'Installer le jeu';
    nav.insertBefore(btn, nav.firstChild);
    btn.onclick = async () => {
      if (deferred) { deferred.prompt(); try { await deferred.userChoice; } catch (_) { } deferred = null; btn.remove(); btn = null; return; }
      const d = document.createElement('div'); d.className = 'tc-inst';
      d.innerHTML = ios
        ? '<div><b>Installer Glasmort</b><p>1. Touche le bouton <em>Partager</em> <span class="ico">⬆︎</span> en bas de Safari.<br>2. Choisis <em>Sur l’écran d’accueil</em>.<br>3. Lance Glasmort depuis l’icône : plein écran, sans barre.</p><button class="btn hot">OK</button></div>'
        : '<div><b>Installer Glasmort</b><p>Ouvre le menu <em>⋮</em> de Chrome puis <em>Installer l’application</em> (ou <em>Ajouter à l’écran d’accueil</em>).</p><button class="btn hot">OK</button></div>';
      document.body.appendChild(d); d.querySelector('button').onclick = () => d.remove();
    };
  }
  addEventListener('load', () => setTimeout(showBtn, 500));
})();
