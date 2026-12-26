/**
 * OUT — main application (SPA controller).
 *
 * Architecture (no framework, no build step):
 *   - Hash router: #/ (setup), #/game, #/summary/<gameId>, #/players, #/stats[/<playerId>], #/history, #/settings
 *   - Each route has a render function returning an HTML string injected into <main id="view">.
 *   - User interactions are handled by ONE delegated click listener reading data-action attributes.
 *   - Game logic lives in js/games/*.js (pure state machines). Before each dart, the state is
 *     JSON-snapshotted into an undo stack, which is persisted with the game in progress.
 *   - All user-facing text goes through t() (js/i18n.js). French is the default language.
 *   - Big shots are detected by js/celebrate.js and rendered by js/fx.js (see docs/UX-SPEC.md).
 */
import * as store from './store.js';
import { playerStats } from './stats.js';
import { esc, fmt, toast, modal, confirmBox, sparkline, buzz } from './ui.js';
import { t, setLang, getLang, LANGS, langInfo, locale, translateDom, DEFAULT_LANG } from './i18n.js';
import { detect } from './celebrate.js';
import { celebrate, isBlocking, playSound, prepareMedia } from './fx.js';
import { TIER } from './celebrate.js';
import { dartLabel, uid } from './games/common.js';
import * as X01 from './games/x01.js';
import * as Cricket from './games/cricket.js';
import * as ATW from './games/atw.js';

const ENGINES = { x01: X01, cricket: Cricket, atw: ATW };
const GAME_TYPES = ['x01', 'cricket', 'atw'];

const view = document.getElementById('view');
const tabbar = document.getElementById('tabbar');
const topActions = document.getElementById('topbar-actions');

// ---------------------------------------------------------------------------
// App state (in memory). Persistent data lives in store.js.
// ---------------------------------------------------------------------------
const defaults = {
  type: 'x01',
  x01: { start: 501, inRule: 'straight', outRule: 'double', legs: 1 },
  cricket: { mode: 'standard', maxRounds: 0 },
  atw: { bull: true, multiAdvance: false },
  playerIds: [],
};
const prefs = store.getPrefs();
let setup = {
  ...defaults,
  ...prefs.setup,
  x01: { ...defaults.x01, ...prefs.setup?.x01 },
  cricket: { ...defaults.cricket, ...prefs.setup?.cricket },
  atw: { ...defaults.atw, ...prefs.setup?.atw },
};
/** User settings: language (French by default), celebration animations, sounds. */
const settings = {
  lang: prefs.lang || DEFAULT_LANG,
  langChosen: !!prefs.langChosen, // false until the user confirmed/changed the language once (drives the welcome card)
  fx: prefs.fx !== false,
  sound: prefs.sound !== false,
  taunts: prefs.taunts !== false, // "zero point" and "OUT" mockery animations
};
setLang(settings.lang);

let game = store.getCurrent(); // { id, state, undo: [], startedAt }
let mult = 1;                  // keypad multiplier (1, 2 = double, 3 = triple), reset after each dart
let installEvt = null;         // deferred "beforeinstallprompt" event (Chrome/Edge/Android only, not always fired)
let wakeLock = null;

const saveSetup = () => store.setPrefs({ setup });
const saveSettings = () => store.setPrefs({ lang: settings.lang, langChosen: settings.langChosen, fx: settings.fx, sound: settings.sound, taunts: settings.taunts });
const playerColor = (id, i = 0) => store.getPlayers().find((p) => p.id === id)?.color || ['#e63946', '#2a9d8f', '#f4a261', '#4cc9f0'][i % 4];
const fxOpts = (anchor) => ({ t, anchor, animations: settings.fx, sound: settings.sound });

/** Localised one-line description of a game configuration, e.g. "501 · Sortie Double · Premier à 3 manches". */
function describe(type, cfg) {
  if (type === 'x01') {
    return [
      String(cfg.start),
      cfg.inRule !== 'straight' ? t('desc.in', { rule: t(`rule.${cfg.inRule}`) }) : null,
      t('desc.out', { rule: t(`rule.${cfg.outRule}`) }),
      cfg.legs > 1 ? t('desc.firstTo', { n: cfg.legs }) : null,
    ].filter(Boolean).join(' · ');
  }
  if (type === 'cricket') {
    return [t('game.cricket'), t(`cricket.${cfg.mode}`), cfg.maxRounds ? t('desc.rounds', { n: cfg.maxRounds }) : null].filter(Boolean).join(' · ');
  }
  return [t('game.atw'), cfg.bull ? t('desc.bullFinish') : '1–20', cfg.multiAdvance ? t('desc.skip') : null].filter(Boolean).join(' · ');
}

const fmtDate = (ts) => new Date(ts).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' });

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------
function route() {
  const [, page = '', arg = ''] = (location.hash || '#/').split('/');
  return { page, arg: decodeURIComponent(arg) };
}

function render() {
  const { page, arg } = route();
  const inGame = page === 'game';
  document.body.classList.toggle('in-game', inGame);
  translateDom();
  tabbar.querySelectorAll('a').forEach((a) => a.classList.toggle('active', a.dataset.tab === (page || 'home')));
  renderTopActions(page);

  let html;
  switch (page) {
    case 'game': html = game ? renderGame() : (location.hash = '#/', ''); break;
    case 'summary': html = renderSummary(arg); break;
    case 'players': html = renderPlayers(); break;
    case 'stats': html = renderStats(arg); break;
    case 'history': html = renderHistory(); break;
    case 'settings': html = renderSettings(); break;
    default: html = renderHome();
  }
  view.innerHTML = html;
  inGame ? requestWakeLock() : releaseWakeLock();
}

/** Language pill: always visible in the top bar, shows the current language code (FR by default). */
const langPill = () => `<button class="lang-pill" data-action="lang" aria-label="${esc(t('top.language', { name: langInfo().name }))}">
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M2.5 12h19M12 2.5c2.8 3 2.8 16 0 19M12 2.5c-2.8 3-2.8 16 0 19" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>
  <b>${getLang().toUpperCase()}</b></button>`;

function renderTopActions(page) {
  const btns = [];
  if (page === 'game' && game) {
    btns.push(`<button class="btn small ghost" data-action="undo" ${game.undo.length ? '' : 'disabled'} aria-label="${esc(t('key.undoAria'))}">↶ ${esc(t('top.undo'))}</button>`);
    btns.push(langPill());
    btns.push(`<button class="btn small ghost" data-action="game-menu" aria-label="${esc(t('top.menu'))}">⋯</button>`);
  } else {
    if (!isStandalone()) btns.push(`<button class="btn small ghost" data-action="install">${esc(t('top.install'))}</button>`);
    btns.push(langPill());
    btns.push(`<a class="btn small ghost icon-btn ${page === 'settings' ? 'on' : ''}" href="#/settings" aria-label="${esc(t('top.settings'))}">⚙</a>`);
  }
  topActions.innerHTML = btns.join('');
}

// ---------------------------------------------------------------------------
// Language selection
// ---------------------------------------------------------------------------
/** Bottom-sheet style dialog listing languages with their native names; current one is checked. */
async function chooseLanguage() {
  const code = await modal({
    title: t('lang.title'),
    layout: 'list',
    buttons: LANGS.map((l) => ({
      value: l.code,
      kind: `lang-opt ${l.code === getLang() ? 'on' : ''}`,
      html: `<span class="lang-code">${l.code.toUpperCase()}</span><span class="grow">${esc(l.name)}</span>${l.code === getLang() ? `<span class="check" aria-label="${esc(t('lang.current'))}">✓</span>` : ''}`,
    })),
  });
  if (!code) return;
  applyLanguage(code);
}

function applyLanguage(code) {
  settings.lang = setLang(code);
  settings.langChosen = true;
  saveSettings();
  render();
  toast(t('toast.lang', { name: langInfo().name }), 'good');
}

// ---------------------------------------------------------------------------
// Home / game setup
// ---------------------------------------------------------------------------
const seg = (name, value, options) => `
  <div class="seg" role="radiogroup">
    ${options.map(([v, label]) => `<button type="button" role="radio" aria-checked="${String(v) === String(value)}"
      class="${String(v) === String(value) ? 'on' : ''}" data-action="set" data-key="${name}" data-value="${v}">${esc(label)}</button>`).join('')}
  </div>`;

function renderHome() {
  const players = store.getPlayers();
  const selected = setup.playerIds.filter((id) => players.some((p) => p.id === id));
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) && !isStandalone();
  const rules = ['straight', 'double', 'master', 'bull'].map((r) => [r, t(`rule.${r}`)]);
  let options = '';

  if (setup.type === 'x01') {
    const c = setup.x01;
    const presets = [301, 501, 701];
    options = `
      <div class="field"><label>${t('setup.start')}</label>
        ${seg('x01.start', presets.includes(Number(c.start)) ? c.start : 'custom', [[301, '301'], [501, '501'], [701, '701'], ['custom', t('setup.custom')]])}
        ${presets.includes(Number(c.start)) ? '' : `<input class="input" type="number" min="21" max="9999" step="1" value="${esc(c.start)}" data-input="x01.start" aria-label="${esc(t('setup.customAria'))}">`}
      </div>
      <div class="field"><label>${t('setup.in')}</label>${seg('x01.inRule', c.inRule, rules)}</div>
      <div class="field"><label>${t('setup.out')}</label>${seg('x01.outRule', c.outRule, rules)}</div>
      <div class="field"><label>${t('setup.legs')}</label>${seg('x01.legs', c.legs, [[1, '1'], [2, '2'], [3, '3'], [5, '5'], [7, '7']])}</div>
      <p class="hint">${t('setup.x01Hint')}</p>`;
  } else if (setup.type === 'cricket') {
    const c = setup.cricket;
    options = `
      <div class="field"><label>${t('setup.scoring')}</label>
        ${seg('cricket.mode', c.mode, ['standard', 'cutthroat', 'noscore'].map((m) => [m, t(`cricket.${m}`)]))}</div>
      <div class="field"><label>${t('setup.roundLimit')}</label>
        ${seg('cricket.maxRounds', c.maxRounds, [[0, t('setup.none')], [15, '15'], [20, '20'], [25, '25']])}</div>
      <p class="hint">${t('setup.cricketHint')}</p>`;
  } else {
    const c = setup.atw;
    options = `
      <div class="field"><label>${t('setup.finish')}</label>
        ${seg('atw.bull', c.bull, [[true, t('atw.withBull')], [false, t('atw.noBull')]])}</div>
      <div class="field"><label>${t('setup.multiples')}</label>
        ${seg('atw.multiAdvance', c.multiAdvance, [[false, t('atw.countOne')], [true, t('atw.skipOpt')]])}</div>
      <p class="hint">${t('setup.atwHint')}</p>`;
  }

  // First launch: make the French default explicit and the way to change it obvious (shown once).
  const welcome = settings.langChosen ? '' : `
    <section class="card welcome" aria-labelledby="welcome-title">
      <h2 id="welcome-title">${esc(t('welcome.title'))}</h2>
      <p>${t('welcome.body', { badge: `<span class="lang-code inline">${getLang().toUpperCase()}</span>` })}</p>
      <div class="actions">
        <button class="btn primary" data-action="welcome-ok">${esc(t('welcome.ok'))}</button>
        <button class="btn" data-action="lang">🌐 ${esc(t('welcome.change'))}</button>
      </div>
    </section>`;

  return `
    ${welcome}
    ${game ? `<section class="card resume">
      <div><strong>${t('home.resumeTitle')}</strong><div class="muted">${esc(describe(game.state.type, game.state.config))}</div></div>
      <a class="btn primary" href="#/game">${t('home.resume')}</a></section>` : ''}

    <section class="card">
      <h2>${t('home.newGame')}</h2>
      <div class="gametypes">
        ${GAME_TYPES.map((gt) => `
          <button class="gametype ${setup.type === gt ? 'on' : ''}" data-action="set" data-key="type" data-value="${gt}">
            <span class="gt-ico"></span><span>${esc(t(`game.${gt}`))}</span></button>`).join('')}
      </div>
      ${options}
    </section>

    <section class="card">
      <h2>${t('home.players')} <span class="muted small">${t('home.playersOrder')}</span></h2>
      ${players.length ? `<div class="chips">
        ${players.map((p) => {
          const idx = selected.indexOf(p.id);
          return `<button class="chip ${idx >= 0 ? 'on' : ''}" data-action="toggle-player" data-id="${p.id}" aria-pressed="${idx >= 0}">
            ${idx >= 0 ? `<span class="order">${idx + 1}</span>` : `<span class="dot" style="background:${p.color}"></span>`}${esc(p.name)}</button>`;
        }).join('')}
      </div>` : `<p class="muted">${t('home.noPlayers')}</p>`}
      <form class="inline-form" data-form="quick-add">
        <input class="input" name="name" maxlength="24" placeholder="${esc(t('home.addPlaceholder'))}" autocomplete="off" aria-label="${esc(t('home.newPlayerAria'))}">
        <button class="btn" type="submit">${t('btn.add')}</button>
      </form>
      ${selected.length > 1 ? `<button class="btn ghost small" data-action="shuffle">${t('home.shuffle')}</button>` : ''}
    </section>

    <button class="btn primary big block" data-action="start" ${selected.length ? '' : 'disabled'}>
      ${esc(selected.length ? t('home.start', { game: t(`game.${setup.type}`), n: selected.length }) : t('home.selectOne'))}
    </button>
    ${isIOS ? `<p class="hint center">${t('home.iosHint')}</p>` : ''}
  `;
}

function setOption(key, raw) {
  let value = raw === 'true' ? true : raw === 'false' ? false : raw !== '' && !isNaN(raw) ? Number(raw) : raw;
  if (key === 'x01.start' && value === 'custom') value = 1001;
  const [a, b] = key.split('.');
  if (b) setup[a][b] = value; else setup[a] = value;
  saveSetup();
  render();
}

function startGame(ids = setup.playerIds) {
  const roster = store.getPlayers();
  const players = ids.map((id) => roster.find((p) => p.id === id)).filter(Boolean);
  if (!players.length) return toast(t('home.selectOne'), 'bad');
  const cfg = setup[setup.type];
  if (setup.type === 'x01' && (!(cfg.start >= 21) || cfg.start > 9999)) return toast(t('toast.startRange'), 'bad');
  const state = ENGINES[setup.type].create(players, cfg);
  game = { id: uid(), state, undo: [], startedAt: Date.now() };
  store.setCurrent(game);
  mult = 1;
  location.hash = '#/game';
}

// ---------------------------------------------------------------------------
// Game screen
// ---------------------------------------------------------------------------
function renderGame() {
  const s = game.state;
  const body = s.type === 'x01' ? gameX01(s) : s.type === 'cricket' ? gameCricket(s) : gameATW(s);
  const extra = [
    s.type === 'x01' && s.config.legs > 1 ? t('game.leg', { n: s.leg }) : null,
    s.round ? t('game.round', { n: s.round }) : null,
  ].filter(Boolean).map((x) => ` · ${x}`).join('');
  return `<div class="game game-${s.type}">
    <div class="game-title">${esc(describe(s.type, s.config))}${esc(extra)}</div>
    ${body}
  </div>`;
}

/** The three dart slots of the current turn. */
function turnSlots(darts, total) {
  const slots = [0, 1, 2].map((i) => `<div class="slot ${darts[i] ? 'filled' : i === darts.length ? 'next' : ''}">${darts[i] ? esc(dartLabel(darts[i])) : ''}</div>`).join('');
  return `<div class="turn">${slots}${total !== undefined ? `<div class="turn-total" aria-label="${esc(t('game.turnTotal'))}">${total}</div>` : ''}</div>`;
}

const lastTurnText = (lt) => (lt ? `${lt.darts.map(dartLabel).join(' ')}${lt.bust ? ` · <b class="bad">${t('game.bust')}</b>` : lt.scored !== undefined ? ` · ${lt.scored}` : ''}` : '&nbsp;');

/** Double / Treble modifier keys. */
const modKeys = () => `<div class="mods">
  <button class="key mod ${mult === 2 ? 'on' : ''}" data-action="mult" data-m="2" aria-pressed="${mult === 2}">${esc(t('key.double'))}</button>
  <button class="key mod ${mult === 3 ? 'on' : ''}" data-action="mult" data-m="3" aria-pressed="${mult === 3}">${esc(t('key.treble'))}</button>
</div>`;

/** Bull / Miss / Undo row. */
const bottomKeys = () => `<div class="bottom-row">
  <button class="key bull" data-action="dart" data-n="25" ${mult === 3 ? 'disabled' : ''}>${mult === 2 ? esc(t('key.bull50')) : '25'}</button>
  <button class="key miss" data-action="dart" data-n="0">${esc(t('key.miss'))}</button>
  <button class="key undo" data-action="undo" ${game.undo.length ? '' : 'disabled'} aria-label="${esc(t('key.undoAria'))}">↶ ${esc(t('key.undo'))}</button>
</div>`;

const numKey = (n) => `<button class="key num ${mult > 1 ? `m${mult}` : ''}" data-action="dart" data-n="${n}">${mult === 2 ? 'D' : mult === 3 ? 'T' : ''}${n}</button>`;

function gameX01(s) {
  const cur = s.current;
  const rem = s.remaining[cur];
  const dartsLeft = 3 - s.turn.darts.length;
  let hint = '';
  if (!s.opened[cur]) hint = esc(t('game.needsIn', { rule: t(`rule.${s.config.inRule}`).toLowerCase() }));
  else {
    const path = X01.suggestCheckout(rem, s.config.outRule, dartsLeft);
    if (path) hint = `${esc(t('game.checkout'))} <b>${path.map(dartLabel).join(' · ')}</b>`;
  }
  const cards = s.players.map((p, i) => {
    const st = s.stats[i];
    const avg = st.darts ? ((st.points / st.darts) * 3).toFixed(1) : '–';
    return `<div class="pcard ${i === cur ? 'active' : ''}" style="--pc:${playerColor(p.id, i)}">
      <div class="pname"><span class="dot"></span>${esc(p.name)}${s.config.legs > 1 ? `<span class="legs" title="${esc(t('game.legsWon'))}">${s.legsWon[i]}</span>` : ''}</div>
      <div class="premain">${s.remaining[i]}</div>
      <div class="pmeta">${esc(t('game.avg'))} ${avg} · ${esc(t('game.darts', { n: st.darts }))}${s.opened[i] ? '' : ` · <span class="warn">${esc(t('game.notIn'))}</span>`}</div>
      <div class="plast">${lastTurnText(s.lastTurn[i])}</div>
    </div>`;
  }).join('');
  return `
    <div class="board-area">
      <div class="pcards n${Math.min(s.players.length, 4)}">${cards}</div>
      <div class="current">
        <div class="cur-name">${esc(s.players[cur].name)} <span class="muted">${esc(t('game.toThrow'))}</span></div>
        ${turnSlots(s.turn.darts, X01.turnScore(s))}
        <div class="hint co">${hint || '&nbsp;'}</div>
      </div>
    </div>
    <div class="keypad">
      ${modKeys()}
      <div class="nums">${Array.from({ length: 20 }, (_, i) => numKey(i + 1)).join('')}</div>
      ${bottomKeys()}
    </div>`;
}

function gameCricket(s) {
  const cur = s.current;
  const sym = (m) => (m >= 3 ? `<span class="mk m3" aria-label="${esc(t('game.closedAria'))}">⊗</span>`
    : m === 2 ? `<span class="mk m2" aria-label="${esc(t('game.marksAria', { n: 2 }))}">✕</span>`
      : m === 1 ? `<span class="mk m1" aria-label="${esc(t('game.markAria'))}">╱</span>` : '');
  const rows = Cricket.TARGETS.map((tg) => {
    const dead = s.marks.every((mk) => mk[tg] >= 3);
    return `<tr class="${dead ? 'dead' : ''}"><th>${tg === 25 ? 'Bull' : tg}</th>
      ${s.players.map((_, i) => `<td class="${i === cur ? 'cur' : ''}">${sym(s.marks[i][tg])}</td>`).join('')}</tr>`;
  }).join('');
  return `
    <div class="board-area">
      <div class="table-wrap"><table class="cricket">
        <thead><tr><th></th>${s.players.map((p, i) => `<th class="${i === cur ? 'cur' : ''}" style="--pc:${playerColor(p.id, i)}">
          <div class="cname">${esc(p.name)}</div><div class="cpts">${s.config.mode === 'noscore' ? '' : s.points[i]}</div>
          <div class="muted small">MPR ${s.stats[i].darts ? ((s.stats[i].marks / s.stats[i].darts) * 3).toFixed(2) : '–'}</div></th>`).join('')}</tr></thead>
        <tbody>${rows}</tbody></table></div>
      <div class="current">
        <div class="cur-name">${esc(s.players[cur].name)} <span class="muted">${esc(t('game.toThrow'))}</span></div>
        ${turnSlots(s.turn.darts)}
      </div>
    </div>
    <div class="keypad">
      ${modKeys()}
      <div class="nums cricket-keys">${[20, 19, 18, 17, 16, 15].map(numKey).join('')}</div>
      ${bottomKeys()}
    </div>`;
}

function gameATW(s) {
  const cur = s.current;
  const target = ATW.currentTarget(s);
  const tl = (x) => (x === 25 ? 'Bull' : x);
  const cards = s.players.map((p, i) => `
    <div class="pcard ${i === cur ? 'active' : ''}" style="--pc:${playerColor(p.id, i)}">
      <div class="pname"><span class="dot"></span>${esc(p.name)}</div>
      <div class="premain">${s.pos[i] >= s.targets.length ? '✓' : tl(ATW.currentTarget(s, i))}</div>
      <div class="progress" aria-label="${esc(t('game.progress'))}"><span style="width:${(s.pos[i] / s.targets.length) * 100}%"></span></div>
      <div class="pmeta">${esc(t('game.hits', { h: s.stats[i].hits, d: s.stats[i].darts }))}</div>
      <div class="plast">${s.lastTurn[i] ? s.lastTurn[i].darts.map(dartLabel).join(' ') : '&nbsp;'}</div>
    </div>`).join('');
  return `
    <div class="board-area">
      <div class="pcards n${Math.min(s.players.length, 4)}">${cards}</div>
      <div class="current">
        <div class="cur-name">${esc(s.players[cur].name)} <span class="muted">${esc(t('game.aimsAt'))}</span> <b class="target">${tl(target)}</b></div>
        ${turnSlots(s.turn.darts)}
      </div>
    </div>
    <div class="keypad atw-keys">
      <button class="key num" data-action="dart" data-n="${target}" data-m="1">${esc(t('key.single'))} ${tl(target)}</button>
      <button class="key num m2" data-action="dart" data-n="${target}" data-m="2">${esc(t('key.double'))} ${tl(target)}</button>
      <button class="key num m3" data-action="dart" data-n="${target}" data-m="3" ${target === 25 ? 'disabled' : ''}>${esc(t('key.treble'))} ${tl(target)}</button>
      <button class="key miss" data-action="dart" data-n="0">${esc(t('key.miss'))}</button>
      <button class="key undo" data-action="undo" ${game.undo.length ? '' : 'disabled'} aria-label="${esc(t('key.undoAria'))}">↶ ${esc(t('key.undo'))}</button>
    </div>`;
}

/** Element the dart-level effect starts from: the slot of the dart just thrown, else the current-turn box. */
function fxAnchor() {
  const filled = view.querySelectorAll('.turn .slot.filled');
  return filled[filled.length - 1] || view.querySelector('.current');
}

/** Register one dart: snapshot for undo, run the engine, persist, celebrate. */
async function throwDart(n, m) {
  if (!game || game.state.finished || isBlocking()) return;
  const dart = { n, m: n === 0 ? 1 : m };
  if (n === 25 && dart.m === 3) return toast(t('toast.noTrebleBull'), 'bad');
  const s = game.state;
  const playerName = s.players[s.current].name;
  const snapshot = JSON.stringify(s);
  game.undo.push(snapshot);
  const ev = ENGINES[s.type].applyDart(s, dart);
  mult = 1;
  store.setCurrent(game);
  buzz();

  let cel = detect(JSON.parse(snapshot), s, dart, ev);
  if (cel?.tier === TIER.TAUNT && !settings.taunts) cel = null;
  if (ev.bust) {
    toast(t('toast.bust', { name: playerName }), 'bad');
    if (settings.sound) playSound('bust');
    buzz(120);
  }
  render();
  if (ev.gameOver) {
    await celebrate(cel, fxOpts(fxAnchor()));
    await onGameOver();
  } else if (cel) {
    celebrate(cel, fxOpts(fxAnchor())); // fire-and-forget: never blocks scoring
  }
}

function undo() {
  if (!game?.undo.length || isBlocking()) return;
  game.state = JSON.parse(game.undo.pop());
  mult = 1;
  store.setCurrent(game);
  render();
}

/** End of game: let the player undo a misclick, otherwise save to history and show the summary. */
async function onGameOver() {
  const s = game.state;
  const winner = s.players[s.winner].name;
  const choice = await modal({
    title: t('win.title', { name: winner }),
    body: `<p>${esc(describe(s.type, s.config))}</p>`,
    buttons: [{ label: t('win.undo'), value: 'undo' }, { label: t('win.stats'), value: 'save', kind: 'primary' }],
  });
  if (choice === 'undo') return undo();
  const entry = {
    id: game.id,
    type: s.type,
    config: s.config,
    startedAt: game.startedAt,
    finishedAt: Date.now(),
    players: s.players,
    winnerId: s.players[s.winner].id,
    summary: ENGINES[s.type].summary(s),
  };
  store.saveGame(entry);
  store.setCurrent(null);
  game = null;
  location.hash = `#/summary/${entry.id}`;
}

async function gameMenu() {
  const choice = await modal({
    title: t('menu.title'),
    buttons: [
      { label: t('menu.continue'), value: null },
      { label: `🌐 ${t('menu.language')} (${getLang().toUpperCase()})`, value: 'lang' },
      { label: t('menu.restart'), value: 'restart' },
      { label: t('menu.quit'), value: 'quit', kind: 'danger' },
    ],
  });
  if (choice === 'lang') return chooseLanguage();
  if (choice === 'restart' && await confirmBox(t('confirm.restartT'), t('confirm.restartB'), t('menu.restart'), true)) {
    const s = game.state;
    game = { id: uid(), state: ENGINES[s.type].create(s.players, s.config), undo: [], startedAt: Date.now() };
    store.setCurrent(game);
    render();
  }
  if (choice === 'quit' && await confirmBox(t('confirm.quitT'), t('confirm.quitB'), t('menu.quit'), true)) {
    store.setCurrent(null);
    game = null;
    location.hash = '#/';
  }
}

// ---------------------------------------------------------------------------
// Post-game summary (also used to view any past game from the history)
// ---------------------------------------------------------------------------
const METRICS = {
  x01: ['avg3', 'avgDart', 'f9avg', 'darts', 'co', 'highCo', 'bestLeg', 'highTurn', 't180', 't140', 't100', 'legsWon', 'busts'],
  cricket: ['mpr', 'marks', 'darts', 'points', 'closed'],
  atw: ['darts', 'hits', 'hitRate', 'progress'],
};

function metricValue(key, r) {
  if (key === 'co') return r.coAttempts ? `${fmt(r.coPct, 1)} % <span class="muted small">(${r.checkouts}/${r.coAttempts})</span>` : '–';
  if (key === 'progress') return `${r.reached}/${r.total}`;
  if (key === 'highCo' && !r.highCo) return '–';
  return fmt(r[key]);
}

function renderSummary(id) {
  const history = store.getHistory();
  const g = history.find((x) => x.id === id);
  if (!g) return `<section class="card"><p>${t('sum.notFound')}</p><a class="btn" href="#/">${t('sum.home')}</a></section>`;
  const winner = g.players.find((p) => p.id === g.winnerId);
  const rows = METRICS[g.type].map((k) => `<tr><th>${esc(t(`m.${k}`))}</th>${g.summary.map((r) => `<td>${metricValue(k, r)}</td>`).join('')}</tr>`).join('');
  const career = g.summary.map((r) => {
    const st = playerStats(history, r.id);
    return `<td>${st.wins}/${st.versusGames} <span class="muted small">(${fmt(st.winRate, 0)} %)</span></td>`;
  }).join('');
  return `
    <section class="card winner">
      <div class="trophy">🏆</div>
      <h2>${esc(t('sum.wins', { name: winner?.name || '?' }))}</h2>
      <div class="muted">${esc(describe(g.type, g.config))} · ${esc(fmtDate(g.finishedAt))}</div>
    </section>
    <section class="card">
      <h2>${t('sum.title')}</h2>
      <div class="table-wrap"><table class="stats">
        <thead><tr><th></th>${g.summary.map((r) => `<th class="${r.won ? 'win' : ''}">${esc(r.name)}${r.won ? ' 🏆' : ''}</th>`).join('')}</tr></thead>
        <tbody>${rows}<tr class="sep"><th>${t('sum.career')}</th>${career}</tr></tbody>
      </table></div>
    </section>
    <div class="actions">
      <button class="btn primary" data-action="rematch" data-id="${g.id}">${t('sum.rematch')}</button>
      <a class="btn" href="#/">${t('sum.newGame')}</a>
      <a class="btn" href="#/stats">${t('sum.dashboard')}</a>
      <button class="btn ghost danger-text" data-action="delete-game" data-id="${g.id}">${t('btn.delete')}</button>
    </div>`;
}

function rematch(id) {
  const g = store.getHistory().find((x) => x.id === id);
  if (!g) return;
  const roster = store.getPlayers();
  // Loser(s) throw first in the rematch: rotate so the winner goes last
  const ids = g.players.map((p) => p.id).filter((pid) => roster.some((p) => p.id === pid));
  if (ids.length > 1) { const wi = ids.indexOf(g.winnerId); if (wi >= 0) ids.push(...ids.splice(wi, 1)); }
  setup.type = g.type;
  setup[g.type] = { ...setup[g.type], ...g.config };
  setup.playerIds = ids;
  saveSetup();
  startGame(ids);
}

// ---------------------------------------------------------------------------
// Players
// ---------------------------------------------------------------------------
function renderPlayers() {
  const players = store.getPlayers();
  const history = store.getHistory();
  return `
    <section class="card">
      <h2>${t('players.title')}</h2>
      <form class="inline-form" data-form="add-player">
        <input class="input" name="name" maxlength="24" placeholder="${esc(t('players.placeholder'))}" autocomplete="off" aria-label="${esc(t('players.placeholder'))}">
        <button class="btn primary" type="submit">${t('btn.add')}</button>
      </form>
      <ul class="list">
        ${players.map((p) => {
          const st = playerStats(history, p.id);
          return `<li><span class="dot" style="background:${p.color}"></span>
            <a class="grow" href="#/stats/${p.id}"><b>${esc(p.name)}</b>
              <div class="muted small">${esc(t('players.line', { games: st.games, win: fmt(st.winRate, 0), avg: fmt(st.x01.avg3, 1) }))}</div></a>
            <button class="btn small ghost" data-action="rename-player" data-id="${p.id}" aria-label="${esc(t('players.rename'))}">✎</button>
            <button class="btn small ghost danger-text" data-action="delete-player" data-id="${p.id}" aria-label="${esc(t('players.delete'))}">✕</button></li>`;
        }).join('') || `<li class="muted">${t('players.none')}</li>`}
      </ul>
    </section>`;
}

// ---------------------------------------------------------------------------
// Settings: language, celebrations, data
// ---------------------------------------------------------------------------
function renderSettings() {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const toggle = (key, on, labelOn, labelOff) => seg(`settings.${key}`, on, [[true, labelOn], [false, labelOff]]);
  return `
    <section class="card">
      <h2>${t('settings.title')}</h2>
      <div class="field"><label>${t('settings.language')}</label>
        <div class="lang-list" role="radiogroup" aria-label="${esc(t('settings.language'))}">
          ${LANGS.map((l) => `<button class="lang-opt ${l.code === getLang() ? 'on' : ''}" role="radio" aria-checked="${l.code === getLang()}" data-action="set-lang" data-code="${l.code}">
            <span class="lang-code">${l.code.toUpperCase()}</span><span class="grow">${esc(l.name)}</span>${l.code === getLang() ? '<span class="check">✓</span>' : ''}</button>`).join('')}
        </div>
        <p class="hint">${t('settings.languageHint')}</p>
      </div>
    </section>
    <section class="card">
      <h2>${t('settings.app')}</h2>
      <p class="muted">${isStandalone() ? `✓ ${t('settings.appInstalled')}` : t('settings.appNotInstalled')}</p>
      ${isStandalone() ? '' : `<button class="btn primary" data-action="install">📲 ${t('install.title')}</button>`}
    </section>
    <section class="card">
      <h2>${t('settings.feedback')}</h2>
      <div class="field"><label>${t('settings.fx')}</label>${toggle('fx', settings.fx, t('settings.on'), t('settings.off'))}</div>
      <div class="field"><label>${t('settings.sound')}</label>${toggle('sound', settings.sound, t('settings.soundOn'), t('settings.soundOff'))}</div>
      <div class="field"><label>${t('settings.taunts')}</label>${toggle('taunts', settings.taunts, t('settings.on'), t('settings.off'))}
        <p class="hint">${t('settings.tauntsHint')}</p></div>
      ${reduced ? `<p class="hint">${t('settings.reduced')}</p>` : ''}
      <div class="field"><label>${t('settings.preview')}</label>
        <div class="actions">
          <button class="btn small" data-action="preview" data-kind="t20">T20</button>
          <button class="btn small" data-action="preview" data-kind="ton40">140</button>
          <button class="btn small" data-action="preview" data-kind="max180">180</button>
          <button class="btn small" data-action="preview" data-kind="whiteHorse">White Horse</button>
          <button class="btn small" data-action="preview" data-kind="win">🏆</button>
          <button class="btn small" data-action="preview" data-kind="zero">0 💀</button>
          <button class="btn small" data-action="preview" data-kind="out">OUT 🌬️</button>
        </div>
      </div>
    </section>
    <section class="card">
      <h2>${t('settings.data')}</h2>
      <p class="muted small">${t('settings.dataHint')}</p>
      <div class="actions">
        <button class="btn" data-action="export">${t('settings.export')}</button>
        <label class="btn">${t('settings.import')}<input type="file" accept="application/json,.json" data-input="import" hidden></label>
        <button class="btn ghost danger-text" data-action="wipe">${t('settings.wipe')}</button>
      </div>
    </section>`;
}

// ---------------------------------------------------------------------------
// Installation
// The native prompt (beforeinstallprompt) only exists on Chrome/Edge/Android, and the browser
// stops sending it once the app is installed or after the user dismissed it. So the Install
// button is ALWAYS shown (unless running as the installed app): it uses the native prompt when
// available, otherwise it explains the manual steps for the current device.
// ---------------------------------------------------------------------------
/** True inside the Android APK built with Capacitor (the files are bundled: no install, no service worker). */
const isNative = () => !!window.Capacitor?.isNativePlatform?.();
const isStandalone = () => isNative() || window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;

function platform() {
  const ua = navigator.userAgent;
  if (/iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
  if (/android/i.test(ua)) return 'android';
  if (/firefox/i.test(ua)) return 'firefox';
  return 'desktop';
}

async function installApp() {
  if (installEvt) {
    installEvt.prompt();
    await installEvt.userChoice;
    installEvt = null;
    return render();
  }
  if (isStandalone()) return modal({ title: t('install.installedTitle'), body: `<p>${t('install.installedBody')}</p>` });
  const steps = (key) => `<ol class="steps">${t(key).split('|').map((s) => `<li>${esc(s)}</li>`).join('')}</ol>`;
  let body = '';
  if (!window.isSecureContext) body += `<p class="warn-box">${esc(t('install.insecure', { origin: location.origin }))}</p>`;
  const p = platform();
  body += p === 'firefox' ? `<p>${esc(t('install.firefox'))}</p>` : steps(`install.${p}`);
  if (p !== 'ios') body += `<p class="small">${esc(t('install.dismissed'))}</p>`;
  await modal({ title: t('install.title'), body });
}

const PREVIEWS = {
  t20: { kind: 't20', tier: 1 },
  ton40: { kind: 'ton40', tier: 2, value: 140 },
  max180: { kind: 'max180', tier: 3, value: 180 },
  whiteHorse: { kind: 'whiteHorse', tier: 3, value: 9 },
  win: { kind: 'win', tier: 4, detail: { kind: 'bigCheckout', tier: 3, value: 121 } },
  zero: { kind: 'zero', tier: 0 },
  out: { kind: 'out', tier: 0 },
};

// ---------------------------------------------------------------------------
// Statistics dashboard
// ---------------------------------------------------------------------------
function renderStats(playerId) {
  const players = store.getPlayers();
  const history = store.getHistory();
  const chips = `<div class="chips">
    <a class="chip ${!playerId ? 'on' : ''}" href="#/stats">${t('stats.all')}</a>
    ${players.map((p) => `<a class="chip ${playerId === p.id ? 'on' : ''}" href="#/stats/${p.id}"><span class="dot" style="background:${p.color}"></span>${esc(p.name)}</a>`).join('')}
  </div>`;
  if (!history.length) return `<section class="card"><h2>${t('stats.title')}</h2>${chips}<p class="muted">${t('stats.empty')}</p></section>`;
  const pct = (v, d = 0) => `${fmt(v, d)} %`;

  if (!playerId) {
    const rows = players.map((p) => ({ p, st: playerStats(history, p.id) })).filter((x) => x.st.games)
      .sort((a, b) => b.st.winRate - a.st.winRate || b.st.x01.avg3 - a.st.x01.avg3);
    const cols = ['player', 'games', 'winPct', 'x01avg', 'perDart', 'coPct', 'bestLeg', 't180', 'mpr', 'atwHit'];
    return `<section class="card"><h2>${t('stats.title')}</h2>${chips}
      <div class="table-wrap"><table class="stats compare">
        <thead><tr>${cols.map((c) => `<th>${esc(t(`stats.${c}`))}</th>`).join('')}</tr></thead>
        <tbody>${rows.map(({ p, st }) => `<tr>
          <th><a href="#/stats/${p.id}"><span class="dot" style="background:${p.color}"></span>${esc(p.name)}</a></th>
          <td>${st.games}</td><td>${st.versusGames ? pct(st.winRate) : '–'}</td>
          <td>${st.x01.games ? fmt(st.x01.avg3) : '–'}</td><td>${st.x01.games ? fmt(st.x01.avgDart) : '–'}</td>
          <td>${st.x01.coAttempts ? pct(st.x01.coPct, 1) : '–'}</td><td>${fmt(st.x01.bestLeg)}</td><td>${st.x01.t180}</td>
          <td>${st.cricket.games ? fmt(st.cricket.mpr) : '–'}</td><td>${st.atw.games ? pct(st.atw.hitRate, 1) : '–'}</td></tr>`).join('')}
        </tbody></table></div>
      <p class="hint">${t('stats.hint')}</p></section>`;
  }

  const p = players.find((x) => x.id === playerId);
  if (!p) return `<section class="card">${chips}<p>${t('stats.notFound')}</p></section>`;
  const st = playerStats(history, p.id);
  const kv = (label, value) => `<div class="kv"><span>${esc(label)}</span><b>${value}</b></div>`;
  const x = st.x01, c = st.cricket, a = st.atw;
  const head = (key, g) => `<h3>${t(key)} <span class="muted small">${esc(t('stats.gamesWins', { g: g.games, w: g.wins }))}</span></h3>`;
  const darts = (n) => (n ? esc(t('stats.dartsN', { n })) : '–');
  return `
    <section class="card"><h2>${t('stats.title')}</h2>${chips}</section>
    <section class="card" style="--pc:${p.color}">
      <h2><span class="dot"></span>${esc(p.name)}</h2>
      <div class="kvs">
        ${kv(t('stats.played'), st.games)}${kv(t('stats.wins'), `${st.wins}/${st.versusGames}`)}
        ${kv(t('stats.winRate'), st.versusGames ? pct(st.winRate) : '–')}${kv(t('stats.dartsTotal'), st.dartsTotal)}
      </div>
    </section>
    <section class="card">
      ${head('game.x01', x)}
      ${x.games ? `<div class="trend"><span class="muted small">${t('stats.trend')}</span>${sparkline(x.trend)}</div>
      <div class="kvs">
        ${kv(t('m.avg3'), fmt(x.avg3))}${kv(t('m.avgDart'), fmt(x.avgDart))}${kv(t('m.f9avg'), fmt(x.f9avg))}
        ${kv(t('m.co'), x.coAttempts ? `${pct(x.coPct, 1)} <small>(${x.checkouts}/${x.coAttempts})</small>` : '–')}
        ${kv(t('m.highCo'), x.highCo || '–')}${kv(t('stats.bestLeg'), darts(x.bestLeg))}
        ${kv(t('m.highTurn'), x.highTurn)}${kv(t('m.t180'), x.t180)}${kv(t('m.t140'), x.t140)}${kv(t('m.t100'), x.t100)}
        ${kv(t('m.legsWon'), x.legsWon)}${kv(t('m.darts'), x.darts)}
      </div>` : `<p class="muted">${t('stats.noGame')}</p>`}
    </section>
    <section class="card">
      ${head('game.cricket', c)}
      ${c.games ? `<div class="kvs">${kv(t('m.mpr'), fmt(c.mpr))}${kv(t('stats.bestMpr'), fmt(c.bestMpr))}${kv(t('stats.totalMarks'), c.marks)}${kv(t('m.darts'), c.darts)}</div>` : `<p class="muted">${t('stats.noGame')}</p>`}
    </section>
    <section class="card">
      ${head('game.atw', a)}
      ${a.games ? `<div class="kvs">${kv(t('m.hitRate'), pct(a.hitRate, 1))}${kv(t('stats.fastestWin'), darts(a.bestRun))}${kv(t('m.darts'), a.darts)}</div>` : `<p class="muted">${t('stats.noGame')}</p>`}
    </section>`;
}

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------
function renderHistory() {
  const history = store.getHistory();
  return `<section class="card"><h2>${t('history.title')}</h2>
    <ul class="list">
      ${history.map((g) => `<li><a class="grow" href="#/summary/${g.id}">
        <b>${esc(describe(g.type, g.config))}</b>
        <div class="muted small">${esc(fmtDate(g.finishedAt))}</div>
        <div class="small">${g.players.map((p) => (p.id === g.winnerId ? `<b class="good">🏆 ${esc(p.name)}</b>` : esc(p.name))).join(' · ')}</div>
      </a><span class="chev">›</span></li>`).join('') || `<li class="muted">${t('history.empty')}</li>`}
    </ul></section>`;
}

// ---------------------------------------------------------------------------
// Events (single delegated listener)
// ---------------------------------------------------------------------------
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const { action, id } = el.dataset;
  switch (action) {
    case 'set': {
      const key = el.dataset.key;
      if (key.startsWith('settings.')) {
        settings[key.split('.')[1]] = el.dataset.value === 'true';
        saveSettings(); render();
      } else setOption(key, el.dataset.value);
      break;
    }
    case 'lang': await chooseLanguage(); break;
    case 'set-lang': applyLanguage(el.dataset.code); break;
    case 'welcome-ok': settings.langChosen = true; saveSettings(); render(); break;
    case 'toggle-player': {
      const i = setup.playerIds.indexOf(id);
      if (i >= 0) setup.playerIds.splice(i, 1); else setup.playerIds.push(id);
      saveSetup(); render(); break;
    }
    case 'shuffle':
      setup.playerIds = setup.playerIds.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
      saveSetup(); render(); break;
    case 'start': startGame(); break;
    case 'mult': mult = mult === Number(el.dataset.m) ? 1 : Number(el.dataset.m); buzz(6); render(); break;
    case 'dart': await throwDart(Number(el.dataset.n), el.dataset.m ? Number(el.dataset.m) : mult); break;
    case 'undo': undo(); break;
    case 'game-menu': await gameMenu(); break;
    case 'preview': await celebrate({ ...PREVIEWS[el.dataset.kind], name: store.getPlayers()[0]?.name || 'OUT' }, fxOpts(el)); break;
    case 'rematch': rematch(id); break;
    case 'delete-game':
      if (await confirmBox(t('confirm.delGameT'), t('confirm.delGameB'), t('btn.delete'), true)) {
        store.deleteGame(id); location.hash = '#/history';
      }
      break;
    case 'rename-player': {
      const p = store.getPlayers().find((x) => x.id === id);
      const name = await modal({ title: t('rename.title'), input: { value: p?.name }, buttons: [{ label: t('btn.cancel'), value: false }, { label: t('btn.save'), value: true, kind: 'primary' }] });
      if (name) { store.renamePlayer(id, name); render(); }
      break;
    }
    case 'delete-player':
      if (await confirmBox(t('confirm.delPlayerT'), t('confirm.delPlayerB'), t('btn.delete'), true)) {
        store.deletePlayer(id); setup.playerIds = setup.playerIds.filter((x) => x !== id); saveSetup(); render();
      }
      break;
    case 'export': {
      const blob = new Blob([store.exportAll()], { type: 'application/json' });
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `out-backup-${new Date().toISOString().slice(0, 10)}.json` });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      break;
    }
    case 'wipe':
      if (await confirmBox(t('confirm.wipeT'), t('confirm.wipeB'), t('confirm.wipeOk'), true)) {
        store.wipeAll(); game = null; setup.playerIds = [];
        settings.langChosen = false; setLang(settings.lang = DEFAULT_LANG);
        render(); toast(t('toast.wiped'));
      }
      break;
    case 'install': await installApp(); break;
  }
});

document.addEventListener('submit', (e) => {
  const form = e.target.closest('[data-form]');
  if (!form) return;
  e.preventDefault();
  const input = form.querySelector('[name=name]');
  try {
    const p = store.addPlayer(input.value);
    if (form.dataset.form === 'quick-add') { setup.playerIds.push(p.id); saveSetup(); }
    render();
    view.querySelector(`[data-form="${form.dataset.form}"] [name=name]`)?.focus();
  } catch (err) {
    toast(t(err.message), 'bad');
  }
});

document.addEventListener('change', async (e) => {
  const el = e.target.closest('[data-input]');
  if (!el) return;
  if (el.dataset.input === 'x01.start') {
    setup.x01.start = Math.round(Number(el.value));
    saveSetup();
  } else if (el.dataset.input === 'import' && el.files[0]) {
    try {
      const r = store.importAll(await el.files[0].text());
      toast(t('toast.imported', { p: r.players, g: r.games }), 'good', 2500);
      render();
    } catch (err) {
      toast(err.message?.startsWith('err.') ? t(err.message) : t('err.invalidFile'), 'bad', 2500);
    }
  }
});

// Desktop keyboard shortcuts during a game: D / T = modifiers, M or 0 = miss, B = bull, Backspace = undo
document.addEventListener('keydown', (e) => {
  if (route().page !== 'game' || !game || e.target.matches('input, textarea') || document.getElementById('modal').open) return;
  const k = e.key.toLowerCase();
  if (k === 'backspace') { e.preventDefault(); undo(); }
  else if (k === 'd' || k === 't') { const m = k === 'd' ? 2 : 3; mult = mult === m ? 1 : m; render(); }
  else if (k === 'm' || k === '0') throwDart(0, 1);
  else if (k === 'b' && game.state.type !== 'atw') throwDart(25, mult === 3 ? 1 : mult);
});

// ---------------------------------------------------------------------------
// PWA plumbing
// ---------------------------------------------------------------------------
async function requestWakeLock() {
  // Keep the screen on while scoring (supported by Chrome/Edge/Safari 16.4+)
  try { if (!wakeLock && 'wakeLock' in navigator) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch { /* ignore */ }
}
function releaseWakeLock() { try { wakeLock?.release(); } catch { /* ignore */ } wakeLock = null; }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && route().page === 'game') requestWakeLock(); });

window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; renderTopActions(route().page); });
window.addEventListener('appinstalled', () => { installEvt = null; renderTopActions(route().page); toast(t('toast.installed'), 'good'); });
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });

// Not in the Capacitor APK: assets are already bundled, a SW cache would only risk serving stale files after an update
if ('serviceWorker' in navigator && window.isSecureContext && !isNative()) {
  navigator.serviceWorker.register('/sw.js').catch((err) => console.warn('Service worker registration failed', err));
}

prepareMedia(); // preload the optional media/fail.* files so the zero-point animation starts in sync
render();
