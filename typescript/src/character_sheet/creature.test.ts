import { expect, it } from 'vitest';
import { Creature } from './creature';
import { getCurrentCharacterSheet } from '@src/character_sheet/current_character_sheet';

it('can set a trained skill', () => {
  const creature = Creature.new();
  creature.setProperties({
    level: 20,
  });
  creature.setTrainedSkills(['awareness']);
  const vals = creature.getPropertyValues(['accuracy', 'awareness']);
  expect(vals).toEqual({
    accuracy: 10, // Make sure that general calculations worked
    awareness: 13,
  });
  expect(creature.getTrainedSkillNames()).toEqual(['awareness']);
});

it('can set a trained knowledge skill', () => {
  const creature = Creature.new();
  creature.setProperties({
    level: 20,
  });
  creature.setTrainedSkills(['awareness', 'knowledge_arcana', 'knowledge_local']);
  expect(creature.getTrainedKnowledgeSkillNames()).toEqual(['knowledge_arcana', 'knowledge_local']);
});

it('can increase accuracy with a custom modifier', () => {
  const creature = Creature.new();
  creature.addCustomModifier({
    name: 'Precise',
    numericEffects: [
      {
        modifier: 20,
        statistic: 'accuracy',
      },
    ],
  });
  const sheet = creature.getSheetForTesting();
  expect(
    sheet.getPropertyValue('repeating_permanentmodifiers_0_statistic0'),
    'Permanent modifier should affect accuracy',
  ).toBe('accuracy');
  expect(
    sheet.getPropertyValue('repeating_permanentmodifiers_0_value0'),
    'Permanent modifier value',
  ).toBe(20);

  expect(creature.accuracy, 'Total accuracy').toBe(20);
});

it('can increase a skill with a custom modifier', () => {
  const creature = Creature.new();
  creature.addCustomModifier({
    name: 'Really Athletic',
    numericEffects: [
      {
        modifier: 20,
        statistic: 'athletics',
      },
    ],
  });
  expect(creature.athletics).toBe(20);
});

it('can increase all skills with all_checks custom modifier', () => {
  const creature = Creature.new();
  creature.addCustomModifier({
    name: 'Autumn',
    numericEffects: [
      {
        modifier: 2,
        statistic: 'all_checks',
      },
    ],
  });
  expect(creature.athletics, 'Athletics gets all_checks bonus').toBe(2);
  expect(creature.stealth, 'Stealth gets all_checks bonus').toBe(2);
  expect(creature.awareness, 'Awareness gets all_checks bonus').toBe(2);
  expect(creature.strength, 'Strength attribute is unchanged').toBe(0);
  expect(creature.accuracy, 'Accuracy is unchanged').toBe(0);

  // Stacks with all_skills
  creature.addCustomModifier({
    name: 'Skilled',
    numericEffects: [
      {
        modifier: 3,
        statistic: 'all_skills',
      },
    ],
  });
  expect(creature.athletics, 'Athletics stacks all_checks and all_skills').toBe(5);
  expect(creature.stealth, 'Stealth stacks all_checks and all_skills').toBe(5);
  expect(creature.awareness, 'Awareness stacks all_checks and all_skills').toBe(5);
});

it('can add immunity modifiers', () => {
  const creature = Creature.new();
  creature.addCustomModifier({
    name: 'Hotproof',
    immune: 'Fire',
  });
  creature.addCustomModifier({
    name: 'Coldproof',
    immune: 'Cold',
  });

  const sheet = creature.getSheetForTesting();
  expect(
    sheet.getRepeatingSectionValues('permanentmodifiers', 'immune'),
    'Repeating section values',
  ).toEqual(['Fire', 'Cold']);
  expect(sheet.getPropertyValue('repeating_permanentmodifiers_0_immune'), 'First modifier').toBe(
    'Fire',
  );
  expect(sheet.getPropertyValue('repeating_permanentmodifiers_1_immune'), 'Second modifier').toBe(
    'Cold',
  );

  expect(creature.immune).toBe('Cold, Fire');
});

it('automatic caching works and is cleared on mutation', () => {
  const creature = Creature.new();
  creature.setProperties({ level: 1 });

  // Access property to cache it
  const level1 = creature.level;
  expect(level1).toBe(1);

  // Directly modify the underlying sheet without the creature knowing
  const sheet = getCurrentCharacterSheet();
  sheet.setProperties({ level: 2 });
  expect(sheet.getPropertyValue('level')).toBe(2);
  // The creature still thinks its level is 1, because level is cached.
  expect(creature.level).toBe(1);

  // If we modify any statistic of the creature, it should clear the cache.
  creature.setTrainedSkills(['awareness']);
  expect(creature.level, 'Cache should be cleared after setting any statistic').toBe(2);
});

it('can apply armor effects', () => {
  const creature = Creature.new();
  creature.setEquippedArmorEffects({ bodyArmor: 'breastplate', shield: 'standard shield' });

  expect(creature.body_armor_defense, 'Body armor defense').toBe(4);
  expect(creature.body_armor_durability, 'Body armor durability').toBe(4);
  expect(creature.body_armor_speed, 'Body armor speed').toBe(-10);
  expect(creature.body_armor_vital_rolls, 'Body armor vital rolls').toBe(2);
  expect(creature.body_armor_usage_class, 'Body armor usage class').toBe('heavy');
  expect(creature.body_armor_dex_skill_modifier, 'Body armor dex skill modifier').toBe(-3);

  expect(creature.shield_defense, 'Shield defense').toBe(2);
});

it('setEquippedArmorName ignores body armor numeric effects but applies shield defense', () => {
  const creature = Creature.new();
  creature.setEquippedArmorName({ bodyArmor: 'breastplate', shield: 'standard shield' });

  expect(creature.body_armor_defense, 'Body armor defense should be falsy').toBeFalsy();
  expect(creature.body_armor_durability, 'Body armor durability should be falsy').toBeFalsy();
  expect(creature.body_armor_speed, 'Body armor speed penalty should be falsy').toBeFalsy();
  expect(creature.shield_defense, 'Shield defense should be 2 for standard shield').toBe(2);
  expect(creature.armor_defense, 'Armor defense includes shield bonus').toBe(2);
});

it('setEquipment applies shield defense and ignores body armor', () => {
  const creature = Creature.new();
  creature.setEquipment(['breastplate', 'buckler', 'broadsword']);

  expect(creature.body_armor_defense, 'Body armor defense should be falsy').toBeFalsy();
  expect(creature.shield_defense, 'Shield defense should be 1 for buckler').toBe(1);
  expect(creature.armor_defense, 'Armor defense includes buckler bonus').toBe(1);
});

it('shield defense adds to base creature armor defense', () => {
  const creature = Creature.new();
  creature.setRequiredProperties({
    alignment: 'neutral',
    base_class: 'warrior',
    creature_origin: 'natural',
    creature_types: ['humanoid'],
    elite: false,
    level: 4,
    size: 'medium',
  });
  creature.setBaseAttributes([2, 2, 2, 0, 0, 0]);
  const baseArmorDefense = creature.armor_defense;
  expect(
    typeof baseArmorDefense === 'number' && baseArmorDefense > 0,
    'Base armor defense should be positive number',
  ).toBeTruthy();

  creature.setEquippedArmorName({ bodyArmor: 'full plate', shield: 'standard shield' });
  expect(creature.armor_defense, 'Armor defense increases by shield defense').toBe(
    baseArmorDefense + 2,
  );
});

it('addThrowItem dynamically generates correct maneuvers', () => {
  const creature = Creature.new();
  creature.setRequiredProperties({
    alignment: 'chaotic evil',
    base_class: 'skirmisher',
    elite: false,
    creature_origin: 'natural',
    creature_types: ['humanoid'],
    level: 6,
    size: 'medium',
  });
  creature.addThrowItem("Alchemist's Fire");

  const ability = creature.getActiveAbility("Alchemist's Fire");
  expect(ability, 'Ability should exist').toBeTruthy();
  expect(ability?.kind).toBe('maneuver');
  expect(ability?.name).toBe("Alchemist's Fire");
  expect(ability?.attack?.targeting).toMatch(
    /Make an attack vs\. Armor and Reflex against something within \\shortrange\./,
  );
  expect(ability?.attack?.hit).toBe('$dr3l damage.');
  expect(ability?.tags).toEqual(['Fire']);

  creature.addThrowItem('Firebomb');
  const ability2 = creature.getActiveAbility('Firebomb');
  expect(ability2, 'Ability should exist').toBeTruthy();
  expect(ability2?.kind).toBe('maneuver');
  expect(ability2?.name).toBe('Firebomb');
  expect(ability2?.attack?.targeting).toMatch(
    /Make an attack vs\. Armor and Reflex against everything in a \\smallarea radius within \\shortrange\./,
  );
  expect(ability2?.attack?.hit).toBe('$dr3l damage.');
  expect(ability2?.attack?.halfOnMiss).toBe(true);
  expect(ability2?.tags).toEqual(['Fire']);
});

it('addStandardPoisonousStrike generates correct maneuver effect with clean lowercase poison name', () => {
  const creature = Creature.new();
  creature.setRequiredProperties({
    alignment: 'chaotic evil',
    base_class: 'skirmisher',
    elite: false,
    creature_origin: 'natural',
    creature_types: ['humanoid'],
    level: 6,
    size: 'medium',
  });
  creature.addStandardPoisonousStrike('stinger', 'Poison, Giant Wasp Venom');

  const ability = creature.getActiveAbility('Giant Wasp Venom');
  expect(ability, 'Ability should exist').toBeTruthy();
  expect(ability?.kind).toBe('maneuver');
  expect(ability?.name).toBe('Giant Wasp Venom');
  expect(ability?.effect).toMatch(
    /\\injury The target becomes \\glossterm\{poisoned\} by giant wasp venom\./,
  );
});
