import { describe, expect, it } from 'vitest';
import type { Creature } from '@src/character_sheet/creature';
import { clearAllCharacterSheets } from '@src/character_sheet/current_character_sheet';
import { loadBuildSpec, withLoadedBuild } from './build_loader';
import type { CharacterBuildSpec } from './build_spec_types';
import type { AttackActionSpec } from '@src/combat/combat_types';
import { resolveSanctifiedGarbDelta } from './compiler_adapter';
import { readBuildFile } from './read_build_file';
import { getSpeciesDefinition } from './species_registry';

function makeSpec(overrides: Partial<CharacterBuildSpec> = {}): CharacterBuildSpec {
  return {
    schemaVersion: 1,
    name: 'Loonette Test',
    source: 'authored',
    identity: {
      baseClass: 'monk',
      level: 10,
      size: 'medium',
      alignment: 'neutral',
      origin: 'natural',
      creatureTypes: ['humanoid'],
      elite: false,
    },
    baseAttributes: {
      strength: 2,
      dexterity: 4,
      constitution: 2,
      intelligence: 0,
      perception: 2,
      willpower: 3,
    },
    attributeScaling: {},
    archetypes: [],
    feats: [],
    equipment: {
      weapons: ['greatsword'],
      weaponMults: [],
    },
    abilities: {
      maneuvers: [],
      spells: [],
    },
    ...overrides,
  };
}

function makeFakeCreature(bodyArmorDefense?: number, bodyArmorDurability?: number): Creature {
  return {
    body_armor_defense: bodyArmorDefense,
    body_armor_durability: bodyArmorDurability,
  } as unknown as Creature;
}

describe('resolveSanctifiedGarbDelta', () => {
  const sourceKey = 'feat_feature:Ascetic:1:3';
  const harpy = getSpeciesDefinition('harpy');

  it('computes unarmored Sanctified Garb without barding and with harpy barding', () => {
    const spec = makeSpec({ identity: { ...makeSpec().identity, level: 10 } });
    const unarmored = makeFakeCreature(undefined, undefined);

    expect(resolveSanctifiedGarbDelta(spec, undefined, unarmored, 10, sourceKey)).toEqual([
      { kind: 'derived_stat', stat: 'armor_defense', value: 2, sourceKey },
      { kind: 'derived_stat', stat: 'durability', value: 1, sourceKey },
    ]);

    expect(resolveSanctifiedGarbDelta(spec, harpy, unarmored, 10, sourceKey)).toEqual([
      { kind: 'derived_stat', stat: 'armor_defense', value: 1, sourceKey },
      { kind: 'derived_stat', stat: 'durability', value: 1, sourceKey },
    ]);
  });

  it('counts only active sanctified garb attunements (0 vs 3 active + 1 inactive)', () => {
    const unarmored = makeFakeCreature(0, 0);
    const baseSpec = makeSpec({
      equipment: {
        weapons: [],
        attunements: [],
      },
    });
    expect(resolveSanctifiedGarbDelta(baseSpec, undefined, unarmored, 10, sourceKey)).toEqual([
      { kind: 'derived_stat', stat: 'armor_defense', value: 2, sourceKey },
      { kind: 'derived_stat', stat: 'durability', value: 1, sourceKey },
    ]);

    const attunedSpec = makeSpec({
      equipment: {
        weapons: [],
        attunements: [
          { name: 'Sanctified Garb', deep: false, active: true },
          { name: 'sanctified garb', deep: false, active: true },
          { name: '  Sanctified Garb  ', deep: false, active: true },
          { name: 'Sanctified Garb', deep: false, active: false },
          { name: 'Other Effect', deep: false, active: true },
        ],
      },
    });
    expect(resolveSanctifiedGarbDelta(attunedSpec, undefined, unarmored, 10, sourceKey)).toEqual([
      { kind: 'derived_stat', stat: 'armor_defense', value: 2, sourceKey },
      { kind: 'derived_stat', stat: 'durability', value: 7, sourceKey },
    ]);
  });

  it('scales garb defense at level 12 and attunement durability at level 18', () => {
    const unarmored = makeFakeCreature(undefined, undefined);
    const attunedSpec = makeSpec({
      equipment: {
        weapons: [],
        attunements: [
          { name: 'Sanctified Garb', deep: false, active: true },
          { name: 'Sanctified Garb', deep: false, active: true },
        ],
      },
    });

    // Level 12: raw defense 3 (barding -> 2), durability 1 + 2*2 = 5
    expect(resolveSanctifiedGarbDelta(attunedSpec, undefined, unarmored, 12, sourceKey)).toEqual([
      { kind: 'derived_stat', stat: 'armor_defense', value: 3, sourceKey },
      { kind: 'derived_stat', stat: 'durability', value: 5, sourceKey },
    ]);
    expect(resolveSanctifiedGarbDelta(attunedSpec, harpy, unarmored, 12, sourceKey)).toEqual([
      { kind: 'derived_stat', stat: 'armor_defense', value: 2, sourceKey },
      { kind: 'derived_stat', stat: 'durability', value: 5, sourceKey },
    ]);

    // Level 18: raw defense 3, durability 1 + 2*3 = 7
    expect(resolveSanctifiedGarbDelta(attunedSpec, undefined, unarmored, 18, sourceKey)).toEqual([
      { kind: 'derived_stat', stat: 'armor_defense', value: 3, sourceKey },
      { kind: 'derived_stat', stat: 'durability', value: 7, sourceKey },
    ]);
  });

  it('places attunement durability inside max() against worn body armor', () => {
    const armorDef = 3;
    const armorDur = 6;
    const armored = makeFakeCreature(armorDef, armorDur);

    // 2 active attunements at L10 => garbDur = 5 < armorDur (6) => no durability delta
    const lowAttuneSpec = makeSpec({
      equipment: {
        weapons: [],
        bodyArmor: 'mail shirt',
        attunements: [
          { name: 'Sanctified Garb', deep: false, active: true },
          { name: 'Sanctified Garb', deep: false, active: true },
        ],
      },
    });
    expect(resolveSanctifiedGarbDelta(lowAttuneSpec, undefined, armored, 10, sourceKey)).toEqual(
      [],
    );

    // 3 active attunements at L10 => garbDur = 7 > armorDur (6) => +1 durability delta
    const highAttuneSpec = makeSpec({
      equipment: {
        weapons: [],
        bodyArmor: 'mail shirt',
        attunements: [
          { name: 'Sanctified Garb', deep: false, active: true },
          { name: 'Sanctified Garb', deep: false, active: true },
          { name: 'Sanctified Garb', deep: false, active: true },
        ],
      },
    });
    expect(resolveSanctifiedGarbDelta(highAttuneSpec, undefined, armored, 10, sourceKey)).toEqual([
      { kind: 'derived_stat', stat: 'durability', value: 1, sourceKey },
    ]);
  });

  it('applies only a single -1 barding penalty when a harpy wears body armor with Ascetic', () => {
    clearAllCharacterSheets();
    const baseIdentity = { ...makeSpec().identity, species: 'harpy', level: 10 };

    const armoredHarpyNoAscetic = loadBuildSpec(
      makeSpec({
        identity: baseIdentity,
        equipment: { bodyArmor: 'mail shirt', weapons: [] },
        feats: [],
      }),
    );

    const armoredHarpyWithAscetic = loadBuildSpec(
      makeSpec({
        identity: baseIdentity,
        equipment: { bodyArmor: 'mail shirt', weapons: [] },
        feats: [{ name: 'Ascetic' }],
      }),
    );

    // Mail shirt has defense 1 (barding -> 0); Sanctified Garb has defense 2 (barding -> 1),
    // so max(0, 1) = 1 gives a single -1 barding penalty (no double-penalty: 14 vs 13, not 12).
    expect(armoredHarpyWithAscetic.snapshot.defenses.armor_defense).toBe(
      armoredHarpyNoAscetic.snapshot.defenses.armor_defense + 1,
    );
  });
});

describe('Weapon Focus subChoice inference', () => {
  it('infers subChoice for a single equipped weapon, skips for multiple, and honors explicit subChoice', () => {
    clearAllCharacterSheets();

    const singleInferred = loadBuildSpec(
      makeSpec({
        feats: [{ name: 'Weapon Focus' }],
        equipment: { weapons: ['greatsword'] },
      }),
    );
    const singleBaseline = loadBuildSpec(
      makeSpec({
        feats: [],
        equipment: { weapons: ['greatsword'] },
      }),
    );
    expect(singleInferred.snapshot.weapons[0].accuracy).toBe(
      singleBaseline.snapshot.weapons[0].accuracy + 1,
    );

    const multiNoInference = loadBuildSpec(
      makeSpec({
        feats: [{ name: 'Weapon Focus' }],
        equipment: { weapons: ['kama', 'battleaxe'] },
      }),
    );
    const multiBaseline = loadBuildSpec(
      makeSpec({
        feats: [],
        equipment: { weapons: ['kama', 'battleaxe'] },
      }),
    );
    expect(multiNoInference.snapshot.weapons[0].accuracy).toBe(
      multiBaseline.snapshot.weapons[0].accuracy,
    );
    expect(multiNoInference.snapshot.weapons[1].accuracy).toBe(
      multiBaseline.snapshot.weapons[1].accuracy,
    );

    const multiExplicit = loadBuildSpec(
      makeSpec({
        feats: [{ name: 'Weapon Focus', subChoice: 'battleaxe' }],
        equipment: { weapons: ['kama', 'battleaxe'] },
      }),
    );
    expect(multiExplicit.snapshot.weapons[0].accuracy).toBe(
      multiBaseline.snapshot.weapons[0].accuracy,
    );
    expect(multiExplicit.snapshot.weapons[1].accuracy).toBe(
      multiBaseline.snapshot.weapons[1].accuracy + 1,
    );
  });
});

describe('combatState in_combat and scoped Rage', () => {
  it('ignores Rage in baseline and applies -2 armor/reflex and +2 mundaneNonProjectileAccuracy in_combat', () => {
    clearAllCharacterSheets();

    const spec = makeSpec({
      archetypes: [{ archetype: 'Battlerager', rank: 3 }],
      equipment: { weapons: ['greatsword'] },
    });

    const baseline = loadBuildSpec(spec, { combatState: 'baseline' });
    const inCombat = loadBuildSpec(spec, { combatState: 'in_combat' });

    expect(baseline.snapshot.mundaneNonProjectileAccuracy ?? 0).toBe(0);
    expect(inCombat.snapshot.mundaneNonProjectileAccuracy).toBe(2);
    expect(inCombat.snapshot.baseAccuracy).toBe(baseline.snapshot.baseAccuracy);
    expect(inCombat.snapshot.brawlingAccuracy).toBe(baseline.snapshot.brawlingAccuracy);
    expect(inCombat.snapshot.defenses.armor_defense).toBe(
      baseline.snapshot.defenses.armor_defense - 2,
    );
    expect(inCombat.snapshot.defenses.reflex).toBe(baseline.snapshot.defenses.reflex - 2);
  });
});

describe('loonette.json integration', () => {
  it('matches §1 baseline and in_combat acceptance criteria', () => {
    clearAllCharacterSheets();

    const entry = readBuildFile('custom/loonette.json', { throwOnError: false });
    expect(entry.spec).not.toBeNull();

    const baseline = withLoadedBuild(
      entry.spec!,
      { combatState: 'baseline', actionMode: 'fallback', throwOnError: false },
      ({ creature, loaded }) => ({
        dexterity: creature.dexterity,
        intelligence: creature.intelligence,
        mundane_power: creature.mundane_power,
        durability: creature.durability,
        hit_points_max: creature.hit_points,
        armor_defense: creature.armor_defense,
        reflex: creature.reflex,
        brawn: creature.brawn,
        fortitude: creature.fortitude,
        mental: creature.mental,
        accuracy: creature.accuracy,
        brawling_accuracy: creature.brawling_accuracy,
        weapon_dice_increment: creature.weapon_dice_increment,
        diagnostics: loaded.diagnostics,
        augmentMetadata: loaded.augmentMetadata,
        snapshot: loaded.snapshot,
      }),
    );

    expect(
      baseline.diagnostics.filter(
        (d) => d.code === 'UNKNOWN_ABILITY' || d.code === 'UNKNOWN_AUGMENT',
      ),
    ).toEqual([]);

    const strikeNames = [
      'Aggravated Violence',
      'Savage Rush',
      'Ground Slam',
      'Forceful Smash',
      'Wild Swing',
      'Cascading Crush',
    ];
    for (const name of strikeNames) {
      const action = baseline.snapshot.actions.find(
        (a): a is AttackActionSpec => a.kind === 'attack' && a.name === name,
      );
      expect(action, name).toBeDefined();
      expect(action!.weaponIndex, name).toBe(0);
      expect(action!.weaponAccuracy, name).toBe(2);
      expect(action!.damageDice.toString(), name).toBe('1d8');
    }

    const noScalingNames = ['Ground Slam', 'Forceful Smash', 'Wild Swing', 'Cascading Crush'];
    for (const name of noScalingNames) {
      const action = baseline.snapshot.actions.find(
        (a): a is AttackActionSpec => a.kind === 'attack' && a.name === name,
      );
      expect(action!.extraDamageFlat, name).toBe(0);
    }

    const groundSlam = baseline.snapshot.actions.find(
      (a): a is AttackActionSpec => a.kind === 'attack' && a.name === 'Ground Slam',
    )!;
    const forcefulSmash = baseline.snapshot.actions.find(
      (a): a is AttackActionSpec => a.kind === 'attack' && a.name === 'Forceful Smash',
    )!;
    const wildSwing = baseline.snapshot.actions.find(
      (a): a is AttackActionSpec => a.kind === 'attack' && a.name === 'Wild Swing',
    )!;
    expect(groundSlam.accuracyModifier).toBe(-1);
    expect(forcefulSmash.accuracyModifier).toBe(0);
    expect(wildSwing.accuracyModifier).toBe(0);

    expect(baseline.augmentMetadata).toHaveLength(3);
    for (const targetAbility of ['Ground Slam', 'Forceful Smash', 'Wild Swing']) {
      expect(baseline.augmentMetadata).toContainEqual(
        expect.objectContaining({
          augment: 'Overpowering Maneuver',
          targetAbility,
          deferred: true,
          conditionKind: 'lower_strength_target',
          excessRank: 2,
        }),
      );
    }

    expect(baseline.dexterity).toBe(2);
    expect(baseline.intelligence).toBe(1);
    expect(baseline.mundane_power).toBe(11);
    expect(baseline.durability).toBe(14);
    expect(baseline.hit_points_max).toBe(66);
    expect(baseline.armor_defense).toBe(11);
    expect(baseline.reflex).toBe(10);
    expect(baseline.brawn).toBe(14);
    expect(baseline.fortitude).toBe(9);
    expect(baseline.mental).toBe(8);
    expect(baseline.accuracy).toBe(7);
    expect(baseline.brawling_accuracy).toBe(8);
    expect(baseline.weapon_dice_increment).toBe(1);

    const baseTalons = baseline.snapshot.weapons.filter((w) => w.name.toLowerCase() === 'talon');
    expect(baseTalons).toHaveLength(2);
    expect(baseTalons[0].damageDice.toString()).toBe('1d8');
    expect(baseTalons[0].accuracy).toBe(2);
    expect(baseline.snapshot.strikeAccuracyBonus).toBe(0);
    expect(baseline.snapshot.mundaneNonProjectileAccuracy ?? 0).toBe(0);

    const inCombat = withLoadedBuild(
      entry.spec!,
      { combatState: 'in_combat', actionMode: 'fallback', throwOnError: false },
      ({ creature, loaded }) => ({
        armor_defense: creature.armor_defense,
        reflex: creature.reflex,
        snapshot: loaded.snapshot,
      }),
    );

    expect(inCombat.armor_defense).toBe(9);
    expect(inCombat.reflex).toBe(8);
    expect(inCombat.snapshot.mundaneNonProjectileAccuracy).toBe(2);
    expect(inCombat.snapshot.baseAccuracy).toBe(7);
    expect(inCombat.snapshot.brawlingAccuracy).toBe(8);
  });
});
