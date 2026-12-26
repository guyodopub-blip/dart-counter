// Engine tests — run with: node tests/engines.test.mjs
import assert from 'node:assert/strict';
import * as X01 from '../public/js/games/x01.js';
import * as C from '../public/js/games/cricket.js';
import * as A from '../public/js/games/atw.js';
import { dartLabel } from '../public/js/games/common.js';

const P = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
const d = (n, m = 1) => ({ n, m });
const lbl = (r, o, k = 3) => (X01.suggestCheckout(r, o, k) || []).map(dartLabel).join(' ');

// Checkout suggestions
assert.equal(lbl(170, 'double'), 'T20 T20 Bull');
assert.equal(lbl(40, 'double'), 'D20');
assert.equal(lbl(100, 'double'), 'T20 D20');
for (let r = 2; r <= 170; r++) {           // every suggested path must be a real double-out finish
  const path = X01.suggestCheckout(r, 'double', 3);
  if (!path) continue;
  assert.equal(path.reduce((t, x) => t + x.n * x.m, 0), r);
  assert.equal(path[path.length - 1].m, 2);
}
[159, 162, 163, 165, 166, 168, 169].forEach((r) => assert.equal(lbl(r, 'double'), ''));
assert.equal(lbl(169, 'double'), '');            // bogey number
assert.equal(lbl(60, 'master'), 'T20');
assert.equal(lbl(50, 'bull'), 'Bull');
console.log('141 ->', lbl(141, 'double'), '| 90 ->', lbl(90, 'double'), '| 41 ->', lbl(41, 'double'), '| 101 ->', lbl(101,'double'));

// X01: 101 double out, bust rules
let s = X01.create(P, { start: 101, inRule: 'straight', outRule: 'double', legs: 1 });
X01.applyDart(s, d(20, 3)); X01.applyDart(s, d(20, 1)); X01.applyDart(s, d(1));  // A: 81 -> 20
assert.equal(s.remaining[0], 20); assert.equal(s.current, 1);
X01.applyDart(s, d(0)); X01.applyDart(s, d(0)); X01.applyDart(s, d(0));
let ev = X01.applyDart(s, d(20));                        // A: 20 -> 0 with single = bust
assert.ok(ev.bust); assert.equal(s.remaining[0], 20); assert.equal(s.current, 1);
X01.applyDart(s, d(0)); X01.applyDart(s, d(0)); X01.applyDart(s, d(0));
X01.applyDart(s, d(19));                                 // 1 left = bust with double out
assert.equal(s.remaining[0], 20); assert.equal(s.current, 1);
X01.applyDart(s, d(0)); X01.applyDart(s, d(0)); X01.applyDart(s, d(0));
X01.applyDart(s, d(5)); ev = X01.applyDart(s, d(5, 3));   // bust (20-5-15=0 with treble)
assert.ok(ev.bust);
X01.applyDart(s, d(0)); X01.applyDart(s, d(0)); X01.applyDart(s, d(0));
ev = X01.applyDart(s, d(10, 2));
assert.ok(ev.gameOver); assert.equal(s.winner, 0);
const sum = X01.summary(s)[0];
assert.equal(sum.points, 101); assert.equal(sum.checkouts, 1); assert.equal(sum.highCo, 20);
assert.equal(sum.darts, 3 + 1 + 1 + 2 + 1); assert.equal(sum.busts, 3);
console.log('X01 summary A:', JSON.stringify(sum));

// Double in
s = X01.create(P, { start: 301, inRule: 'double', outRule: 'double', legs: 2 });
X01.applyDart(s, d(20, 3)); assert.equal(s.remaining[0], 301);
X01.applyDart(s, d(20, 2)); assert.equal(s.remaining[0], 261);
X01.applyDart(s, d(20, 3)); assert.equal(s.remaining[0], 201);

// Bull out: 30 left, hitting 5 leaves 25 ok; hitting 10 leaves 20 => bust
s = X01.create(P, { start: 30, inRule: 'straight', outRule: 'bull', legs: 2 });
ev = X01.applyDart(s, d(10)); assert.ok(ev.bust);
X01.applyDart(s, d(0)); X01.applyDart(s, d(0)); X01.applyDart(s, d(0));
X01.applyDart(s, d(5)); ev = X01.applyDart(s, d(25));
assert.ok(ev.legWon && !ev.gameOver); assert.equal(s.leg, 2); assert.equal(s.current, 1); // starter rotates

// Cricket
let c = C.create(P, { mode: 'standard' });
C.applyDart(c, d(20, 3)); C.applyDart(c, d(20, 3)); assert.equal(c.points[0], 60);
c = C.create([P[0]], { mode: 'noscore' });
for (const t of [20, 19, 18, 17, 16, 15]) C.applyDart(c, d(t, 3));
assert.ok(!c.finished); C.applyDart(c, d(25, 2)); C.applyDart(c, d(25, 1));
assert.ok(c.finished); assert.equal(C.summary(c)[0].marks, 21);
c = C.create(P, { mode: 'cutthroat' });
C.applyDart(c, d(20, 3)); C.applyDart(c, d(20, 2)); assert.equal(c.points[1], 40);

// ATW
let a = A.create([P[0]], { bull: true, multiAdvance: true });
A.applyDart(a, d(1, 3)); assert.equal(A.currentTarget(a), 4);
a = A.create([P[0]], { bull: false, multiAdvance: false });
for (let i = 1; i <= 20; i++) A.applyDart(a, d(i, 2));
assert.ok(a.finished); assert.equal(A.summary(a)[0].hitRate, 100);

console.log('All engine tests passed');
