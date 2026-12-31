import type { StockCharacters } from '../stock_characters';
import { Creature } from '../creature';
import { applyCompiledArchetypeToCreature } from '@src/builds/stock_character_grants';
import { getArchetypeRanks } from '@src/classes/archetypes/apply_archetypes';

export function addClerics(stock: StockCharacters) {
  stock.addCharacter('Cleric', (c) => applyClericBase(c, 1), { baseClass: 'cleric' });
  for (let level = 1; level <= 21; level++) {
    stock.addCharacter(`Cleric ${level}`, (c) => applyClericBase(c, level), {
      baseClass: 'cleric',
      level,
    });
  }
}

function applyClericBase(c: Creature, level: number) {
  c.setRequiredProperties({
    alignment: 'lawful good',
    base_class: 'cleric',
    elite: false,
    creature_origin: 'natural',
    creature_types: ['humanoid'],
    level: level,
    size: 'medium',
  });
  c.setProperties({
    willpower_at_creation: 3,
    perception_at_creation: 2,
    strength_at_creation: 2,
    constitution_at_creation: 1,
    dexterity_at_creation: 0,
    intelligence_at_creation: 0,
  });
  c.setCharacterAttributeScaling('willpower', 'perception');
  c.setEquippedArmorName({ bodyArmor: 'scale', shield: 'standard shield' });
  c.setEquippedArmorEffects({ bodyArmor: 'scale', shield: 'standard shield' });
  c.addWeapon('battleaxe');
  c.addWeaponMult('battleaxe');

  const [rank1, rank2, rank3] = getArchetypeRanks(level);

  const spellRank = Math.min(rank1, 7);
  const spells =
    rank1 >= 1
      ? [
          `Armor Bolt Rank ${spellRank}`,
          `Fortitude Bolt Rank ${spellRank}`,
          `Reflex Cone Rank ${spellRank}`,
        ]
      : [];

  applyCompiledArchetypeToCreature(
    c,
    [
      { archetype: 'ClericDivineMagic', rank: rank1 },
      { archetype: 'DivineSpellMastery', rank: rank2 },
      { archetype: 'DomainInfluence', rank: rank3 },
    ],
    { spells },
  );
}
