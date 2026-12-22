// ---------- Thème de Noël ❄ ----------
// Actif tout seul du 1er décembre à 00:00 au 1er janvier à 00:00 (heure de l'ordinateur) : aurore boréale douce,
// neige en 3 profondeurs (flocons flous au premier plan), paysage enneigé avec sapins en bas, guirlande de petites
// lumières en haut du menu et branche de houx sur le logo. Tout reste derrière l'interface (rien ne gêne les clics).
// Vérifié chaque minute : s'allume / s'éteint pile à minuit même si la page reste ouverte.
// Si l'ordinateur demande moins d'animations : décor fixe, pas de neige qui tombe.
'use strict';
(() => {
  const inSeason = (d = new Date()) => d.getMonth() === 11; // décembre = du 01/12 00:00 au 01/01 00:00
  const calm = () => document.documentElement.dataset.lite || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const NS = 'http://www.w3.org/2000/svg';
  let on = false, raf = 0, cv = null, ctx = null, flakes = [], W = 0, H = 0, dpr = 1, wind = 0, t = 0, sprite = null;
  const added = [];

  // flocon flou pré-dessiné (bord doux, pas un rond dur)
  function makeSprite() {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.35, 'rgba(240,247,255,.85)'); gr.addColorStop(1, 'rgba(220,235,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return c;
  }
  function flake(y) {
    const layer = Math.random() < .62 ? 0 : Math.random() < .8 ? 1 : 2; // loin / milieu / près
    const r = [1.1 + Math.random() * 1.2, 2 + Math.random() * 1.8, 5 + Math.random() * 6][layer];
    return { layer, x: Math.random() * W, y, r: r * dpr, vy: [0.25, 0.55, 1.1][layer] * (0.8 + Math.random() * 0.4) * dpr,
      ph: Math.random() * 6.3, amp: [0.25, 0.5, 0.9][layer] * dpr, a: [0.45, 0.75, 0.35][layer] * (0.7 + Math.random() * 0.3) };
  }
  function size() {
    if (!cv) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = cv.width = cv.clientWidth * dpr; H = cv.height = cv.clientHeight * dpr;
    const n = Math.round(Math.min(260, (cv.clientWidth * cv.clientHeight) / 6500));
    flakes = Array.from({ length: n }, () => flake(Math.random() * H));
  }
  function frame() {
    raf = 0;
    if (!on || !ctx) return;
    if (!document.hidden) {
      t += 1; wind = Math.sin(t / 900) * 0.6 + Math.sin(t / 260) * 0.25; // vent qui varie doucement
      ctx.clearRect(0, 0, W, H);
      for (const f of flakes) {
        f.ph += 0.01 + f.layer * 0.004;
        f.y += f.vy; f.x += (Math.sin(f.ph) * f.amp + wind * (f.layer + 1) * 0.35) * 0.6;
        if (f.y - f.r * 2 > H) Object.assign(f, flake(-f.r * 4));
        if (f.x < -20) f.x = W + 10; else if (f.x > W + 20) f.x = -10;
        ctx.globalAlpha = f.a;
        const d = f.r * (f.layer === 2 ? 3.2 : 2.4);
        ctx.drawImage(sprite, f.x - d / 2, f.y - d / 2, d, d);
      }
      ctx.globalAlpha = 1;
    }
    raf = requestAnimationFrame(frame);
  }

  function el(tag, attrs, parent) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }
  // sapin : 3 étages + neige sur chaque étage
  function tree(svg, x, base, h, shade) {
    const w = h * 0.62, g = el('g', {}, svg);
    for (let i = 0; i < 3; i++) {
      const top = base - h + i * h * 0.26, bot = base - h * 0.12 - (2 - i) * h * 0.22 + i * h * 0.02, ww = w * (0.55 + i * 0.22);
      el('path', { d: `M${x} ${top} L${x + ww / 2} ${bot} L${x - ww / 2} ${bot} Z`, fill: shade }, g);
      el('path', { d: `M${x} ${top} L${x + ww * 0.2} ${top + (bot - top) * 0.38} Q${x} ${top + (bot - top) * 0.3} ${x - ww * 0.2} ${top + (bot - top) * 0.38} Z`, fill: '#c9d8f2' }, g);
    }
    el('rect', { x: x - h * 0.03, y: base - h * 0.13, width: h * 0.06, height: h * 0.13, fill: '#0b1530' }, g);
  }
  function landscape() {
    const box = document.createElement('div'); box.className = 'xm-land';
    const svg = el('svg', { viewBox: '0 0 1600 190', preserveAspectRatio: 'none' });
    const defs = el('defs', {}, svg);
    const lg = el('linearGradient', { id: 'xmSnowG', x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    el('stop', { offset: 0, 'stop-color': '#2c3d61' }, lg); el('stop', { offset: 1, 'stop-color': '#121c33' }, lg);
    const lg2 = el('linearGradient', { id: 'xmSnowF', x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    el('stop', { offset: 0, 'stop-color': '#4a5f88' }, lg2); el('stop', { offset: 1, 'stop-color': '#1a2744' }, lg2);
    el('path', { d: 'M0 120 C180 80 320 110 480 92 S820 70 980 98 1300 76 1600 104 V190 H0Z', fill: 'url(#xmSnowG)' }, svg);
    [[120, 128, 70], [210, 124, 54], [1290, 112, 66], [1380, 118, 50], [1480, 106, 78]].forEach(([x, b, h]) => tree(svg, x, b, h, '#13284f'));
    el('path', { d: 'M0 120 C180 80 320 110 480 92 S820 70 980 98 1300 76 1600 104', fill: 'none', stroke: '#6f86b3', 'stroke-width': 1.5, opacity: .7 }, svg);
    el('path', { d: 'M0 150 C220 128 420 160 640 142 S1040 124 1260 146 1480 134 1600 140 V190 H0Z', fill: 'url(#xmSnowF)' }, svg);
    el('path', { d: 'M0 150 C220 128 420 160 640 142 S1040 124 1260 146 1480 134 1600 140', fill: 'none', stroke: '#9fb3da', 'stroke-width': 1.5, opacity: .75 }, svg);
    [[60, 168, 92], [330, 160, 60], [1180, 162, 84], [1540, 158, 70]].forEach(([x, b, h]) => tree(svg, x, b, h, '#0b1a38'));
    box.appendChild(svg); return box;
  }
  // guirlande : fil en festons + ampoules qui scintillent chacune à son rythme
  function lights(width) {
    const box = document.createElement('div'); box.className = 'xm-lights';
    const n = Math.max(6, Math.round(width / 30)), seg = width / n;
    const svg = el('svg', { viewBox: `0 0 ${width} 40` });
    const defs = el('defs', {}, svg), f = el('filter', { id: 'xmGlow', x: '-200%', y: '-200%', width: '500%', height: '500%' }, defs);
    el('feGaussianBlur', { stdDeviation: 2.4, result: 'b' }, f); const m = el('feMerge', {}, f); el('feMergeNode', { in: 'b' }, m); el('feMergeNode', { in: 'SourceGraphic' }, m);
    let d = 'M0 3';
    for (let i = 0; i < n; i++) d += ` Q${i * seg + seg / 2} 22 ${(i + 1) * seg} 3`;
    el('path', { d, fill: 'none', stroke: '#2b4a35', 'stroke-width': 1.8 }, svg);
    const cols = ['#ff5a5a', '#ffd257', '#4ade80', '#60a5fa', '#f472b6'];
    for (let i = 0; i < n; i++) {
      const x = i * seg + seg / 2, y = 12.6, g = el('g', { class: 'bulb', style: `animation-delay:${(-Math.random() * 2.4).toFixed(2)}s` }, svg);
      el('rect', { x: x - 2.2, y: y - 2, width: 4.4, height: 3.6, rx: .8, fill: '#46584b' }, g);
      el('ellipse', { cx: x, cy: y + 6, rx: 3.8, ry: 5.6, fill: cols[i % cols.length], filter: 'url(#xmGlow)' }, g);
      el('ellipse', { cx: x - 1.2, cy: y + 4.2, rx: 1, ry: 1.8, fill: '#fff', opacity: .75 }, g);
    }
    box.appendChild(svg); return box;
  }
  function holly() {
    const s = el('svg', { viewBox: '0 0 30 26', class: 'xm-holly' });
    el('path', { d: 'M15 13 C10 6 4 7 1 9 C4 10 4 13 2 15 C6 15 10 16 15 13Z', fill: '#1f7a46' }, s);
    el('path', { d: 'M15 13 C20 6 26 7 29 9 C26 10 26 13 28 15 C24 15 20 16 15 13Z', fill: '#239152' }, s);
    el('path', { d: 'M15 13 C11 10 6 10 3 11 M15 13 C19 10 24 10 27 11', stroke: '#145c33', 'stroke-width': .7, fill: 'none' }, s);
    [[13, 15], [17, 15], [15, 18]].forEach(([x, y]) => { el('circle', { cx: x, cy: y, r: 2.6, fill: '#d62839' }, s); el('circle', { cx: x - .8, cy: y - .8, r: .7, fill: '#ffb3b3' }, s); });
    return s;
  }

  function start() {
    document.documentElement.classList.add('xmas');
    const scene = document.querySelector('#bgfx .fx-scene');
    if (scene) {
      const a = document.createElement('div'); a.className = 'xm-aurora'; a.innerHTML = '<i></i><i></i><i></i>';
      const land = landscape();
      const base = scene.querySelector('.fx-base');
      if (base) base.after(a, land); else scene.prepend(a, land);
      added.push(a, land);
      if (!calm()) {
        sprite = makeSprite();
        cv = document.createElement('canvas'); cv.id = 'fxSnow'; scene.appendChild(cv); added.push(cv);
        ctx = cv.getContext('2d'); size();
        window.addEventListener('resize', size);
        if (!raf) raf = requestAnimationFrame(frame);
      }
    }
    const side = document.querySelector('.side');
    if (side) { const l = lights(Math.max(160, side.clientWidth || 240)); side.prepend(l); added.push(l); }
    const logo = document.querySelector('.side .logo');
    if (logo) { const h = holly(); logo.appendChild(h); added.push(h); }
  }
  function stop() {
    document.documentElement.classList.remove('xmas');
    if (raf) cancelAnimationFrame(raf); raf = 0;
    window.removeEventListener('resize', size);
    added.splice(0).forEach((e) => e.remove());
    cv = ctx = null; flakes = [];
  }
  function check() { const s = inSeason(); if (s !== on) { on = s; if (s) start(); else stop(); } }
  check();
  setInterval(check, 60 * 1000);
  window.TPH_XMAS = { inSeason, check, refresh: () => { if (on) { stop(); start(); } } }; // refresh : mode léger activé / coupé
  // (pour les tests)
})();
