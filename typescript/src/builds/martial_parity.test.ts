import { beforeEach, describe, expect, it } from 'vitest';
import { clearAllCharacterSheets } from '@src/character_sheet/current_character_sheet';
import type { ClassArchetype } from '@src/classes/types';
import { STAGE_5G1_ARCHETYPES } from '@src/compiler/lower/archetype_passive_lower';
import type { BodyArmor, Shield } from '@src/monsters/equipment';
import { withBuiltCreature } from './build_loader';
import { diffCreatures, type CreatureStatKey } from './build_parity';
import type { BuildAttributes, CharacterBuildSpec } from './build_spec_types';
import { MARTIAL_PARITY_DRIFT_ALLOWLIST, type ExpectedParityDrift } from './martial_parity_drift';

type MartialArchetype = Exclude<ClassArchetype, 'Blank'>;
type ParityStatKey = CreatureStatKey | 'initiative';

type MartialBaseClass = 'barbarian' | 'fighter' | 'monk' | 'ranger' | 'rogue';

interface ClassBaseline {
  readonly baseClass: MartialBaseClass;
  readonly baseAttributes: BuildAttributes;
  readonly bodyArmor?: BodyArmor;
  readonly shield?: Shield;
  readonly weapons: readonly string[];
}

const CLASS_BASELINES: Record<MartialBaseClass, ClassBaseline> = {
  barbarian: {
    baseClass: 'barbarian',
    baseAttributes: {
      strength: 4,
      dexterity: 2,
      constitution: 4,
      intelligence: 0,
      perception: 2,
      willpower: 1,
    },
    bodyArmor: 'rawhide',
    weapons: ['greataxe'],
  },
  fighter: {
    baseClass: 'fighter',
    baseAttributes: {
      strength: 4,
      dexterity: 2,
      constitution: 3,
      intelligence: 0,
      perception: 2,
      willpower: 1,
    },
    bodyArmor: 'mail shirt',
    weapons: ['greatsword'],
  },
  monk: {
    baseClass: 'monk',
    baseAttributes: {
      strength: 2,
      dexterity: 4,
      constitution: 2,
      intelligence: 1,
      perception: 3,
      willpower: 2,
    },
    weapons: ['fists'],
  },
  ranger: {
    baseClass: 'ranger',
    baseAttributes: {
      strength: 2,
      dexterity: 4,
      constitution: 2,
      intelligence: 1,
      perception: 3,
      willpower: 1,
    },
    bodyArmor: 'buff leather',
    weapons: ['longbow'],
  },
  rogue: {
    baseClass: 'rogue',
    baseAttributes: {
      strength: 1,
      dexterity: 4,
      constitution: 2,
      intelligence: 2,
      perception: 3,
      willpower: 1,
    },
    bodyArmor: 'buff leather',
    weapons: ['smallsword'],
  },
};

const ARCHETYPE_TO_CLASS: Record<string, MartialBaseClass> = {
  // Barbarian
  BattleforgedResilience: 'barbarian',
  Battlerager: 'barbarian',
  OutlandSavage: 'barbarian',
  PrimalWarrior: 'barbarian',
  Totemist: 'barbarian',
  // Fighter
  CombatDiscipline: 'fighter',
  EquipmentTraining: 'fighter',
  MartialMastery: 'fighter',
  Sentinel: 'fighter',
  Tactician: 'fighter',
  // Monk
  Airdancer: 'monk',
  EsotericWarrior: 'monk',
  Ki: 'monk',
  PerfectedForm: 'monk',
  TranscendentSage: 'monk',
  // Ranger
  Beastmaster: 'ranger',
  BoundaryWarden: 'ranger',
  Huntmaster: 'ranger',
  Scout: 'ranger',
  WildernessWarrior: 'ranger',
  // Rogue
  Assassin: 'rogue',
  Bard: 'rogue',
  CombatTrickster: 'rogue',
  JackOfAllTrades: 'rogue',
  SuaveScoundrel: 'rogue',
};

const RANKS = [1, 2, 3, 4, 5, 6, 7] as const;

function makeSpec(archetype: MartialArchetype, rank: number): CharacterBuildSpec {
  const baseClass = ARCHETYPE_TO_CLASS[archetype];
  if (!baseClass) {
    throw new Error(`No canonical martial class mapped for archetype '${archetype}'.`);
  }
  const baseline = CLASS_BASELINES[baseClass];
  return {
    schemaVersion: 1,
    name: `Parity ${archetype} R${rank}`,
    source: 'authored',
    identity: {
      baseClass: baseline.baseClass,
      level: rank * 3,
      size: 'medium',
      alignment: 'neutral',
      origin: 'natural',
      creatureTypes: ['humanoid'],
      elite: false,
    },
    baseAttributes: { ...baseline.baseAttributes },
    attributeScaling: {},
    archetypes: [{ archetype, rank }],
    feats: [],
    equipment: {
      ...(baseline.bodyArmor ? { bodyArmor: baseline.bodyArmor } : {}),
      ...(baseline.shield ? { shield: baseline.shield } : {}),
      weapons: [...baseline.weapons],
      weaponMults: [],
    },
    abilities: {
      maneuvers: [],
      spells: [],
    },
  };
}

interface ObservedDiff {
  readonly archetype: MartialArchetype;
  readonly rank: number;
  readonly stat: ParityStatKey;
  readonly legacy: number;
  readonly compiled: number;
}

function driftKey(archetype: string, rank: number, stat: string): string {
  return `${archetype}|${rank}|${stat}`;
}

describe('martial_parity (Stage 5g-1: 25 archetypes x ranks 1-7)', () => {
  beforeEach(() => {
    clearAllCharacterSheets();
  });

  // Note: `withBuiltCreature` calls `resetActiveAbilities()`, isolating static stat parity;
  // `stock_characters` active-ability grant parity remains deferred to Stage 5h.
  it('matches legacy *Modifiers() across all 175 archetype/rank pairs modulo explicit .tex-wins allowlist', () => {
    expect(STAGE_5G1_ARCHETYPES).toHaveLength(25);

    const allowlistByKey = new Map<string, ExpectedParityDrift>();
    for (const entry of MARTIAL_PARITY_DRIFT_ALLOWLIST) {
      const key = driftKey(entry.archetype, entry.rank, entry.stat);
      expect(allowlistByKey.has(key), `Duplicate allowlist entry for ${key}`).toBe(false);
      allowlistByKey.set(key, entry);
    }

    const matchedKeys = new Set<string>();
    const unlistedDiffs: ObservedDiff[] = [];
    const mismatchedAllowlist: string[] = [];
    let comparisons = 0;

    for (const rawArchetype of STAGE_5G1_ARCHETYPES) {
      const archetype = rawArchetype as MartialArchetype;
      for (const rank of RANKS) {
        comparisons += 1;
        const spec = makeSpec(archetype, rank);
        const diffs = withBuiltCreature(
          spec,
          { useCompiler: false, throwOnError: true },
          (legacyCtx) =>
            withBuiltCreature(spec, { useCompiler: true, throwOnError: true }, (compiledCtx) => {
              const observed: ObservedDiff[] = diffCreatures(
                legacyCtx.creature,
                compiledCtx.creature,
              ).map((entry) => ({
                archetype,
                rank,
                stat: entry.stat,
                legacy: entry.legacy,
                compiled: entry.compiled,
              }));

              // `initiative` is intentionally absent from `DERIVED_STAT_READERS` in `build_parity.ts`.
              const legacyInit = legacyCtx.creature.initiative;
              const compiledInit = compiledCtx.creature.initiative;
              if (compiledInit !== legacyInit) {
                observed.push({
                  archetype,
                  rank,
                  stat: 'initiative',
                  legacy: legacyInit,
                  compiled: compiledInit,
                });
              }

              return observed;
            }),
        );

        for (const diff of diffs) {
          const key = driftKey(diff.archetype, diff.rank, diff.stat);
          const expected = allowlistByKey.get(key);
          if (!expected) {
            unlistedDiffs.push(diff);
            continue;
          }
          matchedKeys.add(key);
          if (
            diff.legacy !== expected.expectedLegacy ||
            diff.compiled !== expected.expectedCompiled
          ) {
            mismatchedAllowlist.push(
              `${key}: expected (${expected.expectedLegacy} -> ${expected.expectedCompiled}), got (${diff.legacy} -> ${diff.compiled})`,
            );
          }
        }
      }
    }

    const staleEntries = [...allowlistByKey.keys()].filter((key) => !matchedKeys.has(key));

    expect(comparisons).toBe(175);
    expect(
      unlistedDiffs,
      `Unlisted parity diffs (${unlistedDiffs.length}):\n${unlistedDiffs
        .map(
          (d) => `  ${d.archetype} R${d.rank} ${d.stat}: legacy=${d.legacy} compiled=${d.compiled}`,
        )
        .join('\n')}`,
    ).toEqual([]);
    expect(
      mismatchedAllowlist,
      `Allowlist value mismatches (${mismatchedAllowlist.length}):\n${mismatchedAllowlist.join('\n')}`,
    ).toEqual([]);
    expect(
      staleEntries,
      `Stale allowlist entries (${staleEntries.length}):\n${staleEntries.join('\n')}`,
    ).toEqual([]);
  }, 30_000);
});
