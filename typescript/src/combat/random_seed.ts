export function randomSeed(): number {
  // Generates a fresh seed for callers; combat simulation itself uses the seeded state.rng.
  // eslint-disable-next-line no-restricted-syntax
  return Math.floor(Math.random() * Number.MAX_SAFE_INTEGER);
}
