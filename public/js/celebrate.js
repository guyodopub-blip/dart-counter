/**
 * Celebration detection — decides WHICH "big shot" just happened (pure function, no DOM).
 * The visual/sound rendering lives in fx.js. Full design rationale: docs/UX-SPEC.md.
 *
 * detect(before, after, dart, ev) → null | { kind, tier, ...params }
 *   before : game state snapshot taken just before the dart
 *   after  : game state after the dart
 *   ev     : events returned by the engine's applyDart()
 *
 * Tiers (only ONE celebration per dart: the highest tier wins, turn-level beats dart-level):
 *   1 = SHOT   (~1 s)   remarkable single dart           (T20, bullseye, Cricket triple…)
 *   2 = BIG    (~1.6 s) remarkable turn                  (100+, 140+, 6+ marks, leg won…)
 *   3 = HUGE   (~2.8 s) exceptional turn                 (180, 100+ checkout, 9-darter, White Horse…)
 *   4 = WIN    (~3.5 s + result dialog) the shot that ends the game — always the most dramatic
 *   0 = TAUNT  negative feedback, only when nothing positive happened:
 *        'zero' — a whole turn that scores nothing (X01: 0 points, Cricket: 0 marks, ATW: 0 hits; busts excluded)
 *        'out'  — a single dart outside the board (the "Miss" key), unless the turn-level 'zero' applies
 */
export const TIER = Object.freeze({ TAUNT: 0, SHOT: 1, BIG: 2, HUGE: 3, WIN: 4 });

const CRICKET_NUMBERS = [15, 16, 17, 18, 19, 20];

export function detect(before, after, dart, ev) {
  const p = before.current;
  const name = before.players[p].name;
  let res = null;
  if (after.type === 'x01') res = x01(before, after, dart, ev, p);
  else if (after.type === 'cricket') res = cricket(before, after, dart, ev, p);
  else if (after.type === 'atw') res = atw(before, after, dart, ev, p);

  if (ev.gameOver) {
    // The winning shot replaces everything else but remembers what it was (e.g. a 170 finish)
    return { kind: 'win', tier: TIER.WIN, name, detail: res };
  }
  if (res) return { ...res, name };
  const taunt = tauntFor(after, dart, ev, before.current);
  return taunt ? { ...taunt, name } : null;
}

// ---- Taunts (all modes) ------------------------------------------------------
function tauntFor(after, dart, ev, p) {
  if (ev.bust) return null; // a bust already has its own feedback
  if (ev.turnEnded && turnGainedNothing(after, p)) return { kind: 'zero', tier: TIER.TAUNT };
  if (dart.n === 0) return { kind: 'out', tier: TIER.TAUNT };
  return null;
}

/** Did the turn that just ended score nothing at all? */
function turnGainedNothing(after, p) {
  if (after.type === 'x01') {
    const last = after.log[after.log.length - 1];
    return !!last && last.p === p && !last.bust && last.scored === 0;
  }
  const lt = after.lastTurn[p];
  if (!lt) return false;
  if (after.type === 'cricket') return (lt.marks || 0) === 0;
  if (after.type === 'atw') return (lt.hits || 0) === 0;
  return false;
}

// ---- X01 -------------------------------------------------------------------
function x01(before, after, dart, ev, p) {
  if (ev.bust) return null; // a bust is never celebrated (it gets its own negative feedback)

  if (ev.legWon) {
    const leg = after.legLog[after.legLog.length - 1];
    const checkout = before.turn.startRemaining;
    if (leg.darts === 9 && after.config.start === 501) return { kind: 'nineDarter', tier: TIER.HUGE, value: checkout };
    if (checkout >= 100) return { kind: 'bigCheckout', tier: TIER.HUGE, value: checkout };
    return { kind: 'leg', tier: TIER.BIG, value: checkout };
  }

  if (ev.turnEnded) {
    const last = after.log[after.log.length - 1];
    if (last.scored === 180) return { kind: 'max180', tier: TIER.HUGE, value: 180 };
    if (last.scored >= 140) return { kind: 'ton40', tier: TIER.BIG, value: last.scored };
    if (last.scored >= 100) return { kind: 'ton', tier: TIER.BIG, value: last.scored };
  }

  // Dart-level: only if the dart actually scored (player is "in")
  if (!after.opened[p]) return null;
  if (dart.n === 20 && dart.m === 3) return { kind: 't20', tier: TIER.SHOT };
  if (dart.n === 25 && dart.m === 2) return { kind: 'bullseye', tier: TIER.SHOT };
  return null;
}

// ---- Cricket -----------------------------------------------------------------
function cricket(before, after, dart, ev, p) {
  if (ev.turnEnded && after.lastTurn[p]) {
    const lt = after.lastTurn[p];
    const marks = lt.marks || 0;
    const triples = lt.darts.filter((d) => d.m === 3 && CRICKET_NUMBERS.includes(d.n));
    const distinct = new Set(triples.map((d) => d.n)).size;
    if (lt.darts.length === 3 && triples.length === 3 && distinct === 3 && marks === 9) {
      return { kind: 'whiteHorse', tier: TIER.HUGE, value: 9 };
    }
    if (marks >= 9) return { kind: 'nineMarks', tier: TIER.HUGE, value: marks };
    if (lt.darts.length === 3 && lt.darts.every((d) => d.n === 25) && marks >= 3) return { kind: 'hatTrick', tier: TIER.BIG, value: marks };
    if (marks >= 6) return { kind: 'marks', tier: TIER.BIG, value: marks };
  }
  const gained = after.stats[p].marks - before.stats[p].marks;
  if (gained > 0 && dart.m === 3) return { kind: dart.n === 20 ? 't20' : 'triple', tier: TIER.SHOT, value: dart.n };
  if (gained > 0 && dart.n === 25 && dart.m === 2) return { kind: 'bullseye', tier: TIER.SHOT };
  if (ev.closed) return { kind: 'closed', tier: TIER.SHOT, value: ev.closed };
  return null;
}

// ---- Around the World --------------------------------------------------------
function atw(before, after, dart, ev, p) {
  const hit = after.pos[p] > before.pos[p];
  if (ev.turnEnded && after.lastTurn[p]?.hits === 3) return { kind: 'hatTrick', tier: TIER.BIG, value: 3 };
  if (!hit) return null;
  if (dart.n === 20 && dart.m === 3) return { kind: 't20', tier: TIER.SHOT };
  if (dart.n === 25 && dart.m === 2) return { kind: 'bullseye', tier: TIER.SHOT };
  if (after.config.multiAdvance && dart.m > 1) return { kind: 'skip', tier: TIER.SHOT, value: dart.m };
  return null;
}
