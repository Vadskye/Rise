import type { BuildCombatState } from '@src/builds/build_spec_types';
import type { ComponentCombinationEntry } from '@src/builds/components/combinations';
import type { BuildComponentSelection } from '@src/builds/components/types';
import type { RiseBaseClass, RiseMonsterRole } from '@src/character_sheet/rise_data';
import type {
  CombatantSnapshot,
  CombatantTurnDamageStats,
  DprAttribution,
  TurnsPercentiles,
} from '@src/combat/combat_types';

export type EncounterKind = 'average_stock' | 'std_monsters' | 'non_elite_squad' | 'solo_elite';

export const ENCOUNTER_KINDS: readonly EncounterKind[] = [
  'average_stock',
  'std_monsters',
  'non_elite_squad',
  'solo_elite',
];

export const STANDARD_MONSTER_PARTY_ROLES: readonly RiseMonsterRole[] = [
  'brute',
  'leader',
  'warrior',
  'sniper',
];

export const DEFAULT_ELITE_ROLE: RiseMonsterRole = 'leader';

export const SQUAD_SIZE = 4;

export interface OutlierThresholds {
  highDprRatio: number; // default 1.5
  severeDprRatio: number; // default 2.0
  fastTtkRatio: number; // default 0.67
}

export const DEFAULT_OUTLIER_THRESHOLDS: OutlierThresholds = {
  highDprRatio: 1.5,
  severeDprRatio: 2.0,
  fastTtkRatio: 0.67,
};

export const DEFAULT_LEVELS: readonly number[] = [2, 5, 8, 11, 14, 17, 20];

export type BenchmarkSortKey = 'build' | 'dpr' | 'winrate' | 'accuracy' | 'cv';

export const BENCHMARK_SORT_KEYS: readonly BenchmarkSortKey[] = [
  'build',
  'dpr',
  'winrate',
  'accuracy',
  'cv',
];

export const DEFAULT_BENCHMARK_SORT: BenchmarkSortKey = 'build';

export interface BenchmarkCellResult {
  buildName: string;
  kind: 'stock_party' | 'stock_solo' | 'outlier_solo' | 'component_solo';
  baseClass: RiseBaseClass;
  level: number;
  encounter: EncounterKind;
  monsterRole?: RiseMonsterRole;
  enemyLabel: string;
  iterations: number;
  seed: number;
  winRate: number;
  drawRate: number;
  avgHpPercentRemaining: number;
  avgVitalWounds: number;
  turns: TurnsPercentiles & { average: number };
  dpr: DprAttribution;
  damageVariance?: CombatantTurnDamageStats;
  standardActionHitRate?: number;
  topAbilities: Array<{ ability: string; dpr: number; sharePct: number }>;
  standardActions?: Array<{ ability: string; count: number; usagePct: number }>;
  components?: BuildComponentSelection;
  warningCount?: number;
  dprRatioVsBaseline?: number;
  ttkRatioVsBaseline?: number;
  flags: Array<{ kind: 'high_dpr' | 'severe_dpr' | 'fast_kill'; detail: string }>;
}

export interface BenchmarkReport {
  buildGroups?: string[];
  cells: BenchmarkCellResult[];
  combatState?: BuildCombatState;
  durationMs: number;
  encounter?: EncounterKind;
  iterations: number;
  levels?: readonly number[];
  monsterRoles?: readonly RiseMonsterRole[];
  outliers: BenchmarkCellResult[];
  passiveOnly?: boolean;
  seed: number;
  thresholds: OutlierThresholds;
  warnings: string[];
}

export interface BenchmarkOptions {
  buildGroups?: string[];
  combatState?: BuildCombatState;
  encounter?: EncounterKind;
  iterations?: number;
  levels?: readonly number[];
  componentSelections?: readonly ComponentCombinationEntry[];
  monsterRoles?: readonly RiseMonsterRole[];
  passiveOnly?: boolean;
  seed: number;
  thresholds?: Partial<OutlierThresholds>;
  verbose?: boolean;
}

export interface ParallelBenchmarkOptions extends BenchmarkOptions {
  /** Number of worker_threads workers to use. Defaults to min(cpus - 1, 8) when non-verbose. */
  workers?: number;
}

export interface SnapshotCellJob {
  buildName: string;
  kind: BenchmarkCellResult['kind'];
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
