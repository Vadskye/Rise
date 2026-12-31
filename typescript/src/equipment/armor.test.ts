import { describe, expect, it } from 'vitest';
import {
  ARMOR_DATA,
  BODY_ARMORS,
  getArmorBaseDefinition,
  getArmorRank,
  getShieldDefense,
  isBodyArmor,
  isShield,
  lookupArmorKindByName,
  NON_TABLE_BODY_ARMORS,
  SHIELDS,
} from './armor';

describe('armor derived from ARMOR_DATA', () => {
  it('matches every ARMOR_DATA entry with a kind via getArmorBaseDefinition', () => {
    const keyedEntries = ARMOR_DATA.filter((rec) => rec.kind !== undefined);
    expect(keyedEntries.length).toBeGreaterThan(0);

    for (const rec of keyedEntries) {
      const def = getArmorBaseDefinition(rec.kind!);
      expect(def).toEqual({
        durability: rec.category === 'shield' ? 0 : rec.durability,
        defense: rec.defense,
        dexMultiplier: rec.dexMultiplier,
        itemRank: rec.itemRank,
        name: rec.id,
        speedModifier: rec.speedModifier,
        usageClass: rec.usageClass,
        vitalRolls: rec.vitalRolls,
        dexSkillModifier: rec.dexSkillModifier,
      });
    }
  });

  it('matches extracted canonical stats', () => {
    expect(getArmorBaseDefinition('Breastplate').durability).toBe(4);
    expect(getArmorBaseDefinition('TowerShield').defense).toBe(2);
    expect(getArmorRank('Brigandine')).toBe(2);
    expect(getArmorBaseDefinition('MailShirt').name).toBe('mail shirt');
    expect(getArmorBaseDefinition('Rawhide').name).toBe('rawhide');
  });

  it('includes NON_TABLE_BODY_ARMORS in BODY_ARMORS', () => {
    for (const armor of NON_TABLE_BODY_ARMORS) {
      expect(BODY_ARMORS.has(armor)).toBe(true);
      expect(isBodyArmor(armor)).toBe(true);
      expect(isShield(armor)).toBe(false);
    }
  });

  it('distinguishes body armors and shields with isBodyArmor / isShield', () => {
    expect(BODY_ARMORS.size).toBe(12);
    expect(SHIELDS.size).toBe(3);

    expect(isBodyArmor('breastplate')).toBe(true);
    expect(isBodyArmor('tower shield')).toBe(false);
    expect(isShield('buckler')).toBe(true);
    expect(isShield('standard shield')).toBe(true);
    expect(isShield('tower shield')).toBe(true);
    expect(isShield('mail shirt')).toBe(false);
  });

  it('performs case-insensitive trimmed lookup via lookupArmorKindByName', () => {
    expect(lookupArmorKindByName('  Breastplate  ')).toBe('Breastplate');
    expect(lookupArmorKindByName('MAIL SHIRT')).toBe('MailShirt');
    expect(lookupArmorKindByName('tower shield')).toBe('TowerShield');
    expect(lookupArmorKindByName('shield spikes')).toBeUndefined();
    expect(lookupArmorKindByName('mage armor')).toBeUndefined();
    expect(lookupArmorKindByName(undefined)).toBeUndefined();
  });

  it('derives shield defense from ARMOR_DATA', () => {
    expect(getShieldDefense('buckler')).toBe(1);
    expect(getShieldDefense('standard shield')).toBe(2);
    expect(getShieldDefense('tower shield')).toBe(2);
  });
});
