import { applyCompiledArchetypeToCreature } from '@src/builds/stock_character_grants';
import type { Creature } from '@src/character_sheet/creature';
import type { RiseAttribute } from '@src/character_sheet/rise_data';
import type { BodyArmor, Shield } from '@src/equipment/armor';
import type { MonsterWeapon } from '@src/monsters/weapons';
import { composeBuildSpec } from './compose';
import { STOCK_CLASS_PRESETS } from './registry';
import type { StockClass } from './types';

/**
 * Composes a stock class build draft for `level` and applies it to `creature`.
 */
export function applyStockPresetToCreature(
  creature: Creature,
  baseClass: StockClass,
  level: number,
): void {
  const draft = composeBuildSpec({ baseClass, level });

  creature.setRequiredProperties({
    alignment: draft.identity.alignment!,
    base_class: draft.identity.baseClass,
    elite: false,
    creature_origin: draft.identity.origin!,
    creature_types: draft.identity.creatureTypes!,
    level: draft.identity.level,
    size: draft.identity.size,
  });

  creature.setProperties({
    strength_at_creation: draft.baseAttributes.strength,
    dexterity_at_creation: draft.baseAttributes.dexterity,
    constitution_at_creation: draft.baseAttributes.constitution,
    intelligence_at_creation: draft.baseAttributes.intelligence,
    perception_at_creation: draft.baseAttributes.perception,
    willpower_at_creation: draft.baseAttributes.willpower,
  });

  const scalingKeys = Object.keys(draft.attributeScaling) as RiseAttribute[];
  const focus = scalingKeys.length >= 2 ? scalingKeys : STOCK_CLASS_PRESETS[baseClass].defaultFocus;
  creature.setCharacterAttributeScaling(focus[0], focus[1]);

  if (draft.equipment.bodyArmor || draft.equipment.shield) {
    const equippedArmor: { bodyArmor?: BodyArmor; shield?: Shield } = {
      ...(draft.equipment.bodyArmor ? { bodyArmor: draft.equipment.bodyArmor } : {}),
      ...(draft.equipment.shield ? { shield: draft.equipment.shield } : {}),
    };
    creature.setEquippedArmorName(equippedArmor);
    creature.setEquippedArmorEffects(equippedArmor);
  }

  for (const weapon of draft.equipment.weapons) {
    creature.addWeapon(weapon as MonsterWeapon, { allowDuplicate: true });
  }

  applyCompiledArchetypeToCreature(creature, draft.archetypes, {
    maneuvers: draft.abilities.maneuvers,
    spells: draft.abilities.spells,
    ...(draft.abilities.augments ? { augments: draft.abilities.augments } : {}),
  });
}
