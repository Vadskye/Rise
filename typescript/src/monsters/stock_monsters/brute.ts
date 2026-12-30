// Stock brutes fight with a natural slam and heavy impact / shockwave maneuvers.
// creature.ts:addActiveAbility() strips single-stamina costs on exertion maneuvers like Desperate Smash.
import type { StockMonsters } from '../stock_monsters';
import { registerStockMonsterRole } from './shared';

const WEAPON = 'slam';

export function addStockBrutes(stock: StockMonsters): void {
  registerStockMonsterRole(stock, {
    role: 'brute',
    weights: [4, 1, 3, 1, 1],
    weapon: WEAPON,
    knowledge: 'A heavily built brute that relies on high-impact melee strikes and shockwaves.',
    applyAbilities(creature, rank, elite) {
      creature.addManeuver('Armorcrusher', { weapon: WEAPON, isMagical: false });
      creature.addManeuver(rank >= 5 ? 'Steady Slam+' : 'Steady Slam', {
        weapon: WEAPON,
        isMagical: false,
      });
      if (rank >= 3) {
        creature.addManeuver(rank >= 7 ? 'Desperate Smash+' : 'Desperate Smash', {
          weapon: WEAPON,
          isMagical: false,
        });
      }
      if (elite) {
        const eliteManeuver =
          rank >= 5 ? 'Ground Stomp+' : rank >= 3 ? 'Mighty Stomp' : 'Ground Stomp';
        creature.addManeuver(eliteManeuver, { usageTime: 'elite' });
      }
    },
  });
}
