/**
 * Pure implementation of area rank lookup tables and calculation matching
 * `docs/standard_area_ranks.md`. Shared across abilities, compiler, and combat.
 */

export type AreaRankShape =
  | 'single'
  | 'radius'
  | 'burst'
  | 'cone'
  | 'line'
  | 'wall'
  | 'vertical-line'
  | 'chain'
  | 'multi';

export type AreaRankSize =
  | 'none'
  | 'tiny'
  | 'small'
  | 'med'
  | 'medium'
  | 'large'
  | 'huge'
  | 'gargantuan';

type CanonicalAreaSize = Exclude<AreaRankSize, 'med'>;

export type AreaRankRange =
  | 'none'
  | 'self'
  | 'melee'
  | 'adjacent'
  | 'short'
  | 'medium'
  | 'long'
  | 'distant'
  | 'extreme';

export interface AreaRankInput {
  readonly shape: AreaRankShape;
  readonly size?: AreaRankSize;
  readonly range?: AreaRankRange;
  readonly enemiesOnly?: boolean;
  readonly maxTargets?: number;
}

const CONE_AREA_SIZE_RANK: Partial<Record<CanonicalAreaSize, number>> = {
  tiny: 0,
  small: 0,
  medium: 2,
  large: 4,
  huge: 6,
  gargantuan: 8,
};

const RADIUS_AREA_SIZE_RANK: Partial<Record<CanonicalAreaSize, number>> = {
  tiny: -1,
  small: 0,
  medium: 2,
  large: 4,
  huge: 6,
  gargantuan: 8,
};

const RADIUS_RANGE_RANK: Partial<Record<AreaRankRange, number>> = {
  short: 3,
  medium: 5,
  long: 7,
  distant: 9,
};

const LINE_AREA_SIZE_RANK: Partial<Record<CanonicalAreaSize, number>> = {
  tiny: -1,
  small: 0,
  medium: 1,
  large: 3,
  huge: 4,
  gargantuan: 5,
};

const WALL_AREA_SIZE_RANK: Partial<Record<CanonicalAreaSize, number>> = {
  small: 0,
  medium: 0,
  large: 1,
  huge: 2,
  gargantuan: 3,
};

const WALL_RANGE_RANK: Partial<Record<AreaRankRange, number>> = {
  short: 0,
  medium: 1,
  long: 3,
  distant: 5,
};

const MULTI_RANGE_RANK: Partial<Record<AreaRankRange, number>> = {
  short: 1,
  medium: 3,
  long: 5,
  distant: 7,
};

const MULTI_TARGET_RANK: Record<number, number> = {
  2: 0,
  3: 1,
  4: 2,
  5: 3,
};

const CHAIN_RANGE_RANK: Partial<Record<AreaRankRange, number>> = {
  melee: 0,
  short: 1,
  medium: 3,
  long: 5,
  distant: 7,
};

const CHAIN_TARGET_RANK: Record<number, number> = {
  2: 0,
  3: 1,
  4: 2,
  5: 3,
  6: 4,
};

function normalizeAreaSize(size: AreaRankSize | undefined): CanonicalAreaSize {
  if (!size) {
    return 'none';
  }
  return size === 'med' ? 'medium' : size;
}

/**
 * Pure implementation of `docs/standard_area_ranks.md` area rank calculation.
 * Normalizes `'med'` -> `'medium'` and treats `'burst'` as `'radius'`.
 */
export function computeAreaRank(input: AreaRankInput): number {
  const shape = input.shape === 'burst' ? 'radius' : input.shape;
  const size = normalizeAreaSize(input.size);
  const range = input.range ?? 'none';
  const enemiesOnly = Boolean(input.enemiesOnly);
  const maxTargets = input.maxTargets ?? 0;

  let areaRank = enemiesOnly ? 1 : 0;
  if (shape === 'cone') {
    areaRank += CONE_AREA_SIZE_RANK[size] || 0;
  } else if (shape === 'radius') {
    areaRank += RADIUS_AREA_SIZE_RANK[size] || 0;
    // Enemies-only personal radius counts as an extra area rank
    if (range === 'self' && enemiesOnly) {
      areaRank += 1;
    }
    // Radius areas can have range.
    areaRank += RADIUS_RANGE_RANK[range] || 0;
    return areaRank;
  } else if (shape === 'line') {
    areaRank += LINE_AREA_SIZE_RANK[size] || 0;
  } else if (shape === 'wall') {
    // These are the values for *damaging* walls that don't block passage.
    // Full blockage walls would use a different area scaling.
    areaRank += WALL_AREA_SIZE_RANK[size] || 0;
    // Walls basically always have a range
    areaRank += WALL_RANGE_RANK[range] || 0;
  } else if (shape === 'multi') {
    areaRank += MULTI_RANGE_RANK[range] || 0;
    areaRank += MULTI_TARGET_RANK[maxTargets] || 0;
  } else if (shape === 'chain') {
    if (maxTargets < 2) {
      console.warn('Confusing chain max target count');
    }
    areaRank += CHAIN_RANGE_RANK[range] || 0;
    areaRank += CHAIN_TARGET_RANK[maxTargets] || 0;
  }

  return areaRank;
}
