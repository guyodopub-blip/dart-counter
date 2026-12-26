/**
 * X01 engine (301, 501, 701, custom start).
 *
 * Config:
 *   start   : starting score (e.g. 301, 501)
 *   inRule  : 'straight' | 'double' | 'master' | 'bull'   — dart required to start scoring
 *   outRule : 'straight' | 'double' | 'master' | 'bull'   — dart required to finish
 *   legs    : number of legs needed to win the match ("first to N")
 *
 * Rules implemented:
 *   - Until a player is "in", darts that do not satisfy the in-rule score 0 (but count as thrown).
 *     The opening dart itself scores.
 *   - Bust when the score goes below 0, reaches 0 with a dart that does not satisfy the out-rule,
 *     or lands on a remainder that cannot be finished (1 for double/master out, < 25 for bull out).
 *     On bust the score (and "in" status) reverts to the start of the turn and the turn ends.
 *   - The starting player rotates each leg.
 *
 * Statistics collected per player (all legs):
 *   darts, points, 3-dart average, per-dart average, first-9 average, checkout attempts
 *   (darts thrown while a one-dart finish was possible), checkouts, highest checkout,
 *   best leg (fewest darts), highest turn, 100+/140+/180 counts, busts.
 */
import { dartValue, isDouble, isTriple, isBull, ALL_DARTS, round2 } from './common.js';

/** Does dart `d` satisfy an in/out rule? */
export function satisfies(rule, d) {
  if (d.n === 0) return false;
  switch (rule) {
    case 'double': return isDouble(d);
    case 'master': return isDouble(d) || isTriple(d);
    case 'bull': return isBull(d);
    default: return true;
  }
}

/** Smallest non-zero remainder that can still be finished with the given out rule. */
const minFinish = (rule) => (rule === 'bull' ? 25 : rule === 'straight' ? 1 : 2);

/** Can `remaining` be finished with a single dart? (used for checkout %) */
export function isOneDartFinish(remaining, outRule) {
  return ALL_DARTS.some((d) => dartValue(d) === remaining && satisfies(outRule, d));
}

// ---------------------------------------------------------------------------
// Checkout suggestions
// ---------------------------------------------------------------------------

/** Preferred finishing doubles (classic "nice" doubles first). */
const DOUBLE_PREF = [20, 16, 18, 12, 10, 8, 14, 6, 4, 2, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1];

/** Cost of using a dart as a set-up dart (lower = easier / more conventional). */
function setupCost(d) {
  if (d.n === 25) return d.m === 2 ? 4.5 : 3.5;
  if (d.m === 1) return 1;
  if (d.m === 3) return d.n >= 15 ? 3 : 3.4; // big trebles are the usual targets
  return 4; // a double used as set-up
}

/** Cost of using a dart as the finishing dart under `outRule`. */
function finishCost(d, outRule) {
  if (d.n === 25) return d.m === 2 ? 3.5 : 3.8;
  if (d.m === 2) { const i = DOUBLE_PREF.indexOf(d.n); return 1 + i * 0.1; }
  if (d.m === 3) return outRule === 'master' ? 3 + (20 - d.n) * 0.05 : 3;
  return 1 + (20 - d.n) * 0.01;
}

const memo = new Map();

/**
 * Suggest a checkout path for `remaining` with at most `dartsLeft` darts.
 * Brute force over all dart combinations (≤ ~80k checks), cheapest path wins,
 * fewer darts always preferred. Returns an array of darts or null.
 */
export function suggestCheckout(remaining, outRule, dartsLeft = 3) {
  if (remaining <= 0 || remaining > 180 || dartsLeft < 1) return null;
  const key = `${remaining}|${outRule}|${dartsLeft}`;
  if (memo.has(key)) return memo.get(key);

  const finishers = ALL_DARTS.filter((d) => satisfies(outRule, d));
  let best = null;
  for (let k = 1; k <= dartsLeft && !best; k++) {
    let bestCost = Infinity;
    for (const f of finishers) {
      const rest = remaining - dartValue(f);
      if (rest < 0) continue;
      const fc = finishCost(f, outRule);
      if (k === 1) {
        if (rest === 0 && fc < bestCost) { bestCost = fc; best = [f]; }
        continue;
      }
      // k = 2 or 3 : set-up darts must sum to `rest`
      for (let a = 0; a < ALL_DARTS.length; a++) {
        const da = ALL_DARTS[a];
        const va = dartValue(da);
        if (k === 2) {
          if (va === rest) {
            const c = fc + setupCost(da);
            if (c < bestCost) { bestCost = c; best = [da, f]; }
          }
          continue;
        }
        for (let b = a; b < ALL_DARTS.length; b++) {
          const db = ALL_DARTS[b];
          if (va + dartValue(db) !== rest) continue;
          const c = fc + setupCost(da) + setupCost(db);
          if (c < bestCost) {
            bestCost = c;
            best = dartValue(da) >= dartValue(db) ? [da, db, f] : [db, da, f];
          }
        }
      }
    }
  }
  memo.set(key, best);
  return best;
}

// ---------------------------------------------------------------------------
// State machine
// ---------------------------------------------------------------------------

const emptyStats = () => ({
  darts: 0, points: 0,
  f9Points: 0, f9Darts: 0,
  coAttempts: 0, checkouts: 0, highCo: 0,
  bestLeg: null, legDarts: 0, legTurns: 0,
  highTurn: 0, t100: 0, t140: 0, t180: 0, busts: 0,
});

/** Create a new X01 game state. */
export function create(players, config) {
  const cfg = {
    start: Number(config.start) || 501,
    inRule: config.inRule || 'straight',
    outRule: config.outRule || 'double',
    legs: Math.max(1, Number(config.legs) || 1),
  };
  const n = players.length;
  const s = {
    type: 'x01',
    config: cfg,
    players: players.map((p) => ({ id: p.id, name: p.name })),
    leg: 1,
    legStarter: 0,
    current: 0,
    remaining: Array(n).fill(cfg.start),
    opened: Array(n).fill(cfg.inRule === 'straight'),
    legsWon: Array(n).fill(0),
    lastTurn: Array(n).fill(null),
    stats: players.map(emptyStats),
    turn: null,
    log: [],        // every completed turn: { leg, p, darts, scored, bust, remaining }
    legLog: [],     // every finished leg: { leg, winner, darts }
    winner: null,
    finished: false,
  };
  startTurn(s);
  return s;
}

function startTurn(s) {
  const i = s.current;
  s.turn = { darts: [], startRemaining: s.remaining[i], startOpened: s.opened[i] };
}

function endTurn(s, bust) {
  const i = s.current;
  const st = s.stats[i];
  const t = s.turn;
  const scored = bust ? 0 : t.startRemaining - s.remaining[i];
  st.points += scored;
  st.legTurns += 1;
  if (st.legTurns <= 3) { st.f9Points += scored; st.f9Darts += t.darts.length; }
  if (scored > st.highTurn) st.highTurn = scored;
  if (scored === 180) st.t180++;
  else if (scored >= 140) st.t140++;
  else if (scored >= 100) st.t100++;
  if (bust) st.busts++;

  const entry = { leg: s.leg, p: i, darts: t.darts.slice(), scored, bust, remaining: s.remaining[i] };
  s.log.push(entry);
  s.lastTurn[i] = entry;
}

function nextPlayer(s) {
  s.current = (s.current + 1) % s.players.length;
  startTurn(s);
}

function startNextLeg(s) {
  s.leg += 1;
  s.legStarter = (s.legStarter + 1) % s.players.length;
  s.current = s.legStarter;
  s.remaining = s.remaining.map(() => s.config.start);
  s.opened = s.opened.map(() => s.config.inRule === 'straight');
  s.lastTurn = s.lastTurn.map(() => null);
  s.stats.forEach((st) => { st.legDarts = 0; st.legTurns = 0; });
  startTurn(s);
}

/**
 * Apply one dart. Mutates `s`.
 * @returns {{bust?:boolean, legWon?:boolean, gameOver?:boolean, turnEnded?:boolean, opened?:boolean}}
 */
export function applyDart(s, d) {
  if (s.finished) return {};
  const i = s.current;
  const { inRule, outRule } = s.config;
  const st = s.stats[i];
  const t = s.turn;
  const ev = {};

  st.darts++;
  st.legDarts++;
  t.darts.push(d);

  // 1) Not yet "in": this dart only counts if it satisfies the in-rule
  if (!s.opened[i]) {
    if (satisfies(inRule, d)) { s.opened[i] = true; ev.opened = true; }
  }

  if (s.opened[i]) {
    const rem = s.remaining[i];
    if (isOneDartFinish(rem, outRule)) st.coAttempts++;
    const next = rem - dartValue(d);

    if (next === 0 && satisfies(outRule, d)) {
      // 2) Checkout — leg won
      s.remaining[i] = 0;
      st.checkouts++;
      st.highCo = Math.max(st.highCo, t.startRemaining);
      st.bestLeg = st.bestLeg === null ? st.legDarts : Math.min(st.bestLeg, st.legDarts);
      s.legsWon[i]++;
      endTurn(s, false);
      s.legLog.push({ leg: s.leg, winner: i, darts: st.legDarts });
      ev.legWon = true;
      ev.turnEnded = true;
      if (s.legsWon[i] >= s.config.legs) {
        s.finished = true;
        s.winner = i;
        ev.gameOver = true;
      } else {
        startNextLeg(s);
      }
      return ev;
    }

    if (next < 0 || next === 0 || next < minFinish(outRule)) {
      // 3) Bust — revert to the start of the turn
      s.remaining[i] = t.startRemaining;
      s.opened[i] = t.startOpened;
      endTurn(s, true);
      nextPlayer(s);
      ev.bust = true;
      ev.turnEnded = true;
      return ev;
    }

    s.remaining[i] = next;
  }

  // 4) Three darts thrown — next player
  if (t.darts.length >= 3) {
    endTurn(s, false);
    nextPlayer(s);
    ev.turnEnded = true;
  }
  return ev;
}

/** Points scored so far in the current turn (for display). */
export const turnScore = (s) => s.turn.startRemaining - s.remaining[s.current];

/** Per-player statistics for this game (stored in history and aggregated in the dashboard). */
export function summary(s) {
  return s.players.map((p, i) => {
    const st = s.stats[i];
    return {
      id: p.id,
      name: p.name,
      won: s.winner === i,
      darts: st.darts,
      points: st.points,
      avgDart: round2(st.points / st.darts),
      avg3: round2((st.points / st.darts) * 3),
      f9avg: round2((st.f9Points / st.f9Darts) * 3),
      f9Points: st.f9Points,
      f9Darts: st.f9Darts,
      coAttempts: st.coAttempts,
      checkouts: st.checkouts,
      coPct: round2((st.checkouts / st.coAttempts) * 100),
      highCo: st.highCo,
      bestLeg: st.bestLeg,
      highTurn: st.highTurn,
      t100: st.t100,
      t140: st.t140,
      t180: st.t180,
      busts: st.busts,
      legsWon: s.legsWon[i],
    };
  });
}
