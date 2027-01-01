import type {
  AttackActionSpec,
  CombatActionSpec,
  CombatantSnapshot,
  WeaponSnapshot,
} from '@src/combat/combat_types';
import { normalizeTagString } from '@src/core_mechanics/tag_utils';
import { SHIELDS, type Shield } from '@src/equipment/armor';

export interface SelectBestWeaponOptions {
  readonly mundanePower?: number;
  readonly excludeProjectile?: boolean;
  readonly onlyShield?: boolean;
}

function isShieldName(name: string): boolean {
  return SHIELDS.has(name.trim().toLowerCase() as Shield);
}

function hasAbilityTag(action: AttackActionSpec, tag: string): boolean {
  return action.tags.some((t) => normalizeTagString(String(t)) === tag);
}

export function scoreWeaponSnapshot(weapon: WeaponSnapshot, mundanePower = 0): number {
  return (
    weapon.damageDice.averageDamage() +
    weapon.powerMultiplier * mundanePower +
    weapon.accuracy * 1.5
  );
}

export function selectBestWeaponIndex(
  weapons: readonly WeaponSnapshot[],
  options: SelectBestWeaponOptions = {},
): number {
  const mundanePower = options.mundanePower ?? 0;
  const excludeProjectile = options.excludeProjectile ?? false;
  const onlyShield = options.onlyShield ?? false;

  let bestIndex = -1;
  let bestScore = -Infinity;
  let bestIsShield = true;

  for (let i = 0; i < weapons.length; i += 1) {
    const weapon = weapons[i];
    const shield = isShieldName(weapon.name);
    if (onlyShield && !shield) {
      continue;
    }
    if (excludeProjectile && weapon.isProjectile) {
      continue;
    }
    const score = scoreWeaponSnapshot(weapon, mundanePower);
    if (bestIndex === -1 || score > bestScore || (score === bestScore && bestIsShield && !shield)) {
      bestIndex = i;
      bestScore = score;
      bestIsShield = shield;
    }
  }

  return bestIndex;
}

export function rebindUnboundStrikeActions(snapshot: CombatantSnapshot): CombatantSnapshot {
  if (snapshot.weapons.length === 0) {
    return snapshot;
  }

  const defaultIdx = selectBestWeaponIndex(snapshot.weapons, {
    mundanePower: snapshot.mundanePower,
    excludeProjectile: false,
  });
  const meleeIdx = selectBestWeaponIndex(snapshot.weapons, {
    mundanePower: snapshot.mundanePower,
    excludeProjectile: true,
  });
  const shieldIdx = selectBestWeaponIndex(snapshot.weapons, {
    mundanePower: snapshot.mundanePower,
    onlyShield: true,
  });

  let matched = false;

  const actions = snapshot.actions.map((action) => {
    if (action.kind !== 'attack' || !action.isStrike || action.weaponBinding !== 'auto') {
      return action;
    }
    const chosenIdx = action.requireShield
      ? shieldIdx
      : action.requireMelee
        ? meleeIdx
        : defaultIdx;
    if (chosenIdx < 0) {
      return action;
    }
    const weapon = snapshot.weapons[chosenIdx];
    matched = true;
    const hasKeen = action.critAccuracyBonus > 0 || hasAbilityTag(action, 'keen');
    const hasImpact = action.impactMissThreshold > 0 || hasAbilityTag(action, 'impact');
    const hasSubdual = action.isSubdual || hasAbilityTag(action, 'subdual');
    const hasSweeping = action.sweepingCount > 0;
    return {
      ...action,
      weaponIndex: chosenIdx,
      weaponAccuracy: weapon.accuracy,
      damageDice: weapon.damageDice,
      powerMultiplier: weapon.powerMultiplier,
      isProjectile: weapon.isProjectile,
      sweepingCount: action.ignoreSweeping
        ? 0
        : weapon.sweepingCount > 0
          ? weapon.sweepingCount
          : !weapon.isRanged && hasSweeping
            ? action.sweepingCount
            : 0,
      isRanged: weapon.isRanged || hasAbilityTag(action, 'ranged'),
      critAccuracyBonus: weapon.critAccuracyBonus + (!weapon.isKeen && hasKeen ? 2 : 0),
      impactMissThreshold:
        weapon.isImpact || hasImpact ? (Math.max(5, action.impactMissThreshold) as 0 | 5 | 8) : 0,
      isSubdual: weapon.rawTags.includes('Subdual') || hasSubdual,
    } satisfies AttackActionSpec;
  });

  return matched ? { ...snapshot, actions } : snapshot;
}

/**
 * Binds 0-based `weaponIndex` onto weapon/strike `AttackActionSpec` entries
 * that do not already carry one, isolating dual-wielded identical weapons.
 */
export function bindWeaponIndicesOnSnapshot(snapshot: CombatantSnapshot): CombatantSnapshot {
  if (snapshot.weapons.length === 0) {
    return snapshot;
  }

  const usedIndices = new Set<number>();
  let changed = false;
  const actions: CombatActionSpec[] = snapshot.actions.map((action) => {
    if (action.kind !== 'attack' || action.weaponIndex !== undefined) {
      if (action.kind === 'attack' && action.weaponIndex !== undefined) {
        usedIndices.add(action.weaponIndex);
      }
      return action;
    }
    if (action.sourceKind !== 'weapon' && !action.isStrike) {
      return action;
    }

    const actionLower = action.name.toLowerCase();
    let matchedIndex: number | undefined;
    let firstMatchingIndex: number | undefined;
    for (let i = 0; i < snapshot.weapons.length; i++) {
      const weaponLower = snapshot.weapons[i].name.toLowerCase();
      if (actionLower.includes(weaponLower)) {
        if (firstMatchingIndex === undefined) {
          firstMatchingIndex = i;
        }
        if (!usedIndices.has(i)) {
          matchedIndex = i;
          break;
        }
      }
    }

    const assigned = matchedIndex ?? firstMatchingIndex;
    if (assigned === undefined) {
      return action;
    }
    usedIndices.add(assigned);
    changed = true;
    return { ...action, weaponIndex: assigned };
  });

  return changed ? { ...snapshot, actions } : snapshot;
}
