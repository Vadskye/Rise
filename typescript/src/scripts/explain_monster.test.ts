import { beforeEach, expect, it } from 'vitest';
import { Grimoire } from '@src/monsters/grimoire';
import { explainMonster, explainMonsterAttacks } from '@src/scripts/explain_monster';
import { clearAllCharacterSheets } from '@src/character_sheet/current_character_sheet';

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
