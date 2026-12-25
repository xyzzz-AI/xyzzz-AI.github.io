/* ════════════════════════════════════════════════════════════════════════
   代码圣诞树 · Code Noel
   ────────────────────────────────────────────────────────────────────────
   Everything here is hand-written Canvas 2D + Web Audio. No libraries.

   The 11-second story (first reference: gold, snow & calligraphy;
   second reference: the finale is a real 3D point-cloud tree that you can spin):
     0.0s   five golden glass ornaments hang and shimmer
     2.2s   they shatter into a storm of golden sparks
     2.5s   two comets swing out, spiral upward and meet at the crown
     3.5s   a four-point star ignites; snow begins to fall
     3.9s   a luminous ribbon spirals down from the star to draw the tree
     6.6s   a thousand tiny lights fill the ribbon outline
     7.1s   camera tilts from above and starts orbiting the 3D tree forever
     7.8s   the tree settles, the calligraphy "Merry Christmas" writes itself
     8.2s   a sparkling snow-field with spiral tracks lights up underneath
     9.4s   the invitation appears; drag horizontally / vertically to orbit it yourself

   Handy URLs while developing:
     ?t=6.4       freeze the show on one frame (used for screenshots)
     ?t=10        final scene
     ?gate=0      skip the touch start screen   ?autoplay=1   start the music box
   Keyboard: R = replay, M = music.
   ════════════════════════════════════════════════════════════════════════ */

(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const doc = document;
  const root = doc.documentElement;

  // ────────────────────────────────────────────────────────────── helpers
  const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const mod = (x, m) => ((x % m) + m) % m;
  const smoothstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  const easeOutCubic = t => 1 - Math.pow(1 - t, 3);
  const easeInOutCubic = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  /** Small deterministic PRNG so the "random" ornament patterns survive resizes. */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const rand = (a = 0, b = 1) => a + Math.random() * (b - a);

  // ─────────────────────────────────────────────────────────── timeline
  const T = {
    shatter: 2.22,
    shatterEnd: 2.95,
    cometStart: 2.46,
    cometEnd: 3.62,
    starBirth: 3.52,
    ribbonStart: 3.93,
    ribbonEnd: 6.86,
    fillStart: 6.58,
    fillEnd: 8.05,
    shrinkStart: 7.82,
    shrinkEnd: 8.68,
    titleShow: 8.06,
    hintShow: 9.45,
  };
  // ─────────────────────────────────────────────────────────── DOM refs
  const stage = doc.getElementById('stage');
  const canvas = doc.getElementById('scene');
  const ctx = canvas.getContext('2d', { alpha: false });

  const fxCanvas = doc.createElement('canvas');
  const fx = fxCanvas.getContext('2d');
  const bloomCanvas = doc.createElement('canvas');
  const bloom = bloomCanvas.getContext('2d');

  const greeting = doc.getElementById('greeting');
  const lineMerry = doc.getElementById('lineMerry');
  const lineXmas = doc.getElementById('lineXmas');
  const hint = doc.getElementById('hint');
  const soundBtn = doc.getElementById('soundBtn');
  const soundLabel = doc.getElementById('soundLabel');
  const replayBtn = doc.getElementById('replayBtn');
  const gate = doc.getElementById('gate');
  const startBtn = doc.getElementById('startBtn');

  // ─────────────────────────────────────────────────────────── app state
  const query = new URLSearchParams(location.search);
  const wantsStill = query.has('t') && Number.isFinite(parseFloat(query.get('t')));
  // The one-click window launcher opens index.html?autoplay=1 with Chromium's
  // autoplay policy relaxed for this local file, so the music box can join in.
  const wantsAutoplay = query.get('autoplay') === '1';

  const state = {
    W: 0,
    H: 0,
    dpr: 1,
    t: 0,
    clock: 0,
    frozen: false,
    dirty: true,
    lastNow: 0,
    parX: 0,
    parY: 0,
    tx: 0,
    ty: 0,
    titleOn: false,
    hintOn: false,
    bursts: [],
    rings: [],
    lastTrailX: 0,
    lastTrailY: 0,
    hasTrail: false,
    ready: false,
    audioOn: false,
    blessingLast: -1,
  };

  // On phones the first tap is a real user gesture — the one chance browsers
  // give us to start the music box. Until that tap, the gate stays closed.
  let gatePending = false;
  let showStarted = false;

  // The 3D camera. Auto-orbit comes from the timeline; the drag offsets are
  // layered on top so a curious guest can turn the tree around by hand.
  const view = {
    dragYaw: 0,
    dragPitch: 0,
    pointerId: null,
    lastX: 0,
    lastY: 0,
    moved: 0,
    dragging: false,
  };

  if (wantsStill) {
    state.t = Math.max(0, parseFloat(query.get('t')) || 0);
    state.clock = state.t;
    state.frozen = true;
  }
  root.classList.toggle('is-frozen', state.frozen);

  // ─────────────────────────────────────────────────────────── layout
  /** All absolute positions, computed from the current viewport. */
  let L = null;

  function computeLayout() {
    const W = state.W;
    const H = state.H;
    const land = W / H >= 1.08;
    const u = land ? Math.min(W / 650, H / 460) : W / 650;
    const cx = W / 2;

    const layout = { land, u, W, H, cx };

    if (land) {
      const top = (H - 460 * u) / 2;
      layout.top = top;
      layout.starY = top + 80 * u;
      layout.heroTopRel = 20 * u;
      layout.heroH = 194 * u;
      layout.heroR = 75 * u;
      layout.sR = 0.66;
      layout.sH = 0.745;
      layout.threadTop = top + 8 * u;
      layout.ornaments = [
        { x: cx - 153 * u, y: top + 88 * u, r: 30 * u, delay: 0.08 },
        { x: cx + 95 * u, y: top + 142 * u, r: 32 * u, delay: 0.30 },
        { x: cx + 35 * u, y: top + 121 * u, r: 14 * u, delay: 0.50 },
        { x: cx - 113 * u, y: top + 182 * u, r: 16 * u, delay: 0.64 },
        { x: cx, y: top + 282 * u, r: 67 * u, delay: 0.18 },
      ];
      layout.titleMerry = 37 * u;
      layout.titleXmas = 76 * u;
      layout.boost = 1;
    } else {
      const os = u * 1.26; // phone screens get slightly rounder ornaments
      layout.top = 0;
      layout.starY = H * 0.15;
      layout.heroTopRel = 18 * u;
      layout.heroH = H * 0.42;
      layout.heroR = W * 0.30;
      layout.sR = 0.66;
      layout.sH = 0.76;
      layout.threadTop = H * 0.037;
      layout.ornaments = [
        { x: cx - 153 * u, y: H * (88 / 460), r: 30 * os, delay: 0.08 },
        { x: cx + 95 * u, y: H * (142 / 460), r: 32 * os, delay: 0.30 },
        { x: cx + 35 * u, y: H * (121 / 460), r: 14 * os, delay: 0.50 },
        { x: cx - 113 * u, y: H * (182 / 460), r: 16 * os, delay: 0.64 },
        { x: cx, y: H * (282 / 460), r: 67 * os, delay: 0.18 },
      ];
      layout.titleMerry = 37 * u * 1.28;
      layout.titleXmas = 76 * u * 1.28;
      layout.boost = 1.28;
    }

    layout.cometY = layout.ornaments[4].y;
    layout.cometR = (land ? 147 : 120) * u * (land ? 1 : 0.95);

    // The final tree anchors at the star; shrinking the tree puts the title
    // exactly underneath its snowy base.
    const finalBottom = layout.starY + (layout.heroTopRel + layout.heroH) * layout.sH;
    layout.finalBottom = finalBottom;
    layout.titleTop = finalBottom + (land ? 16 : 8) * u;
    layout.groundW = land ? 195 * u : W * 0.62;
    layout.groundD = land ? 150 * u : H * 0.14;
    layout.groundGap = (land ? 2 : 2.5) * u;

    layout.dotUnit = u * (land ? 1 : 1.25);
    layout.wishGap = layout.titleXmas * 0.18;

    L = layout;
    return layout;
  }

  function applyCssVars() {
    root.style.setProperty('--title-top', L.titleTop.toFixed(2) + 'px');
    root.style.setProperty('--fs-merry', L.titleMerry.toFixed(2) + 'px');
    root.style.setProperty('--fs-xmas', L.titleXmas.toFixed(2) + 'px');
  }

  // ─────────────────────────────────────────────────── canvas sprite factory
  function radialSprite(stops, size = 128) {
    const c = doc.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    for (const [p, color] of stops) gr.addColorStop(p, color);
    g.fillStyle = gr;
    g.fillRect(0, 0, size, size);
    return c;
  }

  const SPR = {
    white: radialSprite([
      [0, 'rgba(255,255,255,1)'],
      [0.10, 'rgba(255,251,238,.97)'],
      [0.28, 'rgba(255,227,169,.42)'],
      [0.58, 'rgba(255,196,115,.10)'],
      [1, 'rgba(255,180,90,0)'],
    ]),
    gold: radialSprite([
      [0, 'rgba(255,247,215,1)'],
      [0.15, 'rgba(255,224,151,.92)'],
      [0.40, 'rgba(245,174,82,.40)'],
      [0.72, 'rgba(220,138,54,.08)'],
      [1, 'rgba(220,138,54,0)'],
    ]),
    amber: radialSprite([
      [0, 'rgba(255,225,156,.95)'],
      [0.22, 'rgba(255,187,91,.68)'],
      [0.50, 'rgba(238,147,56,.24)'],
      [0.80, 'rgba(200,112,40,.04)'],
      [1, 'rgba(200,112,40,0)'],
    ]),
    pale: radialSprite([
      [0, 'rgba(255,250,231,1)'],
      [0.20, 'rgba(255,231,178,.82)'],
      [0.46, 'rgba(250,190,110,.22)'],
      [0.80, 'rgba(230,160,80,.03)'],
      [1, 'rgba(230,160,80,0)'],
    ]),
    cool: radialSprite([
      [0, 'rgba(255,255,255,.98)'],
      [0.18, 'rgba(228,244,255,.78)'],
      [0.42, 'rgba(190,220,255,.22)'],
      [0.78, 'rgba(160,200,255,.04)'],
      [1, 'rgba(160,200,255,0)'],
    ]),
    rose: radialSprite([
      [0, 'rgba(255,244,237,1)'],
      [0.16, 'rgba(255,193,185,.84)'],
      [0.4, 'rgba(255,145,157,.26)'],
      [0.76, 'rgba(240,120,140,.05)'],
      [1, 'rgba(240,120,140,0)'],
    ]),
  };
  const GLOW_BY_INDEX = [SPR.gold, SPR.pale, SPR.white, SPR.rose];

  function discSprite(rgb) {
    return radialSprite([
      [0, `rgba(${rgb},.42)`],
      [0.52, `rgba(${rgb},.54)`],
      [0.82, `rgba(${rgb},.35)`],
      [0.94, `rgba(${rgb},.14)`],
      [1, `rgba(${rgb},0)`],
    ]);
  }
  const BOKEH_SPRITES = [
    discSprite('255,216,154'),
    discSprite('255,232,200'),
    discSprite('255,197,126'),
    discSprite('250,243,228'),
  ];

  function makeSparkSprite() {
    const s = 64;
    const c = doc.createElement('canvas');
    c.width = c.height = s;
    const g = c.getContext('2d');
    g.translate(s / 2, s / 2);
    g.fillStyle = '#fff8e8';
    g.shadowColor = 'rgba(255,208,140,.95)';
    g.shadowBlur = 8;
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 4;
      const r = i % 2 ? s * 0.034 : s * 0.47;
      if (i === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.closePath();
    g.fill();
    g.shadowBlur = 0;
    g.beginPath();
    g.arc(0, 0, s * 0.05, 0, TAU);
    g.fill();
    return c;
  }
  const SPARK_SPRITE = makeSparkSprite();

  // ─────────────────────────────────────────────────── snowflake sprites
  function makeFlakeSprite(kind, size = 160) {
    const c = doc.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    g.translate(size / 2, size / 2);

    const R = size * 0.37;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = 'rgba(222,239,255,.96)';
    g.fillStyle = 'rgba(234,247,255,.95)';
    g.shadowColor = 'rgba(168,208,255,.62)';
    g.shadowBlur = size * 0.03;
    g.lineWidth = size * 0.011;

    const twig = (q, len, up) => {
      const y = -R * q;
      const x = R * len;
      const ny = y - R * up;
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(-x, ny);
      g.moveTo(0, y);
      g.lineTo(x, ny);
      g.stroke();
    };

    for (let arm = 0; arm < 6; arm++) {
      g.save();
      g.rotate((arm * Math.PI) / 3);

      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, -R);
      g.stroke();

      if (kind === 0) {
        twig(0.30, 0.24, 0.20);
        twig(0.52, 0.18, 0.18);
        twig(0.73, 0.11, 0.14);
      } else if (kind === 1) {
        twig(0.25, 0.16, 0.14);
        twig(0.45, 0.22, 0.20);
        twig(0.66, 0.14, 0.16);
        g.beginPath();
        g.arc(0, -R * 0.83, R * 0.028, 0, TAU);
        g.fill();
      } else if (kind === 2) {
        twig(0.37, 0.27, 0.24);
        twig(0.61, 0.18, 0.15);
        g.save();
        g.translate(0, -R * 0.83);
        g.rotate(Math.PI / 4);
        g.fillRect(-R * 0.032, -R * 0.032, R * 0.064, R * 0.064);
        g.restore();
      } else {
        twig(0.28, 0.18, 0.23);
        twig(0.50, 0.25, 0.20);
        twig(0.72, 0.13, 0.17);
        twig(0.85, 0.075, 0.10);
      }
      g.restore();
    }

    // little hexagonal heart
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * TAU) / 6 - Math.PI / 2;
      const r = R * 0.075;
      if (i === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.closePath();
    g.fill();

    g.beginPath();
    g.arc(0, 0, size * 0.022, 0, TAU);
    g.fillStyle = 'rgba(248,252,255,.96)';
    g.fill();

    return c;
  }
  const FLAKE_SPRITES = [0, 1, 2, 3].map(k => makeFlakeSprite(k));

  // ─────────────────────────────────────────────────── world container
  // Rebuilt on resize, replaced as a whole so stale geometry can never linger.
  let world = {};

  const density = () => clamp((state.W * state.H) / (1440 * 900), 0.62, 1.32);

  // ─────────────────────────────────────────────────── ornaments
  function buildOrnaments() {
    const rng = mulberry32(112358);
    const tilts = [-0.55, 0.42, -0.78, 0.48, -0.86];
    return L.ornaments.map((spec, bi) => {
      const big = bi === 4;
      const r = spec.r;
      const points = [];
      const lines = big ? 8 : r > 40 ? 6 : 5;
      const perLine = big ? 118 : r > 40 ? 62 : 44;

      for (let j = 0; j < lines; j++) {
        const baseLon = j * (TAU / lines) + 0.2;
        for (let k = 0; k < perLine; k++) {
          const lat = ((k + rng() * 0.8) / perLine - 0.5) * Math.PI * 0.92;
          const lon = baseLon + (rng() - 0.5) * 0.18;
          points.push({
            lat,
            lon,
            sz: (0.80 + rng() * 0.80) * (rng() < 0.18 ? 1.6 : 1),
            a: 0.58 + rng() * 0.42,
            tw: 0.7 + rng() * 2.6,
            ph: rng() * TAU,
            c: rng() < 0.2 ? 1 : rng() < 0.46 ? 0 : 2,
          });
        }
      }

      // Sparse sparkling dust inside the ball gives the "hand-blown glass" feel.
      const sprinkle = big ? 300 : 90;
      for (let k = 0; k < sprinkle; k++) {
        points.push({
          lat: Math.asin(rng() * 2 - 1),
          lon: rng() * TAU,
          sz: (0.55 + rng() * 0.9) * 0.9,
          a: 0.3 + rng() * 0.44,
          tw: 0.5 + rng() * 2.2,
          ph: rng() * TAU,
          c: rng() < 0.25 ? 1 : 0,
        });
      }

      const rim = [];
      const rimCount = big ? 190 : 70;
      for (let k = 0; k < rimCount; k++) {
        rim.push({
          ang: (k / rimCount) * TAU + rng() * 0.06,
          rad: 0.975 + rng() * 0.035,
          sz: 0.78 + rng() * 0.8,
          a: 0.52 + rng() * 0.44,
          tw: 0.6 + rng() * 2.4,
          ph: rng() * TAU,
          c: rng() < 0.3 ? 1 : 0,
        });
      }

      return {
        x: spec.x,
        y: spec.y,
        r,
        delay: spec.delay,
        tilt: tilts[bi],
        spin: (bi % 2 ? -1 : 1) * (0.18 + rng() * 0.22),
        rot0: rng() * TAU,
        ph: rng() * TAU,
        points,
        rim,
        big,
      };
    });
  }

  function buildShards() {
    const rng = mulberry32(77123);
    const shards = [];
    world.orn.forEach((b, bi) => {
      const n = b.big ? 260 : 105;
      for (let i = 0; i < n; i++) {
        const a = rng() * TAU;
        const d = Math.sqrt(rng()) * b.r;
        const out = a + (rng() - 0.5) * 0.9;
        const sp = (110 + Math.pow(rng(), 1.5) * 520) * L.u;
        shards.push({
          x0: b.x + Math.cos(a) * d,
          y0: b.y + Math.sin(a) * d,
          vx: Math.cos(out) * sp,
          vy: Math.sin(out) * sp - 16 * L.u,
          delay: rng() * 0.13,
          life: 0.5 + rng() * 0.8,
          sz: (0.62 + Math.pow(rng(), 2) * 1.8) * L.dotUnit,
          a: 0.56 + rng() * 0.4,
          c: rng() < 0.2 ? 1 : rng() < 0.5 ? 0 : 2,
          tw: 5 + rng() * 6,
          ph: rng() * TAU,
        });
      }
    });

    const streaks = [];
    const big = world.orn[4];
    for (let i = 0; i < 90; i++) {
      const a = rng() * TAU;
      streaks.push({
        ang: a,
        dist0: big.r * (0.25 + rng() * 0.85),
        len: (22 + rng() * 92) * L.u,
        delay: rng() * 0.22,
        life: 0.20 + rng() * 0.36,
        w: (0.6 + rng() * 0.8) * L.u,
        a: 0.46 + rng() * 0.44,
      });
    }
    return { shards, streaks };
  }

  // ─────────────────────────────────────────────────── ribbon tree
  function buildRibbon() {
    const N = 760;
    const pts = [];
    const turns = 5.3;
    for (let i = 0; i < N; i++) {
      const s = i / (N - 1);
      const ang = 0.55 + s * TAU * turns + 0.12 * Math.sin(s * 13.0);
      const rad = L.heroR * Math.pow(s, 1.03) * (0.97 + 0.03 * Math.sin(s * 25 + 1.2));
      const dx = Math.cos(ang) * rad + L.heroR * 0.02 * Math.sin(s * TAU * 1.1);
      const dz = Math.sin(ang) * rad;
      const dy = L.heroTopRel + L.heroH * (1 - Math.pow(1 - s, 1.55));
      pts.push({ dx, dy, dz, s });
    }
    return pts;
  }

  function buildTreeLights() {
    const rng = mulberry32(998245);
    const n = Math.round(1500 * density());
    const pts = [];
    const pu = L.dotUnit;
    for (let i = 0; i < n; i++) {
      const tt = Math.pow(rng(), 0.68);
      const ang = rng() * TAU;
      const rad = L.heroR * (0.05 + 0.95 * tt) * Math.pow(rng(), 0.34);
      const rc = rng();
      let size;
      if (rc < 0.58) size = 0.75 + rng() * 1.0;
      else if (rc < 0.88) size = 1.45 + rng() * 1.15;
      else size = 2.45 + rng() * 1.65;

      const radialJit = 0.985 + rng() * 0.03;
      pts.push({
        dx: Math.cos(ang) * rad * radialJit,
        dz: Math.sin(ang) * rad * radialJit,
        dy: L.heroTopRel + L.heroH * Math.pow(tt, 0.96) + (rng() - 0.5) * 4 * pu,
        sz: size * pu * 1.2,
        a: 0.5 + rng() * 0.45,
        tw: (0.55 + rng() * 2.2) * (rng() < 0.2 ? 1.8 : 1),
        ph: rng() * TAU,
        color: rng() < 0.22 ? 1 : rng() < 0.5 ? 0 : 2,
        glint: rng() < 0.22,
        appear: T.fillStart + 0.46 * Math.pow(tt, 1.1) + rng() * 0.28,
        drift: rng() * TAU,
        driftAmp: (0.5 + rng() * 0.9) * pu,
      });
    }
    return pts;
  }

  function buildGarland() {
    const rng = mulberry32(1093);
    const arr = [];
    const pu = L.dotUnit;
    for (let sidx = 0; sidx < 2; sidx++) {
      const n = Math.round(150 * density());
      for (let i = 0; i < n; i++) {
        const s = 0.04 + 0.94 * ((i + rng() * 0.7) / n);
        const ang = 2.1 + sidx * 2.4 + s * TAU * (3.8 + sidx * 0.6) + 0.12 * Math.sin(s * 22 + sidx);
        const rad = L.heroR * Math.pow(s, 1.01) * (0.89 - 0.05 * sidx);
        arr.push({
          dx: Math.cos(ang) * rad,
          dz: Math.sin(ang) * rad,
          dy: L.heroTopRel + L.heroH * (1 - Math.pow(1 - s, 1.55)),
          sz: (0.65 + rng() * 0.7) * pu * 1.06,
          a: 0.34 + rng() * 0.38,
          tw: 0.8 + rng() * 2.4,
          ph: rng() * TAU,
          color: rng() < 0.4 ? 1 : 0,
          appear: T.fillStart + 0.28 + 0.5 * s + rng() * 0.2,
        });
      }
    }
    return arr;
  }

  // ─────────────────────────────────────────────────── background life
  function buildBokeh() {
    const rng = mulberry32(7319);
    const n = Math.round(38 * density());
    const arr = [];
    for (let i = 0; i < n; i++) {
      const big = i < 8;
      const r = (big ? 24 + rng() * 34 : 6 + rng() * 21) * L.u * (L.land ? 1 : 1.2);
      arr.push({
        x: rng() * state.W,
        y: rng() * state.H,
        r,
        c: Math.floor(rng() * 4),
        a: big ? 0.12 + rng() * 0.14 : 0.05 + rng() * 0.15,
        ph: rng() * TAU,
        speed: 0.15 + rng() * 0.42,
        amp: (3 + rng() * 8) * L.u,
        vx: (rng() - 0.5) * 4 * L.u,
        vy: -(1.2 + rng() * 4.5) * L.u,
        z: 0.4 + rng() * 0.6,
      });
    }
    return arr;
  }

  function buildDust() {
    const rng = mulberry32(1212);
    const n = Math.round(130 * density());
    const arr = [];
    for (let i = 0; i < n; i++) {
      arr.push({
        x: rng() * state.W,
        y: rng() * state.H,
        sz: (0.45 + rng() * 0.95) * L.dotUnit,
        a: 0.08 + rng() * 0.30,
        tw: 0.35 + rng() * 1.4,
        ph: rng() * TAU,
        vx: (rng() - 0.5) * 4 * L.u,
        vy: -(0.8 + rng() * 4.5) * L.u,
        c: rng() < 0.28 ? 2 : rng() < 0.55 ? 1 : 0,
      });
    }
    return arr;
  }

  function buildAmbientStars() {
    const rng = mulberry32(2683);
    const n = Math.round(58 * density());
    const arr = [];
    for (let i = 0; i < n; i++) {
      arr.push({
        x: rng() * state.W,
        y: rng() * state.H,
        sz: (3.2 + rng() * 8.5) * L.u * (L.land ? 1 : 0.86),
        a: 0.22 + rng() * 0.6,
        speed: 0.6 + rng() * 1.8,
        ph: rng() * TAU,
        rot: (rng() - 0.5) * 0.9,
        rotAmp: (rng() - 0.5) * 0.25,
      });
    }
    return arr;
  }

  function buildSnow() {
    const rng = mulberry32(2911);
    const d = density();
    const nBig = Math.round(30 * d);
    const nSmall = Math.round(74 * d);
    const arr = [];
    for (let i = 0; i < nBig + nSmall; i++) {
      const big = i < nBig;
      const R = (big ? 8 + rng() * 15.5 : 2.7 + rng() * 4.7) * L.u * (L.land ? 1 : 1.05);
      arr.push({
        R,
        x: rng() * state.W,
        y: rng() * state.H,
        vx: (rng() - 0.5) * 10 * L.u,
        vy: (big ? 5 + rng() * 12 : 8 + rng() * 20) * L.u,
        sway: (big ? 6 + rng() * 22 : 2 + rng() * 8) * L.u,
        swaySpeed: 0.25 + rng() * 0.65,
        ph: rng() * TAU,
        rot: rng() * TAU,
        spin: (rng() - 0.5) * 0.6,
        tw: 0.25 + rng() * 0.8,
        twSpeed: 0.4 + rng() * 1.1,
        alpha: big ? 0.46 + rng() * 0.34 : 0.26 + rng() * 0.36,
        kind: big ? Math.floor(rng() * 2) : 2 + Math.floor(rng() * 2),
        front: rng() < 0.18,
        z: 0.4 + rng() * 0.6,
      });
    }
    return arr;
  }

  function buildStarSparks() {
    const rng = mulberry32(3057);
    const arr = [];
    for (let i = 0; i < 52; i++) {
      const ang = rng() * TAU;
      arr.push({
        ang,
        sp: (22 + rng() * 105) * L.u,
        delay: rng() * 0.05,
        life: 0.45 + rng() * 0.85,
        sz: (0.55 + rng() * 1.2) * L.dotUnit,
        c: rng() < 0.25 ? 2 : rng() < 0.6 ? 1 : 0,
        a: 0.4 + rng() * 0.5,
        ph: rng() * TAU,
      });
    }
    return arr;
  }

  function buildStarCompanions() {
    const rng = mulberry32(8617);
    const arr = [];
    for (let i = 0; i < 10; i++) {
      const ang = rng() * TAU;
      const dist = (36 + rng() * 62) * L.u;
      arr.push({
        x: L.cx + Math.cos(ang) * dist * (L.land ? 1.4 : 0.95),
        y: L.starY + Math.sin(ang) * dist * 0.72,
        sz: (5 + rng() * 12) * L.u * (L.land ? 1 : 0.85),
        a: 0.32 + rng() * 0.45,
        speed: 0.8 + rng() * 1.8,
        ph: rng() * TAU,
        rot: rng() * 0.8 - 0.4,
      });
    }
    return arr;
  }

  function buildEmbers() {
    const rng = mulberry32(8134);
    const arr = [];
    const n = Math.round(42 * density());
    for (let i = 0; i < n; i++) {
      arr.push({
        dx: (rng() * 2 - 1) * L.heroR * 1.05,
        y: L.starY + L.heroTopRel + rng() * L.heroH * 0.95,
        rise: (0.26 + rng() * 0.55) * L.heroH,
        off: rng(),
        speed: 0.018 + rng() * 0.028,
        sway: (5 + rng() * 17) * L.u,
        swaySpeed: 0.5 + rng() * 1.2,
        ph: rng() * TAU,
        sz: (0.5 + rng() * 1.0) * L.dotUnit,
        a: 0.32 + rng() * 0.5,
      });
    }
    return arr;
  }

  // A frozen, sparkling snowfield with spiral snow-dust trails — the same
  // kind of glowing ground that gives the reference 3D clip its depth.
  function buildGround() {
    const rng = mulberry32(20261225);
    const arr = [];
    const RX = L.groundW;
    const RZ = L.groundD;
    const d = density();
    const pu = L.dotUnit;
    const pickColor = () => {
      const cr = rng();
      return cr < 0.1 ? 3 : cr < 0.38 ? 2 : cr < 0.7 ? 1 : 0;
    };

    // 1) a broad field of tiny frozen sparkles
    const nField = Math.round(860 * d);
    for (let i = 0; i < nField; i++) {
      const rr = Math.sqrt(rng());
      const th = rng() * TAU;
      const edge = 1 - smoothstep(0.76, 1.0, rr);
      arr.push({
        dx: Math.cos(th) * rr * RX,
        dz: Math.sin(th) * rr * RZ,
        sz: (0.34 + rng() * 0.72) * pu * 0.92,
        a: (0.15 + rng() * 0.4) * edge,
        tw: 0.5 + rng() * 1.9,
        ph: rng() * TAU,
        c: pickColor(),
        q: rr,
      });
    }

    // 2) five sweeping spiral arms (like wind-blown snow around the trunk)
    const arms = 5;
    const nSpiral = Math.round(560 * d);
    for (let i = 0; i < nSpiral; i++) {
      const q = Math.pow(rng(), 0.9);
      const rr = 0.14 + q * 0.89;
      const arm = Math.floor(rng() * arms);
      const th = arm * (TAU / arms) + q * 5.2 + (rng() - 0.5) * 0.22;
      const jitter = 0.985 + (rng() - 0.5) * 0.055;
      const edge = 1 - smoothstep(0.8, 1.0, q);
      arr.push({
        dx: Math.cos(th) * rr * RX * jitter,
        dz: Math.sin(th) * rr * RZ * jitter,
        sz: (0.48 + rng() * 0.85) * pu,
        a: (0.25 + rng() * 0.48) * edge,
        tw: 0.6 + rng() * 2.1,
        ph: rng() * TAU,
        c: pickColor(),
        q: rr,
      });
    }

    // 3) a few broken ripple rings, swept out like the footprints of a wish
    const rings = [0.62, 0.79, 0.93];
    for (let k = 0; k < rings.length; k++) {
      const n = Math.round(92 * d);
      const start = rng() * TAU;
      const span = 2.7 + rng() * 0.7;
      for (let i = 0; i < n; i++) {
        const th = start + (i / n) * span + (rng() - 0.5) * 0.024;
        const rr = rings[k] * (0.99 + (rng() - 0.5) * 0.026);
        arr.push({
          dx: Math.cos(th) * rr * RX,
          dz: Math.sin(th) * rr * RZ,
          sz: (0.46 + rng() * 0.7) * pu,
          a: (0.25 + rng() * 0.42) * (1 - (th - start < 0 ? 0 : 0.35 * (i / n))),
          tw: 0.7 + rng() * 2.2,
          ph: rng() * TAU,
          c: pickColor(),
          q: rr,
        });
      }
    }

    // 4) twenty generous sparkles for the bokeh-ish keynotes
    const nBig = Math.round(30 * d);
    for (let i = 0; i < nBig; i++) {
      const rr = 0.3 + rng() * 0.62;
      const th = rng() * TAU;
      arr.push({
        dx: Math.cos(th) * rr * RX,
        dz: Math.sin(th) * rr * RZ,
        sz: (0.95 + rng() * 1.1) * pu,
        a: 0.5 + rng() * 0.36,
        tw: 0.6 + rng() * 2.0,
        ph: rng() * TAU,
        c: rng() < 0.22 ? 3 : rng() < 0.5 ? 2 : 1,
        q: rr,
      });
    }

    return arr;
  }

  function buildWorld() {
    world = {
      orn: buildOrnaments(),
      ribbon: buildRibbon(),
      tree: buildTreeLights(),
      garland: buildGarland(),
      bokeh: buildBokeh(),
      dust: buildDust(),
      ambient: buildAmbientStars(),
      snow: buildSnow(),
      starSparks: buildStarSparks(),
      starCompanions: buildStarCompanions(),
      embers: buildEmbers(),
      ground: buildGround(),
    };
    world.shards = buildShards();
  }

  // ─────────────────────────────────────────────────── low-level drawing
  /** Draw a soft radial sprite whose bright core is roughly `core` px wide. */
  function glow(g, sprite, x, y, core, alpha) {
    if (alpha <= 0.003 || core <= 0.01) return;
    const s = core * 3.0;
    g.globalAlpha = alpha > 1 ? 1 : alpha;
    g.drawImage(sprite, x - s / 2, y - s / 2, s, s);
  }

  function drawSparkImage(g, x, y, size, rot, alpha) {
    if (alpha <= 0.003) return;
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.globalAlpha = alpha > 1 ? 1 : alpha;
    g.drawImage(SPARK_SPRITE, -size / 2, -size / 2, size, size);
    g.restore();
  }

  // ─────────────────────────────────────────────────── 3D projection
  // x → right, y → down (same as canvas), z → depth. The tree is rotated
  // around a vertical axis through the star, then tilted around the x-axis.
  // Orthographic projection keeps the star — and so the title below — pinned.
  function project3d(x, y, z, cam) {
    const x1 = x * cam.cy + z * cam.sy;
    const z1 = -x * cam.sy + z * cam.cy;
    const y2 = y * cam.cp - z1 * cam.sp;
    const z2 = y * cam.sp + z1 * cam.cp;
    return [L.cx + x1, L.starY + y2, z2];
  }

  function treeDepth(z2, f) {
    const spread = Math.max(1, L.heroR * f.sR * 2.35);
    return 0.55 + 0.53 * clamp(0.5 - z2 / spread);
  }

  // ─────────────────────────────────────────────────── frame drawers
  function drawBackground(g, warm) {
    const { W, H, cx } = L;
    const bg = g.createRadialGradient(cx, H * 0.46, 0, cx, H * 0.46, Math.max(W, H) * 0.78);
    bg.addColorStop(0, '#281a10');
    bg.addColorStop(0.38, '#150e09');
    bg.addColorStop(0.72, '#0a0706');
    bg.addColorStop(1, '#040303');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);

    // a living, breathing warmth behind the tree
    const glare = g.createRadialGradient(cx, H * 0.44, 0, cx, H * 0.44, Math.max(W, H) * 0.55);
    const a1 = 0.15 + 0.20 * warm;
    glare.addColorStop(0, `rgba(132,84,40,${a1})`);
    glare.addColorStop(0.45, `rgba(80,48,22,${a1 * 0.42})`);
    glare.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = glare;
    g.fillRect(0, 0, W, H);
  }

  function drawBokeh(g, f) {
    const { W, H } = state;
    const parX = state.parX * 22;
    const parY = state.parY * 14;
    for (const b of world.bokeh) {
      const x = mod(b.x + f.clock * b.vx + parX * b.z + 120, W + 240) - 120;
      const y = mod(b.y + f.clock * b.vy + parY * b.z + 120, H + 240) - 120;
      const a = b.a * (0.74 + 0.26 * Math.sin(f.clock * b.speed + b.ph)) * (0.55 + 0.45 * f.warm);
      if (a <= 0.003) continue;
      g.globalAlpha = Math.min(1, a);
      const rr = b.r * 2;
      g.drawImage(BOKEH_SPRITES[b.c], x - rr / 2, y - rr / 2, rr, rr);
    }
    g.globalAlpha = 1;
  }

  function drawDust(g, f) {
    const { W, H } = state;
    for (const p of world.dust) {
      const x = mod(p.x + f.clock * p.vx + W * 0.3, W + 30) - 15;
      const y = mod(p.y + f.clock * p.vy, H + 30) - 15;
      const tw = 0.55 + 0.45 * Math.sin(f.clock * p.tw + p.ph);
      const a = p.a * tw * (0.58 + 0.42 * f.warm);
      glow(g, GLOW_BY_INDEX[p.c], x + state.parX * 8, y + state.parY * 5, p.sz * 0.8, a);
    }
    g.globalAlpha = 1;
  }

  function drawAmbientStars(g, f) {
    const show = smoothstep(3.05, 5.2, f.t);
    if (show <= 0.001) return;
    for (const s of world.ambient) {
      const base = Math.sin(f.clock * s.speed + s.ph);
      const tw = Math.max(0.0, base) ** 2.2;
      const a = s.a * (0.05 + tw) * show;
      if (a <= 0.003) continue;
      drawSparkImage(g, s.x + state.parX * 10, s.y + state.parY * 6, s.sz * (0.85 + tw * 0.25), s.rot + Math.sin(f.clock * 0.25 + s.ph) * s.rotAmp, a);
    }
    g.globalAlpha = 1;
  }

  function drawSnow(g, frontLayer, f) {
    if (f.snowAlpha <= 0.001) return;
    const { W, H } = state;
    for (const p of world.snow) {
      if ((p.front ? 1 : 0) !== frontLayer) continue;
      const x = mod(p.x + f.clock * p.vx + Math.sin(f.clock * p.swaySpeed + p.ph) * p.sway + W * 0.25 + state.parX * 10 * p.z, W + 240) - 120;
      const y = mod(p.y + f.clock * p.vy + H * 0.25 + state.parY * 6 * p.z, H + 240) - 120;
      const tw = 0.84 + 0.16 * Math.sin(f.clock * p.twSpeed + p.ph);
      const a = f.snowAlpha * p.alpha * tw * (frontLayer ? 0.92 : 1);
      if (a <= 0.004) continue;
      const draw = p.R / 0.37;
      g.save();
      g.translate(x, y);
      g.rotate(p.rot + f.clock * p.spin);
      g.globalAlpha = Math.min(1, a);
      g.drawImage(FLAKE_SPRITES[p.kind], -draw / 2, -draw / 2, draw, draw);
      g.restore();
    }
    g.globalAlpha = 1;
  }

  function drawOrnaments(g, f) {
    if (f.t >= T.shatter + 0.3) return;
    const { t, clock } = f;
    const shP = clamp((t - T.shatter) / 0.26);

    for (const b of world.orn) {
      const appear = smoothstep(b.delay, b.delay + 0.72, t);
      if (appear <= 0.001) continue;
      const alpha = appear * (1 - smoothstep(0, 0.95, shP));
      if (alpha <= 0.002) continue;

      const scale = 1 + 0.15 * easeOutCubic(shP);
      const bx = b.x + Math.sin(clock * 0.5 + b.ph) * 2.1 * L.u + state.parX * 7;
      const by = b.y + Math.sin(clock * 0.83 + b.ph) * 2.8 * L.u + state.parY * 5;

      // — the fine beaded thread
      const attach = by - b.r * 0.985;
      const threadN = b.big ? 54 : 36;
      for (let j = 0; j < threadN; j++) {
        const q = j / (threadN - 1);
        const y = lerp(L.threadTop, attach, q);
        const sway = Math.sin(clock * 0.5 + q * 5 + b.ph) * (1.2 + (b.big ? 2.4 : 1.3) * L.u) * Math.sin(q * Math.PI);
        const x = bx + sway;
        const tw = 0.35 + 0.65 * Math.pow(Math.max(0, Math.sin(clock * (1.6 + b.ph) + j * 0.82)), 2);
        glow(g, SPR.pale, x, y, (j % 5 === 0 ? 0.85 : 0.54) * L.dotUnit, alpha * b_appAlpha(q, tw));
      }
      // — top cap: a tiny bouquet of sparks
      glow(g, SPR.gold, bx, attach, 3.2 * L.dotUnit * (b.big ? 1.2 : 0.8), alpha * 0.36);

      // — a soft breath of light around the glass
      g.globalAlpha = alpha * 0.14;
      g.drawImage(SPR.amber, bx - b.r * 2.1, by - b.r * 2.1, b.r * 4.2, b.r * 4.2);

      // — the sphere: longitude bands become glittering ribbons
      const ct = Math.cos(b.tilt);
      const st = Math.sin(b.tilt);
      const rot = b.rot0 + clock * b.spin;
      for (const p of b.points) {
        const slon = Math.sin(p.lon + rot);
        if (slon <= 0.03) continue; // back of the globe is hidden
        const clat = Math.cos(p.lat);
        const clon = Math.cos(p.lon + rot);
        const x = clat * clon;
        const y = Math.sin(p.lat);
        const z = clat * slon;
        const px = x * ct - y * st;
        const py = x * st + y * ct;
        const tw = 0.55 + 0.45 * Math.sin(clock * p.tw + p.ph);
        const a = alpha * p.a * (0.36 + 0.64 * z) * tw;
        if (a <= 0.004) continue;
        glow(g, GLOW_BY_INDEX[p.c], bx + px * b.r * scale, by + py * b.r * scale, p.sz * L.dotUnit * 1.25, a * 1.15);
      }

      // — brightest rim of the glass ball
      for (const p of b.rim) {
        const ang = p.ang + clock * b.spin * 0.55;
        const tw = 0.45 + 0.55 * Math.sin(clock * p.tw + p.ph);
        const a = alpha * p.a * (0.5 + 0.5 * tw);
        glow(g, GLOW_BY_INDEX[p.c], bx + Math.cos(ang) * b.r * p.rad, by + Math.sin(ang) * b.r * p.rad, p.sz * L.dotUnit * 1.2, a * 1.12);
      }
    }
    g.globalAlpha = 1;
  }

  // tiny helper so the thread pixels lean a little brighter at their beads
  function b_appAlpha(q, tw) {
    const near = 0.72 + 0.28 * Math.pow(Math.abs(Math.sin(q * Math.PI * 2.25)), 1.6);
    return near * (0.42 + 0.58 * tw);
  }

  function drawShards(g, f) {
    if (f.t < T.shatter || f.t > T.shatter + 1.6) return;
    const { shards, streaks } = world.shards;
    const big = world.orn[4];

    // white flash
    const fl = f.t - T.shatter;
    if (fl >= 0 && fl < 0.5) {
      const e = 1 - fl / 0.5;
      glow(g, SPR.white, big.x, big.y, 40 * L.u * (0.4 + e), 0.9 * Math.pow(e, 1.6));
      glow(g, SPR.amber, big.x, big.y, 95 * L.u * (0.35 + e), 0.6 * e * e);
    }

    for (const s of shards) {
      const age = f.t - T.shatter - s.delay;
      if (age <= 0 || age >= s.life) continue;
      const q = age / s.life;
      const k = (1 - Math.exp(-2.8 * age)) / 2.8;
      const x = s.x0 + s.vx * k;
      const y = s.y0 + s.vy * k + 70 * L.u * age * age;
      const a = s.a * Math.pow(1 - q, 1.7) * (0.62 + 0.38 * Math.sin(f.clock * s.tw + s.ph)) * 1.25;
      glow(g, GLOW_BY_INDEX[s.c], x, y, s.sz * (0.6 + 0.4 * (1 - q)), a);
    }

    for (const st of streaks) {
      const age = f.t - T.shatter - st.delay;
      if (age <= 0 || age >= st.life) continue;
      const q = age / st.life;
      const rr = st.dist0 + st.len * easeOutCubic(q);
      const x = big.x + Math.cos(st.ang) * rr;
      const y = big.y + Math.sin(st.ang) * rr;
      const x2 = big.x + Math.cos(st.ang) * (rr + st.len * 0.24);
      const y2 = big.y + Math.sin(st.ang) * (rr + st.len * 0.24);
      g.globalAlpha = st.a * Math.pow(1 - q, 1.6);
      g.strokeStyle = 'rgba(255,239,198,1)';
      g.lineWidth = st.w;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x2, y2);
      g.stroke();
    }
    g.globalAlpha = 1;
  }

  function cometPos(i, tt) {
    const q = clamp((tt - T.cometStart) / (T.cometEnd - T.cometStart));
    const R = L.cometR * Math.pow(Math.max(0, Math.sin(Math.PI * q)), 1.0);
    const ang = -1.02 + q * TAU * 1.08 + i * Math.PI;
    const rise = easeInOutCubic(q);
    return {
      q,
      x: L.cx + Math.cos(ang) * R,
      y: lerp(L.cometY, L.starY + 5 * L.u, rise) + Math.sin(ang) * R * 0.55,
    };
  }

  function drawComets(g, f) {
    if (f.t < T.cometStart || f.t > T.cometEnd + 0.08) return;
    const fade = smoothstep(T.cometStart, T.cometStart + 0.16, f.t) * (1 - smoothstep(T.cometEnd - 0.14, T.cometEnd + 0.02, f.t));
    if (fade <= 0.001) return;
    const trailN = 58;
    const dt = 0.0098;

    for (let i = 0; i < 2; i++) {
      // Sample the analytic trajectory backwards in time to form a silky tail.
      const trail = [];
      for (let j = 0; j <= trailN; j++) {
        const tt = f.t - j * dt;
        if (tt < T.cometStart) break;
        const p = cometPos(i, tt);
        trail.push({ x: p.x, y: p.y, q: j / trailN });
      }
      if (trail.length < 2) continue;

      g.save();
      g.lineCap = 'round';
      g.lineJoin = 'round';

      // three tapering layers: a warm aura, a bright ribbon, and a white-hot core
      const passes = [
        { w0: 1.0, w1: 5.2, a: 0.18, p: 1.45, c: 'rgba(255,164,66,1)' },
        { w0: 0.55, w1: 2.8, a: 0.6, p: 1.25, c: 'rgba(255,221,155,1)' },
        { w0: 0.28, w1: 1.15, a: 0.86, p: 1.2, c: 'rgba(255,250,232,1)' },
      ];
      for (const pass of passes) {
        for (let j = trail.length - 1; j > 0; j--) {
          const a = trail[j];
          const b = trail[j - 1];
          const q = j / trailN;
          g.globalAlpha = fade * pass.a * Math.pow(1 - q, pass.p);
          g.strokeStyle = pass.c;
          g.lineWidth = (pass.w0 + pass.w1 * (1 - q)) * L.u;
          g.beginPath();
          g.moveTo(a.x, a.y);
          g.lineTo(b.x, b.y);
          g.stroke();
        }
      }

      // golden puffs and stray glitter drifting off the tail
      for (let j = trail.length - 1; j >= 1; j--) {
        const p = trail[j];
        const q = j / trailN;
        const jx = Math.sin(j * 2.7 + i * 4.3) * (1.6 + q * 6.5) * L.u * q;
        const jy = Math.cos(j * 1.9 + i * 2.1) * (1.5 + q * 5.5) * L.u * q;
        if (j % 3 === 1) glow(g, q < 0.46 ? SPR.pale : SPR.gold, p.x + jx * 0.4, p.y + jy * 0.4, (6.5 - q * 3.7) * L.u, fade * 0.18 * Math.pow(1 - q, 1.45));
        if (j % 5 === 1) {
          // a few stray motes fly a little further off the stream
          glow(g, SPR.amber, p.x + jx, p.y + jy, (2.2 - q * 1.1) * L.u, fade * 0.5 * Math.pow(1 - q, 1.8));
        }
      }

      // the comet's blazing head
      const h = cometPos(i, f.t);
      glow(g, SPR.amber, h.x, h.y, 46 * L.u, fade * 0.62);
      glow(g, SPR.gold, h.x, h.y, 21 * L.u, fade * 0.92);
      glow(g, SPR.white, h.x, h.y, 9.5 * L.u, fade);
      drawSparkImage(g, h.x, h.y, 42 * L.u, f.clock * 1.4 + i * 0.7, fade * 0.68);
      g.restore();
    }
    g.globalAlpha = 1;
  }

  function drawStar(g, f) {
    const age = f.t - T.starBirth;
    if (age < 0) return;
    const born = smoothstep(0, 0.16, age);
    const decay = 1 - 0.18 * smoothstep(0.25, 1.4, age);
    const settle = 1 - 0.2 * smoothstep(T.shrinkStart + 0.1, T.shrinkEnd + 0.5, f.t);
    const pulse = 0.92 + 0.08 * Math.sin(f.clock * 2.1);
    const power = born * decay * settle * pulse;
    const flash = Math.exp(-Math.max(0, age) * 3.2);
    const sx = L.cx;
    const sy = L.starY;
    const u = L.land ? L.u : L.u * 1.12;

    // layered halo
    glow(g, SPR.amber, sx, sy, (62 + 42 * flash) * u, 0.46 * power * (1 + 0.5 * flash));
    glow(g, SPR.gold, sx, sy, (34 + 26 * flash) * u, 0.78 * power);
    glow(g, SPR.white, sx, sy, (15 + 12 * flash) * u, 0.96 * power);

    // long horizontal star-flare
    const bw = (72 + 56 * flash) * u;
    const lg = g.createLinearGradient(sx - bw, 0, sx + bw, 0);
    lg.addColorStop(0, 'rgba(255,218,150,0)');
    lg.addColorStop(0.38, 'rgba(255,232,186,.34)');
    lg.addColorStop(0.5, 'rgba(255,249,230,.92)');
    lg.addColorStop(0.62, 'rgba(255,232,186,.34)');
    lg.addColorStop(1, 'rgba(255,218,150,0)');
    g.globalAlpha = 0.75 * power;
    g.fillStyle = lg;
    g.fillRect(sx - bw, sy - 0.62 * u, bw * 2, 1.24 * u);

    // a quiet vertical flare too
    const vg = g.createLinearGradient(0, sy - 42 * u, 0, sy + 42 * u);
    vg.addColorStop(0, 'rgba(255,225,165,0)');
    vg.addColorStop(0.5, 'rgba(255,247,222,.78)');
    vg.addColorStop(1, 'rgba(255,225,165,0)');
    g.globalAlpha = 0.55 * power;
    g.fillStyle = vg;
    g.fillRect(sx - 0.56 * u, sy - 42 * u, 1.12 * u, 84 * u);

    // the four-pointed centrepiece (filled with fine curves)
    g.save();
    g.translate(sx, sy);
    g.globalAlpha = Math.min(1, power);
    g.fillStyle = 'rgba(255,246,223,.99)';
    const rx = (25 + 17 * flash) * u;
    const ry = (31 + 20 * flash) * u;
    g.beginPath();
    g.moveTo(0, -ry);
    g.quadraticCurveTo(0.1 * rx, -0.1 * ry, rx, 0);
    g.quadraticCurveTo(0.1 * rx, 0.1 * ry, 0, ry);
    g.quadraticCurveTo(-0.1 * rx, 0.1 * ry, -rx, 0);
    g.quadraticCurveTo(-0.1 * rx, -0.1 * ry, 0, -ry);
    g.fill();
    g.rotate(Math.PI / 4);
    g.globalAlpha = Math.min(1, power) * 0.55;
    g.scale(0.32, 0.32);
    g.beginPath();
    g.moveTo(0, -ry);
    g.quadraticCurveTo(0.1 * rx, -0.1 * ry, rx, 0);
    g.quadraticCurveTo(0.1 * rx, 0.1 * ry, 0, ry);
    g.quadraticCurveTo(-0.1 * rx, 0.1 * ry, -rx, 0);
    g.quadraticCurveTo(-0.1 * rx, -0.1 * ry, 0, -ry);
    g.fill();
    g.restore();

    // companions, little snow-sparkles
    if (f.t > T.starBirth) {
      for (const c of world.starCompanions) {
        const tw = Math.pow(Math.max(0, Math.sin(f.clock * c.speed + c.ph)), 2);
        drawSparkImage(g, c.x, c.y, c.sz * (0.8 + 0.25 * tw), c.rot, c.a * (0.12 + 0.82 * tw) * smoothstep(T.starBirth, T.starBirth + 0.7, f.t));
      }
    }

    // the burst of specks when the star is born
    const bAge = age;
    for (const p of world.starSparks) {
      const a2 = bAge - p.delay;
      if (a2 <= 0 || a2 >= p.life) continue;
      const q = a2 / p.life;
      const dist = 4 * L.u + p.sp * (1 - Math.pow(1 - q, 2.2));
      const x = sx + Math.cos(p.ang) * dist;
      const y = sy + Math.sin(p.ang) * dist * 0.8;
      glow(g, GLOW_BY_INDEX[p.c], x, y, p.sz * (1 - 0.45 * q), p.a * Math.pow(1 - q, 1.6));
    }
    g.globalAlpha = 1;
  }

  function drawRibbon(g, f) {
    if (f.ribbonQ <= 0) return;
    const pts = world.ribbon;
    const N = pts.length;
    const front = Math.min(N - 1, f.ribbonQ * (N - 1));
    const floor = Math.floor(front);
    if (floor < 1) return;

    const sR = f.sR;
    const sH = f.sH;
    const u = L.u;
    const widthScale = 0.78 + 0.22 * sH;
    const bright = 1 - 0.24 * f.fillE;
    const cam = f.cam;

    g.save();
    g.lineCap = 'round';
    g.lineJoin = 'round';

    // Project the visible part once and keep each point's depth value.
    const proj = [];
    for (let i = 0; i <= floor; i++) {
      const p = pts[i];
      const [x, y, z2] = project3d(p.dx * sR, p.dy * sH, p.dz * sR, cam);
      proj.push({ x, y, d: treeDepth(z2, f) });
    }
    if (front > floor + 0.01 && floor + 1 < N) {
      const a = pts[floor];
      const b = pts[floor + 1];
      const m = front - floor;
      const [x, y, z2] = project3d(
        lerp(a.dx, b.dx, m) * sR,
        lerp(a.dy, b.dy, m) * sH,
        lerp(a.dz, b.dz, m) * sR,
        cam
      );
      proj.push({ x, y, d: treeDepth(z2, f) });
    }

    // Stroke in short chunks so the far side of the ribbon is dimmer and
    // thinner than the near side — this is what makes the orbit feel truly 3D.
    const CH = 10;
    for (let start = 0; start < proj.length - 1; start += CH) {
      const end = Math.min(proj.length - 1, start + CH);
      let dsum = 0;
      for (let i = start; i <= end; i++) dsum += proj[i].d;
      const df = clamp((dsum / (end - start + 1) - 0.55) / 0.53);
      const k = 0.34 + 0.79 * df;
      const lw = 0.68 + 0.44 * df;

      g.beginPath();
      g.moveTo(proj[start].x, proj[start].y);
      for (let i = start + 1; i <= end; i++) g.lineTo(proj[i].x, proj[i].y);

      g.globalAlpha = 0.2 * bright * k;
      g.strokeStyle = 'rgba(255,175,84,1)';
      g.lineWidth = 7.0 * u * widthScale * lw;
      g.stroke();

      g.globalAlpha = 0.52 * bright * k;
      g.strokeStyle = 'rgba(255,219,158,1)';
      g.lineWidth = 2.8 * u * widthScale * lw;
      g.stroke();

      g.globalAlpha = Math.min(1, 0.98 * bright * k * 1.05);
      g.strokeStyle = 'rgba(255,249,226,1)';
      g.lineWidth = 1.25 * u * widthScale * lw;
      g.stroke();
    }

    // glimmering beads along the ribbon
    const step = 9;
    for (let i = 4; i <= floor; i += step) {
      const p = pts[i];
      const tw = 0.42 + 0.58 * Math.pow(Math.max(0, Math.sin(f.clock * 2.1 + i * 0.68)), 2);
      const [bx, by, bz] = project3d(p.dx * sR, p.dy * sH, p.dz * sR, cam);
      const depth = treeDepth(bz, f);
      glow(
        g,
        SPR.pale,
        bx,
        by,
        (0.95 + 0.95 * tw) * L.dotUnit,
        (0.2 + 0.52 * tw) * bright * (0.62 + 0.46 * depth)
      );
    }

    // little sparks that escape while the line is being drawn
    if (f.ribbonQ < 1 && floor > 4) {
      const p = pts[Math.min(N - 1, floor)];
      const [hx, hy] = project3d(p.dx * sR, p.dy * sH, p.dz * sR, cam);
      glow(g, SPR.amber, hx, hy, 17 * u, 0.55);
      glow(g, SPR.white, hx, hy, 6.5 * u, 0.95);
      for (let k = 0; k < 9; k++) {
        const ang = k * 1.37 + f.clock * 1.8;
        const rr = (7 + ((k * 13 + f.clock * 110) % 24)) * u;
        glow(
          g,
          SPR[k % 3 === 0 ? 'white' : 'pale'],
          hx + Math.cos(ang) * rr,
          hy + Math.sin(ang) * rr,
          (0.7 + (k % 3) * 0.3) * u,
          0.4 * (1 - ((k * 13 + f.clock * 110) % 24) / 24)
        );
      }
    }

    g.restore();
    g.globalAlpha = 1;
  }

  function drawTreeLights(g, f) {
    if (f.t < T.fillStart) return;
    const sR = f.sR;
    const sH = f.sH;
    const t = f.t;
    const clk = f.clock;

    for (const p of world.tree) {
      if (t < p.appear) continue;
      const e = clamp((t - p.appear) / 0.30);
      const ee = e * e * (3 - 2 * e);

      const tw = 0.55 + 0.45 * Math.sin(clk * p.tw + p.ph);
      let glint = 0;
      if (p.glint) glint = Math.pow(Math.max(0, Math.sin(clk * p.tw * 1.8 + p.ph * 2.1)), 7) * 0.8;

      const dx = p.dx + Math.sin(clk * 0.4 + p.drift) * p.driftAmp;
      const dy = p.dy + Math.cos(clk * 0.33 + p.ph) * p.driftAmp * 0.7;
      const [x, y, z2] = project3d(dx * sR, dy * sH, p.dz * sR, f.cam);
      const depth = treeDepth(z2, f);

      const alpha = p.a * depth * ee * (0.78 * tw + 0.85 * glint) * (0.95 + 0.05 * Math.sin(clk * 0.7 + p.ph));
      if (alpha <= 0.004) continue;
      glow(g, GLOW_BY_INDEX[p.color], x, y, p.sz * (0.65 + 0.35 * ee) * (1.2 - 0.2 * f.fillE) * (0.82 + 0.24 * depth), alpha);
    }

    // fine dotted light-strings winding inside the ribbon
    for (const p of world.garland) {
      if (t < p.appear) continue;
      const e = clamp((t - p.appear) / 0.32);
      const ee = e * e * (3 - 2 * e);
      const tw = 0.45 + 0.55 * Math.sin(clk * p.tw + p.ph);
      const [x, y, z2] = project3d(p.dx * sR, p.dy * sH, p.dz * sR, f.cam);
      const depth = treeDepth(z2, f);
      const alpha = p.a * ee * (0.55 + 0.55 * Math.max(0, tw)) * (0.58 + 0.42 * depth);
      if (alpha <= 0.003) continue;
      glow(g, GLOW_BY_INDEX[p.color], x, y, p.sz * (0.78 + 0.28 * depth), alpha);
    }
    g.globalAlpha = 1;
  }

  function drawEmbers(g, f) {
    const show = smoothstep(T.starBirth + 0.15, T.starBirth + 1.7, f.t);
    if (show <= 0.001) return;
    for (const p of world.embers) {
      const q = mod(f.clock * p.speed + p.off, 1);
      const x = L.cx + p.dx + Math.sin(f.clock * p.swaySpeed + p.ph) * p.sway * (0.35 + q);
      const y = p.y - q * p.rise;
      const a = Math.sin(Math.PI * q) ** 1.3 * p.a * show;
      glow(g, SPR.gold, x, y, p.sz * (0.8 + 0.3 * (1 - q)), a);
    }
    g.globalAlpha = 1;
  }

  function drawGround(g, f) {
    if (f.groundAlpha <= 0.002) return;
    const cam = f.cam;
    const yRel = (L.heroTopRel + L.heroH) * f.sH + L.groundGap;

    // a soft pool of amber light under the tree, squashed into a floor ellipse
    if (cam.sp > 0.03) {
      g.save();
      g.translate(L.cx, L.starY + yRel * cam.cp);
      g.scale(1, Math.max(0.06, cam.sp));
      g.globalAlpha = f.groundAlpha * 0.34;
      g.drawImage(SPR.amber, -L.groundW * 1.18, -L.groundW * 0.95, L.groundW * 2.36, L.groundW * 1.9);
      g.restore();
    }

    for (const p of world.ground) {
      const x1 = p.dx * cam.cy + p.dz * cam.sy;
      const z1 = -p.dx * cam.sy + p.dz * cam.cy;
      const y2 = yRel * cam.cp - z1 * cam.sp;
      const z2 = yRel * cam.sp + z1 * cam.cp;
      const x = L.cx + x1;
      const y = L.starY + y2;
      if (y > state.H + 30 || y < -30) continue;

      const front = clamp(0.5 - z2 / (L.groundD * 2.2));
      const depth = 0.48 + 0.62 * front;
      const tw = 0.58 + 0.42 * Math.sin(f.clock * p.tw + p.ph);
      const alpha = f.groundAlpha * p.a * tw * depth * 1.95;
      if (alpha <= 0.003) continue;
      glow(g, GLOW_BY_INDEX[p.c], x, y, p.sz * (0.78 + 0.38 * front) * 1.18, alpha);
    }
    g.globalAlpha = 1;
  }

  function drawBursts(g, f) {
    for (const r of state.rings) {
      const q = r.age / r.life;
      if (q >= 1) continue;
      g.globalAlpha = (1 - q) * (1 - q) * 0.42;
      g.strokeStyle = 'rgba(255,224,158,1)';
      g.lineWidth = lerp(2.4, 0.7, q) * L.u;
      g.beginPath();
      g.arc(r.x, r.y, (6 + 56 * easeOutCubic(q)) * L.u, 0, TAU);
      g.stroke();
    }
    for (const p of state.bursts) {
      const q = p.age / p.life;
      if (q >= 1) continue;
      const a = p.a * Math.pow(1 - q, 1.55);
      glow(g, GLOW_BY_INDEX[p.c], p.x, p.y, p.sz * (1 - 0.45 * q), a);
      if (p.star) drawSparkImage(g, p.x, p.y, p.sz * 7 * (1 - 0.35 * q), p.rot + p.age * 2.2, a * 0.75);
    }
    g.globalAlpha = 1;
  }

  // ─────────────────────────────────────────────────── compositor
  function render() {
    if (!L) return;
    const { W, H, dpr } = state;
    const t = state.t;
    const clock = state.clock;
    const f = {
      t,
      clock,
      warm: smoothstep(2.8, 6.8, t),
      snowAlpha: smoothstep(3.18, 4.65, t),
      ribbonQ: clamp((t - T.ribbonStart) / (T.ribbonEnd - T.ribbonStart)),
      fill: clamp((t - T.fillStart) / (T.fillEnd - T.fillStart)),
      fillE: 0,
      shrink: 0,
      sR: 1,
      sH: 1,
    };
    f.fillE = f.fill * f.fill * (3 - 2 * f.fill);
    const shrinkT = clamp((t - T.shrinkStart) / (T.shrinkEnd - T.shrinkStart));
    f.shrink = easeInOutCubic(shrinkT);
    f.sR = 1 + (L.sR - 1) * f.shrink;
    f.sH = 1 + (L.sH - 1) * f.shrink;

    // 3D camera. It starts to tilt while the lights fill the ribbon, then
    // slowly orbits forever. Dragging adds a hand-turned offset on top.
    const tiltIn = smoothstep(6.7, 8.1, t);
    const orbitStart = 7.05;
    const yaw = (t > orbitStart ? (t - orbitStart) * 0.24 : 0) + view.dragYaw + 0.012 * Math.sin(clock * 0.29) * tiltIn;
    const pitch = clamp(tiltIn * (0.20 + 0.012 * Math.sin(clock * 0.36)) + view.dragPitch, 0, 0.52);
    f.cam = {
      yaw,
      pitch,
      cy: Math.cos(yaw),
      sy: Math.sin(yaw),
      cp: Math.cos(pitch),
      sp: Math.sin(pitch),
      tilt: tiltIn,
    };
    f.groundAlpha = smoothstep(8.15, 9.3, t);

    // background plate
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    drawBackground(ctx, f.warm);

    // additive light plate
    fx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fx.globalCompositeOperation = 'source-over';
    fx.globalAlpha = 1;
    fx.clearRect(0, 0, W, H);
    fx.globalCompositeOperation = 'lighter';
    fx.lineCap = 'round';
    fx.lineJoin = 'round';

    drawBokeh(fx, f);
    drawDust(fx, f);
    drawAmbientStars(fx, f);
    drawGround(fx, f);
    drawSnow(fx, 0, f);
    drawOrnaments(fx, f);
    drawShards(fx, f);
    drawComets(fx, f);
    drawStar(fx, f);
    drawRibbon(fx, f);
    drawTreeLights(fx, f);
    drawEmbers(fx, f);
    drawSnow(fx, 1, f);
    drawBursts(fx, f);

    // 1) add the light plate to the scene
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 1;
    ctx.drawImage(fxCanvas, 0, 0, W, H);
    ctx.restore();

    // 2) blurred down-sampled copy = cheap, dreamy bloom
    const bw = bloomCanvas.width;
    const bh = bloomCanvas.height;
    if (bw > 0 && bh > 0) {
      bloom.setTransform(1, 0, 0, 1, 0, 0);
      bloom.globalCompositeOperation = 'source-over';
      bloom.globalAlpha = 1;
      bloom.clearRect(0, 0, bw, bh);
      if ('filter' in bloom) bloom.filter = 'blur(4px)';
      bloom.drawImage(fxCanvas, 0, 0, bw, bh);
      if ('filter' in bloom) bloom.filter = 'none';

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.72;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(bloomCanvas, 0, 0, W, H);
      ctx.restore();
    }

    // 3) a whisper of static film grain keeps the dark gradients alive
    if (world.grainPattern) {
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.035;
      ctx.fillStyle = world.grainPattern;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    state.dirty = false;
    root.style.setProperty('--par-x', state.parX.toFixed(3));
    root.style.setProperty('--par-y', state.parY.toFixed(3));
  }

  // ─────────────────────────────────────────────────── grain pattern
  function makeGrainPattern() {
    const c = doc.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const img = g.createImageData(128, 128);
    const r = mulberry32(424242);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.floor(r() * 256);
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return ctx.createPattern(c, 'repeat');
  }

  // ─────────────────────────────────────────────────── resize
  function resize() {
    state.W = Math.max(320, window.innerWidth);
    state.H = Math.max(320, window.innerHeight);
    const big = state.W * state.H > 1300000;
    state.dpr = Math.min(window.devicePixelRatio || 1, big ? 1.5 : 2);

    canvas.width = Math.round(state.W * state.dpr);
    canvas.height = Math.round(state.H * state.dpr);
    fxCanvas.width = canvas.width;
    fxCanvas.height = canvas.height;
    bloomCanvas.width = Math.max(1, Math.round(canvas.width / 3));
    bloomCanvas.height = Math.max(1, Math.round(canvas.height / 3));

    computeLayout();
    applyCssVars();
    buildWorld();
    world.grainPattern = makeGrainPattern();

    state.dirty = true;
  }

  let resizeQueued = false;
  function requestResize() {
    if (resizeQueued) return;
    resizeQueued = true;
    requestAnimationFrame(() => {
      resizeQueued = false;
      resize();
      if (state.frozen) render();
    });
  }

  // ─────────────────────────────────────────────────── DOM / title letters
  function splitLetters() {
    const lineSpecs = [
      { el: lineMerry, start: 0.02, step: 0.058 },
      { el: lineXmas, start: 0.22, step: 0.05 },
    ];
    for (const spec of lineSpecs) {
      const text = spec.el.textContent;
      spec.el.textContent = '';
      [...text].forEach((ch, i) => {
        const s = doc.createElement('span');
        s.className = 'ch';
        s.textContent = ch === ' ' ? '\u00A0' : ch;
        s.style.setProperty('--d', (spec.start + i * spec.step).toFixed(3) + 's');
        spec.el.appendChild(s);
      });
    }
  }

  function syncDom(force = false) {
    const titleOn = state.t >= T.titleShow;
    if (force || titleOn !== state.titleOn) {
      state.titleOn = titleOn;
      greeting.classList.toggle('is-on', titleOn);
    }
    const hintOn = state.t >= T.hintShow;
    if (force || hintOn !== state.hintOn) {
      state.hintOn = hintOn;
      hint.classList.toggle('is-on', hintOn);
    }
    stage.classList.toggle('can-spin', !state.frozen && state.t >= T.fillStart);
  }

  // ─────────────────────────────────────────────────── pointer / user sparks
  const BLESSINGS = [
    '平安喜乐',
    '所愿皆成',
    '岁岁欢愉',
    '万事胜意',
    '得偿所愿',
    '常安常乐',
    '所行皆坦途',
    '所念皆如愿',
    '被爱包围',
    '好运常在',
    '心之所向，皆是星光',
    '愿你被世界温柔以待',
  ];

  function showBlessing(x, y) {
    let idx = Math.floor(Math.random() * BLESSINGS.length);
    if (idx === state.blessingLast) idx = (idx + 1) % BLESSINGS.length;
    state.blessingLast = idx;

    const old = doc.querySelectorAll('.blessing');
    if (old.length > 6) old[0].remove();

    const el = doc.createElement('div');
    el.className = 'blessing';
    el.textContent = BLESSINGS[idx];
    const px = Math.max(100, Math.min(state.W - 100, x));
    const py = Math.max(64, Math.min(state.H - 80, y));
    el.style.left = px + 'px';
    el.style.top = py + 'px';
    doc.body.appendChild(el);
    el.addEventListener('animationend', () => el.remove(), { once: true });
  }

  function spawnBurst(x, y, opts = {}) {
    const count = opts.count || 26;
    const power = opts.power || 1;
    const base = Math.max(0.7, L.u);
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * TAU;
      const sp = (18 + Math.pow(Math.random(), 0.65) * 168) * base * power;
      state.bursts.push({
        x,
        y,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp - (10 + Math.random() * 30) * base * power,
        g: (38 + Math.random() * 55) * base,
        age: 0,
        life: 0.55 + Math.random() * 0.95,
        sz: (0.55 + Math.pow(Math.random(), 1.5) * 1.5) * L.dotUnit * (opts.small ? 0.7 : 1),
        a: 0.5 + Math.random() * 0.45,
        c: Math.random() < 0.22 ? 2 : Math.random() < 0.52 ? 1 : 0,
        rot: Math.random() * TAU,
        spin: (Math.random() - 0.5) * 4,
        star: !opts.small && Math.random() < 0.2,
      });
    }
    if (!opts.small) state.rings.push({ x, y, age: 0, life: 0.62 });
    if (state.bursts.length > 700) state.bursts.splice(0, state.bursts.length - 700);
    if (state.rings.length > 12) state.rings.splice(0, state.rings.length - 12);
  }

  function updateTransients(dt) {
    for (let i = state.bursts.length - 1; i >= 0; i--) {
      const p = state.bursts[i];
      p.age += dt;
      if (p.age >= p.life) {
        state.bursts.splice(i, 1);
        continue;
      }
      const drag = Math.exp(-1.35 * dt);
      p.vx *= drag;
      p.vy = p.vy * drag + p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.spin * dt;
    }
    for (let i = state.rings.length - 1; i >= 0; i--) {
      state.rings[i].age += dt;
      if (state.rings[i].age >= state.rings[i].life) state.rings.splice(i, 1);
    }
  }

  function updateParallax(dt) {
    const k = 1 - Math.exp(-4.5 * dt);
    state.parX += (state.tx - state.parX) * k;
    state.parY += (state.ty - state.parY) * k;
  }

  function onPointerMove(e) {
    if (state.frozen || gatePending) return;

    if (view.pointerId === e.pointerId) {
      const dx = e.clientX - view.lastX;
      const dy = e.clientY - view.lastY;
      view.lastX = e.clientX;
      view.lastY = e.clientY;
      view.moved += Math.abs(dx) + Math.abs(dy);

      if (!view.dragging && view.moved > 8 && state.t >= T.fillStart) {
        view.dragging = true;
        stage.classList.add('is-spinning');
      }
      if (view.dragging) {
        view.dragYaw += dx * 0.0072;
        view.dragPitch = clamp(view.dragPitch + dy * 0.0026, -0.13, 0.31);
        state.dirty = true;
      }
      return;
    }

    state.tx = clamp(((e.clientX / state.W) - 0.5) * 1.6, -1, 1);
    state.ty = clamp(((e.clientY / state.H) - 0.5) * 1.2, -1, 1);

    // tiny trailing dust when moving fast enough
    if (state.hasTrail) {
      const dx = e.clientX - state.lastTrailX;
      const dy = e.clientY - state.lastTrailY;
      if (dx * dx + dy * dy > 24 * 24) {
        state.lastTrailX = e.clientX;
        state.lastTrailY = e.clientY;
        if (state.bursts.length < 560) spawnBurst(e.clientX, e.clientY, { count: 2, power: 0.25, small: true });
      }
    } else {
      state.hasTrail = true;
      state.lastTrailX = e.clientX;
      state.lastTrailY = e.clientY;
    }
  }

  function onPointerDown(e) {
    if (gatePending) return;
    if (e.target instanceof Element && e.target.closest('button')) return;
    if (typeof e.button === 'number' && e.button !== 0) return;
    if (state.frozen) return;
    if (view.pointerId !== null) return;

    // Wait for pointerup before deciding "click or drag?". A short tap makes
    // a wish; a real drag turns the 3D tree.
    view.pointerId = e.pointerId;
    view.lastX = e.clientX;
    view.lastY = e.clientY;
    view.moved = 0;
    view.dragging = false;
  }

  function onPointerUp(e) {
    if (view.pointerId !== e.pointerId) return;
    const wasDrag = view.dragging;
    view.pointerId = null;
    view.dragging = false;
    stage.classList.remove('is-spinning');
    state.hasTrail = false;

    if (!wasDrag) {
      spawnBurst(e.clientX, e.clientY, { count: 28 });
      showBlessing(e.clientX, e.clientY);
      if (state.audioOn) playChime();
    }
  }

  function onPointerCancel(e) {
    if (view.pointerId !== e.pointerId) return;
    view.pointerId = null;
    view.dragging = false;
    stage.classList.remove('is-spinning');
  }

  // ─────────────────────────────────────────── Web Audio: 《初雪》winter ambience
  // An original winter lullaby composed for this page: warm evolving pads,
  // a music-box melody, harp-like arpeggios, a soft snow wind and sleigh bells.
  const NOTE_BASE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function noteHz(name) {
    const m = /^([A-G])(#?)(\d)$/.exec(name);
    if (!m) return 440;
    const midi = 12 * (Number(m[3]) + 1) + NOTE_BASE[m[1]] + (m[2] ? 1 : 0);
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  // Slow, breathing 72 bpm; 16 bars ≈ 53 seconds, in D major.
  const BEAT = 60 / 72;
  const BAR = BEAT * 4;
  const LOOP_BEATS = 64;

  // Soft pad voicings and the glassy arpeggio notes (all chord tones).
  const CHORDS = [
    { pad: ['D3', 'A3', 'C#4', 'E4', 'F#4'], arp: ['D4', 'F#4', 'A4', 'C#5'] },  // Dmaj9
    { pad: ['B2', 'F#3', 'A3', 'D4'], arp: ['B3', 'D4', 'F#4', 'A4'] },            // Bm7
    { pad: ['G2', 'D3', 'B3', 'F#4'], arp: ['G3', 'B3', 'D4', 'F#4'] },            // Gmaj7
    { pad: ['A2', 'E3', 'G3', 'D4'], arp: ['A3', 'D4', 'E4', 'G4'] },              // A7sus4
    { pad: ['F#2', 'C#3', 'A3', 'E4'], arp: ['F#3', 'A3', 'C#4', 'E4'] },          // F#m7
    { pad: ['B2', 'F#3', 'A3', 'D4'], arp: ['B3', 'D4', 'F#4', 'A4'] },            // Bm7
    { pad: ['E2', 'B2', 'G3', 'D4'], arp: ['E4', 'G4', 'B4', 'D5'] },              // Em7
    { pad: ['A2', 'E3', 'G3', 'D4'], arp: ['A3', 'D4', 'E4', 'G4'] },              // A7sus4
    { pad: ['D3', 'A3', 'C#4', 'E4', 'F#4'], arp: ['D4', 'F#4', 'A4', 'C#5'] },   // Dmaj9
    { pad: ['F#2', 'C#3', 'A3', 'E4'], arp: ['F#3', 'A3', 'C#4', 'E4'] },          // F#m7
    { pad: ['B2', 'F#3', 'A3', 'D4'], arp: ['B3', 'D4', 'F#4', 'A4'] },            // Bm7
    { pad: ['G2', 'D3', 'B3', 'F#4'], arp: ['G3', 'B3', 'D4', 'F#4'] },            // Gmaj7
    { pad: ['E2', 'B2', 'G3', 'D4'], arp: ['E4', 'G4', 'B4', 'D5'] },              // Em7
    { pad: ['F#2', 'D3', 'A3', 'D4'], arp: ['F#3', 'A3', 'D4', 'F#4'] },           // D/F#
    { pad: ['G2', 'D3', 'B3', 'E4'], arp: ['G3', 'B3', 'D4', 'E4'] },              // G6
    { pad: ['A2', 'E3', 'G3', 'D4'], arp: ['A3', 'D4', 'E4', 'G4'] },              // A7sus4 -> D
  ];

  // “First Snow” — the original music-box melody. Each phrase is one bar (4 beats).
  const MELODY = [
    [['F#5', 1.5], ['A5', .5], ['F#5', 1], ['E5', .5], ['D5', .5]],
    [['D5', 1.5], ['F#5', .5], ['A5', 1], ['B5', 1]],
    [['B5', 1], ['A5', .5], ['F#5', .5], ['D5', 1], ['E5', 1]],
    [['E5', 2], ['D5', 2]],
    [['C#5', 1.5], ['E5', .5], ['F#5', 1], ['A5', 1]],
    [['F#5', 1.5], ['E5', .5], ['D5', 1], ['B4', 1]],
    [['E5', 1], ['G5', 1], ['B5', 1], ['A5', 1]],
    [['A5', 1.5], ['G5', .5], ['E5', 2]],
    [['A5', 1], ['F#5', 1], ['D5', 1], ['E5', 1]],
    [['F#5', 1.5], ['A5', .5], ['C#6', 1], ['A5', 1]],
    [['B5', 1.5], ['A5', .5], ['F#5', 1], ['D5', 1]],
    [['E5', 2], ['F#5', 1], ['G5', 1]],
    [['G5', 1.5], ['F#5', .5], ['E5', 1], ['B4', 1]],
    [['D5', 1], ['E5', 1], ['F#5', 1.5], ['A5', .5]],
    [['B5', 1], ['G5', 1], ['E5', 1], ['D5', 1]],
    [['E5', 1.5], ['D5', .5], ['D5', 2]],
  ];

  // Flatten the whole arrangement into beat-indexed events, so the scheduler
  // stays tiny and the music can run forever without a separate sequencer.
  const TRACK = [];
  CHORDS.forEach((chord, bar) => {
    TRACK.push({ beat: bar * 4, kind: 'pad', chord });
    const pattern = [0, 1, 2, 3, 2, 1, 2, 3];
    pattern.forEach((idx, step) => {
      TRACK.push({ beat: bar * 4 + step * 0.5, kind: 'harp', note: chord.arp[idx], vol: step % 3 === 0 ? 0.72 : 0.52 });
    });
  });
  MELODY.forEach((phrase, bar) => {
    let b = 0;
    phrase.forEach(([name, beats], idx) => {
      TRACK.push({ beat: bar * 4 + b, kind: 'bell', note: name, beats, vol: idx === 0 ? 0.82 : 0.64 });
      b += beats;
    });
  });
  for (let bar = 0; bar < 16; bar += 2) {
    TRACK.push({ beat: bar * 4, kind: 'jingle', vol: 0.8 });
  }
  TRACK.sort((a, b) => a.beat - b.beat);

  const audio = {
    ctx: null,
    master: null,
    input: null,
    dry: null,
    wet: null,
    conv: null,
    padFilter: null,
    noise: null,
    timer: 0,
    loopStart: 0,
    eventIndex: 0,
    on: false,
    analyser: null,
    levelBuffer: null,
  };

  function makeReverbBuffer(c) {
    const seconds = 3.4;
    const len = Math.floor(c.sampleRate * seconds);
    const buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let smooth = 0;
      for (let i = 0; i < len; i++) {
        const p = i / len;
        const white = Math.random() * 2 - 1;
        smooth = smooth * 0.68 + white * 0.32;
        data[i] = smooth * Math.pow(1 - p, 2.7) * (0.6 + 0.4 * Math.exp(-p * 8));
      }
    }
    return buf;
  }

  function makeNoiseBuffer(c) {
    const len = Math.floor(c.sampleRate * 2.5);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  function buildAudio() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      audio.ctx = new AC();
      const c = audio.ctx;

      audio.master = c.createGain();
      audio.master.gain.value = 0;
      audio.master.connect(c.destination);

      audio.input = c.createGain();
      audio.dry = c.createGain();
      audio.dry.gain.value = 0.82;
      audio.input.connect(audio.dry);
      audio.dry.connect(audio.master);

      // A long, dark, noise-decay impulse — makes the music box feel like it
      // is playing in a snowy forest clearing rather than a dry speaker.
      audio.conv = c.createConvolver();
      audio.conv.buffer = makeReverbBuffer(c);
      audio.wet = c.createGain();
      audio.wet.gain.value = 0.36;
      audio.input.connect(audio.conv);
      audio.conv.connect(audio.wet);
      audio.wet.connect(audio.master);

      audio.padFilter = c.createBiquadFilter();
      audio.padFilter.type = 'lowpass';
      audio.padFilter.frequency.value = 900;
      audio.padFilter.Q.value = 0.25;
      audio.padFilter.connect(audio.input);

      audio.noise = makeNoiseBuffer(c);

      // A low, breathing winter wind: filtered noise with a slow LFO.
      const wind = c.createBufferSource();
      wind.buffer = audio.noise;
      wind.loop = true;
      const wf = c.createBiquadFilter();
      wf.type = 'lowpass';
      wf.frequency.value = 320;
      wf.Q.value = 0.2;
      const wg = c.createGain();
      wg.gain.value = 0.042;
      wind.connect(wf);
      wf.connect(wg);
      wg.connect(audio.input);
      const lfo = c.createOscillator();
      lfo.frequency.value = 0.075;
      const lfoGain = c.createGain();
      lfoGain.gain.value = 0.016;
      lfo.connect(lfoGain);
      lfoGain.connect(wg.gain);
      wind.start(0);
      lfo.start(0);

      audio.analyser = c.createAnalyser();
      audio.analyser.fftSize = 2048;
      audio.master.connect(audio.analyser);
      audio.levelBuffer = new Float32Array(audio.analyser.fftSize);
      return true;
    } catch (err) {
      audio.ctx = null;
      return false;
    }
  }

  // Music box: a soft bell-like pluck with a gentle sine partial and a tiny
  // triangle overtone. Held longer for the long notes of the lullaby.
  function playBell(freq, when, beats = 1, vol = 1) {
    const c = audio.ctx;
    if (!c) return;
    const hold = Math.max(0.52, Math.min(2.6, beats * BEAT * 1.65));
    const peak = 0.19 * vol;
    const out = c.createGain();
    out.gain.setValueAtTime(0.0001, when);
    out.gain.linearRampToValueAtTime(peak, when + 0.008);
    out.gain.exponentialRampToValueAtTime(peak * 0.4, when + Math.min(0.35, hold * 0.3));
    out.gain.exponentialRampToValueAtTime(0.0001, when + hold);

    const o1 = c.createOscillator();
    o1.type = 'sine';
    o1.frequency.value = freq * 1.0004;
    o1.connect(out);

    const o2 = c.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = freq * 2.001;
    const g2 = c.createGain();
    g2.gain.value = 0.18;
    o2.connect(g2);
    g2.connect(out);

    const o3 = c.createOscillator();
    o3.type = 'triangle';
    o3.frequency.value = freq * 3.003;
    const g3 = c.createGain();
    g3.gain.value = 0.035;
    o3.connect(g3);
    g3.connect(out);

    out.connect(audio.input);
    o1.start(when);
    o2.start(when);
    o3.start(when);
    const end = when + hold + 0.05;
    o1.stop(end);
    o2.stop(end);
    o3.stop(end);
  }

  // A mellow harp/celesta pluck for the arpeggio.
  function playHarp(freq, when, vol = 1) {
    const c = audio.ctx;
    if (!c) return;
    const out = c.createGain();
    const peak = 0.105 * vol;
    out.gain.setValueAtTime(0.0001, when);
    out.gain.linearRampToValueAtTime(peak, when + 0.012);
    out.gain.exponentialRampToValueAtTime(0.0001, when + 1.05);

    const o1 = c.createOscillator();
    o1.type = 'triangle';
    o1.frequency.value = freq;
    o1.connect(out);

    const o2 = c.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = freq * 2;
    const g2 = c.createGain();
    g2.gain.value = 0.12;
    o2.connect(g2);
    g2.connect(out);

    if (c.createStereoPanner) {
      const pan = c.createStereoPanner();
      pan.pan.value = (Math.random() * 2 - 1) * 0.25;
      out.connect(pan);
      pan.connect(audio.input);
    } else {
      out.connect(audio.input);
    }
    o1.start(when);
    o2.start(when);
    o1.stop(when + 1.1);
    o2.stop(when + 1.1);
  }

  // Warm sustained chord, one bar long with a slow attack and release.
  function playPad(chord, when) {
    const c = audio.ctx;
    if (!c) return;
    const count = chord.pad.length;
    const out = c.createGain();
    const peak = 0.16;
    out.gain.setValueAtTime(0.0001, when);
    out.gain.linearRampToValueAtTime(peak, when + 1.15);
    out.gain.setValueAtTime(peak, when + BAR - 0.25);
    out.gain.exponentialRampToValueAtTime(0.0001, when + BAR + 1.85);
    out.connect(audio.padFilter);

    chord.pad.forEach(name => {
      const f = noteHz(name);
      const a = c.createOscillator();
      a.type = 'triangle';
      a.frequency.value = f;
      const ga = c.createGain();
      ga.gain.value = 1 / count;
      a.connect(ga);
      ga.connect(out);

      const b = c.createOscillator();
      b.type = 'sine';
      b.frequency.value = f * 2.002;
      const gb = c.createGain();
      gb.gain.value = 0.11 / count;
      b.connect(gb);
      gb.connect(out);

      a.start(when);
      b.start(when);
      a.stop(when + BAR + 1.95);
      b.stop(when + BAR + 1.95);
    });
  }

  // Very soft sleigh-bell grains — just a breath of winter sparkle.
  function playJingle(when, vol = 1) {
    const c = audio.ctx;
    if (!c) return;
    const src = c.createBufferSource();
    src.buffer = audio.noise;
    src.loop = true;
    const hp = c.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2600;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 4800;
    bp.Q.value = 0.9;
    const out = c.createGain();
    const peak = 0.04 * vol;
    out.gain.setValueAtTime(0.0001, when);
    for (let k = 0; k < 4; k++) {
      const t0 = when + k * 0.065;
      out.gain.setValueAtTime(0.0001, t0);
      out.gain.linearRampToValueAtTime(peak * (1 - k * 0.18), t0 + 0.008);
      out.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.075);
    }
    src.connect(hp);
    hp.connect(bp);
    bp.connect(out);
    out.connect(audio.input);
    src.start(when, Math.random() * 1.5, 0.45);
  }

  function scheduleMusic() {
    if (!audio.ctx || !audio.on) return;
    const horizon = audio.ctx.currentTime + 1.25;
    let guard = 0;
    while (audio.eventIndex < TRACK.length && audio.loopStart + TRACK[audio.eventIndex].beat * BEAT < horizon && guard++ < 200) {
      const e = TRACK[audio.eventIndex];
      const when = audio.loopStart + e.beat * BEAT;
      if (when >= audio.ctx.currentTime - 0.06) {
        if (e.kind === 'pad') playPad(e.chord, when);
        else if (e.kind === 'bell') playBell(noteHz(e.note), when, e.beats, e.vol);
        else if (e.kind === 'harp') playHarp(noteHz(e.note), when, e.vol);
        else if (e.kind === 'jingle') playJingle(when, e.vol);
      }
      audio.eventIndex++;
      if (audio.eventIndex >= TRACK.length) {
        audio.eventIndex = 0;
        audio.loopStart += LOOP_BEATS * BEAT;
      }
    }
  }

  function startMusicClock() {
    if (!audio.ctx) return;
    audio.loopStart = audio.ctx.currentTime + 0.2;
    audio.eventIndex = 0;
    clearInterval(audio.timer);
    audio.timer = window.setInterval(scheduleMusic, 160);
    scheduleMusic();
  }

  function stopMusicClock() {
    clearInterval(audio.timer);
    audio.timer = 0;
  }

  async function setSound(on) {
    if (on) {
      if (!audio.ctx && !buildAudio()) return;
      try {
        await audio.ctx.resume();
      } catch (err) { /* the browser can refuse; the rest of the card still works */ }
      audio.on = true;
      state.audioOn = true;
      const now = audio.ctx.currentTime;
      audio.master.gain.cancelScheduledValues(now);
      audio.master.gain.setValueAtTime(Math.max(0.0001, audio.master.gain.value), now);
      audio.master.gain.linearRampToValueAtTime(0.95, now + 0.9);
      if (!audio.timer) startMusicClock();
      else scheduleMusic();
    } else {
      audio.on = false;
      state.audioOn = false;
      stopMusicClock();
      if (audio.ctx) {
        const now = audio.ctx.currentTime;
        audio.master.gain.cancelScheduledValues(now);
        audio.master.gain.setValueAtTime(audio.master.gain.value, now);
        audio.master.gain.linearRampToValueAtTime(0.0001, now + 0.3);
      }
    }
    soundBtn.setAttribute('aria-pressed', String(audio.on));
    soundBtn.setAttribute('aria-label', audio.on ? '关闭背景音乐《初雪》' : '开启背景音乐《初雪》');
    soundLabel.textContent = audio.on ? '音乐 · 开' : '音乐';
  }

  function toggleSound() {
    setSound(!audio.on);
  }

  function readAudioLevel() {
    if (!audio.analyser || !audio.levelBuffer) return null;
    audio.analyser.getFloatTimeDomainData(audio.levelBuffer);
    let sum = 0;
    let peak = 0;
    for (let i = 0; i < audio.levelBuffer.length; i++) {
      const v = audio.levelBuffer[i];
      sum += v * v;
      if (Math.abs(v) > peak) peak = Math.abs(v);
    }
    return { rms: Math.sqrt(sum / audio.levelBuffer.length), peak };
  }

  function playChime() {
    if (!audio.on || !audio.ctx) return;
    const now = audio.ctx.currentTime + 0.01;
    const notes = [1174.66, 1479.98, 1760.0];
    notes.forEach((hz, i) => playBell(hz, now + i * 0.06, 0.45, 0.55));
  }

  // ─────────────────────────────────────────────────── main loop / replay
  function replay() {
    state.frozen = false;
    root.classList.remove('is-frozen');
    state.t = 0;
    state.clock = 0;
    state.bursts.length = 0;
    state.rings.length = 0;
    state.titleOn = null;
    state.hintOn = null;
    view.dragYaw = 0;
    view.dragPitch = 0;
    view.pointerId = null;
    view.dragging = false;
    stage.classList.remove('is-spinning');
    state.lastNow = performance.now();
    doc.querySelectorAll('.blessing').forEach(el => el.remove());
    syncDom(true);
    state.dirty = true;
    // The winter ambience is a continuous 53-second loop, so a replay of the
    // animation leaves it drifting along without a hiccup.
  }

  function frame(now) {
    if (!state.ready) return;
    if (!state.lastNow) state.lastNow = now;
    let dt = (now - state.lastNow) / 1000;
    state.lastNow = now;
    if (!isFinite(dt) || dt < 0) dt = 0;
    dt = Math.min(dt, 0.05);

    if (!state.frozen) {
      state.t += dt;
      state.clock += dt;
      updateParallax(dt);
      updateTransients(dt);
      state.dirty = true;
    }

    syncDom(false);
    if (state.dirty) render();
    requestAnimationFrame(frame);
  }

  // ─────────────────────────────────────────────────── boot
  function boot() {
    splitLetters();

    soundBtn.addEventListener('click', toggleSound);
    replayBtn.addEventListener('click', replay);

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    stage.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('blur', () => {
      if (view.pointerId !== null) {
        view.pointerId = null;
        view.dragging = false;
        stage.classList.remove('is-spinning');
      }
    });
    document.addEventListener('pointerleave', () => {
      state.tx = 0;
      state.ty = 0;
      state.hasTrail = false;
    });
    window.addEventListener('resize', requestResize);
    window.addEventListener('orientationchange', requestResize);

    window.addEventListener('keydown', e => {
      if (gatePending) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'r') replay();
      else if (k === 'm') toggleSound();
    });

    resize();
    syncDom(true);

    function shouldShowGate() {
      if (wantsStill || state.frozen || wantsAutoplay) return false;
      const forced = query.get('gate');
      if (forced === '0') return false;
      if (forced === '1') return true;
      const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
      return state.W <= 820 || coarse;
    }

    // On a phone, the first tap both starts the story and unlocks audio.
    gatePending = shouldShowGate();
    if (gatePending) root.classList.add('has-gate');

    const startShow = (autoMusic = wantsAutoplay) => {
      if (showStarted || state.frozen) return;
      showStarted = true;
      state.lastNow = performance.now();
      state.dirty = true;
      requestAnimationFrame(frame);
      if (autoMusic) {
        window.setTimeout(() => { setSound(true).catch(() => {}); }, 80);
      }
    };

    const dismissGate = () => {
      if (!gatePending) return;
      gatePending = false;
      gate.classList.add('is-leaving');
      gate.setAttribute('aria-hidden', 'true');
      window.setTimeout(() => root.classList.remove('has-gate'), 900);
      startShow(false);
      // Still inside the tap handler → the browser treats this as a user gesture.
      setSound(true).catch(() => {});
    };

    if (gatePending) {
      gate.addEventListener('click', dismissGate);
      gate.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          dismissGate();
        }
      });
    }

    const begin = () => {
      if (state.ready) return;
      state.ready = true;
      doc.body.classList.add('is-ready');
      state.lastNow = performance.now();
      if (state.frozen) {
        render();
        requestAnimationFrame(frame);
        return;
      }
      if (gatePending) {
        // Paint the opening frame; time stays at zero until the guest taps.
        render();
        return;
      }
      startShow();
    };

    // Fonts are embedded data URIs, but wait for them so the first title frame is crisp.
    const fontsReady = doc.fonts && doc.fonts.ready ? doc.fonts.ready : Promise.resolve();
    Promise.race([
      fontsReady,
      new Promise(res => setTimeout(res, 1100)),
    ]).then(begin).catch(begin);
    window.setTimeout(begin, 1600);

    // expose a tiny API for development / automated stills
    window.noel = {
      replay,
      seek(t) {
        state.t = Math.max(0, Number(t) || 0);
        state.clock = state.t;
        state.frozen = true;
        root.classList.add('is-frozen');
        view.dragYaw = 0;
        view.dragPitch = 0;
        view.pointerId = null;
        view.dragging = false;
        stage.classList.remove('is-spinning');
        state.titleOn = null;
        state.hintOn = null;
        syncDom(true);
        state.dirty = true;
      },
      play() {
        state.frozen = false;
        root.classList.remove('is-frozen');
        state.lastNow = performance.now();
        state.dirty = true;
      },
      get state() { return state; },
      get view() { return view; },
      get timeline() { return T; },
      get audioState() { return audio.ctx ? audio.ctx.state : 'unavailable'; },
      get audioLevel() { return readAudioLevel(); },
      get noteIndex() { return audio.eventIndex; },
    };
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();
