import type { StockCharacters } from '../stock_characters';
import { Creature } from '../creature';
import type { BuildAugmentEntry } from '@src/builds/build_spec_types';
import { applyCompiledArchetypeToCreature } from '@src/builds/stock_character_grants';
import { getArchetypeRanks } from '@src/classes/archetypes/apply_archetypes';

export function addMonks(stock: StockCharacters) {
  stock.addCharacter('Monk', (c) => applyMonkBase(c, 1), { baseClass: 'monk' });
  for (let level = 1; level <= 21; level++) {
    stock.addCharacter(`Monk ${level}`, (c) => applyMonkBase(c, level), {
      baseClass: 'monk',
      level,
    });
  }
}

function applyMonkBase(c: Creature, level: number) {
  c.setRequiredProperties({
    alignment: 'lawful neutral',
    base_class: 'monk',
    elite: false,
    creature_origin: 'natural',
    creature_types: ['humanoid'],
    level: level,
    size: 'medium',
  });
  c.setProperties({
    dexterity_at_creation: 3,
    willpower_at_creation: 2,
    perception_at_creation: 2,
    constitution_at_creation: 1,
    intelligence_at_creation: 0,
    strength_at_creation: 0,
  });
  c.setCharacterAttributeScaling('dexterity', 'willpower');
  c.setEquippedArmorName({ bodyArmor: 'ki barrier' });
  c.setEquippedArmorEffects({ bodyArmor: 'ki barrier' });
  c.addWeapon('punch/kick');
  c.addWeapon('punch/kick', { allowDuplicate: true });

  const [rank1, rank2, rank3] = getArchetypeRanks(level);

  const maneuvers: string[] = [];
  const augments: BuildAugmentEntry[] = [];
  if (rank1 >= 1) {
    maneuvers.push('Dazzling Speed', 'Whirlwind');
  }
  if (rank1 >= 2) {
    augments.push(
      {
        augment: 'Flurry Maneuver',
        targetAbility: 'Dazzling Speed',
        archetype: 'EsotericWarrior',
      },
      {
        augment: 'Flurry Maneuver',
        targetAbility: 'Whirlwind',
        archetype: 'EsotericWarrior',
      },
    );
  }
  if (rank1 >= 3) {
    maneuvers.push('Cascading Crush');
  }
  if (rank1 >= 4) {
    augments.push({
      augment: 'Flurry Maneuver',
      targetAbility: 'Cascading Crush',
      archetype: 'EsotericWarrior',
    });
  }
  if (rank1 >= 5) {
    maneuvers.push('Double Flurry');
  }
  if (rank1 >= 6) {
    augments.push({
      augment: 'Flurry Maneuver',
      targetAbility: 'Double Flurry',
      archetype: 'EsotericWarrior',
    });
  }
  if (rank1 >= 7) {
    maneuvers.push('Triple Flurry');
  }

  applyCompiledArchetypeToCreature(
    c,
    [
      { archetype: 'EsotericWarrior', rank: rank1 },
      { archetype: 'PerfectedForm', rank: rank2 },
      { archetype: 'Airdancer', rank: rank3 },
    ],
    { maneuvers, augments },
  );
}
