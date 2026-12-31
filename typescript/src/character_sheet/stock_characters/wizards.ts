import type { StockCharacters } from '../stock_characters';
import { Creature } from '../creature';
import { applyCompiledArchetypeToCreature } from '@src/builds/stock_character_grants';
import { getArchetypeRanks } from '@src/classes/archetypes/apply_archetypes';

export function addWizards(stock: StockCharacters) {
  stock.addCharacter('Wizard', (c) => applyWizardBase(c, 1), { baseClass: 'wizard' });
  for (let level = 1; level <= 21; level++) {
    stock.addCharacter(`Wizard ${level}`, (c) => applyWizardBase(c, level), {
      baseClass: 'wizard',
      level,
    });
  }
}

function applyWizardBase(c: Creature, level: number) {
  c.setRequiredProperties({
    alignment: 'lawful good',
    base_class: 'wizard',
    elite: false,
    creature_origin: 'natural',
    creature_types: ['humanoid'],
    level: level,
    size: 'medium',
  });
  // Since stock characters don't get a lot of benefit from Intelligence, wizards will look weaker than other stock characters.
  // That can still make them useful for some kinds of tests and comparisons.
  c.setProperties({
    intelligence_at_creation: 3,
    perception_at_creation: 2,
    willpower_at_creation: 2,
    constitution_at_creation: 1,
    strength_at_creation: 0,
    dexterity_at_creation: 0,
  });
  c.setCharacterAttributeScaling('intelligence', 'perception');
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
      { archetype: 'WizardArcaneMagic', rank: rank1 },
      { archetype: 'ArcaneScholar', rank: rank2 },
      { archetype: 'SchoolSpecialist', rank: rank3 },
    ],
    { spells },
  );
}
