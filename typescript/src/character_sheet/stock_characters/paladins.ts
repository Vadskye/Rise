import type { StockCharacters } from '../stock_characters';
import { Creature } from '../creature';
import { applyCompiledArchetypeToCreature } from '@src/builds/stock_character_grants';
import { getArchetypeRanks } from '@src/classes/archetypes/apply_archetypes';

export function addPaladins(stock: StockCharacters) {
  stock.addCharacter('Paladin', (c) => applyPaladinBase(c, 1), { baseClass: 'paladin' });
  for (let level = 1; level <= 21; level++) {
    stock.addCharacter(`Paladin ${level}`, (c) => applyPaladinBase(c, level), {
      baseClass: 'paladin',
      level,
    });
  }
}

function applyPaladinBase(c: Creature, level: number) {
  c.setRequiredProperties({
    alignment: 'lawful good',
    base_class: 'paladin',
    elite: false,
    creature_origin: 'natural',
    creature_types: ['humanoid'],
    level: level,
    size: 'medium',
  });
  c.setProperties({
    strength_at_creation: 3,
    willpower_at_creation: 2,
    constitution_at_creation: 2,
    perception_at_creation: 1,
    dexterity_at_creation: 0,
    intelligence_at_creation: 0,
  });
  c.setCharacterAttributeScaling('strength', 'willpower');
  // TODO: add smite
  c.setEquippedArmorName({ bodyArmor: 'breastplate' });
  c.setEquippedArmorEffects({ bodyArmor: 'breastplate' });
  c.addWeapon('greatsword');
  c.addWeaponMult('greatsword');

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
      { archetype: 'PaladinDivineMagic', rank: rank1 },
      { archetype: 'StalwartGuardian', rank: rank2 },
      { archetype: 'DevotedParagon', rank: rank3 },
    ],
    { spells },
  );
}
