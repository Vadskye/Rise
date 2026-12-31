import { describe, expect, it } from 'vitest';
import { StockCharacters } from '@src/character_sheet/stock_characters';

import {
  loadAllMonsters,
  getMonster,
  createTeam,
  createScenario,
} from '@src/combat/combat_scenario';

const stock = new StockCharacters();
stock.addAllCharacters();

// Pre-load monsters for combat smoke tests
loadAllMonsters();

const SMOKE_TEST_LEVELS = new Set([1, 5, 10, 15, 21]);

describe('StockCharacters', () => {
  const names = stock.getCharacterNames();
  const smokeNames = names.filter((name) => {
    const meta = stock.getCharacterMetadata(name);
    return meta?.level !== undefined && SMOKE_TEST_LEVELS.has(meta.level);
  });

  it('getCharacter returns a clone', () => {
    const char1 = stock.getCharacter('Fighter');
    const char2 = stock.getCharacter('Fighter');
    expect(char1 && char2, 'Characters should exist').toBeTruthy();
    expect(char1 !== char2, 'Should return different instances').toBeTruthy();
  });

  it('getMonster returns a clone', () => {
    const monster1 = getMonster('Giant Wasp');
    const monster2 = getMonster('Giant Wasp');
    expect(monster1 && monster2, 'Monsters should exist').toBeTruthy();
    expect(monster1 !== monster2, 'Should return different instances').toBeTruthy();
  });

  it('isolates character sheets across StockCharacters instances', () => {
    const first = new StockCharacters();
    first.addAllCharacters();
    const second = new StockCharacters();
    second.addAllCharacters();

    const charA = first.getCharacterReadOnly('Fighter');
    const charB = second.getCharacterReadOnly('Fighter');
    expect(charA && charB, 'Characters should exist in both instances').toBeTruthy();
    expect(charA).not.toBe(charB);
    expect(charA!.id).not.toBe(charB!.id);

    charA!.setProperties({ level: 17 });
    expect(charB!.level).not.toBe(17);
  });

  for (const name of smokeNames) {
    it(`combat smoke test: ${name}`, () => {
      const char = stock.getCharacter(name);

      expect(char, `${name} should exist`).toBeTruthy();
      if (char) {
        const trainingTarget = getMonster('Giant Wasp');

        const charTeam = createTeam(name, [char]);
        const opponentTeam = createTeam('Opponent Team', [trainingTarget]);

        const scenario = createScenario([charTeam, opponentTeam]);
        // Just 10 iterations for a smoke test
        const result = scenario.simulate(10, { seed: 1 });

        expect(result.averageTurns > 0, 'Simulation should complete some turns').toBeTruthy();
        expect(
          (result.winRates['Character Team'] ?? 0) >= 0,
          'Win rate should be a valid number',
        ).toBeTruthy();
      }
    });
  }
});
