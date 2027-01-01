import { describe, expect, it } from 'vitest';
import { clearAllCharacterSheets } from '@src/character_sheet/current_character_sheet';
import type { AttackActionSpec } from '@src/combat/combat_types';
import { loadBuildSpec } from './build_loader';
import type {
  CharacterBuildSpec,
  CreaturePassiveMod,
  SnapshotPassiveMod,
} from './build_spec_types';
import { applySnapshotPassives } from './static_passives';

function makeDualWieldSpec(overrides: Partial<CharacterBuildSpec> = {}): CharacterBuildSpec {
  return {
    schemaVersion: 1,
    name: 'Dual Wield Tester',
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
      strength: 3,
      dexterity: 3,
      constitution: 2,
      intelligence: 0,
      perception: 2,
      willpower: 1,
    },
    attributeScaling: {
      strength: 2,
      dexterity: 2,
    },
    archetypes: [{ archetype: 'MartialMastery', rank: 4 }],
    feats: [],
    equipment: {
      bodyArmor: 'mail shirt',
      weapons: ['smallsword', 'smallsword'],
      specialMaterials: [
        { weaponIndex: 0, material: 'diamondsteel' },
        { weaponIndex: 1, material: 'Dragonfang', dragonType: 'Red' },
      ],
    },
    abilities: {
      maneuvers: ['Steady Slam'],
      spells: [],
    },
    ...overrides,
  };
}

describe('static_passives', () => {
  it('applies pre-snapshot attribute, derived_stat, and tag_defense mods via loadBuildSpec', () => {
    clearAllCharacterSheets();

    const base = loadBuildSpec(makeDualWieldSpec());
    const mods: CreaturePassiveMod[] = [
      { kind: 'derived_stat', stat: 'attunement_points', value: 2, sourceKey: 'test:attune' },
      { kind: 'derived_stat', stat: 'hit_points_max', value: 10, sourceKey: 'test:hp' },
      { kind: 'derived_stat', stat: 'armor_defense', value: 2, sourceKey: 'test:armor' },
      { kind: 'attribute', attribute: 'dexterity', value: 2, sourceKey: 'test:dex' },
      { kind: 'tag_defense', mode: 'immune', tag: 'fire' },
      { kind: 'tag_defense', mode: 'resistant', tag: 'cold' },
      { kind: 'tag_defense', mode: 'vulnerable', tag: 'acid' },
    ];

    const withMods = loadBuildSpec(makeDualWieldSpec(), { creaturePassives: mods });

    expect(withMods.snapshot.maxAttunementPoints).toBe(base.snapshot.maxAttunementPoints + 2);
    expect(withMods.snapshot.maxHp).toBe(base.snapshot.maxHp + 10);
    // +2 from derived_stat armor_defense and +2 from dexterity attribute mod
    expect(withMods.snapshot.defenses.armor_defense).toBe(base.snapshot.defenses.armor_defense + 4);
    expect(withMods.snapshot.dexterity).toBe(base.snapshot.dexterity + 2);
    expect(withMods.snapshot.tagDefenses.immune.has('fire')).toBe(true);
    expect(withMods.snapshot.tagDefenses.resistant.has('cold')).toBe(true);
    expect(withMods.snapshot.tagDefenses.vulnerable.has('acid')).toBe(true);
  });

  it('prevents ATTUNEMENT_OVERFLOW when a CreaturePassiveMod grants extra attunement_points', () => {
    clearAllCharacterSheets();

    const spec = makeDualWieldSpec({
      equipment: {
        bodyArmor: 'mail shirt',
        weapons: ['smallsword'],
        attunements: [
          { name: 'Item A', deep: true, active: true },
          { name: 'Item B', deep: true, active: true },
          { name: 'Item C', deep: false, active: true },
        ],
      },
    });

    expect(() => loadBuildSpec(spec)).toThrow(/ATTUNEMENT_OVERFLOW/);

    const loaded = loadBuildSpec(spec, {
      creaturePassives: [
        {
          kind: 'derived_stat',
          stat: 'attunement_points',
          value: 1,
          sourceKey: 'feat:extra_attune',
        },
      ],
    });
    expect(loaded.snapshot.maxAttunementPoints).toBe(5);
    expect(loaded.diagnostics.some((d) => d.code === 'ATTUNEMENT_OVERFLOW')).toBe(false);
  });

  it('applies scoped and unscoped crit_accuracy and weapon_tag mods immutably', () => {
    clearAllCharacterSheets();

    const { snapshot: original } = loadBuildSpec(
      makeDualWieldSpec({
        equipment: {
          bodyArmor: 'mail shirt',
          weapons: ['smallsword', 'greatsword'],
        },
      }),
    );

    const origW0Crit = original.weapons[0].critAccuracyBonus;
    const origW1Crit = original.weapons[1].critAccuracyBonus;
    const origW0Tags = [...original.weapons[0].rawTags];
    const origW1Sweeping = original.weapons[1].sweepingCount;
    const origActionCrits = original.actions
      .filter((a): a is AttackActionSpec => a.kind === 'attack')
      .map((a) => ({ name: a.name, crit: a.critAccuracyBonus, sweeping: a.sweepingCount }));

    const mods: SnapshotPassiveMod[] = [
      { kind: 'crit_accuracy', weaponIndex: 0, bonus: 3, sourceKey: 'mat:w0_crit' },
      { kind: 'crit_accuracy', bonus: 1, sourceKey: 'feat:all_crit' },
      { kind: 'weapon_tag', weaponIndex: 0, addTag: 'Keen', removeTag: 'Light' },
      { kind: 'weapon_tag', weaponIndex: 1, addTag: 'Sweeping (2)' },
    ];

    const updated = applySnapshotPassives(original, mods);

    // Original snapshot is untouched
    expect(original.weapons[0].critAccuracyBonus).toBe(origW0Crit);
    expect(original.weapons[1].critAccuracyBonus).toBe(origW1Crit);
    expect(original.weapons[0].rawTags).toEqual(origW0Tags);
    expect(original.weapons[1].sweepingCount).toBe(origW1Sweeping);
    expect(
      original.actions
        .filter((a): a is AttackActionSpec => a.kind === 'attack')
        .map((a) => ({ name: a.name, crit: a.critAccuracyBonus, sweeping: a.sweepingCount })),
    ).toEqual(origActionCrits);

    // Weapon 0 got +3 scoped crit, +1 unscoped crit, and +2 from newly added Keen
    expect(updated.weapons[0].critAccuracyBonus).toBe(origW0Crit + 3 + 1 + 2);
    expect(updated.weapons[0].isKeen).toBe(true);
    expect(updated.weapons[0].isLight).toBe(false);
    expect(updated.weapons[0].rawTags).toContain('Keen');
    expect(updated.weapons[0].rawTags).not.toContain('Light');

    // Weapon 1 got only +1 unscoped crit and +2 sweeping from Sweeping (2)
    expect(updated.weapons[1].critAccuracyBonus).toBe(origW1Crit + 1);
    expect(updated.weapons[1].sweepingCount).toBe(origW1Sweeping + 2);

    // All attack actions received at least the +1 unscoped crit_accuracy bonus
    const updatedAttacks = updated.actions.filter(
      (a): a is AttackActionSpec => a.kind === 'attack',
    );
    for (let i = 0; i < origActionCrits.length; i++) {
      expect(updatedAttacks[i].critAccuracyBonus).toBeGreaterThanOrEqual(
        origActionCrits[i].crit + 1,
      );
    }
  });

  it('keeps sweepingCount at 0 for actions with ignoreSweeping when applying Sweeping weapon_tag', () => {
    clearAllCharacterSheets();
    const { snapshot: base } = loadBuildSpec(
      makeDualWieldSpec({
        equipment: {
          bodyArmor: 'mail shirt',
          weapons: ['smallsword', 'greatsword'],
        },
      }),
    );
    const withIgnore = {
      ...base,
      actions: base.actions.map((a) =>
        a.kind === 'attack' ? { ...a, sweepingCount: 0, ignoreSweeping: true } : a,
      ),
    };
    const updated = applySnapshotPassives(withIgnore, [
      { kind: 'weapon_tag', weaponIndex: 1, addTag: 'Sweeping (2)' },
    ]);
    for (const action of updated.actions) {
      if (action.kind === 'attack') {
        expect(action.sweepingCount).toBe(0);
      }
    }
  });

  it('applies unscoped weapon_tag mods to every weapon and returns original ref when mods empty', () => {
    clearAllCharacterSheets();

    const { snapshot: original } = loadBuildSpec(makeDualWieldSpec());
    expect(applySnapshotPassives(original, [])).toBe(original);

    const updated = applySnapshotPassives(original, [{ kind: 'weapon_tag', addTag: 'Impact' }]);
    expect(updated.weapons.every((w) => w.isImpact)).toBe(true);
    expect(original.weapons.every((w) => w.isImpact)).toBe(false);
  });

  it('runs snapshotPassives inside loadBuildSpec', () => {
    clearAllCharacterSheets();

    const spec = makeDualWieldSpec({
      equipment: {
        bodyArmor: 'mail shirt',
        weapons: ['smallswords'],
      },
    });
    const base = loadBuildSpec(spec);
    const modified = loadBuildSpec(spec, {
      snapshotPassives: [
        { kind: 'crit_accuracy', weaponIndex: 0, bonus: 2, sourceKey: 'item:edge' },
      ],
    });

    expect(modified.snapshot.weapons[0].critAccuracyBonus).toBe(
      base.snapshot.weapons[0].critAccuracyBonus + 2,
    );
    expect(modified.snapshot.weapons[1].critAccuracyBonus).toBe(
      base.snapshot.weapons[1].critAccuracyBonus,
    );
  });

  it('isolates dual-wield identical-weapon mods by weaponIndex without bleeding', () => {
    clearAllCharacterSheets();

    const { snapshot: base } = loadBuildSpec(
      makeDualWieldSpec({
        equipment: {
          bodyArmor: 'mail shirt',
          weapons: ['smallswords'],
        },
      }),
    );
    expect(base.weapons).toHaveLength(2);
    const baseStrike = base.actions.find(
      (a): a is AttackActionSpec => a.kind === 'attack' && a.isStrike,
    );
    expect(baseStrike).toBeDefined();

    const strike0: AttackActionSpec = {
      ...baseStrike!,
      name: 'Smallsword Strike',
      sourceKind: 'weapon',
      weaponIndex: 0,
      critAccuracyBonus: 0,
      weaponAccuracy: 0,
      sweepingCount: 0,
    };
    const strike1: AttackActionSpec = {
      ...baseStrike!,
      name: 'Smallsword Strike',
      sourceKind: 'weapon',
      weaponIndex: 1,
      critAccuracyBonus: 0,
      weaponAccuracy: 0,
      sweepingCount: 0,
    };

    const dualSnapshot = {
      ...base,
      actions: [strike0, strike1],
    };

    const updated = applySnapshotPassives(dualSnapshot, [
      { kind: 'crit_accuracy', weaponIndex: 0, bonus: 3, sourceKey: 'mat:w0:diamondsteel' },
      { kind: 'strike_accuracy', weaponIndex: 0, bonus: 2, sourceKey: 'mat:w0:acc' },
      { kind: 'weapon_tag', weaponIndex: 0, addTag: 'Keen' },
    ]);

    const updated0 = updated.actions[0] as AttackActionSpec;
    const updated1 = updated.actions[1] as AttackActionSpec;

    expect(updated.weapons[0].critAccuracyBonus).toBe(base.weapons[0].critAccuracyBonus + 5);
    expect(updated.weapons[1].critAccuracyBonus).toBe(base.weapons[1].critAccuracyBonus);
    expect(updated.weapons[0].accuracy).toBe(base.weapons[0].accuracy + 2);
    expect(updated.weapons[1].accuracy).toBe(base.weapons[1].accuracy);

    expect(updated0.critAccuracyBonus).toBe(5);
    expect(updated0.weaponAccuracy).toBe(2);
    expect(updated1.critAccuracyBonus).toBe(0);
    expect(updated1.weaponAccuracy).toBe(0);
  });

  it('applies Weapon Focus to plural talons strike maneuvers exactly once', () => {
    clearAllCharacterSheets();

    const spec = makeDualWieldSpec({
      equipment: {
        bodyArmor: 'mail shirt',
        weapons: ['talons'],
      },
      abilities: {
        maneuvers: ['Ground Slam'],
        spells: [],
      },
    });
    const { snapshot: base } = loadBuildSpec(spec);
    expect(base.weapons.map((w) => w.name)).toEqual(['talon', 'talon']);
    const baseStrike = base.actions.find(
      (a): a is AttackActionSpec => a.kind === 'attack' && a.name === 'Ground Slam',
    );
    expect(baseStrike).toBeDefined();
    expect(baseStrike!.weaponIndex).toBe(0);

    const updated = applySnapshotPassives(base, [
      { kind: 'strike_accuracy', weaponIndex: 0, bonus: 1, sourceKey: 'feat:weapon_focus:0' },
      { kind: 'strike_accuracy', weaponIndex: 1, bonus: 1, sourceKey: 'feat:weapon_focus:1' },
      { kind: 'weapon_dice_increment', weaponIndex: 0, bonus: 1, sourceKey: 'feat:weapon_focus:0' },
      { kind: 'weapon_dice_increment', weaponIndex: 1, bonus: 1, sourceKey: 'feat:weapon_focus:1' },
    ]);

    const updatedStrike = updated.actions.find(
      (a): a is AttackActionSpec => a.kind === 'attack' && a.name === 'Ground Slam',
    );
    expect(updatedStrike).toBeDefined();
    expect(updatedStrike!.weaponIndex).toBe(0);
    // Base talon (+1 acc, 1d4) stepped once (+1 acc, +1 die step -> 1d6), not doubled.
    expect(updatedStrike!.weaponAccuracy).toBe(baseStrike!.weaponAccuracy + 1);
    expect(updatedStrike!.damageDice.toString()).toBe('1d6');
  });

  it('applies weapon_override non-stackingly while preserving weaponDiceIncrement', () => {
    clearAllCharacterSheets();

    const spec = makeDualWieldSpec({
      archetypes: [{ archetype: 'PerfectedForm', rank: 4 }],
      equipment: {
        weapons: ['punch/kick', 'punch/kick'],
      },
      abilities: {
        maneuvers: [],
        spells: [],
      },
    });
    const { snapshot } = loadBuildSpec(spec);
    expect(snapshot.weaponDiceIncrement).toBe(1);
    expect(snapshot.weapons).toHaveLength(2);
    for (const weapon of snapshot.weapons) {
      expect(weapon.accuracy).toBe(1);
      expect(weapon.damageDice.toString()).toBe('1d6');
      expect(weapon.isLight).toBe(true);
    }

    // Duplicate rank-1 override does not stack; rank-7 override upgrades accuracy to 2 (not 3).
    const reapplied = applySnapshotPassives(snapshot, [
      {
        kind: 'weapon_override',
        weaponIndex: 0,
        accuracy: 1,
        damageDice: { count: 1, size: 4 },
        sourceKey: 'feat:Brawler:Unarmed Warrior',
      },
      {
        kind: 'weapon_override',
        weaponIndex: 0,
        accuracy: 2,
        sourceKey: 'archetype:PerfectedForm:7:Unarmed Warrior++:0',
      },
    ]);
    expect(reapplied.weapons[0].accuracy).toBe(2);
    expect(reapplied.weapons[0].damageDice.toString()).toBe('1d6');
    expect(reapplied.weapons[1].accuracy).toBe(1);
  });
});
