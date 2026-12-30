import type { Creature } from '@src/character_sheet/creature';
import type { RiseMonsterRole } from '@src/character_sheet/rise_data';
import type { MonsterWeapon } from '@src/monsters/weapons';
import { formatStockMonsterName, type StockMonsters } from '../stock_monsters';

export type NonIntAttributeWeights = readonly [
  str: number,
  dex: number,
  con: number,
  per: number,
  wil: number,
];

export interface StockMonsterRoleSpec {
  role: RiseMonsterRole;
  weights: NonIntAttributeWeights;
  weapon: MonsterWeapon;
  knowledge: string;
  applyAbilities: (creature: Creature, rank: number, elite: boolean) => void;
}

/**
 * Allocates `total` points across `[STR, DEX, CON, PER, WIL]` using exact
 * largest-remainder apportionment capped at `maxPerAttr`, returning
 * `[STR, DEX, CON, intelligence, PER, WIL]` to match `Creature.setBaseAttributes()`.
 * Remainder ties break by highest weight, then lowest index.
 */
export function allocateStockMonsterAttributes(
  weights: NonIntAttributeWeights,
  total: number,
  maxPerAttr: number,
  intelligence = 0,
): [number, number, number, number, number, number] {
  const weightSum = weights.reduce((sum, w) => sum + w, 0);
  if (weightSum <= 0) {
    throw new Error('Stock monster attribute weights must sum to a positive number.');
  }

  const quotas = weights.map((w) => (total * w) / weightSum);
  const vals = quotas.map((q) => Math.min(maxPerAttr, Math.floor(q)));
  let remaining = total - vals.reduce((sum, v) => sum + v, 0);

  while (remaining > 0) {
    let bestIdx = -1;
    let bestRemainder = -Infinity;
    for (let i = 0; i < vals.length; i++) {
      if (vals[i] >= maxPerAttr) {
        continue;
      }
      const rem = quotas[i] - vals[i];
      if (
        bestIdx === -1 ||
        rem > bestRemainder + 1e-12 ||
        (Math.abs(rem - bestRemainder) <= 1e-12 && weights[i] > weights[bestIdx])
      ) {
        bestIdx = i;
        bestRemainder = rem;
      }
    }
    if (bestIdx === -1) {
      throw new Error(
        `Cannot allocate total ${total} across 5 attributes capped at ${maxPerAttr}.`,
      );
    }
    vals[bestIdx] += 1;
    remaining -= 1;
  }

  return [vals[0], vals[1], vals[2], intelligence, vals[3], vals[4]];
}

export function registerStockMonsterRole(stock: StockMonsters, spec: StockMonsterRoleSpec): void {
  for (let level = 1; level <= 21; level++) {
    const rank = Math.ceil(level / 3);
    for (const elite of [false, true]) {
      const total = (elite ? 15 : 9) + level;
      const maxPerAttr = (elite ? 6 : 5) + rank;
      const name = formatStockMonsterName(spec.role, level, elite);

      stock.addMonster(
        name,
        (creature) => {
          // Use 'aberration' (ensouled only) and trained 'awareness' to avoid
          // humanoid/beast/untrained-skill guideline warnings in monster_validation.ts.
          // setRequiredProperties() also auto-adds Elite Cleanse for elites.
          creature.setRequiredProperties({
            alignment: 'neutral',
            base_class: spec.role,
            creature_origin: 'natural',
            creature_types: ['aberration'],
            elite,
            level,
            size: 'medium',
          });
          creature.setBaseAttributes(
            allocateStockMonsterAttributes(spec.weights, total, maxPerAttr),
          );
          creature.setTrainedSkills(['awareness']);
          creature.setKnowledgeResults({ normal: spec.knowledge });
          creature.addWeaponMult(spec.weapon, {
            displayName: 'Monstrous Strike',
            isMagical: false,
          });
          spec.applyAbilities(creature, rank, elite);
        },
        { role: spec.role, level, elite },
      );
    }
  }
}
