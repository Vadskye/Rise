import type { RiseBaseClass, RiseMonsterRole } from '@src/character_sheet/rise_data';
import {
  DEFAULT_BENCHMARK_SORT,
  DEFAULT_OUTLIER_THRESHOLDS,
  type BenchmarkCellResult,
  type BenchmarkSortKey,
  type EncounterKind,
  type OutlierThresholds,
} from './types';

function baselineKey(
  baseClass: RiseBaseClass,
  level: number,
  encounter: EncounterKind,
  monsterRole?: RiseMonsterRole,
): string {
  // Include monsterRole so multi-role stock_solo baselines for the same
  // (baseClass, level, encounter) never collide and overwrite each other.
  return `${baseClass}::${level}::${encounter}::${monsterRole ?? ''}`;
}

export function getCellDpr(cell: BenchmarkCellResult): number {
  return cell.damageVariance && cell.damageVariance.turns > 0
    ? cell.damageVariance.mean
    : cell.dpr.totalDamage;
}

/**
 * Deterministically flags `outlier_solo` cells against their matching same-class `stock_solo`
 * baseline on DPR ratio and average TTK ratio. Zero baselines are skipped safely.
 */
export function classifyOutliers(
  cells: readonly BenchmarkCellResult[],
  thresholds: Partial<OutlierThresholds> = {},
): BenchmarkCellResult[] {
  const resolved: OutlierThresholds = {
    ...DEFAULT_OUTLIER_THRESHOLDS,
    ...thresholds,
  };

  const baselineByKey = new Map<string, BenchmarkCellResult>();
  for (const cell of cells) {
    if (cell.kind === 'stock_solo') {
      baselineByKey.set(
        baselineKey(cell.baseClass, cell.level, cell.encounter, cell.monsterRole),
        cell,
      );
    }
  }

  return cells.map((cell) => {
    if (cell.kind !== 'outlier_solo') {
      return {
        ...cell,
        flags: [],
      };
    }

    const baseline = baselineByKey.get(
      baselineKey(cell.baseClass, cell.level, cell.encounter, cell.monsterRole),
    );
    const flags: BenchmarkCellResult['flags'] = [];
    let dprRatioVsBaseline: number | undefined;
    let ttkRatioVsBaseline: number | undefined;

    if (baseline) {
      if (baseline.dpr.totalDamage > 0) {
        dprRatioVsBaseline = cell.dpr.totalDamage / baseline.dpr.totalDamage;
        if (dprRatioVsBaseline >= resolved.severeDprRatio) {
          flags.push({
            kind: 'severe_dpr',
            detail: `DPR ratio ${dprRatioVsBaseline.toFixed(2)}x >= ${resolved.severeDprRatio.toFixed(2)}x vs ${baseline.buildName}`,
          });
        } else if (dprRatioVsBaseline >= resolved.highDprRatio) {
          flags.push({
            kind: 'high_dpr',
            detail: `DPR ratio ${dprRatioVsBaseline.toFixed(2)}x >= ${resolved.highDprRatio.toFixed(2)}x vs ${baseline.buildName}`,
          });
        }
      }

      if (baseline.turns.average > 0) {
        ttkRatioVsBaseline = cell.turns.average / baseline.turns.average;
        if (ttkRatioVsBaseline <= resolved.fastTtkRatio) {
          flags.push({
            kind: 'fast_kill',
            detail: `TTK ratio ${ttkRatioVsBaseline.toFixed(2)}x <= ${resolved.fastTtkRatio.toFixed(2)}x vs ${baseline.buildName}`,
          });
        }
      }
    }

    return {
      ...cell,
      dprRatioVsBaseline,
      ttkRatioVsBaseline,
      flags,
    };
  });
}

function getSortMetric(cell: BenchmarkCellResult, sortKey: BenchmarkSortKey): number | undefined {
  switch (sortKey) {
    case 'dpr':
      return getCellDpr(cell);
    case 'winrate':
      return cell.winRate;
    case 'accuracy':
      return cell.standardActionHitRate;
    case 'cv':
      return cell.damageVariance?.cvPct;
    case 'build':
      return undefined;
  }
}

function compareByBuildLevelEncounter(a: BenchmarkCellResult, b: BenchmarkCellResult): number {
  return (
    a.buildName.localeCompare(b.buildName) ||
    a.level - b.level ||
    a.encounter.localeCompare(b.encounter)
  );
}

function compareMetricDesc(a: number | undefined, b: number | undefined): number {
  if (a === undefined && b === undefined) {
    return 0;
  }
  if (a === undefined) {
    return 1;
  }
  if (b === undefined) {
    return -1;
  }
  return b - a;
}

function averageDefined(values: readonly (number | undefined)[]): number | undefined {
  let sum = 0;
  let count = 0;
  for (const value of values) {
    if (value !== undefined) {
      sum += value;
      count += 1;
    }
  }
  return count === 0 ? undefined : sum / count;
}

/**
 * Sorts benchmark cells according to `--sort` and `--sort-by-build`.
 */
export function sortBenchmarkCells(
  cells: readonly BenchmarkCellResult[],
  sortKey: BenchmarkSortKey = DEFAULT_BENCHMARK_SORT,
  sortByBuild: boolean = false,
): BenchmarkCellResult[] {
  const copy = [...cells];
  if (sortKey === 'build') {
    return copy.sort(compareByBuildLevelEncounter);
  }

  if (!sortByBuild) {
    return copy.sort(
      (a, b) =>
        compareMetricDesc(getSortMetric(a, sortKey), getSortMetric(b, sortKey)) ||
        compareByBuildLevelEncounter(a, b),
    );
  }

  const groups = new Map<string, BenchmarkCellResult[]>();
  for (const cell of copy) {
    const key = `${cell.buildName}\0${cell.level}`;
    const bucket = groups.get(key);
    if (bucket) {
      bucket.push(cell);
    } else {
      groups.set(key, [cell]);
    }
  }

  const rankedGroups = [...groups.values()].map((groupCells) => {
    const sortedCells = [...groupCells].sort(compareByBuildLevelEncounter);
    const avg = averageDefined(sortedCells.map((cell) => getSortMetric(cell, sortKey)));
    return { cells: sortedCells, avg };
  });

  rankedGroups.sort(
    (a, b) =>
      compareMetricDesc(a.avg, b.avg) || compareByBuildLevelEncounter(a.cells[0], b.cells[0]),
  );

  return rankedGroups.flatMap((group) => group.cells);
}
