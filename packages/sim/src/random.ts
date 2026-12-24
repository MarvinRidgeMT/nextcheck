/** A seeded random number generator for one purpose in one episode. Nearby seeds and episodes share nothing. */
export function streamOf(...keys: number[]): () => number {
  let state = keys.reduce((hash, key) => scramble((hash ^ key) + 0x9e3779b9), 0x243f6a88)
  return () => {
    state = (state + 0x9e3779b9) >>> 0
    return scramble(state) / 2 ** 32
  }
}

/** The 32-bit finaliser from MurmurHash3. */
function scramble(value: number): number {
  let mixed = value >>> 0
  mixed = Math.imul(mixed ^ (mixed >>> 16), 0x85ebca6b)
  mixed = Math.imul(mixed ^ (mixed >>> 13), 0xc2b2ae35)
  return (mixed ^ (mixed >>> 16)) >>> 0
}

/** A draw from a bell curve (Box-Muller). */
export function bell(random: () => number, middle = 0, spread = 1): number {
  return middle + spread * Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random())
}

export const between = (random: () => number, low: number, high: number): number => low + (high - low) * random()
