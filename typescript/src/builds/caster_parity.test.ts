import { beforeEach, describe, expect, it } from 'vitest';
import { clearAllCharacterSheets } from '@src/character_sheet/current_character_sheet';
import type { ClassArchetype } from '@src/classes/types';
import { STAGE_5G2A_ARCHETYPES } from '@src/compiler/lower/archetype_passive_lower';
import type { BodyArmor, Shield } from '@src/monsters/equipment';
import { withBuiltCreature } from './build_loader';
import { diffCreatures, type CreatureStatKey } from './build_parity';
import type { BuildAttributes, CharacterBuildSpec } from './build_spec_types';
import {
  CASTER_LEGACY_CRASH_ALLOWLIST,
  CASTER_PARITY_DRIFT_ALLOWLIST,
  type ExpectedParityDrift,
} from './caster_parity_drift';

type CasterArchetype = Exclude<ClassArchetype, 'Blank'>;
type ParityStatKey = CreatureStatKey | 'initiative';

type CasterBaseClass = 'cleric' | 'druid' | 'paladin' | 'sorcerer' | 'votive' | 'wizard';

interface ClassBaseline {
  readonly baseClass: CasterBaseClass;
  readonly baseAttributes: BuildAttributes;
  readonly bodyArmor?: BodyArmor;
  readonly shield?: Shield;
  readonly weapons: readonly string[];
}

const CLASS_BASELINES: Record<CasterBaseClass, ClassBaseline> = {
  cleric: {
    baseClass: 'cleric',
    baseAttributes: {
      strength: 2,
      dexterity: 1,
      constitution: 2,
      intelligence: 1,
      perception: 2,
      willpower: 4,
    },
    bodyArmor: 'mail shirt',
    shield: 'standard shield',
    weapons: ['warhammer'],
  },
  druid: {
    baseClass: 'druid',
    baseAttributes: {
      strength: 1,
      dexterity: 2,
      constitution: 2,
      intelligence: 1,
      perception: 3,
      willpower: 4,
    },
    bodyArmor: 'buff leather',
    weapons: ['spear'],
  },
  paladin: {
    baseClass: 'paladin',
    baseAttributes: {
      strength: 4,
      dexterity: 1,
      constitution: 3,
      intelligence: 0,
      perception: 1,
      willpower: 3,
    },
    bodyArmor: 'mail shirt',
    shield: 'standard shield',
    weapons: ['broadsword'],
  },
  sorcerer: {
    baseClass: 'sorcerer',
    baseAttributes: {
      strength: 0,
      dexterity: 2,
      constitution: 2,
      intelligence: 2,
      perception: 2,
      willpower: 4,
    },
    weapons: [],
  },
  votive: {
    baseClass: 'votive',
    baseAttributes: {
      strength: 1,
      dexterity: 2,
      constitution: 2,
      intelligence: 2,
      perception: 2,
      willpower: 4,
    },
    bodyArmor: 'buff leather',
    weapons: ['smallsword'],
  },
  wizard: {
    baseClass: 'wizard',
    baseAttributes: {
      strength: 0,
      dexterity: 2,
      constitution: 1,
      intelligence: 4,
      perception: 2,
      willpower: 3,
    },
    weapons: [],
  },
};

const ARCHETYPE_TO_CLASS: Record<string, CasterBaseClass> = {
  // Cleric
  ClericDivineMagic: 'cleric',
  DivineSpellMastery: 'cleric',
  DomainInfluence: 'cleric',
  Healer: 'cleric',
  Preacher: 'cleric',
  // Druid
  Elementalist: 'druid',
  NatureMagic: 'druid',
  NatureSpellMastery: 'druid',
  Oakheart: 'druid',
  Shifter: 'druid',
  // Paladin
  DevotedParagon: 'paladin',
  DivineSpellExpertise: 'paladin',
  PaladinDivineMagic: 'paladin',
  StalwartGuardian: 'paladin',
  ZealousWarrior: 'paladin',
  // Sorcerer
  ArcaneSpellIntuition: 'sorcerer',
  DraconicMagic: 'sorcerer',
  InnateArcanist: 'sorcerer',
  SorcererArcaneMagic: 'sorcerer',
  WildMagic: 'sorcerer',
  // Votive
  CovenantKeeper: 'votive',
  PactMagic: 'votive',
  PactSpellMastery: 'votive',
  PactboundWarrior: 'votive',
  Soulforged: 'votive',
  // Wizard
  Alchemist: 'wizard',
  ArcaneScholar: 'wizard',
  ArcaneSpellMastery: 'wizard',
  SchoolSpecialist: 'wizard',
  WizardArcaneMagic: 'wizard',
};

const RANKS = [1, 2, 3, 4, 5, 6, 7] as const;

function makeSpec(archetype: CasterArchetype, rank: number): CharacterBuildSpec {
  const baseClass = ARCHETYPE_TO_CLASS[archetype];
  if (!baseClass) {
    throw new Error(`No canonical caster class mapped for archetype '${archetype}'.`);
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
  readonly archetype: CasterArchetype;
  readonly rank: number;
  readonly stat: ParityStatKey;
  readonly legacy: number;
  readonly compiled: number;
}

function driftKey(archetype: string, rank: number, stat: string): string {
  return `${archetype}|${rank}|${stat}`;
}

describe('caster_parity (Stage 5g-2a: 30 archetypes x ranks 1-7)', () => {
  beforeEach(() => {
    clearAllCharacterSheets();
  });

  // Note: `withBuiltCreature` calls `resetActiveAbilities()`, isolating static stat parity;
  // active-ability grant parity remains deferred to Stage 5h.
  it('matches legacy *Modifiers() across all 210 archetype/rank pairs modulo explicit .tex-wins allowlist', () => {
    expect(STAGE_5G2A_ARCHETYPES).toHaveLength(30);

    const allowlistByKey = new Map<string, ExpectedParityDrift>();
    for (const entry of CASTER_PARITY_DRIFT_ALLOWLIST) {
      const key = driftKey(entry.archetype, entry.rank, entry.stat);
      expect(allowlistByKey.has(key), `Duplicate allowlist entry for ${key}`).toBe(false);
      allowlistByKey.set(key, entry);
    }

    const crashByKey = new Map<string, string>();
    for (const entry of CASTER_LEGACY_CRASH_ALLOWLIST) {
      const key = `${entry.archetype}|${entry.rank}`;
      expect(crashByKey.has(key), `Duplicate crash allowlist entry for ${key}`).toBe(false);
      crashByKey.set(key, entry.errorSubstring);
    }

    const matchedKeys = new Set<string>();
    const matchedCrashKeys = new Set<string>();
    const unlistedDiffs: ObservedDiff[] = [];
    const mismatchedAllowlist: string[] = [];
    let comparisons = 0;

    for (const rawArchetype of STAGE_5G2A_ARCHETYPES) {
      const archetype = rawArchetype as CasterArchetype;
      for (const rank of RANKS) {
        comparisons += 1;
        const spec = makeSpec(archetype, rank);
        const crashKey = `${archetype}|${rank}`;
        const expectedLegacyError = crashByKey.get(crashKey);
        if (expectedLegacyError) {
          matchedCrashKeys.add(crashKey);
          expect(
            () => withBuiltCreature(spec, { useCompiler: false, throwOnError: true }, () => {}),
            `Expected legacy crash for ${crashKey}`,
          ).toThrow(expectedLegacyError);
          // Compiled path must succeed cleanly even when legacy crashes.
          withBuiltCreature(spec, { useCompiler: true, throwOnError: true }, (ctx) => {
            expect(ctx.creature.calculateRank()).toBe(rank);
          });
          continue;
        }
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
    const staleCrashEntries = [...crashByKey.keys()].filter((key) => !matchedCrashKeys.has(key));

    expect(comparisons).toBe(210);
    expect(
      staleCrashEntries,
      `Stale legacy crash allowlist entries (${staleCrashEntries.length}):\n${staleCrashEntries.join('\n')}`,
    ).toEqual([]);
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
