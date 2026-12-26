/**
 * Statistics aggregation for the dashboard.
 * Works only from the stored game summaries (see each engine's summary()), so stats can be
 * recomputed at any time and imported games are included automatically.
 */
import { round2 } from './games/common.js';

const sum = (arr, f) => arr.reduce((a, x) => a + (Number(f(x)) || 0), 0);
const max = (arr, f) => arr.reduce((a, x) => Math.max(a, Number(f(x)) || 0), 0);

/** Returns the summary rows of `playerId` across `history`, newest first, with game metadata. */
function rowsFor(history, playerId, type) {
  const rows = [];
  for (const g of history) {
    if (type && g.type !== type) continue;
    const r = (g.summary || []).find((x) => x.id === playerId);
    if (r) rows.push({ ...r, gameType: g.type, finishedAt: g.finishedAt, solo: g.players.length === 1 });
  }
  return rows;
}

/** Aggregated statistics for one player. */
export function playerStats(history, playerId) {
  const all = rowsFor(history, playerId);
  // Solo games (practice) count as played but not in the win rate
  const versus = all.filter((r) => !r.solo);

  const x = rowsFor(history, playerId, 'x01');
  const xDarts = sum(x, (r) => r.darts);
  const xPoints = sum(x, (r) => r.points);
  const coAtt = sum(x, (r) => r.coAttempts);
  const co = sum(x, (r) => r.checkouts);
  const f9p = sum(x, (r) => r.f9Points);
  const f9d = sum(x, (r) => r.f9Darts);
  const bestLegs = x.map((r) => r.bestLeg).filter((v) => v);

  const c = rowsFor(history, playerId, 'cricket');
  const cDarts = sum(c, (r) => r.darts);
  const cMarks = sum(c, (r) => r.marks);

  const a = rowsFor(history, playerId, 'atw');
  const aDarts = sum(a, (r) => r.darts);
  const aHits = sum(a, (r) => r.hits);
  const aWins = a.filter((r) => r.won).map((r) => r.darts);

  return {
    games: all.length,
    versusGames: versus.length,
    wins: versus.filter((r) => r.won).length,
    winRate: round2((versus.filter((r) => r.won).length / versus.length) * 100),
    dartsTotal: sum(all, (r) => r.darts),
    x01: {
      games: x.length,
      wins: x.filter((r) => r.won && !r.solo).length,
      darts: xDarts,
      avgDart: round2(xPoints / xDarts),
      avg3: round2((xPoints / xDarts) * 3),
      f9avg: round2((f9p / f9d) * 3),
      coAttempts: coAtt,
      checkouts: co,
      coPct: round2((co / coAtt) * 100),
      highCo: max(x, (r) => r.highCo),
      bestLeg: bestLegs.length ? Math.min(...bestLegs) : null,
      highTurn: max(x, (r) => r.highTurn),
      t180: sum(x, (r) => r.t180),
      t140: sum(x, (r) => r.t140),
      t100: sum(x, (r) => r.t100),
      legsWon: sum(x, (r) => r.legsWon),
      // last 15 games, oldest → newest, for the trend sparkline
      trend: x.slice(0, 15).reverse().map((r) => r.avg3),
    },
    cricket: {
      games: c.length,
      wins: c.filter((r) => r.won && !r.solo).length,
      darts: cDarts,
      marks: cMarks,
      mpr: round2((cMarks / cDarts) * 3),
      bestMpr: max(c, (r) => r.mpr),
    },
    atw: {
      games: a.length,
      wins: a.filter((r) => r.won && !r.solo).length,
      darts: aDarts,
      hitRate: round2((aHits / aDarts) * 100),
      bestRun: aWins.length ? Math.min(...aWins) : null,
    },
  };
}
