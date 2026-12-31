import type { StockCharacters } from '../stock_characters';
import { Creature } from '../creature';
import { applyCompiledArchetypeToCreature } from '@src/builds/stock_character_grants';
import { getArchetypeRanks } from '@src/classes/archetypes/apply_archetypes';

export function addRogues(stock: StockCharacters) {
  stock.addCharacter('Rogue', (c) => applyRogueBase(c, 1), { baseClass: 'rogue' });
  for (let level = 1; level <= 21; level++) {
    stock.addCharacter(`Rogue ${level}`, (c) => applyRogueBase(c, level), {
      baseClass: 'rogue',
      level,
    });
  }
}

function applyRogueBase(c: Creature, level: number) {
  c.setRequiredProperties({
    alignment: 'chaotic neutral',
    base_class: 'rogue',
    elite: false,
    creature_origin: 'natural',
    creature_types: ['humanoid'],
    level: level,
    size: 'medium',
  });
  c.setProperties({
    dexterity_at_creation: 3,
    perception_at_creation: 2,
    intelligence_at_creation: 2,
    constitution_at_creation: 1,
    strength_at_creation: 0,
    willpower_at_creation: 0,
  });
  c.setCharacterAttributeScaling('dexterity', 'perception');
  c.setEquippedArmorName({ bodyArmor: 'buff leather' });
  c.setEquippedArmorEffects({ bodyArmor: 'buff leather' });
  c.addWeapon('smallswords');
  c.addWeaponMult('smallswords');

  const [rank1, rank2, rank3] = getArchetypeRanks(level);

  const maneuvers: string[] = [];
  if (rank1 >= 1) {
    maneuvers.push('Crush the Fallen', 'Eye Poke');
  }
  if (rank1 >= 3) {
    maneuvers.push('Fake Out');
  }
  if (rank1 >= 5) {
    maneuvers.push('Crush the Fallen+');
  }
  if (rank1 >= 7) {
    maneuvers.push('Fake Out+');
  }

  applyCompiledArchetypeToCreature(
    c,
    [
      { archetype: 'CombatTrickster', rank: rank1 },
      { archetype: 'Assassin', rank: rank2 },
      { archetype: 'JackOfAllTrades', rank: rank3 },
    ],
    { maneuvers },
  );
}
