// Stock snipers are spell-based because equipment/weapons.ts has zero natural ranged weapons,
// keeping a light natural claw strictly for melee backup.
import type { StockMonsters } from '../stock_monsters';
import { registerStockMonsterRole } from './shared';

export function addStockSnipers(stock: StockMonsters): void {
  registerStockMonsterRole(stock, {
    role: 'sniper',
    weights: [1, 2, 1, 3, 3],
    weapon: 'claw',
    knowledge:
      'A ranged specialist that targets weak defenses with bolts of force and keeps a light claw for melee.',
    applyAbilities(creature, rank, elite) {
      const spellRank = Math.min(rank, 7);
      creature.addSpell(`Armor Bolt Rank ${spellRank}`);
      creature.addSpell(`Fortitude Bolt Rank ${spellRank}`);
      creature.addSpell(`Mental Bolt Rank ${spellRank}`);
      if (elite) {
        creature.addSpell(`Reflex Cone Rank ${spellRank}`, { usageTime: 'elite' });
      }
    },
  });
}
