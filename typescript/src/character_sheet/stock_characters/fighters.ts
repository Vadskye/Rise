import { StockCharacters } from '../stock_characters';
import { Creature } from '../creature';
import { applyCompiledArchetypeToCreature } from '@src/builds/stock_character_grants';
import { getArchetypeRanks } from '@src/classes/archetypes/apply_archetypes';

export function addFighters(stock: StockCharacters) {
  stock.addCharacter('Fighter', (c) => applyFighterBase(c, 1), { baseClass: 'fighter' });
  for (let level = 1; level <= 21; level++) {
    stock.addCharacter(`Fighter ${level}`, (c) => applyFighterBase(c, level), {
      baseClass: 'fighter',
      level,
    });
  }
}

function applyFighterBase(c: Creature, level: number) {
  c.setRequiredProperties({
    alignment: 'lawful neutral',
    base_class: 'fighter',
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
  c.setEquippedArmorName({ bodyArmor: 'breastplate', shield: 'standard shield' });
  c.setEquippedArmorEffects({ bodyArmor: 'breastplate', shield: 'standard shield' });
  c.addWeapon('broadsword');
  c.addWeaponMult('broadsword');
  const [rank1, rank2, rank3] = getArchetypeRanks(level);

  const maneuvers: string[] = ['Steady Slam'];
  if (rank1 >= 1) {
    maneuvers.push('Heartpiercer', 'Desperate Pierce');
  }
  if (rank1 >= 3) {
    maneuvers.push('Pure Precision');
  }
  if (rank1 >= 5) {
    maneuvers.push('Heartpiercer+');
  }
  if (rank1 >= 7) {
    maneuvers.push('Pure Precision+');
  }

  applyCompiledArchetypeToCreature(
    c,
    [
      { archetype: 'MartialMastery', rank: rank1 },
      { archetype: 'EquipmentTraining', rank: rank2 },
      { archetype: 'CombatDiscipline', rank: rank3 },
    ],
    { maneuvers },
  );
}
