/**
 * Cricket engine.
 *
 * Targets: 20, 19, 18, 17, 16, 15 and Bull (25). Three marks close a target
 * (single = 1 mark, double = 2, triple = 3; outer bull = 1, bullseye = 2).
 *
 * Config:
 *   mode      : 'standard'  — extra marks on a target you closed score its value for YOU,
 *                             as long as at least one opponent has not closed it.
 *               'cutthroat' — extra marks give the points to every OPPONENT who has not closed it.
 *                             Lowest score wins.
 *               'noscore'   — no points at all, first to close everything wins.
 *   maxRounds : 0 = unlimited; otherwise the game stops after N rounds and the best score wins
 *               (ties broken by number of marks).
 *
 * Win: a player who has closed all targets AND has the best score (>= everyone in standard,
 * <= everyone in cut-throat) wins immediately.
 *
 * Statistics: darts, marks (including scoring marks), MPR (marks per round of 3 darts).
 */
import { round2 } from './common.js';

export const TARGETS = [20, 19, 18, 17, 16, 15, 25];

export function create(players, config) {
  const cfg = {
    mode: config.mode || 'standard',
    maxRounds: Math.max(0, Number(config.maxRounds) || 0),
  };
  const n = players.length;
  return {
    type: 'cricket',
    config: cfg,
    players: players.map((p) => ({ id: p.id, name: p.name })),
    current: 0,
    round: 1,
    marks: Array.from({ length: n }, () => Object.fromEntries(TARGETS.map((t) => [t, 0]))),
    points: Array(n).fill(0),
    stats: Array.from({ length: n }, () => ({ darts: 0, marks: 0 })),
    turn: { darts: [], marks: 0 }, // marks = marks scored in the current turn (used for celebrations)
    lastTurn: Array(n).fill(null),
    winner: null,
    finished: false,
  };
}

const isClosed = (s, p, t) => s.marks[p][t] >= 3;
const allClosed = (s, p) => TARGETS.every((t) => isClosed(s, p, t));

/** Is the player currently winning on points (according to the mode)? */
function bestOnPoints(s, p) {
  const { mode } = s.config;
  if (mode === 'noscore') return true;
  return s.points.every((pts, j) => (j === p ? true : mode === 'cutthroat' ? s.points[p] <= pts : s.points[p] >= pts));
}

/** Winner when the round limit is reached. */
function winnerAtLimit(s) {
  const totalMarks = (p) => TARGETS.reduce((a, t) => a + Math.min(3, s.marks[p][t]), 0);
  const order = s.players.map((_, i) => i).sort((a, b) => {
    if (s.config.mode !== 'noscore' && s.points[a] !== s.points[b]) {
      return s.config.mode === 'cutthroat' ? s.points[a] - s.points[b] : s.points[b] - s.points[a];
    }
    return totalMarks(b) - totalMarks(a);
  });
  return order[0];
}

/**
 * Apply one dart. Mutates `s`.
 * @returns {{gameOver?:boolean, turnEnded?:boolean, closed?:number}}
 */
export function applyDart(s, d) {
  if (s.finished) return {};
  const p = s.current;
  const ev = {};
  s.stats[p].darts++;
  s.turn.darts.push(d);
  const marksBefore = s.stats[p].marks;

  if (TARGETS.includes(d.n)) {
    const t = d.n;
    for (let h = 0; h < d.m; h++) {
      if (s.marks[p][t] < 3) {
        s.marks[p][t]++;
        s.stats[p].marks++;
        if (s.marks[p][t] === 3) ev.closed = t;
        continue;
      }
      // Target already closed by this player: extra mark may score
      const open = s.players.map((_, j) => j).filter((j) => j !== p && !isClosed(s, j, t));
      if (open.length === 0 || s.config.mode === 'noscore') continue; // dead target
      s.stats[p].marks++;
      if (s.config.mode === 'cutthroat') open.forEach((j) => { s.points[j] += t; });
      else s.points[p] += t;
    }
  }
  s.turn.marks += s.stats[p].marks - marksBefore;

  if (allClosed(s, p) && bestOnPoints(s, p)) {
    finishTurn(s);
    s.finished = true;
    s.winner = p;
    return { ...ev, gameOver: true, turnEnded: true };
  }

  if (s.turn.darts.length >= 3) {
    finishTurn(s);
    s.current = (p + 1) % s.players.length;
    if (s.current === 0) {
      if (s.config.maxRounds && s.round >= s.config.maxRounds) {
        s.finished = true;
        s.winner = winnerAtLimit(s);
        return { ...ev, gameOver: true, turnEnded: true };
      }
      s.round++;
    }
    ev.turnEnded = true;
  }
  return ev;
}

function finishTurn(s) {
  s.lastTurn[s.current] = { darts: s.turn.darts.slice(), marks: s.turn.marks };
  s.turn = { darts: [], marks: 0 };
}

export function summary(s) {
  return s.players.map((p, i) => ({
    id: p.id,
    name: p.name,
    won: s.winner === i,
    darts: s.stats[i].darts,
    marks: s.stats[i].marks,
    mpr: round2((s.stats[i].marks / s.stats[i].darts) * 3),
    points: s.points[i],
    closed: TARGETS.filter((t) => s.marks[i][t] >= 3).length,
  }));
}
