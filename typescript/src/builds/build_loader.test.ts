import { describe, expect, it } from 'vitest';
import {
  characterSheetExists,
  clearAllCharacterSheets,
} from '@src/character_sheet/current_character_sheet';
import { selectBestAction } from '@src/combat/action_ai';
import type {
  AttackActionSpec,
  CombatantRuntimeState,
  CombatantSnapshot,
  FightState,
  SelfBuffActionSpec,
} from '@src/combat/combat_types';
import { createSeededRng } from '@src/combat/dice';
import { StockMonsters } from '@src/monsters/stock_monsters';
import { addStockLeaders } from '@src/monsters/stock_monsters/leader';
import { buildSnapshotForCreature } from '@src/combat/combat_scenario';
import { StrictCompileError } from '@src/compiler/lower';
import { loadBuildSpec, loadRawBuild, withBuiltCreature } from './build_loader';
import { readBuildFile } from './read_build_file';
import type { CharacterBuildSpec } from './build_spec_types';
import { translatePassiveMod } from './compiler_adapter';

function readValidSpec(buildPath: string): CharacterBuildSpec {
  const { spec } = readBuildFile(buildPath);
  expect(spec).not.toBeNull();
  return spec!;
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
              isActive: true,
              name: 'Fake Accuracy Buff',
              stats: [{ statistic: 'accuracy', value: 50 }],
            },
            {
              section: 'attuned',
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

    expect(() => loadRawBuild(invalidSpec)).toThrow(/UNKNOWN_CLASS/);
    expect(characterSheetExists('__build_loader_1')).toBe(false);
    expect(characterSheetExists('__build_loader_2')).toBe(false);
  });
});

describe('loadBuildSpec with useCompiler: true', () => {
  it('leaves zero staging character sheets behind across success and error paths', () => {
    clearAllCharacterSheets();

    const caster = readValidSpec('outliers/buff_stacking_caster.json');
    const loaded = loadBuildSpec(caster, { useCompiler: true, throwOnError: false });
    expect(loaded.snapshot.name).toBe('Outlier Buff Stacking Caster');

    const observedId = withBuiltCreature(
      caster,
      { useCompiler: true, throwOnError: false },
      ({ creature }) => creature.id,
    );
    expect(characterSheetExists(observedId)).toBe(false);

    expect(() =>
      loadRawBuild(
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

  it('preserves Arcane Surge, Haste, and Fire Shield onAttacked retaliation on outliers/buff_stacking_caster', () => {
    clearAllCharacterSheets();

    const casterSpec = readValidSpec('outliers/buff_stacking_caster.json');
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

    const strikerSpec = readValidSpec('outliers/crit_explosion_striker.json');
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

    const stackerSpec = readValidSpec('outliers/dual_strike_stacker.json');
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

  it('wires Blood Trance self_buff, Battle-Scarred Con >= 4 durability, and Savage Precision Brawn on outliers/stamina_burst', () => {
    clearAllCharacterSheets();

    const burstSpec = readValidSpec('outliers/stamina_burst.json');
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

    const casterSpec = readValidSpec('outliers/buff_stacking_caster.json');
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

describe('species registry, Winged Agility+, and barding', () => {
  it('applies Harpy +1 Dex / -1 Int, Winged Agility +2 (R1-2), and Winged Agility+ +3 (R3+)', () => {
    clearAllCharacterSheets();

    const baseHuman = makeBaseFighterSpec({
      identity: {
        baseClass: 'fighter',
        level: 10,
        size: 'medium',
      },
      archetypes: [{ archetype: 'Harpy', rank: 1 }],
      equipment: { bodyArmor: undefined, weapons: ['greatsword'] },
    });
    const harpyR1 = {
      ...baseHuman,
      identity: { ...baseHuman.identity, species: 'harpy' },
    };
    const harpyR2 = {
      ...harpyR1,
      archetypes: [{ archetype: 'Harpy' as const, rank: 2 }],
    };
    const harpyR3 = {
      ...harpyR1,
      archetypes: [{ archetype: 'Harpy' as const, rank: 3 }],
    };

    const humanAttrs = withBuiltCreature(baseHuman, { actionMode: 'fallback' }, ({ creature }) => ({
      dex: creature.dexterity,
      int: creature.intelligence,
      armor: creature.armor_defense,
    }));
    const r1Attrs = withBuiltCreature(harpyR1, { actionMode: 'fallback' }, ({ creature }) => ({
      dex: creature.dexterity,
      int: creature.intelligence,
      armor: creature.armor_defense,
    }));
    const r2Attrs = withBuiltCreature(harpyR2, { actionMode: 'fallback' }, ({ creature }) => ({
      armor: creature.armor_defense,
    }));
    const r3Attrs = withBuiltCreature(harpyR3, { actionMode: 'fallback' }, ({ creature }) => ({
      armor: creature.armor_defense,
    }));

    expect(r1Attrs.dex).toBe(humanAttrs.dex + 1);
    expect(r1Attrs.int).toBe(humanAttrs.int - 1);
    // Unarmored Harpy gains +1 from Dex (2 -> 3) plus +2 (Winged Agility) or +3 (Winged Agility+).
    expect(r1Attrs.armor).toBe(humanAttrs.armor + 1 + 2);
    expect(r2Attrs.armor).toBe(humanAttrs.armor + 1 + 2);
    expect(r3Attrs.armor).toBe(humanAttrs.armor + 1 + 3);
  });

  it('applies -1 barding penalty for species with usesBarding wearing body armor', () => {
    clearAllCharacterSheets();

    const armoredNoSpecies = makeBaseFighterSpec({
      archetypes: [{ archetype: 'Harpy', rank: 1 }],
      equipment: { bodyArmor: 'mail shirt', weapons: ['greatsword'] },
    });
    const armoredHarpy = {
      ...armoredNoSpecies,
      identity: { ...armoredNoSpecies.identity, species: 'harpy' },
    };
    const unarmoredHarpy = {
      ...armoredHarpy,
      equipment: { bodyArmor: undefined, weapons: ['greatsword'] },
    };

    const noSpeciesArmor = withBuiltCreature(
      armoredNoSpecies,
      { actionMode: 'fallback' },
      ({ creature }) => creature.armor_defense,
    );
    const harpyArmored = withBuiltCreature(
      armoredHarpy,
      { actionMode: 'fallback' },
      ({ creature }) => creature.armor_defense,
    );
    const harpyUnarmored = withBuiltCreature(
      unarmoredHarpy,
      { actionMode: 'fallback' },
      ({ creature }) => ({
        armor: creature.armor_defense,
        bodyArmorDef: creature.body_armor_defense,
      }),
    );

    // Armored Harpy (mail shirt, light armor) gets +1 (Dex 2 -> 3) + 2 (Winged Agility) - 1 (barding) = +2.
    expect(harpyArmored).toBe(noSpeciesArmor + 2);
    expect(harpyUnarmored.bodyArmorDef ?? 0).toBe(0);
  });

  it('applies Dwarf +1 Con, +1 Wil, -1 Dex and Slow and Steady armor-speed offset', () => {
    clearAllCharacterSheets();

    const baseNoSpecies = makeBaseFighterSpec({
      identity: { baseClass: 'fighter', level: 10, size: 'medium' },
      equipment: { bodyArmor: 'breastplate', weapons: ['heavy pick'] },
    });
    const dwarfSpec = {
      ...baseNoSpecies,
      identity: { ...baseNoSpecies.identity, species: 'dwarf' },
    };

    const baseStats = withBuiltCreature(
      baseNoSpecies,
      { actionMode: 'fallback' },
      ({ creature }) => ({
        con: creature.constitution,
        wil: creature.willpower,
        dex: creature.dexterity,
        speed: creature.speed,
        bodyArmorSpeed: creature.body_armor_speed ?? 0,
      }),
    );
    const dwarfStats = withBuiltCreature(dwarfSpec, { actionMode: 'fallback' }, ({ creature }) => ({
      con: creature.constitution,
      wil: creature.willpower,
      dex: creature.dexterity,
      speed: creature.speed,
    }));

    expect(dwarfStats.con).toBe(baseStats.con + 1);
    expect(dwarfStats.wil).toBe(baseStats.wil + 1);
    expect(dwarfStats.dex).toBe(baseStats.dex - 1);
    expect(baseStats.bodyArmorSpeed).toBe(-10);
    // Dwarf gets -10 from Slow and Steady plus +10 armor offset = 20 (same as base with breastplate).
    expect(dwarfStats.speed).toBe(20);
  });

  it('applies fixed and chosen attribute deltas for Elf, Halfling, Kobold, Orc, Human, and Mixed', () => {
    clearAllCharacterSheets();

    const baseSpec = makeBaseFighterSpec({
      identity: { baseClass: 'fighter', level: 10, size: 'medium' },
      equipment: { bodyArmor: 'mail shirt', weapons: ['greatsword'] },
    });
    const readStats = (spec: CharacterBuildSpec) =>
      withBuiltCreature(spec, { actionMode: 'fallback' }, ({ creature }) => ({
        str: creature.strength,
        dex: creature.dexterity,
        con: creature.constitution,
        int: creature.intelligence,
        per: creature.perception,
        wil: creature.willpower,
        reflex: creature.reflex,
        mental: creature.mental,
        mundanePower: creature.mundane_power,
        magicalPower: creature.magical_power,
        durability: creature.durability,
      }));

    const base = readStats(baseSpec);

    const elf = readStats({
      ...baseSpec,
      identity: {
        ...baseSpec.identity,
        species: 'elf',
        speciesAttributeChoices: { perception: 1 },
      },
    });
    expect(elf.con).toBe(base.con - 1);
    expect(elf.per).toBe(base.per + 1);

    const halfling = readStats({
      ...baseSpec,
      identity: {
        ...baseSpec.identity,
        species: 'halfling',
        speciesAttributeChoices: { willpower: 1 },
      },
    });
    expect(halfling.str).toBe(base.str - 1);
    expect(halfling.wil).toBe(base.wil + 1);
    expect(halfling.reflex).toBe(base.reflex + 1);
    // Wil 1 -> 2 adds +1 Mental, plus Stout-Hearted adds +1 Mental.
    expect(halfling.mental).toBe(base.mental + 2);

    const kobold = readStats({
      ...baseSpec,
      identity: {
        ...baseSpec.identity,
        species: 'kobold',
        speciesAttributeChoices: { intelligence: 1 },
      },
    });
    expect(kobold.str).toBe(base.str - 1);
    expect(kobold.int).toBe(base.int + 1);
    // Str -1 cancels Draconic Power +1 mundane_power; Int 0 -> 1 stays <= Wil 1 so only Draconic Power +1 raises magical_power.
    expect(kobold.mundanePower).toBe(base.mundanePower);
    expect(kobold.magicalPower).toBe(base.magicalPower + 1);
    expect(kobold.durability).toBe(base.durability + 1);

    const orc = readStats({
      ...baseSpec,
      identity: {
        ...baseSpec.identity,
        species: 'orc',
        speciesAttributeChoices: { intelligence: -1 },
      },
    });
    expect(orc.str).toBe(base.str + 1);
    expect(orc.int).toBe(base.int - 1);

    // Human with omitted speciesAttributeChoices emits zero warning and zero attribute delta.
    const humanLoaded = loadBuildSpec(
      { ...baseSpec, identity: { ...baseSpec.identity, species: 'human' } },
      { throwOnError: false },
    );
    expect(humanLoaded.diagnostics.some((d) => d.code === 'UNKNOWN_SPECIES')).toBe(false);
    expect(
      readStats({ ...baseSpec, identity: { ...baseSpec.identity, species: 'human' } }),
    ).toEqual(base);

    const mixed = readStats({
      ...baseSpec,
      identity: {
        ...baseSpec.identity,
        species: 'mixed',
        speciesAttributeChoices: { strength: 1, intelligence: -1 },
      },
    });
    expect(mixed.str).toBe(base.str + 1);
    expect(mixed.int).toBe(base.int - 1);
  });

  it('applies uncommon species attributes, barding, passives, and tag defenses', () => {
    clearAllCharacterSheets();

    const baseSpec = makeBaseFighterSpec({
      identity: { baseClass: 'fighter', level: 10, size: 'medium' },
      equipment: { bodyArmor: 'mail shirt', weapons: ['greatsword'] },
    });
    const readStats = (spec: CharacterBuildSpec) => {
      const loaded = loadBuildSpec(spec, { actionMode: 'fallback' });
      const stats = withBuiltCreature(spec, { actionMode: 'fallback' }, ({ creature }) => ({
        str: creature.strength,
        dex: creature.dexterity,
        con: creature.constitution,
        int: creature.intelligence,
        per: creature.perception,
        wil: creature.willpower,
        armor: creature.armor_defense,
        mental: creature.mental,
        maxStamina: creature.maximum_stamina,
        speed: creature.speed,
      }));
      return {
        ...stats,
        immunities: [...loaded.snapshot.tagDefenses.immune],
        resistances: [...loaded.snapshot.tagDefenses.resistant],
        vulnerabilities: [...loaded.snapshot.tagDefenses.vulnerable],
      };
    };

    const base = readStats(baseSpec);

    const automaton = readStats({
      ...baseSpec,
      identity: {
        ...baseSpec.identity,
        species: 'automaton',
        speciesAttributeChoices: { intelligence: 1 },
      },
    });
    expect(automaton.dex).toBe(base.dex - 1);
    expect(automaton.int).toBe(base.int + 1);
    expect(automaton.immunities).toEqual(expect.arrayContaining(['life', 'poison']));

    const dragon = readStats({
      ...baseSpec,
      identity: {
        ...baseSpec.identity,
        species: 'dragon',
        speciesAttributeChoices: { willpower: 1 },
      },
    });
    expect(dragon.str).toBe(base.str - 1);
    expect(dragon.wil).toBe(base.wil + 1);
    // Draconic Scales (+2) - barding (-1) = +1 over base.
    expect(dragon.armor).toBe(base.armor + 1);
    expect(dragon.speed).toBe(base.speed + 10);

    const dryaidi = readStats({
      ...baseSpec,
      identity: { ...baseSpec.identity, species: 'dryaidi' },
    });
    expect(dryaidi.mental).toBe(base.mental + 1);
    expect(dryaidi.maxStamina).toBe(base.maxStamina + 1);

    const oozeborn = readStats({
      ...baseSpec,
      identity: { ...baseSpec.identity, species: 'oozeborn' },
    });
    expect(oozeborn.con).toBe(base.con + 1);
    expect(oozeborn.int).toBe(base.int - 1);
    expect(oozeborn.speed).toBe(base.speed - 10);
    // Defaults to humanoid Mold Body form (no barding penalty).
    expect(oozeborn.armor).toBe(base.armor);
    expect(oozeborn.resistances).toEqual(expect.arrayContaining(['acid', 'poison']));
    expect(oozeborn.vulnerabilities).toContain('earth');

    const forestTroll = readStats({
      ...baseSpec,
      identity: { ...baseSpec.identity, species: 'forest troll' },
    });
    expect(forestTroll.str).toBe(base.str);
    expect(forestTroll.con).toBe(base.con + 1);
    expect(forestTroll.int).toBe(base.int);
    expect(forestTroll.per).toBe(base.per - 1);
    expect(forestTroll.resistances).toContain('poison');
    expect(forestTroll.vulnerabilities).toEqual(expect.arrayContaining(['acid', 'fire']));

    const sapling = readStats({
      ...baseSpec,
      identity: { ...baseSpec.identity, species: 'sapling' },
    });
    expect(sapling.con).toBe(base.con + 1);
    expect(sapling.wil).toBe(base.wil + 1);
    expect(sapling.dex).toBe(base.dex - 1);
    expect(sapling.int).toBe(base.int - 1);
    // Barkskin (+1) - barding (-1) - Dex penalty (-1) = -1 relative to base.
    expect(sapling.armor).toBe(base.armor - 1);
    expect(sapling.speed).toBe(base.speed - 10);
    expect(sapling.vulnerabilities).toContain('fire');

    const untethered = readStats({
      ...baseSpec,
      identity: {
        ...baseSpec.identity,
        species: 'untethered incarnation',
        speciesAttributeChoices: { constitution: 1, strength: -1 },
      },
    });
    expect(untethered.con).toBe(base.con + 1);
    expect(untethered.str).toBe(base.str - 1);
    expect(untethered.armor).toBe(base.armor - 1);
    expect(untethered.resistances).toContain('poison');
  });

  it('emits UNKNOWN_SPECIES warning for unregistered species', () => {
    clearAllCharacterSheets();

    const loaded = loadRawBuild(
      makeBaseFighterSpec({
        identity: { baseClass: 'fighter', level: 10, size: 'medium', species: 'dragonkin' },
      }),
      { throwOnError: false },
    );
    expect(
      loaded.diagnostics.some((d) => d.severity === 'warning' && d.code === 'UNKNOWN_SPECIES'),
    ).toBe(true);
  });

  it('auto-binds unbound strikes to heavy pick over standard shield while keeping shield in weapons', () => {
    clearAllCharacterSheets();

    const loaded = loadBuildSpec(
      makeBaseFighterSpec({
        equipment: {
          bodyArmor: 'mail shirt',
          shield: 'standard shield',
          weapons: ['standard shield', 'heavy pick'],
          weaponMults: [],
        },
        abilities: {
          maneuvers: ['Steady Slam'],
          spells: [],
        },
      }),
    );

    expect(loaded.snapshot.weapons.some((w) => w.name === 'standard shield')).toBe(true);
    const heavyPickIndex = loaded.snapshot.weapons.findIndex((w) => w.name === 'heavy pick');
    expect(heavyPickIndex).toBeGreaterThanOrEqual(0);

    const steadySlam = loaded.snapshot.actions.find(
      (a) => a.kind === 'attack' && a.name === 'Steady Slam',
    );
    expect(steadySlam).toBeDefined();
    if (steadySlam && steadySlam.kind === 'attack') {
      expect(steadySlam.weaponIndex).toBe(heavyPickIndex);
    }
  });

  it('compiles Stanky archetype abilities at rank 4/3 and selects Adaptive Blow (Impact) via action AI', () => {
    clearAllCharacterSheets();

    const stankySpec = readValidSpec('custom/stanky.json');
    const loaded = loadBuildSpec(stankySpec, {
      useCompiler: true,
      throwOnError: false,
      strict: false,
    });
    expect(loaded.compileSummary?.compiledActions).toBe(3);

    const adaptiveImpact = loaded.snapshot.actions.find(
      (a): a is AttackActionSpec => a.kind === 'attack' && a.name === 'Adaptive Blow (Impact)',
    );
    expect(adaptiveImpact).toBeDefined();
    expect(adaptiveImpact?.weaponMultiplier).toBe(3);
    expect(adaptiveImpact?.impactMissThreshold).toBe(5);
    expect(adaptiveImpact?.critAccuracyBonus).toBe(2);

    const disciplined = loaded.snapshot.actions.find(
      (a): a is AttackActionSpec => a.kind === 'attack' && a.name === 'Disciplined Blow',
    );
    expect(disciplined).toBeDefined();
    expect(disciplined?.halfOnMiss).toBe(true);
    expect(disciplined?.cannotExplode).toBe(true);
    expect(disciplined?.extraDamagePowerFactor).toBe(0.5);

    const sentinel = loaded.snapshot.actions.find(
      (a): a is AttackActionSpec => a.kind === 'attack' && a.name === "Sentinel's Challenge",
    );
    expect(sentinel).toBeDefined();
    expect(
      sentinel?.hooks.some(
        (h) => h.effect.kind === 'apply_effect' && h.effect.effectId === 'goaded',
      ),
    ).toBe(true);

    const stock = new StockMonsters();
    addStockLeaders(stock);
    const leaderCreature = stock.getMonsterReadOnly('Stock Elite Leader 10');
    expect(leaderCreature).not.toBeNull();
    const leaderSnapshot = buildSnapshotForCreature(leaderCreature!, 'Enemy');
    const makeRuntimeState = (snap: CombatantSnapshot): CombatantRuntimeState => ({
      hp: snap.maxHp,
      vitalWounds: {
        wounds: [],
        priorNegativeThresholdCount: 0,
        isDying: false,
        isDead: false,
      },
      stamina: { current: snap.maxStamina, effectiveMax: snap.maxStamina, penalty: 0 },
      attunements: [],
      sustainedAbilityNames: [],
      cooldowns: {},
      effects: [],
      rangeBand: 'short',
      engagedWithIds: [],
      turnActions: { standard: true, move: true, minor: true, elite: false },
      bonusAttacksRemaining: 0,
      speedDelta: 0,
      defeated: false,
    });
    const stankySnap = loaded.snapshot;
    const state = {
      round: 1,
      turnOrder: [stankySnap.id, leaderSnapshot.id],
      activeTeam: stankySnap.teamName,
      rng: createSeededRng(42),
      snapshots: {
        [stankySnap.id]: stankySnap,
        [leaderSnapshot.id]: leaderSnapshot,
      },
      combatants: {
        [stankySnap.id]: makeRuntimeState(stankySnap),
        [leaderSnapshot.id]: makeRuntimeState(leaderSnapshot),
      },
      aliveIdsByTeam: {
        [stankySnap.teamName]: [stankySnap.id],
        [leaderSnapshot.teamName]: [leaderSnapshot.id],
      },
      zones: [],
      log: [],
    } as unknown as FightState;
    const best = selectBestAction(state, stankySnap.id, stankySnap.actions, [leaderSnapshot.id]);
    expect(best?.action.name).toBe('Adaptive Blow (Impact)');
  });
});
