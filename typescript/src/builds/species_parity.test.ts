import { beforeEach, describe, expect, it } from 'vitest';
import { clearAllCharacterSheets } from '@src/character_sheet/current_character_sheet';
import type { ClassArchetype } from '@src/classes/types';
import { STAGE_5G3_ARCHETYPES } from '@src/compiler/lower/archetype_passive_lower';
import { withBuiltCreature } from './build_loader';
import { diffCreatures, type CreatureStatKey } from './build_parity';
import type { CharacterBuildSpec } from './build_spec_types';
import {
  SPECIES_LEGACY_CRASH_ALLOWLIST,
  SPECIES_PARITY_DRIFT_ALLOWLIST,
  type ExpectedSpeciesParityDrift,
} from './species_parity_drift';

type SpeciesArchetype = Exclude<ClassArchetype, 'Blank'>;
type ParityStatKey = CreatureStatKey | 'initiative';

const RANKS = [1, 2, 3, 4, 5, 6, 7] as const;

function makeSpec(archetype: SpeciesArchetype, rank: number): CharacterBuildSpec {
  return {
    schemaVersion: 1,
    name: `Parity ${archetype} R${rank}`,
    source: 'authored',
    identity: {
      baseClass: 'fighter',
      level: rank * 3,
      size: 'medium',
      alignment: 'neutral',
      origin: 'natural',
      creatureTypes: ['humanoid'],
      elite: false,
    },
    baseAttributes: {
      strength: 2,
      dexterity: 2,
      constitution: 2,
      intelligence: 2,
      perception: 2,
      willpower: 2,
    },
    attributeScaling: {},
    archetypes: [{ archetype, rank }],
    feats: [],
    equipment: {
      weapons: [],
      weaponMults: [],
    },
    abilities: {
      maneuvers: [],
      spells: [],
    },
  };
}

interface ObservedDiff {
  readonly archetype: SpeciesArchetype;
  readonly rank: number;
  readonly stat: ParityStatKey;
  readonly legacy: number;
  readonly compiled: number;
}

function driftKey(archetype: string, rank: number, stat: string): string {
  return `${archetype}|${rank}|${stat}`;
}

describe('species_parity (Stage 5g-3: 10 uncommon species archetypes x ranks 1-7)', () => {
  beforeEach(() => {
    clearAllCharacterSheets();
  });

  // Note: `withBuiltCreature` calls `resetActiveAbilities()`, isolating static stat parity;
  // active-ability grant parity remains deferred to Stage 5h.
  it('matches legacy *Modifiers() across all 70 species/rank pairs modulo explicit .tex-wins allowlist', () => {
    expect(STAGE_5G3_ARCHETYPES).toHaveLength(10);

    const allowlistByKey = new Map<string, ExpectedSpeciesParityDrift>();
    for (const entry of SPECIES_PARITY_DRIFT_ALLOWLIST) {
      const key = driftKey(entry.archetype, entry.rank, entry.stat);
      expect(allowlistByKey.has(key), `Duplicate allowlist entry for ${key}`).toBe(false);
      allowlistByKey.set(key, entry);
    }

    const crashByKey = new Map<string, string>();
    for (const entry of SPECIES_LEGACY_CRASH_ALLOWLIST) {
      const key = `${entry.archetype}|${entry.rank}`;
      expect(crashByKey.has(key), `Duplicate crash allowlist entry for ${key}`).toBe(false);
      crashByKey.set(key, entry.errorSubstring);
    }

    const matchedKeys = new Set<string>();
    const matchedCrashKeys = new Set<string>();
    const unlistedDiffs: ObservedDiff[] = [];
    const mismatchedAllowlist: string[] = [];
    let comparisons = 0;

    for (const rawArchetype of STAGE_5G3_ARCHETYPES) {
      const archetype = rawArchetype as SpeciesArchetype;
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

    expect(comparisons).toBe(70);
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
