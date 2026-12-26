// Celebration detection + i18n completeness — run with: node tests/celebrate.test.mjs
import assert from 'node:assert/strict';
import * as X01 from '../public/js/games/x01.js';
import * as C from '../public/js/games/cricket.js';
import * as A from '../public/js/games/atw.js';
import { detect, TIER } from '../public/js/celebrate.js';
import { LANGS, missingKeys, t, setLang } from '../public/js/i18n.js';

const P = [{ id: 'a', name: 'Alice' }, { id: 'b', name: 'Bob' }];
const d = (n, m = 1) => ({ n, m });
/** Throw a dart through an engine and return the detected celebration. */
const play = (E, s, dart) => { const before = JSON.parse(JSON.stringify(s)); const ev = E.applyDart(s, dart); return detect(before, s, dart, ev); };
const kind = (c) => c?.kind ?? null;

// ---- X01
let s = X01.create(P, { start: 501, inRule: 'straight', outRule: 'double', legs: 1 });
assert.equal(kind(play(X01, s, d(20, 3))), 't20');
assert.equal(kind(play(X01, s, d(20, 3))), 't20');
let c = play(X01, s, d(20, 3));
assert.equal(c.kind, 'max180'); assert.equal(c.tier, TIER.HUGE); assert.equal(c.name, 'Alice');
play(X01, s, d(0)); play(X01, s, d(0)); play(X01, s, d(0));                     // Bob nothing
play(X01, s, d(20, 3)); play(X01, s, d(20, 3));
assert.equal(kind(play(X01, s, d(20))), 'ton40');                                 // 140
assert.equal(kind(play(X01, s, d(25, 2))), 'bullseye');                           // Bob's bullseye = shot

s = X01.create(P, { start: 501, inRule: 'straight', outRule: 'double', legs: 1 });
assert.equal(kind(play(X01, s, d(25, 2))), 'bullseye');
assert.equal(kind(play(X01, s, d(19, 3))), null);
assert.equal(kind(play(X01, s, d(1))), 'ton');                                    // 50+57+1 = 108

// 9-darter on 501 → match win carries the nine-darter detail
s = X01.create(P, { start: 501, inRule: 'straight', outRule: 'double', legs: 1 });
const nine = [[20, 3], [20, 3], [20, 3], null, [20, 3], [20, 3], [20, 3], null, [20, 3], [19, 3], [12, 2]];
for (const x of nine) {
  if (!x) { play(X01, s, d(0)); play(X01, s, d(0)); play(X01, s, d(0)); continue; }
  c = play(X01, s, d(...x));
}
assert.equal(c.kind, 'win'); assert.equal(c.tier, TIER.WIN); assert.equal(c.detail.kind, 'nineDarter');

// Big checkout mid-match (leg, not game)
s = X01.create(P, { start: 121, inRule: 'straight', outRule: 'double', legs: 2 });
play(X01, s, d(20, 3)); play(X01, s, d(11, 3));
c = play(X01, s, d(14, 2));
assert.equal(c.kind, 'bigCheckout'); assert.equal(c.value, 121);
// Small checkout → 'leg'
play(X01, s, d(0)); play(X01, s, d(0)); play(X01, s, d(0)); // Bob starts leg 2
play(X01, s, d(20, 3)); play(X01, s, d(20, 3)); play(X01, s, d(1)); // Alice → 0? 121-121 = 0 with single = bust
assert.equal(s.remaining[0], 121);
// Bust never celebrates even with a T20
s = X01.create(P, { start: 50, inRule: 'straight', outRule: 'double', legs: 1 });
assert.equal(kind(play(X01, s, d(20, 3))), null);
// Double-in: a T20 before being "in" is not celebrated
s = X01.create(P, { start: 501, inRule: 'double', outRule: 'double', legs: 1 });
assert.equal(kind(play(X01, s, d(20, 3))), null);

// ---- Cricket
let k = C.create(P, { mode: 'standard' });
assert.equal(kind(play(C, k, d(19, 3))), 'triple');
assert.equal(kind(play(C, k, d(18, 3))), 'triple');
c = play(C, k, d(17, 3));
assert.equal(c.kind, 'whiteHorse'); assert.equal(c.tier, TIER.HUGE);
assert.equal(kind(play(C, k, d(20, 3))), 't20');                                   // Bob T20 shot
play(C, k, d(20, 3));
assert.equal(kind(play(C, k, d(20, 3))), 'nineMarks');                            // 9 marks, same number
k = C.create(P, { mode: 'standard' });
play(C, k, d(20, 2));
assert.equal(kind(play(C, k, d(20))), 'closed');
assert.equal(kind(play(C, k, d(19, 3))), 'marks');                                 // 6 marks turn
k = C.create(P, { mode: 'standard' });
play(C, k, d(25, 2)); assert.equal(k.turn.marks, 2);
play(C, k, d(25));
assert.equal(kind(play(C, k, d(25, 2))), 'hatTrick');

// ---- Around the World
let a = A.create(P, { bull: true, multiAdvance: true });
assert.equal(kind(play(A, a, d(1, 2))), 'skip');
a = A.create(P, { bull: true, multiAdvance: false });
play(A, a, d(1)); play(A, a, d(2));
assert.equal(kind(play(A, a, d(3))), 'hatTrick');
a = A.create([P[0]], { bull: false, multiAdvance: false });
for (let i = 1; i < 20; i++) play(A, a, d(i));
c = play(A, a, d(20, 3));
assert.equal(c.kind, 'win');

// ---- i18n
for (const l of LANGS) assert.deepEqual(missingKeys(l.code), [], `missing keys in ${l.code}`);
setLang('xx'); assert.equal(t('nav.play'), 'Jouer');                               // unknown → French default
setLang('fr'); assert.equal(t('home.start', { game: 'X01', n: 1 }), 'Lancer X01 · 1 joueur');
assert.equal(t('home.start', { game: 'X01', n: 3 }), 'Lancer X01 · 3 joueurs');
setLang('en'); assert.equal(t('fx.max180.sub', { name: 'Bob' }), 'One hundred and eighty, Bob!');

console.log('All celebration + i18n tests passed');

// ---- Taunts: OUT (dart off the board) and zero-point turn
{
  let s = X01.create(P, { start: 501, inRule: 'straight', outRule: 'double', legs: 1 });
  assert.equal(kind(play(X01, s, d(0))), 'out');
  assert.equal(kind(play(X01, s, d(0))), 'out');
  const z = play(X01, s, d(0));
  assert.equal(z.kind, 'zero'); assert.equal(z.tier, TIER.TAUNT); assert.equal(z.name, 'Alice');
  // Bob: T20, T20, miss → the turn is a ton (120): positive beats OUT
  play(X01, s, d(20, 3)); play(X01, s, d(20, 3));
  assert.equal(kind(play(X01, s, d(0))), 'ton');
  // Alice: 1, miss, miss → OUT then nothing special at turn end (she scored 1)
  play(X01, s, d(1)); assert.equal(kind(play(X01, s, d(0))), 'out'); assert.equal(kind(play(X01, s, d(0))), 'out');
  // Double-in: hits that do not count = zero points → 'zero' at the end of the turn
  s = X01.create(P, { start: 301, inRule: 'double', outRule: 'double', legs: 1 });
  play(X01, s, d(20, 3)); play(X01, s, d(19));
  assert.equal(kind(play(X01, s, d(5))), 'zero');
  // Bust is never a taunt
  s = X01.create(P, { start: 30, inRule: 'straight', outRule: 'double', legs: 1 });
  assert.equal(kind(play(X01, s, d(20, 2))), null);

  let k = C.create(P, { mode: 'standard' });
  assert.equal(kind(play(C, k, d(1))), null);          // in the board but no mark: not OUT
  play(C, k, d(2));
  assert.equal(kind(play(C, k, d(0))), 'zero');         // 0 marks in the turn
  let a = A.create(P, { bull: true, multiAdvance: false });
  assert.equal(kind(play(A, a, d(0))), 'out');
  play(A, a, d(5));                                      // wrong number: no hit
  assert.equal(kind(play(A, a, d(0))), 'zero');
  console.log('Taunt tests passed');
}

// ---- Random fail media selection
{
  const { failName, pickIndex } = await import('../public/js/fx.js');
  assert.equal(failName(0), 'fail'); assert.equal(failName(2), 'fail2');
  assert.equal(pickIndex(0), -1); assert.equal(pickIndex(1, 0), 0);
  const seen = new Set();
  for (let k = 0; k < 400; k++) seen.add(pickIndex(4));                       // no previous: all 4 reachable
  assert.deepEqual([...seen].sort(), [0, 1, 2, 3]);
  let last = -1;
  for (let k = 0; k < 400; k++) { const i = pickIndex(3, last); assert.notEqual(i, last); assert.ok(i >= 0 && i < 3); last = i; }
  assert.equal(pickIndex(2, 0, () => 0.99), 1); assert.equal(pickIndex(2, 1, () => 0), 0);
  console.log('Random media tests passed');
}
