import { beforeEach, expect, it } from 'vitest';
import { Grimoire } from '@src/monsters/grimoire';
import {
  explainMonster,
  explainMonsterAttacks,
  stripRankScalingText,
} from '@src/scripts/explain_monster';
import { Creature } from '@src/character_sheet/creature';
import { applyCompiledArchetypeToCreature } from '@src/builds/stock_character_grants';
import { getArchetypeRanks } from '@src/classes/archetypes/apply_archetypes';
import {
  clearAllCharacterSheets,
  createCharacterSheet,
} from '@src/character_sheet/current_character_sheet';

beforeEach(() => {
  clearAllCharacterSheets();
});

it('explainMonster output includes defenses, accuracy, power, and damage', () => {
  const grimoire = new Grimoire();
  grimoire.addAllMonsters();

  const minotaur = grimoire.getMonster('Minotaur')!;
  expect(minotaur, 'Minotaur exists').toBeTruthy();

  const logs: string[] = [];
  const originalLog = console.log;
  console.log = (...args: unknown[]) => {
    logs.push(args.join(' '));
  };

  try {
    explainMonster(minotaur);
  } finally {
    console.log = originalLog;
  }

  const output = logs.join('\n');

  // Verify headers and core properties
  expect(output).toMatch(/--- Defenses & Speed ---/);
  expect(output).toMatch(/--- Core Accuracy & Power ---/);
  expect(output).toMatch(/Base Accuracy\s+:\s+3/);
  expect(output).toMatch(/Brawling Accuracy\s+:\s+6/);
  expect(output).toMatch(/Mundane Power\s+:\s+12/);
  expect(output).toMatch(/Magical Power\s+:\s+7/);
  expect(output).toMatch(/Dice Increment\s+:\s+1/);
  expect(output).toMatch(/Monster Rank\s+:\s+3/);
  expect(output).toMatch(/--- Attack Accuracy & Damage ---/);

  // Verify strike attacks explain damage
  expect(output).toMatch(/Charging Gore/);
  expect(output).toMatch(/Damage\s+:\s+2d8\+12 damage/);
  expect(output).toMatch(/Strike with horn/);
  expect(output).toMatch(/base 1d6 \+ 1 increment -> 1d8, 2x weapon damage -> 2d8/);
  expect(output).toMatch(/Power Added\s+:\s+\+12/);

  // Verify DR attacks explain damage
  expect(output).toMatch(/Ground Stomp/);
  expect(output).toMatch(/Damage\s+:\s+2d6\+1d10\+6 damage/);
  expect(output).toMatch(/Damage Rank 2/);
  expect(output).toMatch(/Base Dice\s+:\s+1d10/);
  expect(output).toMatch(/Excess Rank\s+:\s+\+2d6/);
  expect(output).toMatch(/Power Added\s+:\s+\+6/);
});

it('explainMonsterAttacks on spellcaster explains magical DR and non-damaging attacks', () => {
  const grimoire = new Grimoire();
  grimoire.addAllMonsters();

  const aboleth = grimoire.getMonster('Aboleth')!;
  expect(aboleth, 'Aboleth exists').toBeTruthy();

  const logs: string[] = [];
  const originalLog = console.log;
  console.log = (...args: unknown[]) => {
    logs.push(args.join(' '));
  };

  try {
    explainMonsterAttacks(aboleth);
  } finally {
    console.log = originalLog;
  }

  const output = logs.join('\n');

  // Psionic Blast: DR 2, magical power 16 -> +8
  expect(output).toMatch(/Psionic Blast/);
  expect(output).toMatch(/Damage\s+:\s+1d10\+8 damage/);
  expect(output).toMatch(/Damage Rank 2/);
  expect(output).toMatch(/Base Dice\s+:\s+1d10/);
  expect(output).toMatch(/Power Added\s+:\s+\+8 \(magical power 16, \+1 per 2 power\)/);

  // Mind Crush: DR 5, magical power 16 -> +8d6
  expect(output).toMatch(/Mind Crush/);
  expect(output).toMatch(/Damage\s+:\s+9d6 damage/);
  expect(output).toMatch(/Damage Rank 5/);
  expect(output).toMatch(/Base Dice\s+:\s+1d6/);
  expect(output).toMatch(/Power Added\s+:\s+\+8d6 \(magical power 16, 1d6 per 2 power\)/);

  // Cause Fear: Non-damaging attack, should have Attack text but no Damage line
  const causeFearSection = output.slice(output.indexOf('Cause Fear'));
  const nextSection = causeFearSection.slice(0, causeFearSection.indexOf('* Tentacle Slam'));
  expect(nextSection).toMatch(/Attack text\s+:/);
  expect(nextSection).not.toMatch(/Damage\s+:/);
});

it('stripRankScalingText removes normalized and LaTeX rank scaling clauses', () => {
  expect(
    stripRankScalingText(
      'When it does, you reduce your stamina by 2. 4 The monk 21 gains a +1 accuracy bonus. 5 The strike deals double weapon damage.',
    ),
  ).toBe('When it does, you reduce your stamina by 2.');

  expect(
    stripRankScalingText(
      'Make a strike that deals double damage. \\rankline \\rank{4} You gain a +1 accuracy bonus.',
    ),
  ).toBe('Make a strike that deals double damage.');

  expect(
    stripRankScalingText('The monk 21 makes a +11 melee strike vs. Armor with its fists.'),
  ).toBe('The monk 21 makes a +11 melee strike vs. Armor with its fists.');
});

it('explainMonsterAttacks prunes rank scaling from Attack text and applies upgraded global multiplier', () => {
  const sheet = createCharacterSheet('Monk 21');
  sheet.setProperties({ name: 'Monk 21' });
  const monk21 = new Creature(sheet);
  monk21.setRequiredProperties({
    alignment: 'lawful neutral',
    base_class: 'monk',
    elite: false,
    creature_origin: 'natural',
    creature_types: ['humanoid'],
    level: 21,
    size: 'medium',
  });
  monk21.setProperties({
    dexterity_at_creation: 3,
    willpower_at_creation: 2,
    perception_at_creation: 2,
    constitution_at_creation: 1,
    intelligence_at_creation: 0,
    strength_at_creation: 0,
  });
  monk21.setCharacterAttributeScaling('dexterity', 'willpower');
  monk21.setEquippedArmorName({ bodyArmor: 'ki barrier' });
  monk21.setEquippedArmorEffects({ bodyArmor: 'ki barrier' });
  monk21.addWeapon('punch/kick');
  monk21.addWeapon('punch/kick', { allowDuplicate: true });

  const [rank1, rank2, rank3] = getArchetypeRanks(21);
  applyCompiledArchetypeToCreature(monk21, [
    { archetype: 'EsotericWarrior', rank: rank1 },
    { archetype: 'Ki', rank: rank2 },
    { archetype: 'Airdancer', rank: rank3 },
  ]);
  sheet.triggerRecalculation();

  const logs: string[] = [];
  const originalLog = console.log;
  console.log = (...args: unknown[]) => {
    logs.push(args.join(' '));
  };

  try {
    explainMonsterAttacks(monk21);
  } finally {
    console.log = originalLog;
  }

  const output = logs.join('\n');
  const investedBlowStart = output.indexOf('* Invested Blow');
  expect(investedBlowStart).toBeGreaterThanOrEqual(0);
  const nextAbilityStart = output.indexOf('\n  *', investedBlowStart + 1);
  const investedBlowSection =
    nextAbilityStart >= 0
      ? output.slice(investedBlowStart, nextAbilityStart)
      : output.slice(investedBlowStart);

  expect(investedBlowSection).not.toContain('4 The monk 21 gains');
  expect(investedBlowSection).not.toContain('7 The strike deals triple damage.');
  expect(investedBlowSection).toMatch(/Damage\s+:\s+9d3\+24 damage/);
  expect(investedBlowSection).toContain('3x weapon damage -> 3d3, 3x global damage -> 9d3');
  expect(investedBlowSection).toContain('magical power 17 * 0.5 power mult * 3 global mult');

  const dfaStart = output.indexOf('* Death From Above');
  expect(dfaStart).toBeGreaterThanOrEqual(0);
  const dfaNext = output.indexOf('\n  *', dfaStart + 1);
  const dfaSection = dfaNext >= 0 ? output.slice(dfaStart, dfaNext) : output.slice(dfaStart);
  expect(dfaSection).not.toContain('4 This extra damage is doubled');
  expect(dfaSection).not.toContain('7 The extra damage increases to 4d6');
});
