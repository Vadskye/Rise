// Stock warriors fight with a natural bite and tank/goad maneuvers.
import type { StockMonsters } from '../stock_monsters';
import { registerStockMonsterRole } from './shared';

const WEAPON = 'bite';

export function addStockWarriors(stock: StockMonsters): void {
  registerStockMonsterRole(stock, {
    role: 'warrior',
    weights: [3, 1, 4, 1, 1],
    weapon: WEAPON,
    knowledge: 'A resilient warrior that hardens its defenses and forces nearby foes to engage it.',
    applyAbilities(creature, rank, elite) {
      creature.addManeuver('Parry');
      creature.addManeuver('Sinews of Steel');
      if (rank >= 3) {
        creature.addManeuver('Prepared Defense', { weapon: WEAPON, isMagical: false });
      }
      if (rank >= 5) {
        creature.addManeuver('Fortifying Force', { weapon: WEAPON, isMagical: false });
      }
      if (rank >= 7) {
        creature.addManeuver('Bracing Blow', { weapon: WEAPON, isMagical: false });
      }
      if (elite) {
        creature.addManeuver(rank >= 5 ? 'I Am Your Opponent+' : 'I Am Your Opponent', {
          usageTime: 'elite',
        });
      }
    },
  });
}
