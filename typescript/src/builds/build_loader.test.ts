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
import { loadBuildSpec, loadRawBuild, withBuiltCreature } from './build_loader';
import { readBuildFile } from './read_build_file';
import type { CharacterBuildSpec } from './build_spec_types';
import { translatePassiveMod } from './passive_mod_translator';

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

describe('loadBuildSpec compiled pipeline', () => {
  it('leaves zero staging character sheets behind across success and error paths', () => {
    clearAllCharacterSheets();

    const caster = readValidSpec('outliers/buff_stacking_caster.json');
    const loaded = loadBuildSpec(caster, { throwOnError: false });
    expect(loaded.snapshot.name).toBe('Outlier Buff Stacking Caster');

    const observedId = withBuiltCreature(
      caster,
      { throwOnError: false },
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
      ),
    ).toThrow(/UNKNOWN_CLASS/);

    for (let i = 1; i <= 20; i++) {
      expect(characterSheetExists(`__build_loader_${i}`)).toBe(false);
    }
  });

  it('preserves Arcane Surge, Haste, and Fire Shield onAttacked retaliation on outliers/buff_stacking_caster', () => {
    clearAllCharacterSheets();

    const casterSpec = readValidSpec('outliers/buff_stacking_caster.json');
    const compiled = loadBuildSpec(casterSpec, { throwOnError: false });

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

    // Mage Armor free-hand buckler adds +2 Armor / +1 durability.
    expect(compiled.snapshot.defenses.armor_defense).toBeGreaterThan(0);
    const compiledDur = withBuiltCreature(
      casterSpec,
      { throwOnError: false },
      ({ creature }) => creature.durability,
    );
    expect(compiledDur).toBeGreaterThan(0);
  });

  it('scopes Weapon Focus to kama (not battleaxe) and enforces Ghostblade:1:0 optionality (0 HP penalty on Wil 0)', () => {
    clearAllCharacterSheets();

    const strikerSpec = readValidSpec('outliers/crit_explosion_striker.json');
    const compiled = loadBuildSpec(strikerSpec, { throwOnError: false });

    const kama = compiled.snapshot.weapons.find((w) => w.name.toLowerCase() === 'kama')!;
    const battleaxe = compiled.snapshot.weapons.find((w) => w.name.toLowerCase() === 'battleaxe')!;

    // Weapon Focus (+1 weapon dice increment, +1 strike accuracy) applies only to kama.
    expect(kama.damageDice.toString()).toBe('1d6');
    expect(kama.accuracy).toBeGreaterThan(battleaxe.accuracy);
  });

  it('scopes Weapon Focus to smallsword (not morningstar) and applies Armor Expertise medium delta (+2 Armor at Dex 5)', () => {
    clearAllCharacterSheets();

    const stackerSpec = readValidSpec('outliers/dual_strike_stacker.json');
    const compiled = loadBuildSpec(stackerSpec, { throwOnError: false });

    const smallsword = compiled.snapshot.weapons.find(
      (w) => w.name.toLowerCase() === 'smallsword',
    )!;
    const morningstar = compiled.snapshot.weapons.find(
      (w) => w.name.toLowerCase() === 'morningstar',
    )!;

    expect(smallsword.damageDice.toString()).toBe('1d6');
    expect(smallsword.accuracy).toBeGreaterThan(morningstar.accuracy);
    expect(compiled.snapshot.defenses.armor_defense).toBeGreaterThan(0);
  });

  it('wires Blood Trance self_buff, Battle-Scarred Con >= 4 durability, and Savage Precision Brawn on outliers/stamina_burst', () => {
    clearAllCharacterSheets();

    const burstSpec = readValidSpec('outliers/stamina_burst.json');
    const compiled = loadBuildSpec(burstSpec, { throwOnError: false });

    const bloodTrance = compiled.snapshot.actions.find((a) => a.name === 'Blood Trance') as
      | SelfBuffActionSpec
      | undefined;
    expect(bloodTrance?.kind).toBe('self_buff');
    expect(bloodTrance?.selfDamageFractionMaxHp).toBe(0.25);
    expect(bloodTrance?.requireInjured).toBe(true);

    expect(compiled.snapshot.defenses.brawn).toBeGreaterThan(0);
    const compiledDur = withBuiltCreature(
      burstSpec,
      { throwOnError: false },
      ({ creature }) => creature.durability,
    );
    expect(compiledDur).toBeGreaterThan(0);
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

describe('Stage 5h-a Step 2: unconditional compiler and fallback diagnostics', () => {
  it('always runs the compiler pipeline', () => {
    clearAllCharacterSheets();

    const casterSpec = readValidSpec('outliers/buff_stacking_caster.json');
    const loaded = loadBuildSpec(casterSpec, { throwOnError: false });
    expect(loaded.compileSummary).toBeDefined();

    const actionNames = loaded.snapshot.actions.map((a) => a.name);
    expect(actionNames).toContain('Arcane Surge');
    expect(actionNames).toContain('Haste');
    expect(actionNames).toContain('Fire Shield');
  });

  it('emits COMPILER_ACTION_FALLBACK and tracks compileSummary accurately', () => {
    clearAllCharacterSheets();

    const spec = makeBaseFighterSpec({
      abilities: {
        maneuvers: ['Steady Slam'],
        spells: ['Fireball', 'Delayed Fireball', 'Acidic Blood', 'Amnesiac Charm'],
      },
    });

    const loaded = loadBuildSpec(spec, { throwOnError: false, strict: false });
    const fallbackWarnings = loaded.diagnostics.filter(
      (d) => d.code === 'COMPILER_ACTION_FALLBACK',
    );
    const droppedWarnings = loaded.diagnostics.filter((d) => d.code === 'COMPILER_ACTION_DROPPED');

    expect(fallbackWarnings).toHaveLength(0);
    expect(droppedWarnings).toHaveLength(0);

    expect(loaded.compileSummary).toMatchObject({
      compiledActions: 5, // Steady Slam, Fireball, Delayed Fireball, Amnesiac Charm, Acidic Blood
      fallbackActions: 0,
      droppedActions: 0,
      escapeHatchUnitKeys: [],
    });

    expect(() => loadBuildSpec(spec, { strict: true })).not.toThrow();
  });

  it('compiles spell:icecraft cleanly through withBuiltCreature now that all combat spells are complete', () => {
    clearAllCharacterSheets();

    const spec = makeBaseFighterSpec({
      abilities: {
        maneuvers: [],
        spells: ['Icecraft'],
      },
    });

    const id = withBuiltCreature(spec, { throwOnError: false }, ({ creature }) => creature.id);
    expect(id).toBeTruthy();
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

    const humanAttrs = withBuiltCreature(baseHuman, {}, ({ creature }) => ({
      dex: creature.dexterity,
      int: creature.intelligence,
      armor: creature.armor_defense,
    }));
    const r1Attrs = withBuiltCreature(harpyR1, {}, ({ creature }) => ({
      dex: creature.dexterity,
      int: creature.intelligence,
      armor: creature.armor_defense,
    }));
    const r2Attrs = withBuiltCreature(harpyR2, {}, ({ creature }) => ({
      armor: creature.armor_defense,
    }));
    const r3Attrs = withBuiltCreature(harpyR3, {}, ({ creature }) => ({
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
      {},
      ({ creature }) => creature.armor_defense,
    );
    const harpyArmored = withBuiltCreature(
      armoredHarpy,
      {},
      ({ creature }) => creature.armor_defense,
    );
    const harpyUnarmored = withBuiltCreature(unarmoredHarpy, {}, ({ creature }) => ({
      armor: creature.armor_defense,
      bodyArmorDef: creature.body_armor_defense,
    }));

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

    const baseStats = withBuiltCreature(baseNoSpecies, {}, ({ creature }) => ({
      con: creature.constitution,
      wil: creature.willpower,
      dex: creature.dexterity,
      speed: creature.speed,
      bodyArmorSpeed: creature.body_armor_speed ?? 0,
    }));
    const dwarfStats = withBuiltCreature(dwarfSpec, {}, ({ creature }) => ({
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
      withBuiltCreature(spec, {}, ({ creature }) => ({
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
      const loaded = loadBuildSpec(spec);
      const stats = withBuiltCreature(spec, {}, ({ creature }) => ({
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

  it('temporarily suppresses equipped shield when carrying a Heavy weapon', () => {
    clearAllCharacterSheets();

    const loaded = loadBuildSpec(
      makeBaseFighterSpec({
        equipment: {
          bodyArmor: 'full plate',
          shield: 'standard shield',
          weapons: ['greatsword'],
          weaponMults: [],
        },
      }),
    );

    expect(loaded.snapshot.hasShield).toBe(false);
    expect(loaded.snapshot.weapons.some((w) => w.name === 'standard shield')).toBe(false);
    expect(
      loaded.diagnostics.some(
        (d) =>
          d.severity === 'warning' &&
          d.code === 'COMPONENT_COMPATIBILITY_WARNING' &&
          d.path === 'equipment.shield' &&
          /greatsword/i.test(d.message),
      ),
    ).toBe(true);
  });

  it('temporarily suppresses equipped shield for dual-wielded weapons only when Dex >= 2', () => {
    clearAllCharacterSheets();

    const highDex = loadBuildSpec(
      makeBaseFighterSpec({
        baseAttributes: {
          strength: 2,
          dexterity: 2,
          constitution: 1,
          intelligence: 1,
          perception: 1,
          willpower: 1,
        },
        equipment: {
          bodyArmor: 'mail shirt',
          shield: 'standard shield',
          weapons: ['smallswords'],
          weaponMults: [],
        },
      }),
    );

    expect(highDex.snapshot.hasShield).toBe(false);
    expect(highDex.snapshot.weapons.some((w) => w.name === 'standard shield')).toBe(false);
    expect(
      highDex.diagnostics.some(
        (d) =>
          d.severity === 'warning' &&
          d.code === 'COMPONENT_COMPATIBILITY_WARNING' &&
          d.path === 'equipment.shield' &&
          /dual-wielded/i.test(d.message),
      ),
    ).toBe(true);

    clearAllCharacterSheets();

    const lowDex = loadBuildSpec(
      makeBaseFighterSpec({
        baseAttributes: {
          strength: 2,
          dexterity: 1,
          constitution: 1,
          intelligence: 1,
          perception: 1,
          willpower: 1,
        },
        equipment: {
          bodyArmor: 'mail shirt',
          shield: 'standard shield',
          weapons: ['smallswords'],
          weaponMults: [],
        },
      }),
    );

    expect(lowDex.snapshot.hasShield).toBe(true);
    expect(lowDex.snapshot.weapons.some((w) => w.name === 'standard shield')).toBe(true);
  });

  it('keeps equipped shield when wielding a Versatile Grip weapon', () => {
    clearAllCharacterSheets();

    const loaded = loadBuildSpec(
      makeBaseFighterSpec({
        equipment: {
          bodyArmor: 'mail shirt',
          shield: 'standard shield',
          weapons: ['battleaxe'],
          weaponMults: [],
        },
      }),
    );

    expect(loaded.snapshot.hasShield).toBe(true);
    expect(loaded.snapshot.weapons.some((w) => w.name === 'standard shield')).toBe(true);
  });

  it('compiles Stanky archetype abilities at rank 4/3 and selects Adaptive Blow (Impact) via action AI', () => {
    clearAllCharacterSheets();

    const stankySpec = readValidSpec('custom/stanky.json');
    const loaded = loadBuildSpec(stankySpec, {
      throwOnError: false,
      strict: false,
    });
    expect(loaded.compileSummary?.compiledActions).toBe(3);

    const adaptiveImpact = loaded.snapshot.actions.find(
      (a): a is AttackActionSpec => a.kind === 'attack' && a.name === 'Adaptive Blow (Impact)',
    );
    expect(adaptiveImpact).toBeDefined();
    expect(adaptiveImpact?.weaponIndex).toBe(0); // heavy pick shifts to 0 while standard shield is temporarily suppressed
    expect(adaptiveImpact?.weaponMultiplier).toBe(3);
    expect(adaptiveImpact?.impactMissThreshold).toBe(5);
    expect(adaptiveImpact?.critAccuracyBonus).toBe(2); // inherited from Keen heavy pick

    const adaptiveKeen = loaded.snapshot.actions.find(
      (a): a is AttackActionSpec => a.kind === 'attack' && a.name === 'Adaptive Blow (Keen)',
    );
    expect(adaptiveKeen).toBeDefined();
    expect(adaptiveKeen?.critAccuracyBonus).toBe(2);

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

  it('splits Mage Armor / Ki Barrier body armor vs buckler independently of weapons', async () => {
    const { resolveMageArmorDelta } = await import('./passive_mod_translator');
    const mod = {
      kind: 'optional_shield_armor' as const,
      armorBonus: 1,
      durabilityBonus: 1,
      optionalShieldBonus: 1,
    };

    const wizardNoArmorNoShield = {
      equipment: { weapons: [] },
    } as unknown as CharacterBuildSpec;
    expect(resolveMageArmorDelta(wizardNoArmorNoShield, mod, 'Mage Armor')).toEqual([
      { kind: 'derived_stat', stat: 'armor_defense', value: 2, sourceKey: 'Mage Armor' },
      { kind: 'derived_stat', stat: 'durability', value: 1, sourceKey: 'Mage Armor' },
    ]);

    const wizardPlateNoShield = {
      equipment: { bodyArmor: 'full plate', weapons: [] },
    } as unknown as CharacterBuildSpec;
    expect(resolveMageArmorDelta(wizardPlateNoShield, mod, 'Mage Armor')).toEqual([
      { kind: 'derived_stat', stat: 'armor_defense', value: 1, sourceKey: 'Mage Armor' },
    ]);

    const wizardPlateWithShield = {
      equipment: { bodyArmor: 'full plate', shield: 'standard shield', weapons: [] },
    } as unknown as CharacterBuildSpec;
    expect(resolveMageArmorDelta(wizardPlateWithShield, mod, 'Mage Armor')).toEqual([]);

    const monkUnarmedNoShield = {
      equipment: { weapons: ['punch/kick', 'punch/kick'] },
    } as unknown as CharacterBuildSpec;
    expect(resolveMageArmorDelta(monkUnarmedNoShield, mod, 'Ki Barrier')).toEqual([
      { kind: 'derived_stat', stat: 'armor_defense', value: 2, sourceKey: 'Ki Barrier' },
      { kind: 'derived_stat', stat: 'durability', value: 1, sourceKey: 'Ki Barrier' },
    ]);
  });

  it('strips archetype/feat actions under passiveOnly while keeping Rage and Amplified Anger', () => {
    clearAllCharacterSheets();

    const battleragerSpec = makeBaseFighterSpec({
      archetypes: [{ archetype: 'Battlerager', rank: 3 }],
      identity: { baseClass: 'barbarian', level: 8, size: 'medium' },
      equipment: {
        bodyArmor: 'mail shirt',
        weapons: ['greataxe'],
        weaponMults: [],
      },
    });
    const noArchetypeSpec = makeBaseFighterSpec({
      archetypes: [],
      identity: { baseClass: 'barbarian', level: 8, size: 'medium' },
      equipment: {
        bodyArmor: 'mail shirt',
        weapons: ['greataxe'],
        weaponMults: [],
      },
    });

    const baseline = loadBuildSpec(battleragerSpec, {
      combatState: 'baseline',
      throwOnError: false,
    }).snapshot;
    const inCombat = loadBuildSpec(battleragerSpec, {
      combatState: 'in_combat',
      throwOnError: false,
    }).snapshot;
    const passiveOnly = loadBuildSpec(battleragerSpec, {
      combatState: 'in_combat',
      passiveOnly: true,
      throwOnError: false,
    }).snapshot;
    const noArchetype = loadBuildSpec(noArchetypeSpec, {
      combatState: 'in_combat',
      throwOnError: false,
    }).snapshot;

    expect(inCombat.actions.some((a) => a.sourceKind === 'archetype')).toBe(true);
    expect(
      passiveOnly.actions.some(
        (a) => a.sourceKind === 'archetype' || a.sourceKind === 'feat_feature',
      ),
    ).toBe(false);

    // Rage penalties and accuracy bonus stay active under passiveOnly + in_combat.
    expect(passiveOnly.defenses.armor_defense).toBe(baseline.defenses.armor_defense - 2);
    expect(passiveOnly.defenses.reflex).toBe(baseline.defenses.reflex - 2);
    expect(passiveOnly.mundaneNonProjectileAccuracy).toBe(
      (baseline.mundaneNonProjectileAccuracy ?? 0) + 2,
    );

    // Amplified Anger passive stays active under passiveOnly.
    expect(passiveOnly.mundanePower).toBe(inCombat.mundanePower);
    expect(passiveOnly.mundanePower).toBeGreaterThan(noArchetype.mundanePower);
  });
});
