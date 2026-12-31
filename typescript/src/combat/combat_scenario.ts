import { expandActionIrVariants } from '@src/combat/action_ir_translator';
import {
  bindWeaponIndicesOnSnapshot,
  rebindUnboundStrikeActions,
} from '@src/combat/weapon_selection';
import type { CompiledActionIR } from '@src/compiler/lower/ir';
import type { ActiveAbility } from '@src/abilities/active_abilities';
import { Creature } from '@src/character_sheet/creature';
import { createCharacterSheet } from '@src/character_sheet/current_character_sheet';
import { RiseBaseClass } from '@src/character_sheet/rise_data';
import { StockCharacters } from '@src/character_sheet/stock_characters';
import {
  adaptActiveAbilityToActionSpec,
  adaptDefaultAttackToActionSpec,
  buildWeaponSnapshots,
  enrichCompiledAttackFromAbility,
  snapshotCreature,
} from '@src/combat/ability_adapter';
import { initializePositioning } from '@src/combat/action_economy';
import {
  CombatStepStatus,
  executeTeamTurn,
  getDefaultAttack,
  getDefaultEliteAttack,
} from '@src/combat/combat_turn';
import type {
  CombatActionSpec,
  CombatantRuntimeState,
  CombatantSnapshot,
  CombatantTurnDamageStats,
  CombatSimulationResult,
  DprAttribution,
  FightState,
  SeededRng,
  SimHints,
  TeamFightStats,
  TurnsPercentiles,
} from '@src/combat/combat_types';
import { createSeededRng } from '@src/combat/dice';
import { Grimoire } from '@src/monsters/grimoire';

export type {
  CombatantTurnDamageStats,
  CombatSimulationResult,
  DprAttribution,
  FightState,
  TeamFightStats,
  TurnsPercentiles,
} from '@src/combat/combat_types';

export interface CombatTeam {
  name: string;
  members: Creature[];
}

export interface SnapshotCombatTeam {
  name: string;
  members: CombatantSnapshot[];
}

interface NormalizedCombatTeam {
  name: string;
  memberIds: string[];
}

function extractVariantParentName(name: string): string | null {
  const match = name.trim().match(/^(.+?)\s*\([^()]+\)$/);
  return match ? match[1].trim().toLowerCase() : null;
}

export function buildSnapshotForCreature(
  creature: Creature,
  teamName: string,
  simHints?: SimHints,
  compiledActions?: readonly CompiledActionIR[],
): CombatantSnapshot {
  const weapons = buildWeaponSnapshots(creature);
  const creatureAbilities = creature.getActiveAbilities();
  const abilityByName = new Map<string, ActiveAbility>();
  for (const ability of creatureAbilities) {
    abilityByName.set(ability.name.trim().toLowerCase(), ability);
  }

  const activeCompiled = compiledActions ?? creature.compiledArchetypeActions ?? [];
  const actionCtx = {
    magicalPower: creature.magical_power,
    mundanePower: creature.mundane_power,
    defaultRank: creature.calculateRank(),
  };
  const expandedCompiled = activeCompiled.flatMap((ir) => expandActionIrVariants(ir, actionCtx));

  const compiledOwnedNames = new Set<string>();
  const actions: CombatActionSpec[] = [];

  for (const compiledAction of expandedCompiled) {
    const isSyntheticNaturalWeapon = compiledAction.unitKey?.endsWith(':natural_weapon') ?? false;
    const lowerName = compiledAction.name.trim().toLowerCase();
    const parentName = extractVariantParentName(compiledAction.name);
    if (!isSyntheticNaturalWeapon) {
      compiledOwnedNames.add(lowerName);
      if (parentName) {
        compiledOwnedNames.add(parentName);
      }
    }

    if (compiledAction.kind === 'attack' && !isSyntheticNaturalWeapon) {
      const matchedAbility =
        abilityByName.get(lowerName) ?? (parentName ? abilityByName.get(parentName) : undefined);
      actions.push(
        matchedAbility
          ? enrichCompiledAttackFromAbility(compiledAction, matchedAbility, creature, weapons)
          : compiledAction,
      );
    } else {
      actions.push(compiledAction);
    }
  }

  for (const ability of creatureAbilities) {
    if (compiledOwnedNames.has(ability.name.trim().toLowerCase())) {
      continue;
    }
    const adapted = adaptActiveAbilityToActionSpec(ability, creature, weapons);
    if (adapted) {
      actions.push(adapted);
    }
  }

  if (creature.is_monster) {
    actions.push(adaptDefaultAttackToActionSpec(getDefaultAttack(creature), creature));
    actions.push(adaptDefaultAttackToActionSpec(getDefaultEliteAttack(creature), creature));
  }

  const snapshot = snapshotCreature(creature, teamName, actions, simHints);
  return rebindUnboundStrikeActions(bindWeaponIndicesOnSnapshot(snapshot));
}

export interface Debuff {
  /** The property name on the character sheet (e.g., 'grappled') that this debuff represents. */
  type: string;
  /** The ID of the creature that applied this debuff. Used for expiration of brief debuffs. */
  sourceId?: string;
  /** If present, the debuff expires at the end of the source's turn when this reaches 0. */
  durationRemaining?: number;
  duration?: DebuffDuration;
}

/** The category of debuff, determining how it is removed. */
export type DebuffDuration = 'fixed' | 'condition' | 'poison' | 'circumstance';

export interface CombatSimulationOptions {
  seed: number;
  verbose?: boolean;
  /**
   * When provided, each iteration independently picks a random team size in [min, max]
   * (clamped to each team's roster length) and samples that many members without replacement.
   */
  randomizeTeamSizes?: { min: number; max: number };
}

let nextGeneratedCreatureCounter = 1;

function nextUniqueSuffix(): string {
  return `${nextGeneratedCreatureCounter++}`;
}

export function emptyDprAttribution(): DprAttribution {
  return {
    baseDamage: 0,
    power: 0,
    extraDice: 0,
    extraFlat: 0,
    damagePenalties: 0,
    critBonus: 0,
    explosionBonus: 0,
    featBonus: 0,
    archetypeBonus: 0,
    materialBonus: 0,
    augmentBonus: 0,
    buffDebuffDelta: 0,
    halfOnMiss: 0,
    dotDamage: 0,
    zoneDamage: 0,
    delayedDamage: 0,
    totalDamage: 0,
  };
}

function addDprAttribution(target: DprAttribution, source: DprAttribution): void {
  target.baseDamage += source.baseDamage;
  target.power += source.power;
  target.extraDice += source.extraDice;
  target.extraFlat += source.extraFlat;
  target.damagePenalties += source.damagePenalties;
  target.critBonus += source.critBonus;
  target.explosionBonus += source.explosionBonus;
  target.featBonus += source.featBonus;
  target.archetypeBonus += source.archetypeBonus;
  target.materialBonus += source.materialBonus;
  target.augmentBonus += source.augmentBonus;
  target.buffDebuffDelta += source.buffDebuffDelta;
  target.halfOnMiss += source.halfOnMiss;
  target.dotDamage += source.dotDamage;
  target.zoneDamage += source.zoneDamage;
  target.delayedDamage += source.delayedDamage;
  target.totalDamage += source.totalDamage;
}

export function scaleDprAttribution(source: DprAttribution, divisor: number): DprAttribution {
  return {
    baseDamage: source.baseDamage / divisor,
    power: source.power / divisor,
    extraDice: source.extraDice / divisor,
    extraFlat: source.extraFlat / divisor,
    damagePenalties: source.damagePenalties / divisor,
    critBonus: source.critBonus / divisor,
    explosionBonus: source.explosionBonus / divisor,
    featBonus: source.featBonus / divisor,
    archetypeBonus: source.archetypeBonus / divisor,
    materialBonus: source.materialBonus / divisor,
    augmentBonus: source.augmentBonus / divisor,
    buffDebuffDelta: source.buffDebuffDelta / divisor,
    halfOnMiss: source.halfOnMiss / divisor,
    dotDamage: source.dotDamage / divisor,
    zoneDamage: source.zoneDamage / divisor,
    delayedDamage: source.delayedDamage / divisor,
    totalDamage: source.totalDamage / divisor,
  };
}

function computeTurnsPercentiles(turns: number[]): TurnsPercentiles {
  if (turns.length === 0) {
    return { min: 0, median: 0, p90: 0, max: 0 };
  }
  const sorted = [...turns].sort((a, b) => a - b);
  const n = sorted.length;
  const percentile = (p: number): number => {
    const idx = Math.max(0, Math.min(n - 1, Math.ceil((p / 100) * n) - 1));
    return sorted[idx];
  };
  return {
    min: sorted[0],
    median: percentile(50),
    p90: percentile(90),
    max: sorted[n - 1],
  };
}

/**
 * Manages a combat encounter between multiple creatures.
 */
export class CombatScenario {
  private readonly normalizedTeams?: NormalizedCombatTeam[];
  private readonly suppliedSnapshots?: Readonly<Record<string, CombatantSnapshot>>;

  constructor(
    public teams: CombatTeam[],
    normalizedTeams?: NormalizedCombatTeam[],
    suppliedSnapshots?: Readonly<Record<string, CombatantSnapshot>>,
  ) {
    const names = normalizedTeams ? normalizedTeams.map((t) => t.name) : teams.map((t) => t.name);
    const allNames = new Set(names);
    if (allNames.size !== names.length) {
      throw new Error('All teams must have unique names');
    }
    this.normalizedTeams = normalizedTeams;
    this.suppliedSnapshots = suppliedSnapshots;
  }

  public static fromSnapshots(teams: SnapshotCombatTeam[]): CombatScenario {
    const snapshots: Record<string, CombatantSnapshot> = {};
    const normalizedTeams: NormalizedCombatTeam[] = teams.map((team) => {
      const memberIds: string[] = [];
      for (const member of team.members) {
        snapshots[member.id] = member;
        memberIds.push(member.id);
      }
      return { name: team.name, memberIds };
    });
    return new CombatScenario([], normalizedTeams, snapshots);
  }

  private getNormalizedTeams(): NormalizedCombatTeam[] {
    if (this.normalizedTeams) {
      return this.normalizedTeams;
    }
    return this.teams.map((t) => ({
      name: t.name,
      memberIds: t.members.map((m) => m.id),
    }));
  }

  /**
   * Simulates the combat until a victor is determined.
   * Runs multiple iterations on isolated fight-local state using a seeded RNG.
   */
  public simulate(
    iterations: number = 200,
    options: CombatSimulationOptions,
  ): CombatSimulationResult {
    const teams = this.getNormalizedTeams();
    if (teams.length < 2) {
      throw new Error('Combat requires at least two teams.');
    }

    const stats = this.runSimulationIterations(iterations, options);

    if (options.verbose) {
      this.logSimulationResults(stats);
    }

    return stats;
  }

  private buildSnapshots(): Readonly<Record<string, CombatantSnapshot>> {
    if (this.suppliedSnapshots) {
      return this.suppliedSnapshots;
    }
    const snapshots: Record<string, CombatantSnapshot> = {};
    for (const team of this.teams) {
      for (const member of team.members) {
        snapshots[member.id] = buildSnapshotForCreature(member, team.name);
      }
    }
    return snapshots;
  }

  private runSimulationIterations(
    iterations: number,
    { seed, verbose, randomizeTeamSizes }: CombatSimulationOptions,
  ): CombatSimulationResult {
    if (randomizeTeamSizes) {
      if (
        !Number.isInteger(randomizeTeamSizes.min) ||
        !Number.isInteger(randomizeTeamSizes.max) ||
        randomizeTeamSizes.min < 1 ||
        randomizeTeamSizes.max < randomizeTeamSizes.min
      ) {
        throw new Error(
          `Invalid randomizeTeamSizes range: [${randomizeTeamSizes.min}, ${randomizeTeamSizes.max}]. Expected positive integers with min <= max.`,
        );
      }
    }
    const snapshots = this.buildSnapshots();
    const teams = this.getNormalizedTeams();
    const rng = createSeededRng(seed);

    let totalTurns = 0;
    const allTurns: number[] = [];
    let drawCount = 0;
    const wins: Record<string, number> = {};
    const totalHpPercents: Record<string, number> = {};
    const totalHits: Record<string, number> = {};
    const totalAttacks: Record<string, number> = {};
    const totalTargetAttempts: Record<string, number> = {};
    const totalActionHits: Record<string, number> = {};
    const totalStandardTargetAttempts: Record<string, number> = {};
    const totalStandardHits: Record<string, number> = {};
    const totalDprByTeam: Record<string, DprAttribution> = {};
    const totalDprByCombatant: Record<string, Record<string, DprAttribution>> = {};
    const totalDprByAbility: Record<string, Record<string, DprAttribution>> = {};
    const turnDamageWelfordByTeam: Record<string, { count: number; mean: number; m2: number }> = {};
    const totalStandardActionCountsByTeam: Record<string, Record<string, number>> = {};
    const totalVitalWoundsByTeam: Record<string, number> = {};

    for (const t of teams) {
      wins[t.name] = 0;
      totalHpPercents[t.name] = 0;
      totalHits[t.name] = 0;
      totalAttacks[t.name] = 0;
      totalTargetAttempts[t.name] = 0;
      totalActionHits[t.name] = 0;
      totalStandardTargetAttempts[t.name] = 0;
      totalStandardHits[t.name] = 0;
      totalDprByTeam[t.name] = emptyDprAttribution();
      totalDprByCombatant[t.name] = {};
      totalDprByAbility[t.name] = {};
      turnDamageWelfordByTeam[t.name] = { count: 0, mean: 0, m2: 0 };
      totalStandardActionCountsByTeam[t.name] = {};
      totalVitalWoundsByTeam[t.name] = 0;
    }

    for (let i = 0; i < iterations; i++) {
      const result = this.simulateSingleFight(
        Boolean(verbose) && i === 0,
        snapshots,
        rng,
        randomizeTeamSizes,
      );
      totalTurns += result.turns;
      allTurns.push(result.turns);
      if (result.winner) {
        wins[result.winner]++;
      } else {
        drawCount++;
      }
      for (const name in result.teamHpPercents) {
        const stats = result.teamStats[name];
        totalHpPercents[name] += result.teamHpPercents[name];
        totalHits[name] += stats.hits;
        totalAttacks[name] += stats.attacks;
        totalTargetAttempts[name] += stats.targetAttempts;
        totalActionHits[name] += stats.actionHits;
        totalStandardTargetAttempts[name] += stats.standardTargetAttempts ?? 0;
        totalStandardHits[name] += stats.standardHits ?? 0;
        addDprAttribution(totalDprByTeam[name], stats.dpr);
        for (const [combatantId, combatantDpr] of Object.entries(stats.dprByCombatant)) {
          if (!totalDprByCombatant[name][combatantId]) {
            totalDprByCombatant[name][combatantId] = emptyDprAttribution();
          }
          addDprAttribution(totalDprByCombatant[name][combatantId], combatantDpr);
        }
        for (const [abilityName, abilityDpr] of Object.entries(stats.dprByAbility)) {
          if (!totalDprByAbility[name][abilityName]) {
            totalDprByAbility[name][abilityName] = emptyDprAttribution();
          }
          addDprAttribution(totalDprByAbility[name][abilityName], abilityDpr);
        }
        const welford = turnDamageWelfordByTeam[name];
        for (const byRound of Object.values(stats.roundDamageByCombatant ?? {})) {
          for (const dmg of Object.values(byRound)) {
            welford.count += 1;
            const delta = dmg - welford.mean;
            welford.mean += delta / welford.count;
            welford.m2 += delta * (dmg - welford.mean);
          }
        }
        for (const [actionName, count] of Object.entries(stats.standardActionCounts ?? {})) {
          totalStandardActionCountsByTeam[name][actionName] =
            (totalStandardActionCountsByTeam[name][actionName] ?? 0) + count;
        }
        totalVitalWoundsByTeam[name] += stats.vitalWoundsTaken;
      }
    }

    const winRates: Record<string, number> = {};
    const averageHpPercentRemaining: Record<string, number> = {};
    const averageHitRates: Record<string, number> = {};
    const actionHitRates: Record<string, number> = {};
    const targetHitRates: Record<string, number> = {};
    const standardActionHitRates: Record<string, number> = {};
    const averageDprByTeam: Record<string, DprAttribution> = {};
    const averageDprByCombatant: Record<string, Record<string, DprAttribution>> = {};
    const averageDprByAbility: Record<string, Record<string, DprAttribution>> = {};
    const damageVarianceByTeam: Record<string, CombatantTurnDamageStats> = {};
    const averageVitalWoundsByTeam: Record<string, number> = {};
    const turnDivisor = Math.max(1, totalTurns);

    for (const name in wins) {
      winRates[name] = (wins[name] / iterations) * 100;
      averageHpPercentRemaining[name] = totalHpPercents[name] / iterations;
      actionHitRates[name] =
        totalAttacks[name] > 0 ? (totalActionHits[name] / totalAttacks[name]) * 100 : 0;
      targetHitRates[name] =
        totalTargetAttempts[name] > 0 ? (totalHits[name] / totalTargetAttempts[name]) * 100 : 0;
      averageHitRates[name] = targetHitRates[name];
      if (totalStandardTargetAttempts[name] > 0) {
        standardActionHitRates[name] =
          (totalStandardHits[name] / totalStandardTargetAttempts[name]) * 100;
      }
      averageDprByTeam[name] = scaleDprAttribution(totalDprByTeam[name], turnDivisor);
      averageDprByCombatant[name] = {};
      for (const [combatantId, dpr] of Object.entries(totalDprByCombatant[name])) {
        averageDprByCombatant[name][combatantId] = scaleDprAttribution(dpr, turnDivisor);
      }
      averageDprByAbility[name] = {};
      for (const [abilityName, dpr] of Object.entries(totalDprByAbility[name])) {
        averageDprByAbility[name][abilityName] = scaleDprAttribution(dpr, turnDivisor);
      }
      const welford = turnDamageWelfordByTeam[name];
      const variance = welford.count > 1 ? welford.m2 / (welford.count - 1) : 0;
      const stdDev = Math.sqrt(Math.max(0, variance));
      damageVarianceByTeam[name] = {
        turns: welford.count,
        mean: welford.mean,
        stdDev,
        cvPct: welford.mean > 0 ? (stdDev / welford.mean) * 100 : 0,
      };
      averageVitalWoundsByTeam[name] = totalVitalWoundsByTeam[name] / iterations;
    }

    return {
      averageTurns: totalTurns / iterations,
      turnsPercentiles: computeTurnsPercentiles(allTurns),
      drawRate: (drawCount / Math.max(1, iterations)) * 100,
      winRates,
      averageHpPercentRemaining,
      averageHitRates,
      actionHitRates,
      targetHitRates,
      standardActionHitRates,
      averageDprByTeam,
      averageDprByCombatant,
      averageDprByAbility,
      damageVarianceByTeam,
      standardActionCountsByTeam: totalStandardActionCountsByTeam,
      averageVitalWoundsByTeam,
      seed,
    };
  }

  private logSimulationResults(stats: CombatSimulationResult): void {
    const teams = this.getNormalizedTeams();
    console.log('--- Combat Simulation Results ---');
    console.log(`Teams: ${teams.map((t) => `${t.memberIds.length} ${t.name}`).join(' vs ')}`);
    console.log(`Average Turns: ${stats.averageTurns.toFixed(2)}`);
    for (const name in stats.winRates) {
      console.log(
        `${name} Win Rate: ${stats.winRates[name].toFixed(2)}% | Avg HP Remaining: ${stats.averageHpPercentRemaining[name].toFixed(2)}% | Hit Rate: ${stats.averageHitRates[name].toFixed(2)}%`,
      );
    }
    console.log('---------------------------------');
  }

  private simulateSingleFight(
    verbose: boolean,
    snapshots: Readonly<Record<string, CombatantSnapshot>>,
    rng: SeededRng,
    randomizeTeamSizes?: { min: number; max: number },
  ): {
    winner: string | null;
    turns: number;
    teamHpPercents: Record<string, number>;
    teamStats: Record<string, TeamFightStats>;
  } {
    const state = this.initializeFightStateWithSnapshots(
      verbose,
      snapshots,
      rng,
      randomizeTeamSizes,
    );
    state.teamOrder = this.determineTeamInitiative(rng);

    let turns = 0;
    while (turns < 100) {
      turns++;
      state.round = turns;
      for (const teamName of state.teamOrder) {
        if (state.aliveIdsByTeam[teamName].length === 0) {
          continue;
        }

        const result = executeTeamTurn(teamName, state);
        if (result.status !== CombatStepStatus.Ongoing) {
          return {
            winner: result.winner,
            turns,
            teamHpPercents: this.getTeamHpPercents(state),
            teamStats: state.teamStats,
          };
        }
      }
    }

    return {
      winner: null,
      turns,
      teamHpPercents: this.getTeamHpPercents(state),
      teamStats: state.teamStats,
    };
  }

  public initializeFightState(verbose: boolean = false, seed: number): FightState {
    const snapshots = this.buildSnapshots();
    const rng = createSeededRng(seed);
    return this.initializeFightStateWithSnapshots(verbose, snapshots, rng);
  }

  private initializeFightStateWithSnapshots(
    verbose: boolean,
    snapshots: Readonly<Record<string, CombatantSnapshot>>,
    rng: SeededRng,
    randomizeTeamSizes?: { min: number; max: number },
  ): FightState {
    const combatants: Record<string, CombatantRuntimeState> = {};
    const aliveIdsByTeam: Record<string, string[]> = {};
    const teamStats: Record<string, TeamFightStats> = {};
    const teamOrder: string[] = [];

    for (const team of this.getNormalizedTeams()) {
      teamOrder.push(team.name);
      const aliveIds: string[] = [];
      let teamInitialHp = 0;

      let selectedMemberIds = team.memberIds;
      if (randomizeTeamSizes && team.memberIds.length > 0) {
        const maxCount = Math.min(randomizeTeamSizes.max, team.memberIds.length);
        const minCount = Math.min(randomizeTeamSizes.min, maxCount);
        const count = minCount + Math.floor(rng.next() * (maxCount - minCount + 1));
        if (count < team.memberIds.length) {
          const pool = [...team.memberIds];
          for (let i = pool.length - 1; i > 0; i--) {
            const j = Math.floor(rng.next() * (i + 1));
            [pool[i], pool[j]] = [pool[j], pool[i]];
          }
          selectedMemberIds = pool.slice(0, count);
        }
      }

      for (const memberId of selectedMemberIds) {
        const snapshot = snapshots[memberId];
        combatants[memberId] = {
          hp: snapshot.maxHp,
          vitalWounds: {
            wounds: [],
            priorNegativeThresholdCount: 0,
            isDying: false,
            isDead: false,
          },
          stamina: {
            current: snapshot.maxStamina,
            effectiveMax: snapshot.maxStamina,
            penalty: 0,
          },
          attunements: [],
          sustainedAbilityNames: [],
          sustainedMagicalAbilityNames: [],
          usedMagicalActionLastTurn: false,
          frenzyPoints: 0,
          investedStaminaLock: 0,
          investedTargetIds: [],
          cooldowns: {},
          effects: [],
          rangeBand: 'short',
          engagedWithIds: [],
          turnActions: { standard: true, move: true, minor: true, elite: snapshot.elite },
          bonusAttacksRemaining: 0,
          speedDelta: 0,
          defeated: false,
          lastDamagedByIds: [],
          lastTurnHitTargetIds: [],
          lastTurnAttacked: false,
          lastTurnHealed: false,
          gainedVitalWoundSinceLastTurn: false,
        };
        aliveIds.push(memberId);
        teamInitialHp += snapshot.maxHp;
      }

      aliveIdsByTeam[team.name] = aliveIds;
      teamStats[team.name] = {
        initialTotalHp: teamInitialHp,
        attacks: 0,
        hits: 0,
        targetAttempts: 0,
        actionHits: 0,
        standardTargetAttempts: 0,
        standardHits: 0,
        dpr: emptyDprAttribution(),
        dprByCombatant: {},
        dprByAbility: {},
        roundDamageByCombatant: {},
        standardActionCounts: {},
        vitalWoundsTaken: 0,
      };
    }

    const state: FightState = {
      snapshots,
      combatants,
      teamOrder,
      aliveIdsByTeam,
      teamStats,
      zones: [],
      delayedEffects: [],
      nextZoneId: 1,
      nextEffectOrder: 1,
      round: 1,
      verbose,
      rng,
    };
    initializePositioning(state);
    return state;
  }

  private getTeamHpPercents(state: FightState): Record<string, number> {
    const percents: Record<string, number> = {};
    for (const team of this.getNormalizedTeams()) {
      let currentTeamHp = 0;
      for (const memberId of team.memberIds) {
        const combatant = state.combatants[memberId];
        if (combatant) {
          currentTeamHp += Math.max(0, combatant.hp);
        }
      }
      const initialHp = state.teamStats[team.name].initialTotalHp;
      percents[team.name] = initialHp > 0 ? (currentTeamHp / initialHp) * 100 : 0;
    }
    return percents;
  }

  private determineTeamInitiative(rng: SeededRng): string[] {
    const teamInitiatives = this.getNormalizedTeams().map((team) => ({
      teamName: team.name,
      initiative: rng.rollDie(10),
    }));

    // Seeded Fisher-Yates shuffle for deterministic tie resolution.
    for (let i = teamInitiatives.length - 1; i > 0; i--) {
      const j = Math.floor(rng.next() * (i + 1));
      const temp = teamInitiatives[i];
      teamInitiatives[i] = teamInitiatives[j];
      teamInitiatives[j] = temp;
    }

    teamInitiatives.sort((a, b) => b.initiative - a.initiative);
    return teamInitiatives.map((t) => t.teamName);
  }
}

export const sharedGrimoire = new Grimoire();

/**
 * Loads all monsters from all groups. This may be slow.
 */
export function loadAllMonsters(): void {
  if (sharedGrimoire.getMonsterNames().length === 0) {
    sharedGrimoire.addAllMonsters();
  }
}

/**
 * Retrieves a monster from the grimoire by its name.
 */
export function getMonster(name: string): Creature {
  const monster = sharedGrimoire.getMonster(name);
  if (!monster) {
    throw new Error(`Monster with name "${name}" not found in the grimoire.`);
  }
  return monster;
}

/**
 * Spawns a new instance of a monster from the grimoire.
 * This ensures the creature has its own character sheet and state.
 */
export function cloneMonster(name: string): Creature {
  const baseMonster = getMonster(name);
  const uniqueName = `${name}_${nextUniqueSuffix()}`;
  return baseMonster.clone(uniqueName);
}

/**
 * Creates a new creature with the specified name and optional properties.
 * Ensures the creature has its own character sheet in the global state.
 */
export function createCreature(name: string, initializer?: (creature: Creature) => void): Creature {
  const uniqueSheetName = `${name}_${nextUniqueSuffix()}`;

  const sheet = createCharacterSheet(uniqueSheetName);
  sheet.setProperties({ name });

  const creature = new Creature(sheet);

  if (initializer) {
    initializer(creature);
  }

  return creature;
}

/**
 * Convenience method to create a character with common properties.
 */
export function createCharacter(name: string, level: number, baseClass: RiseBaseClass): Creature {
  return createCreature(name, (c) => {
    c.setProperties({ level, base_class: baseClass });
  });
}

/**
 * Creates a combat team with the provided name and members.
 */
export function createTeam(name: string, members: Creature[]): CombatTeam {
  return { name, members };
}

export function createStandardAdventuringParty(level: number): CombatTeam {
  const stock = new StockCharacters();
  stock.addAllCharacters();
  return {
    name: 'Standard Adventuring Party',
    members: [
      stock.getCharacter(`Cleric ${level}`)!,
      stock.getCharacter(`Fighter ${level}`)!,
      stock.getCharacter(`Rogue ${level}`)!,
      stock.getCharacter(`Wizard ${level}`)!,
    ],
  };
}

/**
 * Creates a combat scenario with the provided teams.
 */
export function createScenario(teams: CombatTeam[]): CombatScenario {
  return new CombatScenario(teams);
}
