import type { StockCharacters } from '../stock_characters';
import { Creature } from '../creature';
import { applyCompiledArchetypeToCreature } from '@src/builds/stock_character_grants';
import { getArchetypeRanks } from '@src/classes/archetypes/apply_archetypes';

export function addDruids(stock: StockCharacters) {
  stock.addCharacter('Druid', (c) => applyDruidBase(c, 1), { baseClass: 'druid' });
  for (let level = 1; level <= 21; level++) {
    stock.addCharacter(`Druid ${level}`, (c) => applyDruidBase(c, level), {
      baseClass: 'druid',
      level,
    });
  }
}

function applyDruidBase(c: Creature, level: number) {
  c.setRequiredProperties({
    alignment: 'neutral',
    base_class: 'druid',
    elite: false,
    creature_origin: 'natural',
    creature_types: ['humanoid'],
    level: level,
    size: 'medium',
  });
  c.setProperties({
    perception_at_creation: 3,
    willpower_at_creation: 2,
    constitution_at_creation: 2,
    dexterity_at_creation: 1,
    strength_at_creation: 0,
    intelligence_at_creation: 0,
  });
  c.setCharacterAttributeScaling('perception', 'willpower');
  c.setEquippedArmorName({ bodyArmor: 'buff leather', shield: 'standard shield' });
  c.setEquippedArmorEffects({ bodyArmor: 'buff leather', shield: 'standard shield' });
  c.addWeapon('sickle');
  c.addWeaponMult('sickle');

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
      { archetype: 'NatureMagic', rank: rank1 },
      { archetype: 'NatureSpellMastery', rank: rank2 },
      { archetype: 'Elementalist', rank: rank3 },
    ],
    { spells },
  );
}
