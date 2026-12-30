// Stock leaders use a natural fist, buff/debuff shouts, and Armor Bolt for ranged pressure.
import type { StockMonsters } from '../stock_monsters';
import { registerStockMonsterRole } from './shared';

export function addStockLeaders(stock: StockMonsters): void {
  registerStockMonsterRole(stock, {
    role: 'leader',
    weights: [2, 1, 2, 2, 3],
    weapon: 'fist',
    knowledge:
      'A commanding leader that bolsters allies, disrupts foes, and attacks with vocal force.',
    applyAbilities(creature, rank, elite) {
      const spellRank = Math.min(rank, 7);
      creature.addManeuver('Battle Command');
      creature.addManeuver('Deafening Shout');
      creature.addSpell(`Armor Bolt Rank ${spellRank}`);
      creature.addSpell(rank >= 7 ? 'Empowered True Strike' : 'True Strike');
      if (rank >= 3) {
        creature.addManeuver(rank >= 7 ? 'Empowering Roar+' : 'Empowering Roar');
      }
      if (rank >= 5) {
        creature.addManeuver('Faltering Roar');
      }
      if (elite) {
        creature.addManeuver(rank >= 5 ? 'Thunderous Shout+' : 'Thunderous Shout', {
          usageTime: 'elite',
        });
      }
    },
  });
}
