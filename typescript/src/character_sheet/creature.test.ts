import t from 'tap';
import { Creature } from './creature';
import { getCurrentCharacterSheet } from '@src/character_sheet/current_character_sheet';

t.test('can set a trained skill', (t) => {
  const creature = Creature.new();
  creature.setProperties({
    level: 20,
  });
  creature.setTrainedSkills(['awareness']);
  const vals = creature.getPropertyValues(['accuracy', 'awareness']);
  t.matchOnly(vals, {
    accuracy: 10, // Make sure that general calculations worked
    awareness: 13,
  });
  t.matchOnly(creature.getTrainedSkillNames(), ['awareness']);
  t.end();
});

t.test('can set a trained knowledge skill', (t) => {
  const creature = Creature.new();
  creature.setProperties({
    level: 20,
  });
  creature.setTrainedSkills(['awareness', 'knowledge_arcana', 'knowledge_local']);
  t.matchOnly(creature.getTrainedKnowledgeSkillNames(), ['knowledge_arcana', 'knowledge_local']);
  t.end();
});

t.test('can increase accuracy with a custom modifier', (t) => {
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
  t.equal(
    sheet.getPropertyValue('repeating_permanentmodifiers_0_statistic0'),
    'accuracy',
    'Permanent modifier should affect accuracy',
  );
  t.equal(
    sheet.getPropertyValue('repeating_permanentmodifiers_0_value0'),
    20,
    'Permanent modifier value',
  );

  t.equal(creature.accuracy, 20, 'Total accuracy');
  t.end();
});

t.test('can increase a skill with a custom modifier', (t) => {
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
  t.equal(creature.athletics, 20);
  t.end();
});

t.test('can increase all skills with all_checks custom modifier', (t) => {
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
  t.equal(creature.athletics, 2, 'Athletics gets all_checks bonus');
  t.equal(creature.stealth, 2, 'Stealth gets all_checks bonus');
  t.equal(creature.awareness, 2, 'Awareness gets all_checks bonus');
  t.equal(creature.strength, 0, 'Strength attribute is unchanged');
  t.equal(creature.accuracy, 0, 'Accuracy is unchanged');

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
  t.equal(creature.athletics, 5, 'Athletics stacks all_checks and all_skills');
  t.equal(creature.stealth, 5, 'Stealth stacks all_checks and all_skills');
  t.equal(creature.awareness, 5, 'Awareness stacks all_checks and all_skills');
  t.end();
});

t.test('can add immunity modifiers', (t) => {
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
  t.matchOnly(
    sheet.getRepeatingSectionValues('permanentmodifiers', 'immune'),
    ['Fire', 'Cold'],
    'Repeating section values',
  );
  t.equal(
    sheet.getPropertyValue('repeating_permanentmodifiers_0_immune'),
    'Fire',
    'First modifier',
  );
  t.equal(
    sheet.getPropertyValue('repeating_permanentmodifiers_1_immune'),
    'Cold',
    'Second modifier',
  );

  t.equal(creature.immune, 'Cold, Fire');
  t.end();
});

t.test('automatic caching works and is cleared on mutation', (t) => {
  const creature = Creature.new();
  creature.setProperties({ level: 1 });

  // Access property to cache it
  const level1 = creature.level;
  t.equal(level1, 1);

  // Directly modify the underlying sheet without the creature knowing
  const sheet = getCurrentCharacterSheet();
  sheet.setProperties({ level: 2 });
  t.equal(sheet.getPropertyValue('level'), 2);
  // The creature still thinks its level is 1, because level is cached.
  t.equal(creature.level, 1);

  // If we modify any statistic of the creature, it should clear the cache.
  creature.setTrainedSkills(['awareness']);
  t.equal(creature.level, 2, 'Cache should be cleared after setting any statistic');

  t.end();
});

t.test('can apply armor effects', (t) => {
  const creature = Creature.new();
  creature.setEquippedArmorEffects({ bodyArmor: 'breastplate', shield: 'standard shield' });

  t.equal(creature.body_armor_defense, 4, 'Body armor defense');
  t.equal(creature.body_armor_durability, 5, 'Body armor durability');
  t.equal(creature.body_armor_speed, -10, 'Body armor speed');
  t.equal(creature.body_armor_vital_rolls, 2, 'Body armor vital rolls');
  t.equal(creature.body_armor_usage_class, 'heavy', 'Body armor usage class');
  t.equal(creature.body_armor_dex_skill_modifier, -3, 'Body armor dex skill modifier');

  t.equal(creature.shield_defense, 2, 'Shield defense');

  t.end();
});

t.test(
  'setEquippedArmorName ignores body armor numeric effects but applies shield defense',
  (t) => {
    const creature = Creature.new();
    creature.setEquippedArmorName({ bodyArmor: 'breastplate', shield: 'standard shield' });

    t.notOk(creature.body_armor_defense, 'Body armor defense should be falsy');
    t.notOk(creature.body_armor_durability, 'Body armor durability should be falsy');
    t.notOk(creature.body_armor_speed, 'Body armor speed penalty should be falsy');
    t.equal(creature.shield_defense, 2, 'Shield defense should be 2 for standard shield');
    t.equal(creature.armor_defense, 2, 'Armor defense includes shield bonus');

    t.end();
  },
);

t.test('setEquipment applies shield defense and ignores body armor', (t) => {
  const creature = Creature.new();
  creature.setEquipment(['breastplate', 'buckler', 'broadsword']);

  t.notOk(creature.body_armor_defense, 'Body armor defense should be falsy');
  t.equal(creature.shield_defense, 1, 'Shield defense should be 1 for buckler');
  t.equal(creature.armor_defense, 1, 'Armor defense includes buckler bonus');

  t.end();
});

t.test('shield defense adds to base creature armor defense', (t) => {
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
  t.ok(
    typeof baseArmorDefense === 'number' && baseArmorDefense > 0,
    'Base armor defense should be positive number',
  );

  creature.setEquippedArmorName({ bodyArmor: 'full plate', shield: 'standard shield' });
  t.equal(
    creature.armor_defense,
    baseArmorDefense + 2,
    'Armor defense increases by shield defense',
  );

  t.end();
});

t.test('addThrowItem dynamically generates correct maneuvers', (t) => {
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
  t.ok(ability, 'Ability should exist');
  t.equal(ability?.kind, 'maneuver');
  t.equal(ability?.name, "Alchemist's Fire");
  t.match(
    ability?.attack?.targeting,
    /Make an attack vs\. Armor and Reflex against something within \\shortrange\./,
  );
  t.equal(ability?.attack?.hit, '$dr3l damage.');
  t.matchOnly(ability?.tags, ['Fire']);

  creature.addThrowItem('Firebomb');
  const ability2 = creature.getActiveAbility('Firebomb');
  t.ok(ability2, 'Ability should exist');
  t.equal(ability2?.kind, 'maneuver');
  t.equal(ability2?.name, 'Firebomb');
  t.match(
    ability2?.attack?.targeting,
    /Make an attack vs\. Armor and Reflex against everything in a \\smallarea radius within \\shortrange\./,
  );
  t.equal(ability2?.attack?.hit, '$dr3l damage.');
  t.equal(ability2?.attack?.halfOnMiss, true);
  t.matchOnly(ability2?.tags, ['Fire']);

  t.end();
});

t.test(
  'addStandardPoisonousStrike generates correct maneuver effect with clean lowercase poison name',
  (t) => {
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
    t.ok(ability, 'Ability should exist');
    t.equal(ability?.kind, 'maneuver');
    t.equal(ability?.name, 'Giant Wasp Venom');
    t.match(
      ability?.effect,
      /\\injury The target becomes \\glossterm\{poisoned\} by giant wasp venom\./,
    );
    t.end();
  },
);
