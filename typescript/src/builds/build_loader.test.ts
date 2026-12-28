import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  characterSheetExists,
  clearAllCharacterSheets,
} from '@src/character_sheet/current_character_sheet';
import type { SelfBuffActionSpec } from '@src/combat/combat_types';
import { StrictCompileError } from '@src/compiler/lower';
import { loadBuildSpec, withBuiltCreature } from './build_loader';
import type { CharacterBuildSpec } from './build_spec_types';
import { translatePassiveMod } from './compiler_adapter';

const BUILDS_DIR = path.resolve(__dirname, '../../data/builds');

function readBuildJson(filename: string): CharacterBuildSpec {
  return JSON.parse(fs.readFileSync(path.join(BUILDS_DIR, filename), 'utf8')) as CharacterBuildSpec;
}

function makeBaseFighterSpec(overrides: Partial<CharacterBuildSpec> = {}): CharacterBuildSpec {
  return {
    schemaVersion: 1,
    name: 'Test Fighter',
    source: 'authored',
    identity: {
      baseClass: 'fighter',
      level: 10,
      size: 'medium',
      alignment: 'neutral',
      origin: 'natural',
      creatureTypes: ['humanoid'],
      elite: false,
    },
    baseAttributes: {
      strength: 4,
      dexterity: 2,
      constitution: 3,
      intelligence: 0,
      perception: 2,
      willpower: 1,
    },
    attributeScaling: {
      strength: 2,
      perception: 2,
    },
    archetypes: [{ archetype: 'MartialMastery', rank: 4 }],
    feats: [],
    equipment: {
      bodyArmor: 'mail shirt',
      weapons: ['greatsword'],
      weaponMults: [],
    },
    abilities: {
      maneuvers: ['Steady Slam'],
      spells: [],
    },
    ...overrides,
  };
}

describe('loadBuildSpec', () => {
  it('ignores sheetSnapshot.modifiers and only flags PARITY_MISMATCH on derivedStats', () => {
    clearAllCharacterSheets();

    const base = loadBuildSpec(makeBaseFighterSpec(), { teamName: 'Alpha' });
    const withFakeModifiers = loadBuildSpec(
      makeBaseFighterSpec({
        sheetSnapshot: {
          derivedStats: {
            accuracy: base.snapshot.baseAccuracy - 3,
            mundane_power: base.snapshot.mundanePower,
          },
          modifiers: [
            {
              section: 'permanent',
              rowId: 'fake-1',
              isActive: true,
              name: 'Fake Accuracy Buff',
              stats: [{ statistic: 'accuracy', value: 50 }],
            },
            {
              section: 'attuned',
              rowId: 'fake-2',
              isActive: true,
              name: 'Fake Power Buff',
              stats: [{ statistic: 'mundane_power', value: 20 }],
            },
          ],
        },
      }),
      { teamName: 'Alpha' },
    );

    expect(withFakeModifiers.snapshot.baseAccuracy).toBe(base.snapshot.baseAccuracy);
    expect(withFakeModifiers.snapshot.mundanePower).toBe(base.snapshot.mundanePower);
    expect(withFakeModifiers.snapshot.maxHp).toBe(base.snapshot.maxHp);
    expect(withFakeModifiers.snapshot.defenses).toEqual(base.snapshot.defenses);

    expect(withFakeModifiers.parityDiffs).toEqual([
      {
        stat: 'accuracy',
        compiled: base.snapshot.baseAccuracy,
        snapshot: base.snapshot.baseAccuracy - 3,
        delta: 3,
      },
    ]);
    expect(
      withFakeModifiers.diagnostics.some(
        (d) =>
          d.code === 'PARITY_MISMATCH' &&
          d.severity === 'warning' &&
          d.path === 'sheetSnapshot.derivedStats.accuracy',
      ),
    ).toBe(true);
  });

  it('prevents sample-ability pollution while preserving archetype and explicit abilities', () => {
    clearAllCharacterSheets();

    const loaded = loadBuildSpec(makeBaseFighterSpec());
    const actionNames = loaded.snapshot.actions.map((a) => a.name);

    expect(actionNames).toContain('Steady Slam');
    expect(actionNames).not.toContain('Heartpiercer');
    expect(actionNames).not.toContain('Pure Precision');
    expect(actionNames).not.toContain('Heartpiercer+');
    expect(actionNames).not.toContain('Pure Precision+');
  });

  it('throws ATTUNEMENT_OVERFLOW when active attunements exceed attunement points', () => {
    clearAllCharacterSheets();

    const overflowSpec = makeBaseFighterSpec({
      equipment: {
        bodyArmor: 'mail shirt',
        weapons: ['greatsword'],
        attunements: [
          { name: 'Item A', deep: true, active: true },
          { name: 'Item B', deep: true, active: true },
          { name: 'Item C', deep: false, active: true },
        ],
      },
    });

    expect(() => loadBuildSpec(overflowSpec)).toThrow(/ATTUNEMENT_OVERFLOW/);

    const nonThrowing = loadBuildSpec(overflowSpec, { throwOnError: false });
    expect(nonThrowing.snapshot.maxAttunementPoints).toBe(4);
    expect(
      nonThrowing.diagnostics.some(
        (d) => d.code === 'ATTUNEMENT_OVERFLOW' && d.severity === 'error',
      ),
    ).toBe(true);
  });

  it('propagates simHints to the compiled CombatantSnapshot', () => {
    clearAllCharacterSheets();

    const loaded = loadBuildSpec(
      makeBaseFighterSpec({
        simHints: {
          staminaPolicy: 'reserve',
          staminaReserve: 2,
          preferDualStrike: true,
        },
      }),
      { teamName: 'Vanguard' },
    );

    expect(loaded.snapshot.teamName).toBe('Vanguard');
    expect(loaded.snapshot.simHints).toEqual({
      staminaPolicy: 'reserve',
      staminaReserve: 2,
      preferDualStrike: true,
    });
  });

  it('keeps weaponMult weapons visible when equipment.weapons is non-empty', () => {
    clearAllCharacterSheets();

    const loaded = loadBuildSpec(
      makeBaseFighterSpec({
        equipment: {
          bodyArmor: 'mail shirt',
          weapons: ['greatsword'],
          weaponMults: ['fists'],
        },
      }),
    );

    const weaponNames = loaded.snapshot.weapons.map((w) => w.name.toLowerCase());
    expect(weaponNames).toContain('greatsword');
    expect(weaponNames).toContain('fist');
  });

  it('rejects invalid builds without leaking a staging character sheet', () => {
    clearAllCharacterSheets();

    const invalidSpec = makeBaseFighterSpec({
      identity: {
        baseClass: 'not_a_class' as CharacterBuildSpec['identity']['baseClass'],
        level: 10,
        size: 'medium',
      },
    });

    expect(() => loadBuildSpec(invalidSpec)).toThrow(/UNKNOWN_CLASS/);
    expect(characterSheetExists('__build_loader_1')).toBe(false);
    expect(characterSheetExists('__build_loader_2')).toBe(false);
  });
});

describe('loadBuildSpec with useCompiler: true', () => {
  it('leaves zero staging character sheets behind across success and error paths', () => {
    clearAllCharacterSheets();

    const caster = readBuildJson('outlier_buff_stacking_caster.json');
    const loaded = loadBuildSpec(caster, { useCompiler: true, throwOnError: false });
    expect(loaded.snapshot.name).toBe('Outlier Buff Stacking Caster');

    const observedId = withBuiltCreature(
      caster,
      { useCompiler: true, throwOnError: false },
      ({ creature }) => creature.id,
    );
    expect(characterSheetExists(observedId)).toBe(false);

    expect(() =>
      loadBuildSpec(
        makeBaseFighterSpec({
          identity: {
            baseClass: 'bad_class' as CharacterBuildSpec['identity']['baseClass'],
            level: 10,
            size: 'medium',
          },
        }),
        { useCompiler: true },
      ),
    ).toThrow(/UNKNOWN_CLASS/);

    for (let i = 1; i <= 20; i++) {
      expect(characterSheetExists(`__build_loader_${i}`)).toBe(false);
    }
  });

  it('preserves Arcane Surge, Haste, and Fire Shield onAttacked retaliation on outlier_buff_stacking_caster', () => {
    clearAllCharacterSheets();

    const casterSpec = readBuildJson('outlier_buff_stacking_caster.json');
    const legacy = loadBuildSpec(casterSpec, { useCompiler: false, throwOnError: false });
    const compiled = loadBuildSpec(casterSpec, { useCompiler: true, throwOnError: false });

    const byName = new Map(compiled.snapshot.actions.map((a) => [a.name, a]));

    const arcaneSurge = byName.get('Arcane Surge') as SelfBuffActionSpec | undefined;
    expect(arcaneSurge?.kind).toBe('self_buff');
    expect(arcaneSurge?.durationType).toBe('Sustain (standard)');
    expect(arcaneSurge?.effectsToApply).toEqual([{ effectId: 'maximized', duration: 'sustained' }]);

    const haste = byName.get('Haste') as SelfBuffActionSpec | undefined;
    expect(haste?.kind).toBe('self_buff');
    expect(haste?.durationType).toBe('Attune');
    expect(haste?.speedBonus).toBe(10);

    const fireShield = byName.get('Fire Shield') as SelfBuffActionSpec | undefined;
    expect(fireShield?.kind).toBe('self_buff');
    expect(fireShield?.hooks).toHaveLength(1);
    expect(fireShield?.hooks[0].trigger).toBe('onAttacked');
    expect(fireShield?.hooks[0].effect.kind).toBe('retaliate');

    // Mage Armor free-hand buckler adds +2 Armor / +1 durability (fixes legacy wizard.ts:614-621 +2 durability bug).
    expect(compiled.snapshot.defenses.armor_defense).toBe(legacy.snapshot.defenses.armor_defense);
    const compiledDur = withBuiltCreature(
      casterSpec,
      { useCompiler: true, throwOnError: false },
      ({ creature }) => creature.durability,
    );
    const legacyDur = withBuiltCreature(
      casterSpec,
      { useCompiler: false, throwOnError: false },
      ({ creature }) => creature.durability,
    );
    expect(compiledDur).toBe(legacyDur - 1);
  });

  it('scopes Weapon Focus to kama (not battleaxe) and enforces Ghostblade:1:0 optionality (0 HP penalty on Wil 0)', () => {
    clearAllCharacterSheets();

    const strikerSpec = readBuildJson('outlier_crit_explosion_striker.json');
    const legacy = loadBuildSpec(strikerSpec, { useCompiler: false, throwOnError: false });
    const compiled = loadBuildSpec(strikerSpec, { useCompiler: true, throwOnError: false });

    const kama = compiled.snapshot.weapons.find((w) => w.name.toLowerCase() === 'kama')!;
    const battleaxe = compiled.snapshot.weapons.find((w) => w.name.toLowerCase() === 'battleaxe')!;
    const legacyKama = legacy.snapshot.weapons.find((w) => w.name.toLowerCase() === 'kama')!;
    const legacyBattleaxe = legacy.snapshot.weapons.find(
      (w) => w.name.toLowerCase() === 'battleaxe',
    )!;

    // Weapon Focus (+1 weapon dice increment, +1 strike accuracy) applies only to kama.
    expect(kama.damageDice.toString()).toBe('1d6');
    expect(kama.accuracy).toBe(legacyKama.accuracy + 1);
    expect(battleaxe.damageDice.toString()).toBe(legacyBattleaxe.damageDice.toString());
    expect(battleaxe.accuracy).toBe(legacyBattleaxe.accuracy);

    // Ghostblade:1:0 is optional: with Wil 0 and Con 2, HP delta is 0 and durability is untouched.
    expect(compiled.snapshot.maxHp).toBe(legacy.snapshot.maxHp);
    const compiledDur = withBuiltCreature(
      strikerSpec,
      { useCompiler: true, throwOnError: false },
      ({ creature }) => creature.durability,
    );
    const legacyDur = withBuiltCreature(
      strikerSpec,
      { useCompiler: false, throwOnError: false },
      ({ creature }) => creature.durability,
    );
    expect(compiledDur).toBe(legacyDur);
  });

  it('scopes Weapon Focus to smallsword (not morningstar) and applies Armor Expertise medium delta (+2 Armor at Dex 5)', () => {
    clearAllCharacterSheets();

    const stackerSpec = readBuildJson('outlier_dual_strike_stacker.json');
    const legacy = loadBuildSpec(stackerSpec, { useCompiler: false, throwOnError: false });
    const compiled = loadBuildSpec(stackerSpec, { useCompiler: true, throwOnError: false });

    const smallsword = compiled.snapshot.weapons.find(
      (w) => w.name.toLowerCase() === 'smallsword',
    )!;
    const morningstar = compiled.snapshot.weapons.find(
      (w) => w.name.toLowerCase() === 'morningstar',
    )!;
    const legacySmallsword = legacy.snapshot.weapons.find(
      (w) => w.name.toLowerCase() === 'smallsword',
    )!;
    const legacyMorningstar = legacy.snapshot.weapons.find(
      (w) => w.name.toLowerCase() === 'morningstar',
    )!;

    expect(smallsword.damageDice.toString()).toBe('1d6');
    expect(smallsword.accuracy).toBe(legacySmallsword.accuracy + 1);
    expect(morningstar.damageDice.toString()).toBe(legacyMorningstar.damageDice.toString());
    expect(morningstar.accuracy).toBe(legacyMorningstar.accuracy);

    // Armor Expertise medium armor (leather lamellar, Dex 5): min(5,4) - floor(5/2) = +2 Armor Defense.
    expect(compiled.snapshot.defenses.armor_defense).toBe(
      legacy.snapshot.defenses.armor_defense + 2,
    );
    expect(compiled.snapshot.speed).toBe(legacy.snapshot.speed - 10);
  });

  it('wires Blood Trance self_buff, Battle-Scarred Con >= 4 durability, and Savage Precision Brawn on outlier_stamina_burst', () => {
    clearAllCharacterSheets();

    const burstSpec = readBuildJson('outlier_stamina_burst.json');
    const legacy = loadBuildSpec(burstSpec, { useCompiler: false, throwOnError: false });
    const compiled = loadBuildSpec(burstSpec, { useCompiler: true, throwOnError: false });

    const bloodTrance = compiled.snapshot.actions.find((a) => a.name === 'Blood Trance') as
      | SelfBuffActionSpec
      | undefined;
    expect(bloodTrance?.kind).toBe('self_buff');
    expect(bloodTrance?.selfDamageFractionMaxHp).toBe(0.25);
    expect(bloodTrance?.requireInjured).toBe(true);

    // Savage Precision adds +1 Brawn omitted by legacy barbarian.ts:631-639.
    expect(compiled.snapshot.defenses.brawn).toBe(legacy.snapshot.defenses.brawn + 1);

    // Battle-Scarred (Con 6 >= 4) adds +2 durability omitted by legacy barbarian.ts:527-541,
    // plus Toughness:6:0 adds +3 durability => +5 durability delta vs. legacy.
    const compiledDur = withBuiltCreature(
      burstSpec,
      { useCompiler: true, throwOnError: false },
      ({ creature }) => creature.durability,
    );
    const legacyDur = withBuiltCreature(
      burstSpec,
      { useCompiler: false, throwOnError: false },
      ({ creature }) => creature.durability,
    );
    expect(compiledDur).toBe(legacyDur + 5);
  });

  it('emits both removeTag Sweeping and addTag Sweeping (M) dynamically from upgradeIncrement', () => {
    const spec = makeBaseFighterSpec({ equipment: { weapons: ['greatsword'] } });
    const weapons = loadBuildSpec(spec).snapshot.weapons.map((w) => ({
      ...w,
      isHeavy: true,
      rawTags: ['Heavy' as const, { kind: 'Sweeping' as const, count: 1 }],
      sweepingCount: 1,
    }));

    const translated = translatePassiveMod(
      {
        kind: 'conditional_weapon_tag',
        grip: 'two_handed',
        addTag: 'Sweeping (1)',
        upgradeIncrement: 2,
      },
      { sourceKey: 'feat_feature:Greatweapon Warrior:1:0', spec, weapons },
    );

    expect(translated.snapshotPassives).toEqual([
      {
        kind: 'weapon_tag',
        weaponIndex: 0,
        removeTag: 'Sweeping',
        addTag: 'Sweeping (3)',
      },
    ]);
  });
});

describe('Stage 5h-a Step 2: default useCompiler: true and fallback diagnostics', () => {
  it('uses the compiler by default when useCompiler is omitted', () => {
    clearAllCharacterSheets();

    const casterSpec = readBuildJson('outlier_buff_stacking_caster.json');
    const loaded = loadBuildSpec(casterSpec, { throwOnError: false });
    expect(loaded.compileSummary).toBeDefined();

    const actionNames = loaded.snapshot.actions.map((a) => a.name);
    expect(actionNames).toContain('Arcane Surge');
    expect(actionNames).toContain('Haste');
    expect(actionNames).toContain('Fire Shield');
  });

  it('emits COMPILER_ACTION_FALLBACK and COMPILER_ACTION_DROPPED and tracks compileSummary accurately', () => {
    clearAllCharacterSheets();

    const spec = makeBaseFighterSpec({
      abilities: {
        maneuvers: ['Steady Slam'],
        spells: ['Fireball', 'Delayed Fireball', 'Windblade', 'Amnesiac Charm'],
      },
    });

    const loaded = loadBuildSpec(spec, { throwOnError: false, strict: false });
    const fallbackWarnings = loaded.diagnostics.filter(
      (d) => d.code === 'COMPILER_ACTION_FALLBACK',
    );
    const droppedWarnings = loaded.diagnostics.filter((d) => d.code === 'COMPILER_ACTION_DROPPED');

    expect(fallbackWarnings).toHaveLength(1);
    expect(fallbackWarnings[0].path).toBe('spell:windblade');
    expect(droppedWarnings).toHaveLength(1);
    expect(droppedWarnings[0].path).toBe('spell:amnesiac charm');

    expect(loaded.compileSummary).toMatchObject({
      compiledActions: 3, // Steady Slam, Fireball, Delayed Fireball (escape hatch)
      fallbackActions: 1, // Windblade
      droppedActions: 1, // Amnesiac Charm
      escapeHatchUnitKeys: ['spell:delayed fireball'],
    });

    expect(() => loadBuildSpec(spec, { strict: true })).toThrow(/COMPILER_ACTION_FALLBACK/);
  });

  it('keeps withBuiltCreature fail-closed by default when actionMode is omitted', () => {
    clearAllCharacterSheets();

    const spec = makeBaseFighterSpec({
      abilities: {
        maneuvers: [],
        spells: ['Windblade'],
      },
    });

    expect(() =>
      withBuiltCreature(spec, { useCompiler: true, throwOnError: false }, ({ creature }) => {
        return creature.id;
      }),
    ).toThrow(StrictCompileError);
  });
});
