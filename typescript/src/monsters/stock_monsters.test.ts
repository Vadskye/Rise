import { beforeAll, describe, expect, it } from 'vitest';
import { StockCharacters } from '@src/character_sheet/stock_characters';
import { buildSnapshotForCreature, CombatScenario } from '@src/combat/combat_scenario';
import { checkValidMonster } from './monster_validation';
import { STOCK_MONSTER_ROLES, StockMonsters, formatStockMonsterName } from './stock_monsters';
import { allocateStockMonsterAttributes } from './stock_monsters/shared';

const UPGRADED_REPLACEMENTS: ReadonlyArray<[base: string, upgraded: string]> = [
  ['Steady Slam', 'Steady Slam+'],
  ['Desperate Smash', 'Desperate Smash+'],
  ['Ground Stomp', 'Ground Stomp+'],
  ['True Strike', 'Empowered True Strike'],
  ['Empowering Roar', 'Empowering Roar+'],
  ['Thunderous Shout', 'Thunderous Shout+'],
  ['Bloodletter', 'Bloodletter+'],
  ['Rend the Hide', 'Rend the Hide+'],
  ['Desperate Bloodwhirl', 'Desperate Bloodwhirl+'],
  ['I Am Your Opponent', 'I Am Your Opponent+'],
];

describe('allocateStockMonsterAttributes', () => {
  it('apportions totals cleanly across edge levels and caps', () => {
    const bruteWeights = [4, 1, 3, 1, 1] as const;

    const l1Normal = allocateStockMonsterAttributes(bruteWeights, 10, 6);
    expect(l1Normal[3]).toBe(0);
    expect(l1Normal[0] + l1Normal[1] + l1Normal[2] + l1Normal[4] + l1Normal[5]).toBe(10);
    expect(l1Normal.every((v) => v <= 6)).toBe(true);

    const l1Elite = allocateStockMonsterAttributes(bruteWeights, 16, 7);
    expect(l1Elite[0] + l1Elite[1] + l1Elite[2] + l1Elite[4] + l1Elite[5]).toBe(16);
    expect(l1Elite.every((v) => v <= 7)).toBe(true);

    const l21Normal = allocateStockMonsterAttributes(bruteWeights, 30, 12);
    expect(l21Normal[0] + l21Normal[1] + l21Normal[2] + l21Normal[4] + l21Normal[5]).toBe(30);
    expect(l21Normal.every((v) => v <= 12)).toBe(true);

    const l21Elite = allocateStockMonsterAttributes(bruteWeights, 36, 13);
    expect(l21Elite[0] + l21Elite[1] + l21Elite[2] + l21Elite[4] + l21Elite[5]).toBe(36);
    expect(l21Elite.every((v) => v <= 13)).toBe(true);
  });

  it('redistributes remainder when a heavily weighted attribute hits the cap', () => {
    const attrs = allocateStockMonsterAttributes([100, 1, 1, 1, 1], 10, 6);
    expect(attrs).toEqual([6, 1, 1, 0, 1, 1]);
  });
});

describe('StockMonsters', () => {
  let stock: StockMonsters;
  let characters: StockCharacters;

  beforeAll(() => {
    stock = new StockMonsters();
    stock.addAllMonsters();
    characters = new StockCharacters();
    characters.addAllCharacters();
  });

  it('registers all 210 unique title-case monsters and returns distinct clones', () => {
    const names = stock.getMonsterNames();
    expect(names).toHaveLength(210);
    expect(new Set(names).size).toBe(210);
    for (const name of names) {
      expect(name).not.toBe(name.toLowerCase());
    }

    const name = formatStockMonsterName('brute', 1, false);
    const m1 = stock.getMonster(name);
    const m2 = stock.getMonster(name);
    expect(m1).not.toBeNull();
    expect(m2).not.toBeNull();
    expect(m1).not.toBe(m2);
    expect(stock.getMonster('Missing Monster')).toBeNull();
  });

  it('validates all 210 monsters with zero requirement violations and zero guideline warnings', () => {
    for (const role of STOCK_MONSTER_ROLES) {
      for (let level = 1; level <= 21; level++) {
        const rank = Math.ceil(level / 3);
        for (const elite of [false, true]) {
          const name = formatStockMonsterName(role, level, elite);
          const monster = stock.getMonsterReadOnly(name);
          expect(monster, name).not.toBeNull();
          if (!monster) {
            continue;
          }

          const meta = stock.getMonsterMetadata(name);
          expect(meta).toEqual({ role, level, elite });

          expect(monster.hit_points, name).toBeGreaterThan(0);
          expect(monster.level, name).toBe(level);
          expect(monster.base_class, name).toBe(role);
          expect(Boolean(monster.elite), name).toBe(elite);
          expect(monster.creature_types, name).toEqual(['aberration']);
          expect(monster.body_armor_name, name).toBeFalsy();
          expect(monster.shield_name, name).toBeFalsy();

          const nonIntAttrs = [
            monster.strength,
            monster.dexterity,
            monster.constitution,
            monster.perception,
            monster.willpower,
          ];
          const expectedTotal = (elite ? 15 : 9) + level;
          const expectedMax = (elite ? 6 : 5) + rank;
          expect(monster.intelligence, name).toBe(0);
          expect(
            nonIntAttrs.reduce((sum, v) => sum + v, 0),
            name,
          ).toBe(expectedTotal);
          for (const attr of nonIntAttrs) {
            expect(attr, name).toBeLessThanOrEqual(expectedMax);
          }

          const abilities = monster.getActiveAbilities();
          const abilityNames = new Set(abilities.map((a) => a.name));
          expect(abilityNames.has('Monstrous Strike'), name).toBe(true);
          if (elite) {
            expect(
              abilities.some((a) => a.usageTime === 'elite'),
              name,
            ).toBe(true);
          }
          for (const [base, upgraded] of UPGRADED_REPLACEMENTS) {
            if (abilityNames.has(upgraded)) {
              expect(abilityNames.has(base), `${name}: ${base} coexists with ${upgraded}`).toBe(
                false,
              );
            }
          }

          const validation = checkValidMonster(monster);
          expect(validation.requirements, name).toEqual([]);
          expect(validation.guidelines, name).toEqual([]);
        }
      }
    }
  });

  it('runs deterministic combat smoke tests across levels, roles, and variants', () => {
    const levels = [1, 5, 10, 15, 21];
    for (const level of levels) {
      const fighter = characters.getCharacterReadOnly(`Fighter ${level}`);
      expect(fighter, `Fighter ${level}`).not.toBeNull();
      if (!fighter) {
        continue;
      }

      for (const role of STOCK_MONSTER_ROLES) {
        for (const elite of [false, true]) {
          const monsterName = formatStockMonsterName(role, level, elite);
          const monster = stock.getMonsterReadOnly(monsterName);
          expect(monster, monsterName).not.toBeNull();
          if (!monster) {
            continue;
          }

          const scenario = CombatScenario.fromSnapshots([
            { name: 'PCs', members: [buildSnapshotForCreature(fighter, 'PCs')] },
            { name: 'Monsters', members: [buildSnapshotForCreature(monster, 'Monsters')] },
          ]);
          const summary = scenario.simulate(5, { seed: 1 });
          expect(summary.averageTurns, monsterName).toBeGreaterThan(0);
          expect(Number.isFinite(summary.winRates['PCs'] ?? NaN), monsterName).toBe(true);
        }
      }
    }
  });
});
