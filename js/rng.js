// Deterministic seeded RNG (mulberry32) — used for team generation so rosters
// stay stable across sessions, and for general gameplay randomness.
window.WB = window.WB || {};

WB.mulberry32 = function (seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

WB.hashString = function (str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return (h ^ (h >>> 16)) >>> 0;
};

WB.RNG = {
  // Global gameplay RNG (reseeded each game start for variety).
  _fn: Math.random,
  seed(seed) { this._fn = WB.mulberry32(seed); },
  next() { return this._fn(); },
  int(min, max) { return Math.floor(this.next() * (max - min + 1)) + min; },
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; },
  chance(p) { return this.next() < p; },
};
