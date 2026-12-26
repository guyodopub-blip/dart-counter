/**
 * Celebration effects — renders what celebrate.js detected.
 *
 * Building blocks (combined per "recipe" below):
 *   - particles on a full-screen <canvas>: spark bursts, confetti rain, fireworks
 *   - banner: big animated text (CSS keyframes per tier, see app.css "Celebrations")
 *   - flash: brief full-screen colour wash
 *   - shake: short screen shake of the game view
 *   - ripple: concentric rings (bullseye)
 *   - pulse: the dart slot that triggered the event glows
 *   - sound: synthesised with WebAudio (no audio files → works offline, ~0 KB)
 *   - haptics: navigator.vibrate patterns (Android; ignored elsewhere)
 *
 * Accessibility: honours prefers-reduced-motion (no particles/shake/flash, banner fades only),
 * user settings (animations on/off, sound on/off), and announces the event in an aria-live region.
 * The overlay never intercepts taps, EXCEPT during the winning sequence (to avoid a stray tap
 * scoring after the game ended); that one can be skipped with a tap after 1.2 s.
 */

const C = { red: '#d7263d', green: '#1f9d55', cream: '#f1ead6', brass: '#e2b84c', white: '#ffffff', black: '#111111' };
const BOARD = [C.red, C.green, C.cream, C.brass];

/** Duration (ms) of each tier. */
const DURATION = { 1: 1000, 2: 1600, 3: 2800, 4: 3600 };
const HAPTICS = { 0: [40, 30, 90], 1: 15, 2: [30, 40, 30], 3: [60, 50, 60, 50, 140], 4: [100, 60, 100, 60, 320] };

/**
 * Recipes per celebration kind. `burst` = sparks from the anchor, `confetti` = rain from the top,
 * `fireworks` = number of rockets, `flash` = colour, `shake` = bool, `ripple` = bool.
 */
const RECIPES = {
  // Tier 1 — single remarkable dart (~1 s)
  t20:        { burst: 22, colors: [C.red, C.cream, C.brass], sound: 'ting' },
  triple:     { burst: 18, colors: [C.red, C.green, C.cream], sound: 'ting' },
  bullseye:   { burst: 16, colors: [C.red, C.green], ripple: true, sound: 'thunk' },
  closed:     { burst: 10, colors: [C.green, C.cream], sound: 'tick' },
  skip:       { burst: 14, colors: [C.brass, C.cream], sound: 'whoosh' },
  // Tier 2 — remarkable turn (~1.6 s)
  ton:        { burst: 45, colors: BOARD, flash: C.cream, sound: 'chord' },
  ton40:      { burst: 70, colors: BOARD, flash: C.brass, sound: 'chordUp' },
  leg:        { burst: 60, colors: [C.green, C.cream, C.brass], flash: C.green, sound: 'chordUp' },
  marks:      { burst: 50, colors: BOARD, flash: C.cream, sound: 'chord' },
  hatTrick:   { burst: 60, colors: [C.red, C.green, C.brass], flash: C.red, sound: 'chordUp' },
  // Tier 3 — exceptional (~2.8 s)
  max180:     { confetti: 170, fireworks: 2, colors: BOARD, flash: C.brass, shake: true, sound: 'fanfare' },
  bigCheckout:{ confetti: 140, fireworks: 2, colors: [C.green, C.brass, C.cream], flash: C.green, shake: true, sound: 'fanfare' },
  nineDarter: { confetti: 220, fireworks: 4, colors: [C.brass, C.white, C.brass], flash: C.white, shake: true, sound: 'fanfare' },
  whiteHorse: { confetti: 170, fireworks: 2, colors: [C.white, C.cream, C.brass], flash: C.white, shake: true, sound: 'fanfare' },
  nineMarks:  { confetti: 150, fireworks: 2, colors: BOARD, flash: C.brass, shake: true, sound: 'fanfare' },
  // Tier 4 — winning shot (handled by winSequence)
  win:        { sound: 'win' },
};

let layer, canvas, ctx, live;
let particles = [];
let raf = 0;
let blocking = false;
let cleanupTimers = [];
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** True while the winning sequence is playing (the app ignores darts meanwhile). */
export const isBlocking = () => blocking;

function ensureLayer() {
  if (layer) return;
  layer = document.createElement('div');
  layer.className = 'fx-layer';
  layer.setAttribute('aria-hidden', 'true');
  canvas = document.createElement('canvas');
  layer.appendChild(canvas);
  document.body.appendChild(layer);
  ctx = canvas.getContext('2d');
  live = document.createElement('div');
  live.className = 'sr-only';
  live.setAttribute('aria-live', 'polite');
  document.body.appendChild(live);
  resize();
  window.addEventListener('resize', resize);
}

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
  canvas.style.width = `${innerWidth}px`;
  canvas.style.height = `${innerHeight}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

const later = (ms, fn) => { const id = setTimeout(fn, ms); cleanupTimers.push(id); return id; };
const pick = (arr) => arr[(Math.random() * arr.length) | 0];

// ---------------------------------------------------------------------------
// Particles
// ---------------------------------------------------------------------------
function burst(x, y, n, colors, { speed = 6, life = 55, gravity = 0.16, size = 3 } = {}) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.4 + Math.random() * 0.8);
    particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1.5, g: gravity, life, max: life, c: pick(colors), s: size * (0.6 + Math.random() * 0.8), shape: 'spark' });
  }
  run();
}

function confetti(n, colors) {
  for (let i = 0; i < n; i++) {
    const life = 150 + Math.random() * 90;
    particles.push({
      x: Math.random() * innerWidth, y: -20 - Math.random() * innerHeight * 0.4,
      vx: (Math.random() - 0.5) * 2, vy: 2 + Math.random() * 3, g: 0.03, life, max: life,
      c: pick(colors), s: 5 + Math.random() * 5, shape: 'rect', r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3,
    });
  }
  run();
}

function firework(colors) {
  const x = innerWidth * (0.15 + Math.random() * 0.7);
  const y = innerHeight * (0.15 + Math.random() * 0.35);
  burst(x, y, 80, colors, { speed: 7, life: 75, gravity: 0.07, size: 3.2 });
}

function run() {
  if (raf) return;
  const step = () => {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    particles = particles.filter((p) => p.life > 0 && p.y < innerHeight + 40);
    if (particles.length > 900) particles.splice(0, particles.length - 900);
    for (const p of particles) {
      p.vx *= 0.985; p.vy = p.vy * 0.985 + p.g;
      p.x += p.vx; p.y += p.vy; p.life--;
      ctx.globalAlpha = Math.min(1, (p.life / p.max) * 1.6);
      ctx.fillStyle = p.c;
      if (p.shape === 'streak') {
        ctx.fillRect(p.x, p.y, p.len, p.s);
      } else if (p.shape === 'rect') {
        p.r += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
        ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2 * Math.abs(Math.cos(p.r * 2)) + 1);
        ctx.restore();
      } else {
        ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    raf = particles.length ? requestAnimationFrame(step) : 0;
    if (!raf) ctx.clearRect(0, 0, innerWidth, innerHeight);
  };
  raf = requestAnimationFrame(step);
}

// ---------------------------------------------------------------------------
// DOM effects
// ---------------------------------------------------------------------------
function el(cls, html = '', style = '') {
  const d = document.createElement('div');
  d.className = cls;
  if (style) d.style.cssText = style;
  d.innerHTML = html;
  layer.appendChild(d);
  return d;
}

function clearBanners() {
  layer.querySelectorAll('.fx-banner, .fx-flash, .fx-ripple, .fx-dim').forEach((n) => n.remove());
}

function flash(color) { const f = el('fx-flash', '', `--c:${color}`); later(600, () => f.remove()); }

function shake() {
  const v = document.getElementById('view');
  v.classList.remove('fx-shake'); void v.offsetWidth; v.classList.add('fx-shake');
  later(650, () => v.classList.remove('fx-shake'));
}

function ripple(x, y) {
  for (let i = 0; i < 3; i++) {
    const r = el('fx-ripple', '', `left:${x}px;top:${y}px;animation-delay:${i * 140}ms`);
    later(1100, () => r.remove());
  }
}

const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function banner(tier, title, sub, ms) {
  const b = el(`fx-banner t${tier}`, `<div class="fx-title">${escapeHtml(title)}</div>${sub ? `<div class="fx-sub">${escapeHtml(sub)}</div>` : ''}`, `--dur:${ms}ms`);
  later(ms, () => b.remove());
}

// ---------------------------------------------------------------------------
// Sound (WebAudio synthesis)
// ---------------------------------------------------------------------------
let ac, master;
function audio() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ac = new AC();
    master = ac.createGain();
    master.gain.value = 0.35;
    master.connect(ac.destination);
  }
  if (ac.state === 'suspended') ac.resume();
  return ac;
}

function tone(freq, at, dur, { type = 'sine', gain = 0.4, attack = 0.006, slideTo, lowpass } = {}) {
  const t0 = ac.currentTime + at;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  let node = o.connect(g);
  if (lowpass) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lowpass; node = g.connect(f); }
  node.connect(master);
  o.start(t0); o.stop(t0 + dur + 0.05);
}

let noiseBuf;
function noise(at, dur, { gain = 0.3, freq = 1000, q = 0.8, attack = 0.01, sweepTo, type = 'bandpass' } = {}) {
  if (!noiseBuf) {
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t0 = ac.currentTime + at;
  const src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const f = ac.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t0);
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t0 + dur);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t0); src.stop(t0 + dur + 0.05);
}

const crowd = (at, dur, gain = 0.35) => {
  noise(at, dur, { gain, freq: 900, q: 0.5, attack: 0.35 });
  noise(at + 0.1, dur * 0.9, { gain: gain * 0.6, freq: 1800, q: 0.7, attack: 0.4 });
};

const SOUNDS = {
  ting: () => { tone(1568, 0, 0.4, { gain: 0.35 }); tone(2349, 0, 0.25, { gain: 0.12 }); },
  thunk: () => { tone(170, 0, 0.16, { gain: 0.7, slideTo: 55 }); noise(0, 0.05, { gain: 0.25, freq: 2500 }); tone(1319, 0.09, 0.45, { gain: 0.25 }); tone(1976, 0.09, 0.3, { gain: 0.1 }); },
  tick: () => tone(880, 0, 0.14, { type: 'triangle', gain: 0.3 }),
  whoosh: () => noise(0, 0.4, { gain: 0.35, freq: 500, sweepTo: 3500, q: 1.2, attack: 0.08 }),
  chord: () => [523, 659, 784].forEach((f, i) => tone(f, i * 0.07, 0.7, { type: 'triangle', gain: 0.25 })),
  chordUp: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.07, 0.9, { type: 'triangle', gain: 0.25 })); crowd(0.1, 1.2, 0.15); },
  fanfare: () => {
    [[392, 0, 0.16], [523, 0.16, 0.16], [659, 0.32, 0.16], [784, 0.48, 1.1]].forEach(([f, at, d]) => {
      tone(f, at, d, { type: 'sawtooth', gain: 0.18, lowpass: 2200, attack: 0.02 });
      tone(f / 2, at, d, { type: 'square', gain: 0.05, lowpass: 900, attack: 0.02 });
    });
    crowd(0.25, 2.4, 0.35);
  },
  win: () => {
    [[523, 0, 0.18], [659, 0.18, 0.18], [784, 0.36, 0.18], [1047, 0.54, 1.6]].forEach(([f, at, d]) =>
      tone(f, at, d, { type: 'sawtooth', gain: 0.2, lowpass: 2600, attack: 0.02 }));
    [523, 659, 784].forEach((f) => tone(f, 0.54, 1.6, { type: 'triangle', gain: 0.14, attack: 0.05 }));
    tone(65, 0, 0.5, { gain: 0.6, slideTo: 40 }); // low "boom"
    crowd(0.3, 3.4, 0.45);
    [0.5, 1.0, 1.45, 1.9, 2.4].forEach((at) => noise(at, 0.12, { gain: 0.3, freq: 3000, type: 'highpass', attack: 0.002 }));
  },
  bust: () => { tone(220, 0, 0.25, { type: 'square', gain: 0.12, slideTo: 110, lowpass: 1200 }); },
  /** Wind gust for "OUT": two band-passed noise layers sweeping up then down. */
  wind: () => {
    noise(0, 1.1, { gain: 0.7, freq: 250, sweepTo: 2400, q: 0.6, attack: 0.18 });
    noise(0.12, 0.95, { gain: 0.4, freq: 1400, sweepTo: 350, q: 0.9, attack: 0.25 });
    noise(0, 0.5, { gain: 0.25, freq: 120, type: 'lowpass', attack: 0.1 });
  },
  /** Fallback "fail" sound (sad trombone) when no media/fail.mp3 is provided. */
  sad: () => {
    [[392, 0, 0.32], [370, 0.34, 0.32], [349, 0.68, 0.32]].forEach(([f, at, d]) =>
      tone(f, at, d, { type: 'sawtooth', gain: 0.18, lowpass: 1400, attack: 0.02 }));
    const t0 = ac.currentTime + 1.02;
    const o = ac.createOscillator(); const g = ac.createGain(); const lfo = ac.createOscillator(); const depth = ac.createGain();
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1400;
    o.type = 'sawtooth'; o.frequency.setValueAtTime(330, t0); o.frequency.linearRampToValueAtTime(311, t0 + 1.2);
    lfo.frequency.value = 6; depth.gain.value = 7; lfo.connect(depth).connect(o.frequency);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.18, t0 + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.3);
    o.connect(g).connect(f).connect(master);
    o.start(t0); lfo.start(t0); o.stop(t0 + 1.35); lfo.stop(t0 + 1.35);
  },
};

// ---------------------------------------------------------------------------
// Custom "fail" media (zero-point turn), chosen at random
// Drop your own files in public/media/, numbered without gaps:
//   sounds: fail.mp3, fail1.mp3, fail2.mp3, …
//   images: fail.png, fail1.png, fail2.png, … (.jpg, .jpeg, .webp, .gif also accepted)
// A static site cannot list a folder, so the files are discovered by trying the names in order;
// discovery stops after 2 missing numbers in a row (so starting at fail1 is fine, a big gap is not).
// Sound and image are drawn independently, never the same file twice in a row when there are several.
// Optional: without files a synthesised sound and an emoji are used. Local files only (offline + APK).
// ---------------------------------------------------------------------------
const MEDIA = { images: [], sounds: [], probed: false, current: null, lastImg: -1, lastSnd: -1 };
const MAX_FAIL_MS = 4000;      // the image and the sound stop together after at most 4 s
const MAX_MEDIA_INDEX = 50;    // fail … fail50
const MAX_MISSES_IN_A_ROW = 2;
const IMG_EXT = ['png', 'jpg', 'jpeg', 'webp', 'gif'];

/** File base name for an index: 0 → "fail", 3 → "fail3". */
export const failName = (i) => (i === 0 ? 'fail' : `fail${i}`);

/** Random index in [0, n), avoiding `last` when there is a choice. */
export function pickIndex(n, last = -1, rnd = Math.random) {
  if (n <= 0) return -1;
  if (n === 1) return 0;
  if (last < 0 || last >= n) return Math.min(n - 1, Math.floor(rnd() * n));
  const i = Math.floor(rnd() * (n - 1)); // uniform among the n-1 other files
  return Math.min(n - 1, i >= last ? i + 1 : i);
}

const loadImage = (src) => new Promise((ok) => {
  const im = new Image();
  im.onload = () => ok(true);
  im.onerror = () => ok(false);
  im.src = src;
});

const loadAudio = (src) => new Promise((ok) => {
  try {
    const a = new Audio();
    a.preload = 'auto';
    const done = (v) => { a.onloadedmetadata = a.onerror = null; ok(v); };
    a.onloadedmetadata = () => done(a);
    a.onerror = () => done(null);
    setTimeout(() => done(null), 8000);
    a.src = src;
    a.load();
  } catch { ok(null); }
});

/** Walk fail, fail1, fail2… calling `found(i)` until MAX_MISSES_IN_A_ROW consecutive misses. */
async function discover(found) {
  let misses = 0;
  for (let i = 0; i <= MAX_MEDIA_INDEX && misses < MAX_MISSES_IN_A_ROW; i++) {
    misses = (await found(i)) ? 0 : misses + 1;
  }
}

/** Discover and preload the optional media once (called at startup so playback starts in sync). */
export function prepareMedia() {
  if (MEDIA.probed) return;
  MEDIA.probed = true;
  discover(async (i) => {
    for (const ext of IMG_EXT) {
      const src = `/media/${failName(i)}.${ext}`;
      if (await loadImage(src)) { MEDIA.images.push(src); return true; }
    }
    return false;
  });
  discover(async (i) => {
    const a = await loadAudio(`/media/${failName(i)}.mp3`);
    if (a) MEDIA.sounds.push(a);
    return !!a;
  });
}

/** Random image path (or null when none was provided). */
function pickImage() {
  const i = pickIndex(MEDIA.images.length, MEDIA.lastImg);
  if (i < 0) return null;
  MEDIA.lastImg = i;
  return MEDIA.images[i];
}

function stopFailSound() {
  try { if (MEDIA.current && !MEDIA.current.paused) MEDIA.current.pause(); } catch { /* ignore */ }
  MEDIA.current = null;
}

/** Play a random fail sound; resolves with the visual duration (ms) once playback has actually started. */
function playFailSound() {
  const fallback = () => { playSound('sad'); return 2600; };
  const i = pickIndex(MEDIA.sounds.length, MEDIA.lastSnd);
  if (i < 0) return Promise.resolve(fallback());
  MEDIA.lastSnd = i;
  const a = MEDIA.sounds[i];
  MEDIA.current = a;
  try { a.currentTime = 0; } catch { /* ignore */ }
  return a.play()
    .then(() => Math.min(MAX_FAIL_MS, Math.max(1500, Number.isFinite(a.duration) ? a.duration * 1000 : 2600)))
    .catch(fallback);
}

/** Play a named sound (silently ignored if WebAudio is unavailable). */
export function playSound(name) {
  try { if (audio() && SOUNDS[name]) SOUNDS[name](); } catch { /* ignore */ }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Play a celebration.
 * @param c        result of celebrate.detect()
 * @param opts.t   translator function
 * @param opts.anchor  element where the dart-level effect starts (last dart slot), optional
 * @param opts.animations / opts.sound  user settings
 * @returns Promise resolved when the celebration is over (only the winning one is awaited)
 */
export function celebrate(c, { t, anchor, animations = true, sound = true }) {
  ensureLayer();
  stopFailSound();
  const recipe = RECIPES[c.kind] || {};
  const motion = animations && !reducedMotion();
  if (c.tier === 0) return taunt(c, { t, animations, sound, motion });
  if (sound) playSound(recipe.sound);
  try { if (animations) navigator.vibrate?.(HAPTICS[c.tier]); } catch { /* ignore */ }

  const title = c.kind === 'win' ? c.name : t(`fx.${c.kind}`, { value: c.value, name: c.name });
  const sub = c.kind === 'win' ? t('fx.win.sub') : c.tier >= 2 ? t(`fx.${c.kind}.sub`, { value: c.value, name: c.name }) : '';
  live.textContent = `${title} ${sub}`.trim();

  if (c.kind === 'win') return winSequence(c, t, { animations, motion });
  if (!animations) return Promise.resolve();

  clearBanners();
  const ms = DURATION[c.tier];
  const r = anchor?.getBoundingClientRect?.();
  const x = r ? r.left + r.width / 2 : innerWidth / 2;
  const y = r ? r.top + r.height / 2 : innerHeight * 0.4;

  if (anchor) { anchor.classList.add('fx-pulse'); later(900, () => anchor.classList.remove('fx-pulse')); }
  if (motion) {
    if (recipe.burst) burst(x, y, recipe.burst, recipe.colors, { speed: c.tier === 1 ? 4.5 : 7 });
    if (recipe.confetti) confetti(recipe.confetti, recipe.colors);
    for (let i = 0; i < (recipe.fireworks || 0); i++) later(250 + i * 450, () => firework(recipe.colors));
    if (recipe.flash) flash(recipe.flash);
    if (recipe.shake) shake();
    if (recipe.ripple) ripple(x, y);
  }
  banner(c.tier, title, sub, ms);
  return new Promise((res) => later(ms, res));
}

/**
 * Taunts.
 *  'zero': cursed image (media/fail.*) zooms in with a jitter, synchronised with media/fail.mp3:
 *          the visual starts when the audio actually starts playing and both stop together (≤ 4 s).
 *  'out' : fast wind gust — horizontal streaks across the screen, "OUT TU ES NULL" blown in and out (1.2 s).
 * Never blocks input; the next dart interrupts it.
 */
function taunt(c, { t, animations, sound, motion }) {
  try { if (animations) navigator.vibrate?.(HAPTICS[0]); } catch { /* ignore */ }
  clearBanners();
  if (c.kind === 'out') {
    const title = t('fx.out');
    live.textContent = title;
    if (sound) playSound('wind');
    if (!animations) return Promise.resolve();
    const ms = 1200;
    banner('out', title, '', ms);
    if (motion) {
      const colors = [C.cream, C.white, '#9fb3c8'];
      for (let i = 0; i < 46; i++) {
        const life = 30 + Math.random() * 25;
        particles.push({ x: -200 - Math.random() * innerWidth * 0.6, y: Math.random() * innerHeight, vx: 22 + Math.random() * 22, vy: (Math.random() - 0.5) * 0.6,
          g: 0, life, max: life, c: pick(colors), s: 1 + Math.random() * 2, len: 60 + Math.random() * 160, shape: 'streak' });
      }
      run();
      later(120, shake);
    }
    return new Promise((res) => later(ms, res));
  }

  // 'zero'
  const title = t('fx.zero');
  const sub = t('fx.zero.sub', { name: c.name });
  live.textContent = `${title} ${sub}`;
  const show = (ms) => {
    if (!animations) { later(ms, stopFailSound); return; }
    clearBanners();
    const src = pickImage();
    const pic = src ? `<img class="fx-fail-img" src="${src}" alt="">` : '<div class="fx-fail-emoji">💀</div>';
    const b = el('fx-banner zero', `${pic}<div class="fx-title">${escapeHtml(title)}</div><div class="fx-sub">${escapeHtml(sub)}</div>`, `--dur:${ms}ms`);
    later(ms, () => { b.remove(); stopFailSound(); });
    if (motion) later(100, shake);
  };
  if (sound) return playFailSound().then((ms) => { show(ms); return new Promise((res) => later(ms, res)); });
  show(2600);
  return new Promise((res) => later(2600, res));
}

/** The winning shot: dim + freeze, fireworks volley, zooming name, then hand over to the result dialog. */
function winSequence(c, t, { animations, motion }) {
  if (!animations) return Promise.resolve();
  clearBanners();
  blocking = true;
  const d = c.detail;
  let detail = '';
  if (d?.kind === 'nineDarter') detail = t('fx.nineDarter');
  else if (d && ['leg', 'bigCheckout'].includes(d.kind)) detail = t('fx.win.checkout', { value: d.value });
  else if (d && d.tier >= 2) detail = t(`fx.${d.kind}`, { value: d.value });

  return new Promise((resolve) => {
    let done = false;
    const dim = el('fx-dim');
    const b = el('fx-banner t4',
      `<div class="fx-trophy">🏆</div><div class="fx-title">${escapeHtml(c.name)}</div><div class="fx-sub">${escapeHtml(t('fx.win.sub'))}</div>
       ${detail ? `<div class="fx-detail">${escapeHtml(detail)}</div>` : ''}<div class="fx-skip">${escapeHtml(t('fx.tapToContinue'))}</div>`);
    const finish = () => {
      if (done) return;
      done = true;
      blocking = false;
      dim.remove(); b.remove();
      resolve();
    };
    if (motion) {
      flash(C.white);
      shake();
      [0, 380, 760, 1150, 1600, 2100, 2600].forEach((ms) => later(ms, () => firework(ms % 2 ? [C.brass, C.cream] : [C.red, C.green, C.brass])));
      later(500, () => confetti(220, [C.red, C.green, C.cream, C.brass]));
    }
    later(1200, () => { dim.classList.add('skippable'); dim.addEventListener('click', finish, { once: true }); });
    later(DURATION[4], finish);
  });
}
