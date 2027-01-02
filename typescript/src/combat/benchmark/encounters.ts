import { loadBuildSpec, loadRawBuild, type LoadBuildOptions } from '@src/builds/build_loader';
import type { BuildCombatState, LoadedBuild } from '@src/builds/build_spec_types';
import type { ComponentCombinationEntry } from '@src/builds/components/combinations';
import type { BuildComponentSelection } from '@src/builds/components/types';
import {
  DEFAULT_STOCK_BUILD_LEVEL,
  generateStockBuildSpecs,
  stockCharacterToBuildSpec,
} from '@src/builds/creature_to_build_spec';
import { readBuildGroup } from '@src/builds/read_build_file';
import type { RiseBaseClass, RiseMonsterRole } from '@src/character_sheet/rise_data';
import { StockCharacters } from '@src/character_sheet/stock_characters';
import { buildSnapshotForCreature } from '@src/combat/combat_scenario';
import type { CombatantSnapshot } from '@src/combat/combat_types';
import { createSeededRng } from '@src/combat/dice';
import { formatStockMonsterName, StockMonsters } from '@src/monsters/stock_monsters';
import { formatBuildName } from './report';
import {
  DEFAULT_ELITE_ROLE,
  SQUAD_SIZE,
  STANDARD_MONSTER_PARTY_ROLES,
  type BenchmarkCellResult,
  type EncounterKind,
  type SnapshotCellJob,
} from './types';

const PARTY_CLASS_NAMES = ['Cleric', 'Fighter', 'Rogue', 'Wizard'] as const;

let sharedStock: StockCharacters | null = null;
let sharedStockMonsters: StockMonsters | null = null;

function getSharedStock(): StockCharacters {
  if (!sharedStock) {
    sharedStock = new StockCharacters();
    sharedStock.addAllCharacters();
  }
  return sharedStock;
}

function getSharedStockMonsters(): StockMonsters {
  if (!sharedStockMonsters) {
    sharedStockMonsters = new StockMonsters();
    sharedStockMonsters.addAllMonsters();
  }
  return sharedStockMonsters;
}

function slugifyId(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function buildStockMonsterSnapshot(
  stockMonsters: StockMonsters,
  role: RiseMonsterRole,
  level: number,
  elite: boolean,
  teamName: string,
): { name: string; snapshot: CombatantSnapshot } | null {
  const name = formatStockMonsterName(role, level, elite);
  const monster = stockMonsters.getMonster(name);
  if (!monster) {
    return null;
  }
  const snapshot = buildSnapshotForCreature(monster, teamName);
  return {
    name,
    snapshot: {
      ...snapshot,
      id: `monster_${slugifyId(name)}`,
    },
  };
}

/**
 * Rewrites member snapshot IDs with a deterministic suffix so CombatScenario.fromSnapshots()
 * never collides when cloning combatants for average_stock or multi-monster squads.
 */
export function withUniqueMemberIds(
  snapshots: readonly CombatantSnapshot[],
  suffixPrefix: string,
  teamName?: string,
): CombatantSnapshot[] {
  const usedIds = new Set<string>();
  return snapshots.map((snapshot, index) => {
    let id = suffixPrefix.endsWith('_')
      ? `${snapshot.id}${suffixPrefix}${index}`
      : `${snapshot.id}${suffixPrefix}`;
    if (usedIds.has(id)) {
      let disambig = index;
      while (usedIds.has(`${id}_${disambig}`)) {
        disambig += 1;
      }
      id = `${id}_${disambig}`;
    }
    usedIds.add(id);
    return {
      ...snapshot,
      id,
      ...(teamName !== undefined ? { teamName } : {}),
    };
  });
}

interface AverageStockSquad {
  label: string;
  members: CombatantSnapshot[];
}

interface SharedBenchmarkOptions {
  combatState: BuildCombatState;
  encounter?: EncounterKind;
  enemyTeamName: string;
  monsterRoles?: readonly RiseMonsterRole[];
  passiveOnly: boolean;
  stockMonsters: StockMonsters;
  iterations: number;
  partyTeamName: string;
  seed: number;
  verbose: boolean;
  warnings: string[];
  averageStockCache: Map<number, AverageStockSquad>;
}

function shouldRunEncounter(shared: SharedBenchmarkOptions, kind: EncounterKind): boolean {
  return shared.encounter === undefined || shared.encounter === kind;
}

function getAverageStockSquad(shared: SharedBenchmarkOptions, level: number): AverageStockSquad {
  const cached = shared.averageStockCache.get(level);
  if (cached) {
    return cached;
  }

  const stock = getSharedStock();
  const specs = generateStockBuildSpecs({ level, stock });
  const rng = createSeededRng(shared.seed ^ Math.imul(level, 0x9e3779b1));
  const pool = [...specs];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const chosen = pool.slice(0, Math.min(SQUAD_SIZE, pool.length));
  const rawSnapshots = chosen.map(
    (spec) =>
      loadRawBuild(spec, {
        teamName: shared.enemyTeamName,
        combatState: 'in_combat',
        passiveOnly: false,
      }).snapshot,
  );
  const members = withUniqueMemberIds(rawSnapshots, '_avg_', shared.enemyTeamName);
  const entry: AverageStockSquad = {
    label: `Average Stock (L${level}): ${chosen.map((s) => s.name).join(', ')}`,
    members,
  };
  shared.averageStockCache.set(level, entry);
  return entry;
}

function collectEncounterCellJobsForTeam(
  shared: SharedBenchmarkOptions,
  team: {
    buildName: string;
    kind: BenchmarkCellResult['kind'];
    baseClass: RiseBaseClass;
    level: number;
    partyMembers: readonly CombatantSnapshot[];
    dprDivisor?: number;
    components?: BuildComponentSelection;
    warningCount?: number;
  },
): SnapshotCellJob[] {
  const jobs: SnapshotCellJob[] = [];
  const common = {
    buildName: team.buildName,
    kind: team.kind,
    baseClass: team.baseClass,
    level: team.level,
    partyTeamName: shared.partyTeamName,
    enemyTeamName: shared.enemyTeamName,
    partyMembers: team.partyMembers,
    iterations: shared.iterations,
    seed: shared.seed,
    dprDivisor: team.dprDivisor,
    verbose: shared.verbose,
    ...(team.components !== undefined ? { components: team.components } : {}),
    ...(team.warningCount !== undefined ? { warningCount: team.warningCount } : {}),
  };

  // 1. Average Stock (1-4 random stock characters vs 1-4 party members per fight)
  if (shouldRunEncounter(shared, 'average_stock')) {
    const averageStock = getAverageStockSquad(shared, team.level);
    jobs.push({
      ...common,
      encounter: 'average_stock',
      enemyLabel: averageStock.label,
      enemyMembers: averageStock.members,
      randomizeTeamSizes: { min: 1, max: SQUAD_SIZE },
    });
  }

  if (shared.monsterRoles === undefined) {
    if (shared.encounter === 'non_elite_squad') {
      shared.warnings.push(
        `Warning: Encounter "non_elite_squad" requires --monster-role; skipping non_elite_squad.`,
      );
    }

    // 2. Standard 4-role non-elite monster party (1-4 monsters vs 1-4 party members per fight)
    if (shouldRunEncounter(shared, 'std_monsters')) {
      const partyMonsters: CombatantSnapshot[] = [];
      const missingNames: string[] = [];
      for (const role of STANDARD_MONSTER_PARTY_ROLES) {
        const built = buildStockMonsterSnapshot(
          shared.stockMonsters,
          role,
          team.level,
          false,
          shared.enemyTeamName,
        );
        if (built) {
          partyMonsters.push(built.snapshot);
        } else {
          missingNames.push(formatStockMonsterName(role, team.level, false));
        }
      }
      if (missingNames.length === 0) {
        jobs.push({
          ...common,
          encounter: 'std_monsters',
          enemyLabel: `Monster Party (L${team.level})`,
          enemyMembers: partyMonsters,
          randomizeTeamSizes: { min: 1, max: SQUAD_SIZE },
        });
      } else {
        shared.warnings.push(
          `Warning: Missing stock monster(s) ${missingNames.join(', ')}; skipping standard monster party.`,
        );
      }
    }

    // 3. Single default elite (leader)
    if (shouldRunEncounter(shared, 'solo_elite')) {
      const elite = buildStockMonsterSnapshot(
        shared.stockMonsters,
        DEFAULT_ELITE_ROLE,
        team.level,
        true,
        shared.enemyTeamName,
      );
      if (elite) {
        jobs.push({
          ...common,
          encounter: 'solo_elite',
          monsterRole: DEFAULT_ELITE_ROLE,
          enemyLabel: `1x ${elite.name}`,
          enemyMembers: [elite.snapshot],
        });
      } else {
        shared.warnings.push(
          `Warning: Missing stock monster ${formatStockMonsterName(DEFAULT_ELITE_ROLE, team.level, true)}; skipping solo elite.`,
        );
      }
    }

    return jobs;
  }

  if (shared.encounter === 'std_monsters') {
    shared.warnings.push(
      `Warning: Encounter "std_monsters" is not used with --monster-role; skipping std_monsters.`,
    );
  }

  for (const role of shared.monsterRoles) {
    // 2. 4x Non-Elite Squad
    if (shouldRunEncounter(shared, 'non_elite_squad')) {
      const nonElite = buildStockMonsterSnapshot(
        shared.stockMonsters,
        role,
        team.level,
        false,
        shared.enemyTeamName,
      );
      if (nonElite) {
        const squadSnapshots = withUniqueMemberIds(
          Array.from({ length: SQUAD_SIZE }, () => nonElite.snapshot),
          '_',
          shared.enemyTeamName,
        );
        jobs.push({
          ...common,
          encounter: 'non_elite_squad',
          monsterRole: role,
          enemyLabel: `${SQUAD_SIZE}x ${nonElite.name}`,
          enemyMembers: squadSnapshots,
        });
      } else {
        shared.warnings.push(
          `Warning: Missing stock monster ${formatStockMonsterName(role, team.level, false)}; skipping squad.`,
        );
      }
    }

    // 3. 1x Solo Elite
    if (shouldRunEncounter(shared, 'solo_elite')) {
      const elite = buildStockMonsterSnapshot(
        shared.stockMonsters,
        role,
        team.level,
        true,
        shared.enemyTeamName,
      );
      if (elite) {
        jobs.push({
          ...common,
          encounter: 'solo_elite',
          monsterRole: role,
          enemyLabel: `1x ${elite.name}`,
          enemyMembers: [elite.snapshot],
        });
      } else {
        shared.warnings.push(
          `Warning: Missing stock monster ${formatStockMonsterName(role, team.level, true)}; skipping solo elite.`,
        );
      }
    }
  }

  return jobs;
}

interface LevelBasedBenchmarkOptions extends SharedBenchmarkOptions {
  levels: readonly number[];
}

function collectLevelBasedCellJobs(options: LevelBasedBenchmarkOptions): SnapshotCellJob[] {
  const jobs: SnapshotCellJob[] = [];
  const stock = getSharedStock();

  for (const level of options.levels) {
    const partySpecs = PARTY_CLASS_NAMES.map((className) =>
      stockCharacterToBuildSpec(stock, `${className} ${level}`),
    );
    const partySnapshots = partySpecs.map(
      (spec) =>
        loadRawBuild(spec, {
          teamName: options.partyTeamName,
          combatState: options.combatState,
          passiveOnly: options.passiveOnly,
        }).snapshot,
    );

    jobs.push(
      ...collectEncounterCellJobsForTeam(options, {
        buildName: `Standard Party ${level}`,
        kind: 'stock_party',
        baseClass: 'fighter',
        level,
        partyMembers: partySnapshots,
      }),
    );
  }

  return jobs;
}

interface BuildGroupBenchmarkOptions extends SharedBenchmarkOptions {
  buildGroup: string;
  levels?: readonly number[];
}

function collectBuildGroupCellJobs(options: BuildGroupBenchmarkOptions): SnapshotCellJob[] {
  const jobs: SnapshotCellJob[] = [];

  const builds =
    options.buildGroup === 'stock'
      ? (() => {
          const stockLevels =
            options.levels && options.levels.length > 0
              ? options.levels
              : [DEFAULT_STOCK_BUILD_LEVEL];
          const stock = getSharedStock();
          return stockLevels.flatMap((level) =>
            generateStockBuildSpecs({ level, stock }).map((spec) =>
              loadRawBuild(spec, {
                teamName: options.partyTeamName,
                combatState: options.combatState,
                passiveOnly: options.passiveOnly,
              }),
            ),
          );
        })()
      : loadBuildsFromBuildGroup(options.buildGroup, {
          teamName: options.partyTeamName,
          combatState: options.combatState,
          passiveOnly: options.passiveOnly,
        });

  for (const build of builds) {
    const squadSnapshots = withUniqueMemberIds(
      Array.from({ length: SQUAD_SIZE }, () => build.snapshot),
      '_',
      options.partyTeamName,
    );

    jobs.push(
      ...collectEncounterCellJobsForTeam(options, {
        buildName: build.spec.name,
        kind: 'stock_solo',
        baseClass: build.spec.identity.baseClass,
        level: build.spec.identity.level,
        partyMembers: squadSnapshots,
        dprDivisor: SQUAD_SIZE,
      }),
    );
  }

  return jobs;
}

function loadBuildsFromBuildGroup(buildGroup: string, options: LoadBuildOptions): LoadedBuild[] {
  return readBuildGroup(buildGroup, { throwOnError: true }).map((entry) =>
    loadBuildSpec(entry.spec!, { ...options, initialDiagnostics: entry.diagnostics }),
  );
}

export function collectBenchmarkCellJobs(options: {
  levels?: readonly number[];
  buildGroups?: string[];
  componentSelections?: readonly ComponentCombinationEntry[];
  combatState?: BuildCombatState;
  encounter?: EncounterKind;
  monsterRoles?: readonly RiseMonsterRole[];
  passiveOnly?: boolean;
  iterations: number;
  seed: number;
  verbose: boolean;
  warnings: string[];
}): SnapshotCellJob[] {
  const stockMonsters = getSharedStockMonsters();
  const partyTeamName = 'Party';
  const enemyTeamName = 'Enemies';
  const combatState = options.combatState ?? 'in_combat';
  const passiveOnly = options.passiveOnly ?? false;
  const sharedOptions: SharedBenchmarkOptions = {
    stockMonsters,
    combatState,
    encounter: options.encounter,
    monsterRoles: options.monsterRoles,
    passiveOnly,
    partyTeamName,
    enemyTeamName,
    iterations: options.iterations,
    seed: options.seed,
    warnings: options.warnings,
    verbose: options.verbose,
    averageStockCache: new Map(),
  };

  let jobs: SnapshotCellJob[] = [];
  if (options.componentSelections && options.componentSelections.length > 0) {
    for (const entry of options.componentSelections) {
      const buildName = entry.selection.name ?? formatBuildName(entry.selection);
      try {
        const loaded = loadRawBuild(entry.draft, {
          teamName: partyTeamName,
          throwOnError: true,
          combatState,
          passiveOnly,
        });
        const squadSnapshots = withUniqueMemberIds(
          Array.from({ length: SQUAD_SIZE }, () => loaded.snapshot),
          '_',
          partyTeamName,
        );
        jobs = jobs.concat(
          collectEncounterCellJobsForTeam(sharedOptions, {
            buildName,
            kind: 'component_solo',
            baseClass: entry.selection.baseClass,
            level: entry.selection.level,
            partyMembers: squadSnapshots,
            dprDivisor: SQUAD_SIZE,
            components: entry.selection,
            warningCount: entry.warningCount,
          }),
        );
      } catch (err) {
        options.warnings.push(
          `Warning: Failed to load component build "${buildName}": ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
    return jobs;
  }
  if (options.levels) {
    jobs = jobs.concat(collectLevelBasedCellJobs({ levels: options.levels, ...sharedOptions }));
  }
  if (options.buildGroups) {
    for (const buildGroup of options.buildGroups) {
      jobs = jobs.concat(
        collectBuildGroupCellJobs({ buildGroup, levels: options.levels, ...sharedOptions }),
      );
    }
  }
  return jobs;
}
