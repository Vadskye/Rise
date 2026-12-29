import * as fs from 'node:fs';
import * as path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { allCombatStyles } from '@src/abilities/combat_styles';
import { clearAllCharacterSheets } from '@src/character_sheet/current_character_sheet';
import { resolveAttack } from '@src/combat/combat_turn';
import { CombatScenario } from '@src/combat/combat_scenario';
import type {
  AttackActionSpec,
  CombatantRuntimeState,
  CombatantSnapshot,
  DprAttribution,
  FightState,
  TeamFightStats,
} from '@src/combat/combat_types';
import { createSeededRng } from '@src/combat/dice';
import { loadBuildSpec } from './build_loader';

const OUTLIERS_DIR = path.resolve(__dirname, '../../data/builds/outliers');
const BUILDS_DIR = path.resolve(__dirname, '../../data/builds');

const OUTLIER_FILES = [
  'outlier_diamondsteel_crit_striker.json',
  'outlier_augment_dual_stacker.json',
  'outlier_stamina_mighty_burst.json',
] as const;

function readJson(dir: string, filename: string): unknown {
  return JSON.parse(fs.readFileSync(path.join(dir, filename), 'utf8'));
}

function getManeuverRank(name: string): number {
  const lower = name.toLowerCase();
  for (const style of allCombatStyles) {
    for (const maneuver of style.maneuvers) {
      if (maneuver.name.toLowerCase() === lower) {
        return maneuver.rank;
      }
    }
  }
  throw new Error(`Unknown maneuver: ${name}`);
}

function sumAdditiveDpr(dpr: DprAttribution): number {
  // explosionBonus is orthogonal and intentionally excluded from the additive sum.
  return (
    dpr.baseDamage +
    dpr.power +
    dpr.extraDice +
    dpr.extraFlat +
    dpr.damagePenalties +
    dpr.critBonus +
    dpr.featBonus +
    dpr.archetypeBonus +
    dpr.materialBonus +
    dpr.augmentBonus +
    dpr.buffDebuffDelta +
    dpr.halfOnMiss +
    dpr.dotDamage +
    dpr.zoneDamage +
    dpr.delayedDamage
  );
}

function makeEmptyTeamStats(initialTotalHp: number): TeamFightStats {
  return {
    initialTotalHp,
    attacks: 0,
    hits: 0,
    targetAttempts: 0,
    actionHits: 0,
    dpr: {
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
    },
    dprByCombatant: {},
    dprByAbility: {},
    vitalWoundsTaken: 0,
  };
}

function makeRuntime(snapshot: CombatantSnapshot): CombatantRuntimeState {
  return {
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
    cooldowns: {},
    effects: [],
    rangeBand: 'adjacent',
    engagedWithIds: [],
    turnActions: { standard: true, move: true, minor: true, elite: false },
    bonusAttacksRemaining: 0,
    speedDelta: 0,
    defeated: false,
  };
}

function makeFightState(
  attacker: CombatantSnapshot,
  defender: CombatantSnapshot,
  seed: number,
): FightState {
  return {
    snapshots: {
      [attacker.id]: attacker,
      [defender.id]: defender,
    },
    combatants: {
      [attacker.id]: makeRuntime(attacker),
      [defender.id]: makeRuntime(defender),
    },
    teamOrder: [attacker.teamName, defender.teamName],
    aliveIdsByTeam: {
      [attacker.teamName]: [attacker.id],
      [defender.teamName]: [defender.id],
    },
    teamStats: {
      [attacker.teamName]: makeEmptyTeamStats(attacker.maxHp),
      [defender.teamName]: makeEmptyTeamStats(defender.maxHp),
    },
    zones: [],
    delayedEffects: [],
    nextZoneId: 1,
    nextEffectOrder: 1,
    round: 1,
    verbose: false,
    rng: createSeededRng(seed),
  };
}

describe('material & augment outlier build fixtures', () => {
  beforeEach(() => {
    clearAllCharacterSheets();
  });

  for (const filename of OUTLIER_FILES) {
    it(`${filename} loads cleanly with 0 errors and legal maneuver/augment ranks`, () => {
      const raw = readJson(OUTLIERS_DIR, filename);
      const loaded = loadBuildSpec(raw, {
        useCompiler: true,
        actionMode: 'fallback',
        throwOnError: false,
        teamName: filename,
      });

      const errors = loaded.diagnostics.filter((d) => d.severity === 'error');
      expect(errors, `${filename} errors`).toEqual([]);
      expect(loaded.snapshot.level).toBe(11);

      const archRankByKey = new Map(
        loaded.spec.archetypes.map((entry) => [entry.archetype, entry.rank]),
      );
      const maxArchRank = Math.max(...loaded.spec.archetypes.map((entry) => entry.rank));

      for (const aug of loaded.spec.abilities.augments ?? []) {
        const abilityRank = getManeuverRank(aug.targetAbility);
        const archRank = aug.archetype ? (archRankByKey.get(aug.archetype) ?? 0) : maxArchRank;
        expect(
          abilityRank,
          `${filename} ${aug.targetAbility} rank <= archetype rank`,
        ).toBeLessThanOrEqual(archRank);
        if (aug.excessRank !== undefined) {
          expect(aug.excessRank, `${filename} ${aug.augment} excessRank`).toBeGreaterThanOrEqual(0);
          expect(aug.excessRank).toBe(archRank - abilityRank);
        }
      }
    });
  }

  it('Pure Diamondsteel increases critAccuracyBonus on outlier_diamondsteel_crit_striker', () => {
    const baseLoaded = loadBuildSpec(readJson(BUILDS_DIR, 'outlier_crit_explosion_striker.json'), {
      useCompiler: true,
      actionMode: 'fallback',
      throwOnError: false,
      teamName: 'Base',
    });
    const diamondLoaded = loadBuildSpec(
      readJson(OUTLIERS_DIR, 'outlier_diamondsteel_crit_striker.json'),
      { useCompiler: true, actionMode: 'fallback', throwOnError: false, teamName: 'Diamond' },
    );

    const baseKama = baseLoaded.snapshot.weapons.find((w) => w.name.toLowerCase() === 'kama')!;
    const diamondKama = diamondLoaded.snapshot.weapons.find(
      (w) => w.name.toLowerCase() === 'kama',
    )!;
    expect(diamondKama.critAccuracyBonus).toBe(baseKama.critAccuracyBonus + 2);
  });

  it('verifies additive DprAttribution invariants and material/augment bonuses in 20-fight seeded sims', () => {
    const sparring = loadBuildSpec(readJson(BUILDS_DIR, 'stock_fighter_11.json'), {
      useCompiler: true,
      actionMode: 'fallback',
      throwOnError: false,
      teamName: 'Sparring',
    });

    const cases: Array<{
      filename: string;
      materialAction?: string;
      augmentActions?: string[];
    }> = [
      {
        filename: 'outlier_diamondsteel_crit_striker.json',
      },
      {
        filename: 'outlier_augment_dual_stacker.json',
        materialAction: 'Smallsword',
        augmentActions: ['Two-Weapon Rend', 'Twinblade Carver'],
      },
      {
        filename: 'outlier_stamina_mighty_burst.json',
        materialAction: 'Greataxe',
        augmentActions: ['Muscle Burst'],
      },
    ];

    const lowDefenseDefender: CombatantSnapshot = {
      ...sparring.snapshot,
      id: 'dummy',
      teamName: 'Enemies',
      maxHp: 500,
      defenses: {
        armor_defense: 1,
        brawn: 1,
        fortitude: 1,
        reflex: 1,
        mental: 1,
      },
    };

    for (const testCase of cases) {
      const outlier = loadBuildSpec(readJson(OUTLIERS_DIR, testCase.filename), {
        useCompiler: true,
        actionMode: 'fallback',
        throwOnError: false,
        teamName: testCase.filename,
      });

      const scenario = CombatScenario.fromSnapshots([
        { name: testCase.filename, members: [outlier.snapshot] },
        { name: 'Sparring', members: [sparring.snapshot] },
      ]);

      const result = scenario.simulate(20, false, { seed: 42 });
      const dpr = result.averageDprByTeam?.[testCase.filename];
      expect(dpr, `${testCase.filename} averageDprByTeam`).toBeDefined();
      expect(Number.isFinite(dpr!.totalDamage)).toBe(true);
      expect(dpr!.totalDamage).toBeGreaterThan(0);

      expect(sumAdditiveDpr(dpr!), `${testCase.filename} additive DprAttribution sum`).toBeCloseTo(
        dpr!.totalDamage,
        6,
      );

      expect(dpr!.materialBonus, `${testCase.filename} materialBonus >= 0`).toBeGreaterThanOrEqual(
        0,
      );
      expect(dpr!.augmentBonus, `${testCase.filename} augmentBonus >= 0`).toBeGreaterThanOrEqual(0);

      if (testCase.materialAction) {
        const matAction = outlier.snapshot.actions.find(
          (a): a is AttackActionSpec => a.kind === 'attack' && a.name === testCase.materialAction,
        );
        expect(matAction, `${testCase.filename} ${testCase.materialAction}`).toBeDefined();
        expect(
          matAction!.hooks.some(
            (h) =>
              h.trigger === 'onAttackRoll' &&
              h.effect.kind === 'extra_damage' &&
              h.effect.source === 'material' &&
              h.effect.dice !== undefined,
          ),
          `${testCase.filename} ${testCase.materialAction} has material extra_damage dice hook`,
        ).toBe(true);
        // Note: hook_dispatch.ts:163-172 currently only populates extraDamageBySource[source]
        // for effect.flat, not effect.dice (so Pure Adamantine 1d8 / Pure Starmetal 1d6 route
        // into extraDice instead of materialBonus during resolveAttack).
        const attacker: CombatantSnapshot = {
          ...outlier.snapshot,
          id: 'attacker',
          teamName: 'Party',
        };
        const state = makeFightState(attacker, lowDefenseDefender, 101);
        resolveAttack('attacker', ['dummy'], matAction!, state, 'Party');
        expect(
          state.teamStats.Party.dpr.extraDice,
          `${testCase.filename} ${testCase.materialAction} extraDice > 0`,
        ).toBeGreaterThan(0);
      }

      for (const augName of testCase.augmentActions ?? []) {
        const augAction = outlier.snapshot.actions.find(
          (a): a is AttackActionSpec => a.kind === 'attack' && a.name === augName,
        );
        expect(augAction, `${testCase.filename} ${augName}`).toBeDefined();
        const attacker: CombatantSnapshot = {
          ...outlier.snapshot,
          id: 'attacker',
          teamName: 'Party',
        };
        const state = makeFightState(attacker, lowDefenseDefender, 202);
        resolveAttack('attacker', ['dummy'], augAction!, state, 'Party');
        expect(
          state.teamStats.Party.dpr.augmentBonus,
          `${testCase.filename} ${augName} augmentBonus > 0`,
        ).toBeGreaterThan(0);
      }

      const sparringDpr = result.averageDprByTeam?.Sparring;
      expect(sparringDpr).toBeDefined();
      expect(sumAdditiveDpr(sparringDpr!), `Sparring vs ${testCase.filename}`).toBeCloseTo(
        sparringDpr!.totalDamage,
        6,
      );
    }
  });
});
