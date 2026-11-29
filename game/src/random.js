// A small seeded random number generator (mulberry32): the same seed gives the same game,
// which is what makes the screenshot scenes repeatable. The AI pilot and the particle
// scatter both draw from it, so a staged shot renders identically every time.

export function createRandom(seed) {
  let a = seed | 0;
  function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  return {
    /** A float in [0, 1). */
    next,
    /** A float in [min, max). */
    range(min, max) {
      return min + next() * (max - min);
    },
    /** An integer in [min, max]. */
    int(min, max) {
      return min + Math.floor(next() * (max - min + 1));
    },
    /** One of two signs, -1 or 1. */
    sign() {
      return next() < 0.5 ? -1 : 1;
    },
    /** True with the given probability. */
    chance(p) {
      return next() < p;
    },
    /** One element of an array, picked uniformly. */
    pick(array) {
      return array[Math.floor(next() * array.length)];
    },
  };
}
