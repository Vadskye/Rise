import type { StockCharacters } from '../stock_characters';
import { Creature } from '../creature';
import { applyCompiledArchetypeToCreature } from '@src/builds/stock_character_grants';
import { getArchetypeRanks } from '@src/classes/archetypes/apply_archetypes';

export function addSorcerers(stock: StockCharacters) {
  stock.addCharacter('Sorcerer', (c) => applySorcererBase(c, 1), { baseClass: 'sorcerer' });
  for (let level = 1; level <= 21; level++) {
    stock.addCharacter(`Sorcerer ${level}`, (c) => applySorcererBase(c, level), {
      baseClass: 'sorcerer',
      level,
    });
  }
}

function applySorcererBase(c: Creature, level: number) {
  c.setRequiredProperties({
    alignment: 'chaotic neutral',
    base_class: 'sorcerer',
    elite: false,
    creature_origin: 'natural',
    creature_types: ['humanoid'],
    level: level,
    size: 'medium',
  });
  c.setProperties({
    willpower_at_creation: 3,
    constitution_at_creation: 2,
    perception_at_creation: 2,
    dexterity_at_creation: 1,
    strength_at_creation: 0,
    intelligence_at_creation: 0,
  });
  c.setCharacterAttributeScaling('willpower', 'constitution');
  c.setEquippedArmorName({ bodyArmor: 'mage armor' });
  c.setEquippedArmorEffects({ bodyArmor: 'mage armor' });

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
      { archetype: 'SorcererArcaneMagic', rank: rank1 },
      { archetype: 'ArcaneSpellIntuition', rank: rank2 },
      { archetype: 'InnateArcanist', rank: rank3 },
    ],
    { spells },
  );
}
