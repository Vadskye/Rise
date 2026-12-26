import { expect, it } from 'vitest';
import { Creature } from './creature';

it('creature type overrides origin traits', () => {
  const creature = Creature.new();
  // Undead origin normally has 'corporeal'
  // Ghost type has 'incorporeal'
  // Ghost should override Undead, resulting in 'incorporeal' (and NO 'corporeal')
  creature.setRequiredProperties({
    alignment: 'neutral',
    base_class: 'hybrid',
    creature_origin: 'undead',
    creature_types: ['ghost'],
    elite: false,
    level: 1,
    size: 'medium',
  });

  const traits = creature.getStandardTraits();
  expect(traits.includes('incorporeal'), 'Should have incorporeal').toBeTruthy();
  expect(traits.includes('corporeal'), 'Should NOT have corporeal').toBeFalsy();
});

it('individual monster overrides type/origin traits', () => {
  const creature = Creature.new();
  // Add incorporeal explicitly
  creature.addTrait('incorporeal');

  // Set as natural origin animal type (normally both would imply corporeal)
  creature.setRequiredProperties({
    alignment: 'neutral',
    base_class: 'hybrid',
    creature_origin: 'natural',
    creature_types: ['animal'],
    elite: false,
    level: 1,
    size: 'medium',
  });

  const traits = creature.getStandardTraits();
  expect(traits.includes('incorporeal'), 'Should have incorporeal').toBeTruthy();
  expect(
    traits.includes('corporeal'),
    'Should NOT have corporeal (overridden by individual)',
  ).toBeFalsy();
});

it('vampires (undead humanoids) get both origin and type traits', () => {
  const creature = Creature.new();
  // Undead origin: bloodless, corporeal, dynamic, immortal, nonliving
  // Humanoid type: ensouled
  // No conflicts here, so it should have all of them.
  creature.setRequiredProperties({
    alignment: 'neutral evil',
    base_class: 'hybrid',
    creature_origin: 'undead',
    creature_types: ['humanoid'],
    elite: false,
    level: 5,
    size: 'medium',
  });

  const traits = creature.getStandardTraits();
  expect(traits.includes('bloodless'), 'Should have bloodless (from undead)').toBeTruthy();
  expect(traits.includes('ensouled'), 'Should have ensouled (from humanoid)').toBeTruthy();
  expect(traits.includes('immortal'), 'Should have immortal (from undead)').toBeTruthy();
  expect(traits.includes('nonliving'), 'Should have nonliving (from undead)').toBeTruthy();
  expect(traits.includes('corporeal'), 'Should have corporeal (from undead)').toBeTruthy();
});
