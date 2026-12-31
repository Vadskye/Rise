import type { StockCharacters } from '../stock_characters';
import { Creature } from '../creature';
import { applyCompiledArchetypeToCreature } from '@src/builds/stock_character_grants';
import { getArchetypeRanks } from '@src/classes/archetypes/apply_archetypes';

export function addBarbarians(stock: StockCharacters) {
  stock.addCharacter('Barbarian', (c) => applyBarbarianBase(c, 1), { baseClass: 'barbarian' });
  for (let level = 1; level <= 21; level++) {
    stock.addCharacter(`Barbarian ${level}`, (c) => applyBarbarianBase(c, level), {
      baseClass: 'barbarian',
      level,
    });
  }
}

function applyBarbarianBase(c: Creature, level: number) {
  c.setRequiredProperties({
    alignment: 'chaotic neutral',
    base_class: 'barbarian',
    elite: false,
    creature_origin: 'natural',
    creature_types: ['humanoid'],
    level: level,
    size: 'medium',
  });
  c.setProperties({
    strength_at_creation: 3,
    constitution_at_creation: 2,
    dexterity_at_creation: 2,
    perception_at_creation: 1,
    intelligence_at_creation: 0,
    willpower_at_creation: 0,
  });
  c.setCharacterAttributeScaling('strength', 'constitution');
  c.setEquippedArmorName({ bodyArmor: 'scale' });
  c.setEquippedArmorEffects({ bodyArmor: 'scale' });
  c.addWeapon('greataxe');
  c.addWeaponMult('greataxe');

  const [rank1, rank2, rank3] = getArchetypeRanks(level);

  const maneuvers: string[] = [];
  if (rank1 >= 1) {
    maneuvers.push('Ground Slam', 'Steady Slam');
  }
  if (rank1 >= 3) {
    maneuvers.push('Desperate Smash');
  }
  if (rank1 >= 5) {
    maneuvers.push('Heavy Hitter');
  }
  if (rank1 >= 7) {
    maneuvers.push('Boneshatter+');
  }

  applyCompiledArchetypeToCreature(
    c,
    [
      { archetype: 'PrimalWarrior', rank: rank1 },
      { archetype: 'BattleforgedResilience', rank: rank2 },
      { archetype: 'OutlandSavage', rank: rank3 },
    ],
    { maneuvers },
  );
}
