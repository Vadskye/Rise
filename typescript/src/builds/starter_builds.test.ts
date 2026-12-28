import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  characterSheetExists,
  clearAllCharacterSheets,
} from '@src/character_sheet/current_character_sheet';
import type { AttackActionSpec, SelfBuffActionSpec } from '@src/combat/combat_types';
import { loadBuildSpec } from './build_loader';
import { diffCompiledVsLegacyBuild, type CreatureStatDiffEntry } from './build_parity';
import type { BuildDiagnostic } from './build_spec_types';

const BUILDS_DIR = path.resolve(__dirname, '../../data/builds');

const STOCK_BUILD_FILES = [
  'stock_fighter_11.json',
  'stock_rogue_11.json',
  'stock_cleric_11.json',
  'stock_wizard_11.json',
] as const;

const OUTLIER_BUILD_FILES = [
  'outlier_crit_explosion_striker.json',
  'outlier_dual_strike_stacker.json',
  'outlier_buff_stacking_caster.json',
  'outlier_stamina_burst.json',
] as const;

const ALLOWED_OUTLIER_WARNING_CODES = new Set<BuildDiagnostic['code']>([
  'UNCOMPILED_FEAT',
  'FEAT_PREREQUISITE_UNPARSED',
]);

function readBuildJson(filename: string): unknown {
  const fullPath = path.join(BUILDS_DIR, filename);
  return JSON.parse(fs.readFileSync(fullPath, 'utf8'));
}

function statDeltaMap(diffs: readonly CreatureStatDiffEntry[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const entry of diffs) {
    out[entry.stat] = entry.delta;
  }
  return out;
}

/**
 * Expected stat deltas (compiled - legacy) across the 8 starter builds.
 * Every non-zero entry maps strictly to one of the 5 verified legacy `.tex`-vs-code
 * drift items or a compiled feat passive (legacy `*Modifiers()` ignores feats):
 *   1. equipmentTraining armor class (legacy fighter.ts:573-582 hardcoded Light)
 *   2. outlandSavage +1 Brawn (legacy barbarian.ts:631-639 missing +1 Brawn)
 *   3. battleforgedResilience Con >= 4 +2 durability (legacy barbarian.ts:527-541)
 *   4. schoolSpecialist unchosen Illusion -> pending_choice (legacy wizard.ts:662-672)
 *   5. arcaneMagic Mage Armor +1 vs +2 durability (legacy wizard.ts:614-621)
 */
const EXPECTED_STAT_DELTAS: Record<string, Record<string, number>> = {
  // Drift #1: breastplate is Heavy (+1 Armor/Brawn/Fort, -10 speed vs. hardcoded Light).
  'stock_fighter_11.json': {
    armor_defense: 1,
    brawn: 1,
    fortitude: 1,
    speed: -10,
  },
  'stock_rogue_11.json': {},
  'stock_cleric_11.json': {},
  // Drift #4 (-1 acc, -1 brawling_acc) + Drift #5 (-1 durability, -4 HP at rank 4).
  'stock_wizard_11.json': {
    hit_points_max: -4,
    accuracy: -1,
    brawling_accuracy: -1,
    durability: -1,
  },
  // Ghostblade:1:0 is optional (Wil 0 < Con 2 => 0 HP delta); Weapon Focus is snapshot-level.
  'outlier_crit_explosion_striker.json': {},
  // Drift #1: leather lamellar is Medium at Dex 5 (min(5,4) - floor(5/2) = +2 Armor, -10 speed).
  'outlier_dual_strike_stacker.json': {
    armor_defense: 2,
    speed: -10,
  },
  // Drift #4 (-1 acc, -1 brawling_acc) + Drift #5 (-1 dur, -4 HP) + Prepared Spellcasting (+1 mag power).
  'outlier_buff_stacking_caster.json': {
    hit_points_max: -4,
    accuracy: -1,
    brawling_accuracy: -1,
    magical_power: 1,
    durability: -1,
  },
  // Drift #2 (+1 Brawn) + Drift #3 (+2 dur) + Toughness (+3 Fort, +3 dur => +5 dur / +20 HP)
  // + Greatweapon Warrior (+1 mundane_power, +1 magical_power).
  'outlier_stamina_burst.json': {
    hit_points_max: 20,
    brawn: 1,
    fortitude: 3,
    mundane_power: 1,
    magical_power: 1,
    durability: 5,
  },
};

describe('starter benchmark build library', () => {
  it('contains all 8 starter build JSON files in typescript/data/builds/', () => {
    const files = fs
      .readdirSync(BUILDS_DIR)
      .filter((name) => name.endsWith('.json'))
      .sort();
    const expected = [...STOCK_BUILD_FILES, ...OUTLIER_BUILD_FILES].sort();
    expect(files).toEqual(expected);
  });

  describe('stock level-11 baselines', () => {
    for (const filename of STOCK_BUILD_FILES) {
      it(`${filename} loads legacy with 0 errors, 0 warnings, and 0 parity diffs`, () => {
        const raw = readBuildJson(filename);
        const loaded = loadBuildSpec(raw, {
          useCompiler: false,
          strict: true,
          teamName: filename,
        });

        expect(loaded.diagnostics).toEqual([]);
        expect(loaded.parityDiffs).toEqual([]);
        expect(loaded.snapshot.level).toBe(11);
      });

      it(`${filename} default-compiled parityDiffs match EXPECTED_STAT_DELTAS`, () => {
        const raw = readBuildJson(filename);
        const loaded = loadBuildSpec(raw, { throwOnError: false, teamName: filename });

        expect(loaded.compileSummary).toBeDefined();
        expect(loaded.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
        const deltaMap: Record<string, number> = {};
        for (const diff of loaded.parityDiffs) {
          deltaMap[diff.stat] = diff.delta;
        }
        expect(deltaMap).toEqual(EXPECTED_STAT_DELTAS[filename]);
        for (const diff of loaded.parityDiffs) {
          expect(
            loaded.diagnostics.some(
              (d) =>
                d.code === 'PARITY_MISMATCH' &&
                d.path === `sheetSnapshot.derivedStats.${diff.stat}`,
            ),
          ).toBe(true);
        }
      });
    }
  });

  describe('authored level-11 outlier benchmarks', () => {
    for (const filename of OUTLIER_BUILD_FILES) {
      it(`${filename} loads with 0 errors, 0 parity diffs, only feat warnings, and an active attack`, () => {
        const raw = readBuildJson(filename);
        const loaded = loadBuildSpec(raw, { throwOnError: false, teamName: filename });

        expect(loaded.compileSummary).toBeDefined();
        const errors = loaded.diagnostics.filter((d) => d.severity === 'error');
        expect(errors).toEqual([]);

        const unexpectedWarnings = loaded.diagnostics.filter(
          (d) => d.severity === 'warning' && !ALLOWED_OUTLIER_WARNING_CODES.has(d.code),
        );
        expect(unexpectedWarnings).toEqual([]);
        expect(loaded.parityDiffs).toEqual([]);

        // Verify legal archetype rank bounds for level 11 (sum <= 11, each <= ceil(11/3) = 4)
        const rankSum = loaded.spec.archetypes.reduce((sum, entry) => sum + entry.rank, 0);
        expect(rankSum).toBeLessThanOrEqual(11);
        for (const entry of loaded.spec.archetypes) {
          expect(entry.rank).toBeLessThanOrEqual(Math.ceil(11 / 3));
        }

        // At least one compiled active attack action beyond default fallback attacks
        const nonDefaultAttacks = loaded.snapshot.actions.filter(
          (action) => action.sourceKind !== 'default' && action.sourceKind !== 'elite_default',
        );
        expect(nonDefaultAttacks.length).toBeGreaterThanOrEqual(1);
      });
    }
  });

  describe('dual-Creature parity oracle (legacy vs. compiled)', () => {
    for (const filename of [...STOCK_BUILD_FILES, ...OUTLIER_BUILD_FILES]) {
      it(`${filename}: isolated staging sheets, zero unexpected stat deltas, zero dropped actions`, () => {
        clearAllCharacterSheets();
        const raw = readBuildJson(filename);
        const parity = diffCompiledVsLegacyBuild(raw, { teamName: filename });

        // Distinct isolated staging sheets, both cleaned up in finally
        expect(parity.legacySheetId).not.toBe(parity.compiledSheetId);
        expect(characterSheetExists(parity.legacySheetId)).toBe(false);
        expect(characterSheetExists(parity.compiledSheetId)).toBe(false);

        // Zero unexpected stat deltas beyond the 5 verified legacy drift items & compiled feats
        expect(statDeltaMap(parity.statDiffs)).toEqual(EXPECTED_STAT_DELTAS[filename]);

        // Zero dropped actions (no prebuffs or active abilities lost)
        expect(parity.actionDiffs.removed).toEqual([]);
      });
    }

    it('verifies compiled action enrichments, prebuffs, hooks, and Weapon Focus scoping across builds', () => {
      clearAllCharacterSheets();

      // stock_fighter_11: Steady Slam cannotCrit + Heartpiercer critAccuracyBonus + Desperate Pierce reroll
      const fighter = diffCompiledVsLegacyBuild(readBuildJson('stock_fighter_11.json'));
      const steadySlam = fighter.compiledSnapshot.actions.find(
        (a) => a.name === 'Steady Slam',
      ) as AttackActionSpec;
      const heartpiercer = fighter.compiledSnapshot.actions.find(
        (a) => a.name === 'Heartpiercer',
      ) as AttackActionSpec;
      const desperatePierce = fighter.compiledSnapshot.actions.find(
        (a) => a.name === 'Desperate Pierce',
      ) as AttackActionSpec;
      expect(steadySlam.cannotCrit).toBe(true);
      expect(heartpiercer.critAccuracyBonus).toBe(5);
      expect(desperatePierce.rerollMode).toBe('replace_with_bonus');
      expect(desperatePierce.rerollAccuracyBonus).toBe(4);
      expect(desperatePierce.cannotDesperateExertion).toBe(true);

      // stock_rogue_11: Crush the Fallen prone extra + Fake Out conditionalExtra
      const rogue = diffCompiledVsLegacyBuild(readBuildJson('stock_rogue_11.json'));
      const crush = rogue.compiledSnapshot.actions.find(
        (a) => a.name === 'Crush the Fallen',
      ) as AttackActionSpec;
      const fakeOut = rogue.compiledSnapshot.actions.find(
        (a) => a.name === 'Fake Out',
      ) as AttackActionSpec;
      expect(crush.extraDamageRequires).toBe('prone');
      expect(fakeOut.conditionalExtra?.defense).toBe('reflex');
      expect(fakeOut.conditionalExtra?.missAccuracyPenalty).toBe(-2);

      // outlier_crit_explosion_striker: Spectral Slice added, Sneak Attack 4 flags, Weapon Focus on kama only
      const striker = diffCompiledVsLegacyBuild(
        readBuildJson('outlier_crit_explosion_striker.json'),
      );
      expect(striker.actionDiffs.added.map((a) => a.name)).toEqual(['Spectral Slice']);
      const sneak = striker.compiledSnapshot.actions.find(
        (a) => a.name === 'Sneak Attack 4',
      ) as AttackActionSpec;
      expect(sneak.extraDamageRequires).toBe('unaware_or_ally');
      expect(sneak.doubleExtraIfFullyUnaware).toBe(true);
      expect(sneak.noExtraIfCritImmune).toBe(true);
      expect(
        striker.compiledSnapshot.weapons.find((w) => w.name.toLowerCase() === 'kama')?.accuracy,
      ).toBe(
        striker.legacySnapshot.weapons.find((w) => w.name.toLowerCase() === 'kama')!.accuracy + 1,
      );
      expect(
        striker.compiledSnapshot.weapons.find((w) => w.name.toLowerCase() === 'battleaxe')
          ?.accuracy,
      ).toBe(
        striker.legacySnapshot.weapons.find((w) => w.name.toLowerCase() === 'battleaxe')?.accuracy,
      );

      // outlier_dual_strike_stacker: Two-Weapon Rend rerollMode lower + isDualStrike, Weapon Focus on smallsword only
      const stacker = diffCompiledVsLegacyBuild(readBuildJson('outlier_dual_strike_stacker.json'));
      const rend = stacker.compiledSnapshot.actions.find(
        (a) => a.name === 'Two-Weapon Rend',
      ) as AttackActionSpec;
      expect(rend.rerollMode).toBe('lower');
      expect(rend.isDualStrike).toBe(true);
      expect(
        stacker.compiledSnapshot.weapons.find((w) => w.name.toLowerCase() === 'smallsword')
          ?.accuracy,
      ).toBe(
        stacker.legacySnapshot.weapons.find((w) => w.name.toLowerCase() === 'smallsword')!
          .accuracy + 1,
      );
      expect(
        stacker.compiledSnapshot.weapons.find((w) => w.name.toLowerCase() === 'morningstar')
          ?.accuracy,
      ).toBe(
        stacker.legacySnapshot.weapons.find((w) => w.name.toLowerCase() === 'morningstar')
          ?.accuracy,
      );

      // outlier_buff_stacking_caster: Arcane Surge, Haste, and Fire Shield onAttacked retaliate hook
      const caster = diffCompiledVsLegacyBuild(readBuildJson('outlier_buff_stacking_caster.json'));
      expect(caster.actionDiffs.added.map((a) => a.name).sort()).toEqual(['Arcane Surge', 'Haste']);
      const fireShield = caster.compiledSnapshot.actions.find(
        (a) => a.name === 'Fire Shield',
      ) as SelfBuffActionSpec;
      expect(fireShield.kind).toBe('self_buff');
      expect(fireShield.hooks.some((h) => h.trigger === 'onAttacked')).toBe(true);
      const delayedFireball = caster.compiledSnapshot.actions.find(
        (a) => a.name === 'Delayed Fireball',
      ) as AttackActionSpec;
      expect(delayedFireball.hooks.some((h) => h.effect.kind === 'delayed_damage')).toBe(true);

      // outlier_stamina_burst: Blood Trance self_buff + Desperate Double Flurry strikeCount: 2
      const burst = diffCompiledVsLegacyBuild(readBuildJson('outlier_stamina_burst.json'));
      expect(burst.actionDiffs.added.map((a) => a.name)).toEqual(['Blood Trance']);
      const bloodTrance = burst.compiledSnapshot.actions.find(
        (a) => a.name === 'Blood Trance',
      ) as SelfBuffActionSpec;
      expect(bloodTrance.selfDamageFractionMaxHp).toBe(0.25);
      expect(bloodTrance.requireInjured).toBe(true);
      const flurry = burst.compiledSnapshot.actions.find(
        (a) => a.name === 'Desperate Double Flurry',
      ) as AttackActionSpec;
      expect(flurry.strikeCount).toBe(2);
      expect(flurry.cannotDesperateExertion).toBe(true);
    });

    // Regression guard: mergeCompiledActions must preserve resolved snapshot damageDice
    // (DR/power-scaled spell dice and strike weapon dice like Desperate Double Flurry).
    it('mergeCompiledActions preserves scaled spell and Desperate Double Flurry damageDice', () => {
      clearAllCharacterSheets();
      const affectedBuilds = [
        'stock_cleric_11.json',
        'stock_wizard_11.json',
        'outlier_buff_stacking_caster.json',
        'outlier_stamina_burst.json',
      ] as const;

      const diceDiffs: Array<{ file: string; action: string; legacy: string; compiled: string }> =
        [];
      for (const filename of affectedBuilds) {
        const parity = diffCompiledVsLegacyBuild(readBuildJson(filename));
        for (const entry of parity.actionDiffs.changed) {
          if (entry.kind !== 'attack') {
            continue;
          }
          const dd = entry.fields.find((f) => f.field === 'damageDice');
          if (dd) {
            diceDiffs.push({
              file: filename,
              action: entry.name,
              legacy: dd.legacy,
              compiled: dd.compiled,
            });
          }
        }
      }
      expect(diceDiffs).toEqual([
        {
          file: 'outlier_buff_stacking_caster.json',
          action: 'Fireball',
          legacy: '1d6+1d8+6',
          compiled: '1d6+1d8+7', // +1 magical_power from compiled Prepared Spellcasting
        },
        {
          file: 'outlier_buff_stacking_caster.json',
          action: 'Mighty Fan of Flames',
          legacy: '2d6+6',
          compiled: '2d6+7', // +1 magical_power from compiled Prepared Spellcasting
        },
        {
          file: 'outlier_stamina_burst.json',
          action: 'Greataxe',
          legacy: '1d8',
          compiled: '1d10', // +1 weapon_dice_increment from compiled Weapon Focus
        },
        {
          file: 'outlier_stamina_burst.json',
          action: 'Desperate Double Flurry',
          legacy: '1d8+10',
          compiled: '1d8+11', // +1 mundane_power from compiled Greatweapon Warrior
        },
      ]);
    });
  });
});
