import type { StockCharacters } from '../stock_characters';
import { Creature } from '../creature';
import { applyCompiledArchetypeToCreature } from '@src/builds/stock_character_grants';
import { getArchetypeRanks } from '@src/classes/archetypes/apply_archetypes';

export function addRangers(stock: StockCharacters) {
  stock.addCharacter('Ranger', (c) => applyRangerBase(c, 1), { baseClass: 'ranger' });
  for (let level = 1; level <= 21; level++) {
    stock.addCharacter(`Ranger ${level}`, (c) => applyRangerBase(c, level), {
      baseClass: 'ranger',
      level,
    });
  }
}

function applyRangerBase(c: Creature, level: number) {
  c.setRequiredProperties({
    alignment: 'neutral good',
    base_class: 'ranger',
    elite: false,
    creature_origin: 'natural',
    creature_types: ['humanoid'],
    level: level,
    size: 'medium',
  });
  c.setProperties({
    perception_at_creation: 3,
    dexterity_at_creation: 2,
    strength_at_creation: 2,
    constitution_at_creation: 1,
    intelligence_at_creation: 0,
    willpower_at_creation: 0,
  });
  c.setCharacterAttributeScaling('perception', 'dexterity');
  c.setEquippedArmorName({ bodyArmor: 'scale' });
  c.setEquippedArmorEffects({ bodyArmor: 'scale' });
  c.addWeapon('smallswords');
  c.addWeaponMult('smallswords');

  const [rank1, rank2, rank3] = getArchetypeRanks(level);

  const maneuvers: string[] = [];
  if (rank1 >= 1) {
    maneuvers.push('Charge', 'Fall Back');
  }
  if (rank1 >= 3) {
    maneuvers.push('Momentous Impact');
  }
  if (rank1 >= 5) {
    maneuvers.push('Carve the Air+');
  }
  if (rank1 >= 7) {
    maneuvers.push('Reaping Harvest+');
  }

  applyCompiledArchetypeToCreature(
    c,
    [
      { archetype: 'WildernessWarrior', rank: rank1 },
      { archetype: 'Huntmaster', rank: rank2 },
      { archetype: 'BoundaryWarden', rank: rank3 },
    ],
    { maneuvers },
  );
}
