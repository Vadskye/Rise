import {
  ARMOR_DATA,
  type ArmorCategory,
  type ArmorKind,
  type ArmorUsageClass,
  type GeneratedArmorRecord,
} from '@src/generated/armor.generated';

export {
  ARMOR_DATA,
  type ArmorCategory,
  type ArmorKind,
  type ArmorUsageClass,
  type GeneratedArmorRecord,
};

// Hand-maintained: Armor Special Materials definitions are not yet .tex-extracted.
export type ArmorMaterial =
  | { kind: 'normal' }
  | { kind: 'magic'; bonus: number }
  | { kind: 'adamantine' }
  | { kind: 'pure adamantine' }
  | { kind: 'cold iron' }
  | { kind: 'pure cold iron' }
  | { kind: 'diamondsteel' }
  | { kind: 'pure diamondsteel' }
  | { kind: 'dragonhide'; color: string }
  | { kind: 'pure dragonhide'; color: string }
  | { kind: 'dragonscale'; color: string }
  | { kind: 'pure dragonscale'; color: string }
  | { kind: 'elvenweave' }
  | { kind: 'pure elvenweave' }
  | { kind: 'mithral' }
  | { kind: 'pure mithral' }
  | { kind: 'starmetal' }
  | { kind: 'pure starmetal' }
  | { kind: 'vineweave' }
  | { kind: 'braided vineweave' };

export interface ArmorDefinition {
  durability: number;
  defense: number;
  dexMultiplier: number;
  itemRank: number;
  name: string;
  speedModifier: number;
  usageClass: ArmorUsageClass;
  vitalRolls: number;
  dexSkillModifier: number;
}

export function getArmorMaterialDefinition(material: ArmorMaterial) {
  switch (material.kind) {
    case 'normal':
      return { durabilityModifier: 0, name: 'normal', itemRank: 0 };
    case 'magic':
      return { durabilityModifier: 0, name: 'magic', itemRank: 0 };
    case 'adamantine':
      return { durabilityModifier: 2, name: 'adamantine', itemRank: 5 };
    case 'pure adamantine':
      return { durabilityModifier: 4, name: 'pure adamantine', itemRank: 7 };
    case 'cold iron':
      return { durabilityModifier: 0, name: 'cold iron', itemRank: 2 };
    case 'pure cold iron':
      return { durabilityModifier: 0, name: 'pure cold iron', itemRank: 4 };
    case 'diamondsteel':
      return { durabilityModifier: 0, name: 'diamondsteel', itemRank: 3 };
    case 'pure diamondsteel':
      return { durabilityModifier: 0, name: 'pure diamondsteel', itemRank: 5 };
    case 'dragonhide':
      return { durabilityModifier: 1, name: `${material.color} dragonhide`, itemRank: 4 };
    case 'pure dragonhide':
      return { durabilityModifier: 1, name: `pure ${material.color} dragonhide`, itemRank: 6 };
    case 'dragonscale':
      return { durabilityModifier: 1, name: `${material.color} dragonscale`, itemRank: 4 };
    case 'pure dragonscale':
      return { durabilityModifier: 1, name: `pure ${material.color} dragonscale`, itemRank: 6 };
    case 'elvenweave':
      return { durabilityModifier: 0, name: 'elvenweave', itemRank: 3 };
    case 'pure elvenweave':
      return { durabilityModifier: 0, name: `pure elvenweave`, itemRank: 5 };
    case 'mithral':
      return { durabilityModifier: 1, name: 'mithral', itemRank: 3 };
    case 'pure mithral':
      return { durabilityModifier: 2, name: 'pure mithral', itemRank: 5 };
    case 'starmetal':
      return { durabilityModifier: 1, name: 'starmetal', itemRank: 2 };
    case 'pure starmetal':
      return { durabilityModifier: 2, name: 'pure starmetal', itemRank: 4 };
    case 'vineweave':
      return { durabilityModifier: 1, name: 'vineweave', itemRank: 3 };
    case 'braided vineweave':
      return { durabilityModifier: 2, name: 'braided vineweave', itemRank: 5 };
  }
}

export const NON_TABLE_BODY_ARMORS = [
  'mage armor',
  'ki barrier',
  'sanctified garb',
  'covenant of bloodforging',
] as const;

export type BodyArmor =
  | 'buff leather'
  | 'mail shirt'
  | 'rawhide'
  | 'leather lamellar'
  | 'scale'
  | 'brigandine'
  | 'breastplate'
  | 'half plate'
  | 'full plate'
  | (typeof NON_TABLE_BODY_ARMORS)[number];

export type Shield = 'buckler' | 'standard shield' | 'tower shield';

const ARMOR_BY_KIND = {} as Record<ArmorKind, GeneratedArmorRecord>;
const ARMOR_KIND_BY_ID = new Map<string, ArmorKind>();
const SHIELD_DEFENSE_BY_ID = new Map<string, number>();

for (const rec of ARMOR_DATA) {
  if (rec.kind !== undefined) {
    ARMOR_BY_KIND[rec.kind] = rec;
    ARMOR_KIND_BY_ID.set(rec.id.toLowerCase(), rec.kind);
  }
  if (rec.category === 'shield') {
    SHIELD_DEFENSE_BY_ID.set(rec.id, rec.defense);
  }
}

export const BODY_ARMORS: ReadonlySet<string> = new Set([
  ...ARMOR_DATA.filter((rec) => rec.category === 'body_armor').map((rec) => rec.id),
  ...NON_TABLE_BODY_ARMORS,
]);

export const SHIELDS: ReadonlySet<string> = new Set(
  ARMOR_DATA.filter((rec) => rec.category === 'shield').map((rec) => rec.id),
);

export function isBodyArmor(item: string): item is BodyArmor {
  return BODY_ARMORS.has(item);
}

export function isShield(item: string): item is Shield {
  return SHIELDS.has(item);
}

export function lookupArmorKindByName(name: string | undefined): ArmorKind | undefined {
  if (!name) {
    return undefined;
  }
  return ARMOR_KIND_BY_ID.get(name.trim().toLowerCase());
}

export function getShieldDefense(shield: Shield): number {
  const defense = SHIELD_DEFENSE_BY_ID.get(shield);
  if (defense === undefined) {
    throw new Error(`Unknown shield: ${shield}`);
  }
  return defense;
}

export function getArmorBaseDefinition(kind: ArmorKind, material?: ArmorMaterial): ArmorDefinition {
  const matDef = material
    ? getArmorMaterialDefinition(material)
    : { durabilityModifier: 0, name: 'normal', itemRank: 0 };
  const rec = ARMOR_BY_KIND[kind];
  if (!rec || rec.usageClass === undefined) {
    throw new Error(`Unknown armor kind: ${kind}`);
  }

  return {
    durability: rec.category === 'shield' ? 0 : rec.durability + matDef.durabilityModifier,
    defense: rec.defense,
    dexMultiplier: rec.dexMultiplier,
    itemRank: rec.itemRank,
    name: rec.id,
    speedModifier: rec.speedModifier,
    usageClass: rec.usageClass,
    vitalRolls: rec.vitalRolls,
    dexSkillModifier: rec.dexSkillModifier,
  };
}

export function getArmorName(kind: ArmorKind, material?: ArmorMaterial): string {
  const baseDef = getArmorBaseDefinition(kind, material);
  if (material && material.kind !== 'normal') {
    const matDef = getArmorMaterialDefinition(material);
    return `${matDef.name} ${baseDef.name}`;
  }
  return baseDef.name;
}

export function getArmorRank(kind: ArmorKind, material?: ArmorMaterial): number {
  const baseDef = getArmorBaseDefinition(kind, material);
  if (material) {
    const matDef = getArmorMaterialDefinition(material);
    return Math.max(baseDef.itemRank, matDef.itemRank);
  }
  return baseDef.itemRank;
}
