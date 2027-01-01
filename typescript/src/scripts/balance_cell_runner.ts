import type { RiseBaseClass, RiseMonsterRole } from '@src/character_sheet/rise_data';
import {
  CombatScenario,
  CombatSimulationResult,
  emptyDprAttribution,
  scaleDprAttribution,
} from '@src/combat/combat_scenario';
import type { CombatantSnapshot } from '@src/combat/combat_types';
import type { BuildComponentSelection } from '@src/builds/components/types';
import type { BalanceCellResult, EncounterKind } from './balance_diagnostics';

export interface SnapshotCellJob {
  buildName: string;
  kind: BalanceCellResult['kind'];
  baseClass: RiseBaseClass;
  level: number;
  encounter: EncounterKind;
  monsterRole?: RiseMonsterRole;
  enemyLabel: string;
  partyTeamName: string;
  enemyTeamName: string;
  partyMembers: readonly CombatantSnapshot[];
  enemyMembers: readonly CombatantSnapshot[];
  iterations: number;
  seed: number;
  dprDivisor?: number;
  randomizeTeamSizes?: { min: number; max: number };
  verbose: boolean;
  components?: BuildComponentSelection;
  warningCount?: number;
}

export function buildCellFromResult(params: {
  buildName: string;
  kind: BalanceCellResult['kind'];
  baseClass: RiseBaseClass;
  level: number;
  encounter: EncounterKind;
  monsterRole?: RiseMonsterRole;
  enemyLabel: string;
  teamName: string;
  iterations: number;
  seed: number;
  dprDivisor?: number;
  result: CombatSimulationResult;
  components?: BuildComponentSelection;
  warningCount?: number;
}): BalanceCellResult {
  const { teamName, result } = params;
  const dprDivisor = params.dprDivisor ?? 1;
  const rawDpr = result.averageDprByTeam?.[teamName] ?? emptyDprAttribution();
  const dpr = dprDivisor === 1 ? rawDpr : scaleDprAttribution(rawDpr, dprDivisor);
  const totalDpr = dpr.totalDamage;
  const topAbilities = Object.entries(result.averageDprByAbility?.[teamName] ?? {})
    .map(([ability, attr]) => {
      const abilityDpr = attr.totalDamage / dprDivisor;
      return {
        ability,
        dpr: abilityDpr,
        sharePct: totalDpr > 0 ? (abilityDpr / totalDpr) * 100 : 0,
      };
    })
    .sort((a, b) => b.dpr - a.dpr)
    .slice(0, 4);

  const rawActionCounts = result.standardActionCountsByTeam?.[teamName] ?? {};
  const totalStandardActions = Object.values(rawActionCounts).reduce(
    (sum, count) => sum + count,
    0,
  );
  const standardActions = Object.entries(rawActionCounts)
    .map(([ability, count]) => ({
      ability,
      count,
      usagePct: totalStandardActions > 0 ? (count / totalStandardActions) * 100 : 0,
    }))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count || a.ability.localeCompare(b.ability));

  const percentiles = result.turnsPercentiles ?? {
    min: result.averageTurns,
    median: result.averageTurns,
    p90: result.averageTurns,
    max: result.averageTurns,
  };

  return {
    buildName: params.buildName,
    kind: params.kind,
    baseClass: params.baseClass,
    level: params.level,
    encounter: params.encounter,
    ...(params.monsterRole !== undefined ? { monsterRole: params.monsterRole } : {}),
    enemyLabel: params.enemyLabel,
    iterations: params.iterations,
    seed: params.seed,
    winRate: result.winRates[teamName] ?? 0,
    drawRate: result.drawRate ?? 0,
    avgHpPercentRemaining: result.averageHpPercentRemaining[teamName] ?? 0,
    avgVitalWounds: result.averageVitalWoundsByTeam?.[teamName] ?? 0,
    turns: {
      average: result.averageTurns,
      min: percentiles.min,
      median: percentiles.median,
      p90: percentiles.p90,
      max: percentiles.max,
    },
    dpr,
    ...(result.damageVarianceByTeam?.[teamName] !== undefined
      ? { damageVariance: result.damageVarianceByTeam[teamName] }
      : {}),
    ...(result.standardActionHitRates?.[teamName] !== undefined
      ? { standardActionHitRate: result.standardActionHitRates[teamName] }
      : {}),
    topAbilities,
    standardActions,
    ...(params.components !== undefined ? { components: params.components } : {}),
    ...(params.warningCount !== undefined ? { warningCount: params.warningCount } : {}),
    flags: [],
  };
}

export function runSnapshotCell(params: SnapshotCellJob): BalanceCellResult {
  if (params.enemyMembers.length === 0) {
    throw new Error(
      `Cannot run ${params.buildName} (${params.encounter}) with an empty enemy team.`,
    );
  }
  const scenario = CombatScenario.fromSnapshots([
    { name: params.partyTeamName, members: [...params.partyMembers] },
    { name: params.enemyTeamName, members: [...params.enemyMembers] },
  ]);
  const result = scenario.simulate(params.iterations, {
    seed: params.seed,
    verbose: params.verbose,
    ...(params.randomizeTeamSizes ? { randomizeTeamSizes: params.randomizeTeamSizes } : {}),
  });
  return buildCellFromResult({
    buildName: params.buildName,
    kind: params.kind,
    baseClass: params.baseClass,
    level: params.level,
    encounter: params.encounter,
    monsterRole: params.monsterRole,
    enemyLabel: params.enemyLabel,
    teamName: params.partyTeamName,
    iterations: params.iterations,
    seed: params.seed,
    dprDivisor: params.dprDivisor,
    result,
    components: params.components,
    warningCount: params.warningCount,
  });
}
