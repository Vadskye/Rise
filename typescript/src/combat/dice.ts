import { DicePool } from '@src/core_mechanics/dice_pool';

export interface SeededRng {
  next(): number;
  rollDie(sides: number): number;
  getState(): number;
}

export interface ExplosionPredicate {
  firstDie(roll: number): boolean;
  bonusDie(roll: number): boolean;
  maxExplosions?: number;
  suppressed?: boolean;
  /** Optional 10-bit roll masks (bit r-1 = roll r in 1..10) for zero-closure PMF keying. */
  readonly firstMask?: number;
  readonly bonusMask?: number;
}

export interface D10RollResult {
  rolls: number[];
  total: number;
  explosions: number;
  explosionBonus: number;
}

export interface DiceRollResult {
  rolls: { size: number; value: number }[];
  diceTotal: number;
  flatModifier: number;
  total: number;
}

export interface DamageMultiplier {
  source: string;
  scope: 'weapon' | 'global' | 'crit';
  factor: number;
}

/**
 * Additive partition invariant:
 *   baseDamage + power + extraDice + extraFlat + damagePenalties
 *   + critBonus + featBonus + archetypeBonus + materialBonus + augmentBonus
 *   + buffDebuffDelta + halfOnMiss === finalDamage
 * explosionBonus is an orthogonal counterfactual delta (actualDamage - damageWithoutExplosionBonus),
 * never summed with the additive fields above.
 */
export interface DamageBreakdown {
  baseDamage: number;
  power: number;
  extraDice: number;
  extraFlat: number;
  damagePenalties: number;
  multipliers: DamageMultiplier[];
  critBonus: number;
  explosionBonus: number;
  featBonus: number;
  archetypeBonus: number;
  materialBonus: number;
  augmentBonus: number;
  buffDebuffDelta: number;
  halfOnMiss: number;
  finalDamage: number;
}

export const DEFAULT_EXPLOSION_PREDICATE: ExplosionPredicate = Object.freeze({
  firstDie: (roll: number) => roll === 10,
  bonusDie: (roll: number) => roll === 10,
  maxExplosions: 2,
  firstMask: 512,
  bonusMask: 512,
});

const MATH_RANDOM_RNG: SeededRng = {
  // eslint-disable-next-line no-restricted-syntax -- Fallback RNG only when caller omits seed.
  next: () => Math.random(),
  rollDie: (sides: number) => {
    if (!Number.isInteger(sides) || sides < 1) {
      throw new Error(`Invalid die size: ${sides}`);
    }
    // eslint-disable-next-line no-restricted-syntax -- Fallback RNG only when caller omits seed.
    return Math.floor(Math.random() * sides) + 1;
  },
  getState: () => 0,
};

/**
 * Deterministic PRNG using mulberry32.
 */
export function createSeededRng(seed: number): SeededRng {
  let state = seed >>> 0;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  return {
    next,
    rollDie(sides: number): number {
      if (!Number.isInteger(sides) || sides < 1) {
        throw new Error(`Invalid die size: ${sides}`);
      }
      return Math.floor(next() * sides) + 1;
    },
    getState: () => state,
  };
}

/**
 * Roll a d10 with configurable explosion predicates, capped at maxExplosions (default 2, up to 3 total d10s).
 */
export function rollD10WithPredicate(
  rng: SeededRng,
  predicate: ExplosionPredicate = DEFAULT_EXPLOSION_PREDICATE,
): D10RollResult {
  const maxExplosions = predicate.maxExplosions ?? 2;
  const firstRoll = rng.rollDie(10);
  const rolls: number[] = [firstRoll];
  let total = firstRoll;
  let explosions = 0;

  if (!predicate.suppressed && maxExplosions > 0 && predicate.firstDie(firstRoll)) {
    while (explosions < maxExplosions) {
      const bonusRoll = rng.rollDie(10);
      rolls.push(bonusRoll);
      total += bonusRoll;
      explosions += 1;

      if (!predicate.bonusDie(bonusRoll)) {
        break;
      }
    }
  }

  return {
    rolls,
    total,
    explosions,
    explosionBonus: total - firstRoll,
  };
}

/**
 * Transitional wrapper for rolling a d10 with default 10-only exploding behavior.
 */
export function rollD10(exploding: boolean, rng: SeededRng = MATH_RANDOM_RNG): number {
  if (!exploding) {
    return rng.rollDie(10);
  }
  return rollD10WithPredicate(rng, DEFAULT_EXPLOSION_PREDICATE).total;
}

/**
 * Roll a DicePool directly without string serialization.
 * Applies pool.multiplier * diceMultiplier to dice rolls and flat modifier,
 * and halves only the flat modifier (floored) when pool.weak is true.
 */
export function rollDicePool(
  pool: DicePool,
  rng: SeededRng,
  options?: { maximized?: boolean; diceMultiplier?: number },
): DiceRollResult {
  const diceMultiplier = options?.diceMultiplier ?? 1;
  const effectiveMultiplier = pool.multiplier * diceMultiplier;

  if (!Number.isInteger(effectiveMultiplier) || effectiveMultiplier < 0) {
    throw new Error(
      `rollDicePool requires a non-negative integer effective multiplier, got ${effectiveMultiplier}`,
    );
  }

  const maximized = Boolean(options?.maximized || pool.maximized);
  const rolls: { size: number; value: number }[] = [];
  let diceTotal = 0;

  for (let m = 0; m < effectiveMultiplier; m++) {
    for (const die of pool.dice) {
      const value = maximized ? die.size : rng.rollDie(die.size);
      rolls.push({ size: die.size, value });
      diceTotal += value;
    }
  }

  let flatModifier = pool.flatModifier * effectiveMultiplier;
  if (pool.weak) {
    flatModifier *= 0.5;
  }
  flatModifier = Math.floor(flatModifier);

  return {
    rolls,
    diceTotal,
    flatModifier,
    total: diceTotal + flatModifier,
  };
}

/**
 * Parse and roll compound dice expressions such as "1d8+1d6+5", "2d6-1", "3", or "-2".
 */
export function rollDice(expression: string, rng: SeededRng = MATH_RANDOM_RNG): number {
  const compact = expression.replace(/\s+/g, '').replace(/\+-/g, '-');
  if (compact.length === 0) {
    throw new Error('Cannot roll empty dice expression');
  }

  const termPattern = /([+-]?)([^+-]+)/g;
  let total = 0;
  let matchedLength = 0;

  for (const match of compact.matchAll(termPattern)) {
    const signStr = match[1];
    const body = match[2];
    const sign = signStr === '-' ? -1 : 1;
    matchedLength += match[0].length;

    const diceMatch = body.match(/^(\d+)d(\d+)$/i);
    if (diceMatch) {
      const count = parseInt(diceMatch[1], 10);
      const sides = parseInt(diceMatch[2], 10);
      if (sides < 1) {
        throw new Error(`Invalid die size in expression "${expression}": d${sides}`);
      }
      for (let i = 0; i < count; i++) {
        total += sign * rng.rollDie(sides);
      }
      continue;
    }

    const flatMatch = body.match(/^(\d+)$/);
    if (flatMatch) {
      total += sign * parseInt(flatMatch[1], 10);
      continue;
    }

    throw new Error(`Invalid dice expression "${expression}" near term "${match[0]}"`);
  }

  if (matchedLength !== compact.length) {
    throw new Error(`Invalid dice expression "${expression}"`);
  }

  return total;
}
