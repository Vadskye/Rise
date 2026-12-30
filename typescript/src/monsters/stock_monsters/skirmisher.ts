// Stock skirmishers fight with natural claws and bleeding/crippling melee maneuvers.
// creature.ts:addActiveAbility() strips single-stamina costs on exertion maneuvers like Desperate Bloodwhirl.
import type { StockMonsters } from '../stock_monsters';
import { registerStockMonsterRole } from './shared';

const WEAPON = 'claws';

export function addStockSkirmishers(stock: StockMonsters): void {
  registerStockMonsterRole(stock, {
    role: 'skirmisher',
    weights: [2, 4, 1, 2, 1],
    weapon: WEAPON,
    knowledge:
      'A fast skirmisher that inflicts bleeding and crippling wounds with quick claw strikes.',
    applyAbilities(creature, rank, elite) {
      creature.addManeuver('Brow Gash', { weapon: WEAPON, isMagical: false });
      creature.addManeuver(rank >= 5 ? 'Bloodletter+' : 'Bloodletter', {
        weapon: WEAPON,
        isMagical: false,
      });
      if (rank >= 3) {
        creature.addManeuver(rank >= 7 ? 'Rend the Hide+' : 'Rend the Hide', {
          weapon: WEAPON,
          isMagical: false,
        });
      }
      if (elite) {
        creature.addManeuver(rank >= 5 ? 'Desperate Bloodwhirl+' : 'Desperate Bloodwhirl', {
          weapon: WEAPON,
          isMagical: false,
          usageTime: 'elite',
        });
      }
    },
  });
}
