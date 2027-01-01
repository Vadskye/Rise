import { ActiveAbility } from '@src/abilities/active_abilities';
import { Creature } from '@src/character_sheet/creature';
import { DamageScaling } from '@src/core_mechanics/damage_scaling';
import { DicePool } from '@src/core_mechanics/dice_pool';

export type DamageRank = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export function parseDamageRank(rankText: string): DamageRank {
  const rank = {
    zero: 0,
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
  }[rankText.toLowerCase()];
  if (rank === undefined) {
    throw new Error(`Unable to parse damage rank '${rankText}'`);
  }

  return rank as DamageRank;
}

/**
 * Effective damage rank used for excess-rank scaling.
 * Maneuvers that automatically scale non-strike damage use one damage rank lower (min 0)
 * so excess-rank damage scaling stays balanced alongside augments like Mighty Maneuver.
 */
export function getEffectiveExcessDamageRank(
  ability: Pick<ActiveAbility, 'kind'>,
  damageRank: DamageRank,
): DamageRank {
  return ability.kind === 'maneuver' ? (Math.max(0, damageRank - 1) as DamageRank) : damageRank;
}

// Calculate damage for a non-strike ability (spells, etc.) based on the damage rank,
// the creature's power, and the excess rank from scaling. Despite the name, the exact
// same calculations are used for both HP and damage, so this handles both.
export function calculateDamage(
  monster: Creature,
  ability: ActiveAbility,
  damageRank: DamageRank,
  lowPowerScaling: boolean,
  damageOrHealing: 'damage' | 'healing' = 'damage',
): DicePool {
  const excessRank = Math.max(0, monster.calculateRank() - ability.rank);
  const scaling = lowPowerScaling ? DamageScaling.drl(damageRank) : DamageScaling.dr(damageRank);
  const excessDamageRank =
    damageOrHealing === 'damage' ? getEffectiveExcessDamageRank(ability, damageRank) : damageRank;
  const excessRankScaling =
    excessDamageRank === damageRank
      ? scaling.excessRankScaling
      : (lowPowerScaling ? DamageScaling.drl(excessDamageRank) : DamageScaling.dr(excessDamageRank))
          .excessRankScaling;
  const relevantPower = monster.getRelevantPower(ability.isMagical);

  return scaling.scaledPool(relevantPower, excessRank, excessRankScaling);
}
