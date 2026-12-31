import type { StockCharacters } from '../stock_characters';
import { Creature } from '../creature';
import { applyCompiledArchetypeToCreature } from '@src/builds/stock_character_grants';
import { getArchetypeRanks } from '@src/classes/archetypes/apply_archetypes';

export function addVotives(stock: StockCharacters) {
  stock.addCharacter('Votive', (c) => applyVotiveBase(c, 1), { baseClass: 'votive' });
  for (let level = 1; level <= 21; level++) {
    stock.addCharacter(`Votive ${level}`, (c) => applyVotiveBase(c, level), {
      baseClass: 'votive',
      level,
    });
  }
}

function applyVotiveBase(c: Creature, level: number) {
  c.setRequiredProperties({
    alignment: 'neutral',
    base_class: 'votive',
    elite: false,
    creature_origin: 'natural',
    creature_types: ['humanoid'],
    level: level,
    size: 'medium',
  });
  c.setProperties({
    willpower_at_creation: 3,
    dexterity_at_creation: 2,
    perception_at_creation: 2,
    constitution_at_creation: 1,
    strength_at_creation: 0,
    intelligence_at_creation: 0,
  });
  c.setCharacterAttributeScaling('willpower', 'dexterity');
  c.setEquippedArmorName({ bodyArmor: 'scale', shield: 'standard shield' });
  c.setEquippedArmorEffects({ bodyArmor: 'scale', shield: 'standard shield' });
  c.addWeapon('broadsword');
  c.addWeaponMult('broadsword');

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
      { archetype: 'PactMagic', rank: rank1 },
      { archetype: 'PactSpellMastery', rank: rank2 },
      { archetype: 'CovenantKeeper', rank: rank3 },
    ],
    { spells },
  );
}
