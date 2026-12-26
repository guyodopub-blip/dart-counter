/**
 * Shared darts helpers used by every game engine.
 *
 * A dart is represented as { n, m }:
 *   n = segment number: 1..20, 25 (bull) or 0 (miss / outside the scoring area)
 *   m = multiplier: 1 (single), 2 (double), 3 (triple). Bull: 25 x1 = outer bull, 25 x2 = bullseye (50).
 *
 * Game engines are pure state machines: they receive a plain JSON state and mutate it.
 * The UI takes a JSON snapshot before each dart, which gives unlimited undo for free.
 */

export const MISS = Object.freeze({ n: 0, m: 1 });

/** Points scored by a dart. */
export const dartValue = (d) => (d.n === 0 ? 0 : d.n * d.m);

/** Human label: "T20", "D16", "7", "25", "Bull", "Miss". */
export function dartLabel(d) {
  if (!d || d.n === 0) return 'Miss';
  if (d.n === 25) return d.m === 2 ? 'Bull' : '25';
  return (d.m === 3 ? 'T' : d.m === 2 ? 'D' : '') + d.n;
}

export const isDouble = (d) => d.n !== 0 && d.m === 2;
export const isTriple = (d) => d.n !== 0 && d.m === 3;
export const isBull = (d) => d.n === 25;

/** Is a dart valid at all? (no triple bull, no number outside the board) */
export function isValidDart(d) {
  if (d.n === 0) return true;
  if (d.n === 25) return d.m === 1 || d.m === 2;
  return d.n >= 1 && d.n <= 20 && d.m >= 1 && d.m <= 3;
}

/** Simple unique id (good enough for local storage keys). */
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/** Rounds to 2 decimals, returns 0 for NaN/Infinity. */
export const round2 = (x) => (Number.isFinite(x) ? Math.round(x * 100) / 100 : 0);

/** Every possible dart, used by the checkout solver. */
export const ALL_DARTS = (() => {
  const list = [];
  for (let n = 20; n >= 1; n--) for (let m = 3; m >= 1; m--) list.push({ n, m });
  list.push({ n: 25, m: 2 }, { n: 25, m: 1 });
  return list;
})();
