/**
 * Pure weapon special material IR lowerer (Layer 3).
 * Translates locked `MaterialRecord` entries (and optional `DragonTypeRecord` for
 * Dragonfang / Ancient Dragonfang) into immutable `CompiledMaterialIR` records.
 */

import type {
  CompiledActionIR,
  CompiledMaterialExtraDamage,
  CompiledMaterialIR,
  CompiledMaterialTagFlip,
} from '@src/compiler/lower/ir';
import { parseDiceToken } from '@src/compiler/parser/clause_patterns';
import type { RiseDefense } from '@src/core_mechanics/attributes';
import type {
  DragonTypeRecord,
  MaterialExtraDamage,
  MaterialInheritanceKey,
  MaterialRecord,
} from '@src/generated/materials.generated';

const DRAGON_DEFENSE_TO_RISE: Record<DragonTypeRecord['defense'], RiseDefense> = {
  Armor: 'armor_defense',
  Brawn: 'brawn',
  Fortitude: 'fortitude',
  Mental: 'mental',
};

const MITHRAL_TAG_FLIPS: readonly CompiledMaterialTagFlip[] = [
  { when: 'non_heavy', addTag: 'Light' },
  { when: 'heavy', removeTag: 'Heavy', addTag: 'Versatile Grip' },
];

const VOIDSTONE_TAG_FLIPS: readonly CompiledMaterialTagFlip[] = [
  { when: 'light', removeTag: 'Light' },
  { when: 'heavy_or_projectile', accuracyDelta: -1 },
  { when: 'non_heavy_non_projectile', addTag: 'Heavy' },
];

const TAG_FLIPS_BY_ID: Partial<Record<string, readonly CompiledMaterialTagFlip[]>> = {
  mithral: MITHRAL_TAG_FLIPS,
  voidstone: VOIDSTONE_TAG_FLIPS,
};

const INHERITED_VULNERABILITY: Partial<Record<MaterialInheritanceKey, 'cold iron' | 'silver'>> = {
  silver: 'silver',
};

function lowerExtraDamage(
  extra: MaterialExtraDamage | undefined,
): CompiledMaterialExtraDamage | undefined {
  if (!extra) {
    return undefined;
  }
  if (extra.kind === 'flat') {
    return { kind: 'flat', value: extra.value };
  }
  return { kind: 'dice', pool: parseDiceToken(extra.pool) };
}

function resolveTagFlips(record: MaterialRecord): readonly CompiledMaterialTagFlip[] {
  const direct = TAG_FLIPS_BY_ID[record.id];
  if (direct) {
    return direct;
  }
  if (record.inheritsFrom) {
    return TAG_FLIPS_BY_ID[record.inheritsFrom] ?? [];
  }
  return [];
}

function resolveVulnerabilityMaterial(record: MaterialRecord): 'cold iron' | 'silver' | undefined {
  if (record.vulnerabilityMaterial) {
    return record.vulnerabilityMaterial;
  }
  if (record.inheritsFrom) {
    return INHERITED_VULNERABILITY[record.inheritsFrom];
  }
  return undefined;
}

function compileDragonfangBreath(
  record: MaterialRecord,
  dragonType: DragonTypeRecord,
): Extract<CompiledActionIR, { kind: 'attack' }> {
  const isLine = dragonType.breathShape === 'line';
  const isMagical = dragonType.source === 'Magical';

  return {
    kind: 'attack',
    unitKey: `material:${record.id}:dragonfang_breath:${dragonType.dragon.toLowerCase()}`,
    name: 'Dragonfang Breath',
    sourceKind: 'material',
    rank: record.itemRank,
    isMagical,
    defenses: [DRAGON_DEFENSE_TO_RISE[dragonType.defense]],
    powerMultiplier: 1,
    areaShape: isLine ? 'line' : 'cone',
    areaSize: isLine ? 'large' : 'med',
    ...(isLine ? { lineWidthFt: 10 } : {}),
    usageTime: 'standard',
    options: {
      isStrike: true,
      globalMultiplier: 2,
      halfOnMiss: true,
    },
    hooks: [],
    cannotDualStrike: true,
    cooldown: 1,
  };
}

/**
 * Compiles a weapon special material record into pure `CompiledMaterialIR`.
 * Throws when a material with `requiresDragonType` is compiled without a `dragonType`.
 */
export function compileMaterial(
  record: MaterialRecord,
  dragonType?: DragonTypeRecord,
): CompiledMaterialIR {
  if (record.requiresDragonType && !dragonType) {
    throw new Error(`Material "${record.name}" (${record.id}) requires a DragonTypeRecord.`);
  }

  const effectiveDragonType = record.requiresDragonType ? dragonType : undefined;
  const extraDamage = lowerExtraDamage(record.extraDamage);
  const elementTag = effectiveDragonType?.tag ?? record.addElementTag;
  const vulnerabilityMaterial = resolveVulnerabilityMaterial(record);
  const embeddedAction =
    record.embeddedBreathRaw && effectiveDragonType
      ? compileDragonfangBreath(record, effectiveDragonType)
      : undefined;

  return {
    materialId: record.id,
    name: record.name,
    ...(effectiveDragonType ? { dragonType: effectiveDragonType.dragon } : {}),
    ...(extraDamage ? { extraDamage } : {}),
    ...(record.accuracyBonus !== undefined ? { accuracyBonus: record.accuracyBonus } : {}),
    ...(record.critAccuracyBonus !== undefined
      ? { critAccuracyBonus: record.critAccuracyBonus }
      : {}),
    ...(elementTag ? { elementTag } : {}),
    tagFlips: resolveTagFlips(record),
    ...(record.minStrNormal !== undefined ? { minStrNormal: record.minStrNormal } : {}),
    ...(record.minStrHeavy !== undefined ? { minStrHeavy: record.minStrHeavy } : {}),
    ...(record.doubleObjectDamage !== undefined
      ? { doubleObjectDamage: record.doubleObjectDamage }
      : {}),
    ...(vulnerabilityMaterial ? { vulnerabilityMaterial } : {}),
    ...(embeddedAction ? { embeddedAction } : {}),
  };
}
