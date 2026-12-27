import { compileMaterial } from '@src/compiler/lower/material_lower';
import {
  DRAGON_TYPES_DATA,
  MATERIALS_DATA,
  type DragonTypeRecord,
  type MaterialRecord,
} from '@src/generated/materials.generated';
import { describe, expect, it } from 'vitest';

function getMaterial(id: string): MaterialRecord {
  const found = MATERIALS_DATA.find((m) => m.id === id);
  if (!found) {
    throw new Error(`Missing test material: ${id}`);
  }
  return found;
}

function getDragonType(dragon: string): DragonTypeRecord {
  const found = DRAGON_TYPES_DATA.find((d) => d.dragon === dragon);
  if (!found) {
    throw new Error(`Missing test dragon type: ${dragon}`);
  }
  return found;
}

describe('compileMaterial', () => {
  it('compiles all 15 weapon special materials without error', () => {
    const red = getDragonType('Red');
    expect(MATERIALS_DATA).toHaveLength(15);

    const results = MATERIALS_DATA.map((mat) =>
      compileMaterial(mat, mat.requiresDragonType ? red : undefined),
    );
    expect(results).toHaveLength(15);
    expect(results.map((r) => r.materialId)).toEqual(MATERIALS_DATA.map((m) => m.id));
  });

  it('throws when Dragonfang or Ancient Dragonfang is missing dragonType', () => {
    expect(() => compileMaterial(getMaterial('dragonfang'))).toThrow(/requires a DragonTypeRecord/);
    expect(() => compileMaterial(getMaterial('ancient dragonfang'))).toThrow(
      /requires a DragonTypeRecord/,
    );
  });

  it('ignores dragonType for materials that do not require one', () => {
    const result = compileMaterial(getMaterial('adamantine'), getDragonType('Red'));
    expect(result.dragonType).toBeUndefined();
    expect(result.elementTag).toBeUndefined();
    expect(result.embeddedAction).toBeUndefined();
  });

  it('lowers Dragonfang for Red (mundane), Gold (magical), and Blue (mundane)', () => {
    const mat = getMaterial('dragonfang');

    const red = compileMaterial(mat, getDragonType('Red'));
    expect(red).toMatchObject({
      materialId: 'dragonfang',
      dragonType: 'Red',
      elementTag: 'Fire',
      tagFlips: [],
    });
    expect(red.embeddedAction).toBeUndefined();

    const gold = compileMaterial(mat, getDragonType('Gold'));
    expect(gold.dragonType).toBe('Gold');
    expect(gold.elementTag).toBe('Fire');
    expect(gold.embeddedAction).toBeUndefined();

    const blue = compileMaterial(mat, getDragonType('Blue'));
    expect(blue.dragonType).toBe('Blue');
    expect(blue.elementTag).toBe('Electricity');
    expect(blue.embeddedAction).toBeUndefined();
  });

  it('lowers Ancient Dragonfang Breath for Red (mundane cone), Gold (magical line), and Blue (mundane line)', () => {
    const mat = getMaterial('ancient dragonfang');

    const red = compileMaterial(mat, getDragonType('Red'));
    expect(red.extraDamage).toEqual({ kind: 'flat', value: 2 });
    expect(red.elementTag).toBe('Fire');
    expect(red.embeddedAction).toEqual({
      kind: 'attack',
      unitKey: 'material:ancient dragonfang:dragonfang_breath:red',
      name: 'Dragonfang Breath',
      sourceKind: 'material',
      rank: 6,
      isMagical: false,
      defenses: ['armor_defense'],
      powerMultiplier: 1,
      areaShape: 'cone',
      areaSize: 'med',
      usageTime: 'standard',
      options: {
        isStrike: true,
        globalMultiplier: 2,
        halfOnMiss: true,
      },
      hooks: [],
      cannotDualStrike: true,
      cooldown: 1,
    });
    expect(red.embeddedAction?.lineWidthFt).toBeUndefined();

    const gold = compileMaterial(mat, getDragonType('Gold'));
    expect(gold.elementTag).toBe('Fire');
    expect(gold.embeddedAction).toMatchObject({
      sourceKind: 'material',
      isMagical: true,
      defenses: ['armor_defense'],
      areaShape: 'line',
      areaSize: 'large',
      lineWidthFt: 10,
      cannotDualStrike: true,
      cooldown: 1,
      options: {
        isStrike: true,
        globalMultiplier: 2,
        halfOnMiss: true,
      },
    });

    const blue = compileMaterial(mat, getDragonType('Blue'));
    expect(blue.elementTag).toBe('Electricity');
    expect(blue.embeddedAction).toMatchObject({
      sourceKind: 'material',
      isMagical: false,
      defenses: ['fortitude'],
      areaShape: 'line',
      areaSize: 'large',
      lineWidthFt: 10,
      cannotDualStrike: true,
      cooldown: 1,
      options: {
        isStrike: true,
        globalMultiplier: 2,
        halfOnMiss: true,
      },
    });
  });

  it('lowers Adamantine, Pure Adamantine, Starmetal, and Pure Starmetal', () => {
    const adamantine = compileMaterial(getMaterial('adamantine'));
    expect(adamantine.extraDamage).toEqual({ kind: 'flat', value: 2 });
    expect(adamantine.minStrHeavy).toBe(2);
    expect(adamantine.doubleObjectDamage).toBe(true);
    expect(adamantine.tagFlips).toEqual([]);

    const pureAdamantine = compileMaterial(getMaterial('pure adamantine'));
    expect(pureAdamantine.extraDamage?.kind).toBe('dice');
    if (pureAdamantine.extraDamage?.kind === 'dice') {
      expect(pureAdamantine.extraDamage.pool.toString()).toBe('1d8');
    }
    expect(pureAdamantine.minStrHeavy).toBe(2);
    expect(pureAdamantine.doubleObjectDamage).toBe(true);

    const starmetal = compileMaterial(getMaterial('starmetal'));
    expect(starmetal.extraDamage).toEqual({ kind: 'flat', value: 2 });
    expect(starmetal.accuracyBonus).toBe(-1);
    expect(starmetal.minStrHeavy).toBe(2);
    expect(starmetal.doubleObjectDamage).toBeUndefined();

    const pureStarmetal = compileMaterial(getMaterial('pure starmetal'));
    expect(pureStarmetal.extraDamage?.kind).toBe('dice');
    if (pureStarmetal.extraDamage?.kind === 'dice') {
      expect(pureStarmetal.extraDamage.pool.toString()).toBe('1d6');
    }
    expect(pureStarmetal.accuracyBonus).toBe(-1);
    expect(pureStarmetal.minStrHeavy).toBe(2);
  });

  it('lowers Diamondsteel, Pure Diamondsteel, and Cold Iron', () => {
    expect(compileMaterial(getMaterial('diamondsteel')).critAccuracyBonus).toBe(1);
    expect(compileMaterial(getMaterial('pure diamondsteel')).critAccuracyBonus).toBe(2);
    expect(compileMaterial(getMaterial('cold iron')).vulnerabilityMaterial).toBe('cold iron');
  });

  it('applies inheritance for Pure Mithral, Sanctified Silver, and Pure Voidstone', () => {
    const mithral = compileMaterial(getMaterial('mithral'));
    const pureMithral = compileMaterial(getMaterial('pure mithral'));
    expect(mithral.tagFlips).toEqual([
      { when: 'non_heavy', addTag: 'Light' },
      { when: 'heavy', removeTag: 'Heavy', addTag: 'Versatile Grip' },
    ]);
    expect(pureMithral.tagFlips).toEqual(mithral.tagFlips);
    expect(pureMithral.accuracyBonus).toBe(1);

    const silver = compileMaterial(getMaterial('silver'));
    const sanctifiedSilver = compileMaterial(getMaterial('sanctified silver'));
    expect(silver.vulnerabilityMaterial).toBe('silver');
    expect(sanctifiedSilver.vulnerabilityMaterial).toBe('silver');
    expect(sanctifiedSilver.extraDamage).toEqual({ kind: 'flat', value: 2 });

    const voidstone = compileMaterial(getMaterial('voidstone'));
    const pureVoidstone = compileMaterial(getMaterial('pure voidstone'));
    expect(voidstone.tagFlips).toEqual([
      { when: 'light', removeTag: 'Light' },
      { when: 'heavy_or_projectile', accuracyDelta: -1 },
      { when: 'non_heavy_non_projectile', addTag: 'Heavy' },
    ]);
    expect(voidstone.elementTag).toBe('Earth');
    expect(voidstone.minStrNormal).toBe(2);
    expect(voidstone.minStrHeavy).toBe(5);
    expect(voidstone.extraDamage?.kind).toBe('dice');
    if (voidstone.extraDamage?.kind === 'dice') {
      expect(voidstone.extraDamage.pool.toString()).toBe('1d4');
    }

    expect(pureVoidstone.tagFlips).toEqual(voidstone.tagFlips);
    expect(pureVoidstone.elementTag).toBe('Earth');
    expect(pureVoidstone.minStrNormal).toBe(2);
    expect(pureVoidstone.minStrHeavy).toBe(5);
    expect(pureVoidstone.extraDamage?.kind).toBe('dice');
    if (pureVoidstone.extraDamage?.kind === 'dice') {
      expect(pureVoidstone.extraDamage.pool.toString()).toBe('1d10');
    }
  });
});
