/**
 * Around the World (a.k.a. Round the Clock).
 *
 * Each player must hit 1, 2, 3 … 20 in order (then the bull if enabled).
 * Config:
 *   bull         : true = the bull is the final target
 *   multiAdvance : true = a double advances 2 targets and a triple 3 (faster variant);
 *                  false = any hit on the target advances by one
 * The first player to hit the last target wins. Three darts per turn.
 * Statistics: darts thrown, hits, hit rate.
 */
import { round2 } from './common.js';

export function targetsFor(cfg) {
  const t = Array.from({ length: 20 }, (_, i) => i + 1);
  if (cfg.bull) t.push(25);
  return t;
}

export function create(players, config) {
  const cfg = { bull: config.bull !== false, multiAdvance: !!config.multiAdvance };
  const n = players.length;
  return {
    type: 'atw',
    config: cfg,
    targets: targetsFor(cfg),
    players: players.map((p) => ({ id: p.id, name: p.name })),
    current: 0,
    round: 1,
    pos: Array(n).fill(0), // index in targets of the next target to hit
    stats: Array.from({ length: n }, () => ({ darts: 0, hits: 0 })),
    turn: { darts: [], hits: 0 }, // hits in the current turn (used for celebrations)
    lastTurn: Array(n).fill(null),
    winner: null,
    finished: false,
  };
}

/** Current target number of a player (25 = bull). */
export const currentTarget = (s, p = s.current) => s.targets[Math.min(s.pos[p], s.targets.length - 1)];

export function applyDart(s, d) {
  if (s.finished) return {};
  const p = s.current;
  s.stats[p].darts++;
  s.turn.darts.push(d);

  if (d.n !== 0 && d.n === currentTarget(s, p)) {
    s.stats[p].hits++;
    s.turn.hits++;
    s.pos[p] += s.config.multiAdvance ? d.m : 1;
    if (s.pos[p] >= s.targets.length) {
      s.pos[p] = s.targets.length;
      s.lastTurn[p] = { darts: s.turn.darts.slice(), hits: s.turn.hits };
      s.finished = true;
      s.winner = p;
      return { gameOver: true, turnEnded: true, hit: true };
    }
  }

  if (s.turn.darts.length >= 3) {
    s.lastTurn[p] = { darts: s.turn.darts.slice(), hits: s.turn.hits };
    s.turn = { darts: [], hits: 0 };
    s.current = (p + 1) % s.players.length;
    if (s.current === 0) s.round++;
    return { turnEnded: true };
  }
  return {};
}

export function summary(s) {
  return s.players.map((p, i) => ({
    id: p.id,
    name: p.name,
    won: s.winner === i,
    darts: s.stats[i].darts,
    hits: s.stats[i].hits,
    hitRate: round2((s.stats[i].hits / s.stats[i].darts) * 100),
    reached: s.pos[i],
    total: s.targets.length,
  }));
}
