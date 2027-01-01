import type { Creature } from '@src/character_sheet/creature';
import type {
  AttackActionSpec,
  CombatActionSpec,
  CombatantSnapshot,
  WeaponSnapshot,
} from '@src/combat/combat_types';
import { DicePool } from '@src/core_mechanics/dice_pool';
import type { WeaponTag } from '@src/equipment/types';
import { addDiceIncrementToPool } from '@src/equipment/weapons';
import type { CreaturePassiveMod, SnapshotPassiveMod } from './build_spec_types';

type DerivedStatKey = Extract<CreaturePassiveMod, { kind: 'derived_stat' }>['stat'];
type CreatureStatKey = Parameters<Creature['addSimpleModifier']>[0]['statistic'];

const DERIVED_STAT_TO_SHEET_STAT: Record<DerivedStatKey, string> = {
  hit_points_max: 'hit_points',
  injury_point: 'injury_point',
  maximum_stamina: 'maximum_stamina',
  attunement_points: 'attunement_points',
  armor_defense: 'armor_defense',
  brawn: 'brawn',
  fortitude: 'fortitude',
  reflex: 'reflex',
  mental: 'mental',
  accuracy: 'accuracy',
  brawling_accuracy: 'brawling_accuracy',
  accuracy_with_strikes: 'accuracy_with_strikes',
  mundane_power: 'mundane_power',
  magical_power: 'magical_power',
  speed: 'speed',
  vital_rolls: 'vital_rolls',
  weapon_dice_increment: 'weapon_dice_increment',
  durability: 'durability',
  initiative: 'initiative',
};

const SIMPLE_WEAPON_TAGS: Record<string, Exclude<WeaponTag, object>> = {
  ammunition: 'Ammunition',
  bow: 'Bow',
  clinch: 'Clinch',
  compact: 'Compact',
  heavy: 'Heavy',
  impact: 'Impact',
  keen: 'Keen',
  light: 'Light',
  long: 'Long',
  maneuverable: 'Maneuverable',
  mounted: 'Mounted',
  parrying: 'Parrying',
  resonating: 'Resonating',
  subdual: 'Subdual',
  'versatile grip': 'Versatile Grip',
  'versatile stance': 'Versatile Stance',
};

/**
 * Applies static pre-recalculation modifiers directly onto a staging `Creature`
 * using existing `Creature` APIs (must be called before `sheet.triggerRecalculation()`).
 */
export function applyStaticPassivesToCreature(
  creature: Creature,
  mods: readonly CreaturePassiveMod[],
): void {
  for (const mod of mods) {
    switch (mod.kind) {
      case 'attribute':
        creature.addSimpleModifier({
          name: mod.sourceKey,
          statistic: mod.attribute,
          value: mod.value,
        });
        break;
      case 'derived_stat': {
        const sheetStat = DERIVED_STAT_TO_SHEET_STAT[mod.stat];
        creature.addSimpleModifier({
          name: mod.sourceKey,
          statistic: sheetStat as unknown as CreatureStatKey,
          value: mod.value,
        });
        break;
      }
      case 'tag_defense':
        if (mod.mode === 'immune') {
          creature.addImmunity(mod.tag);
        } else if (mod.mode === 'resistant') {
          creature.addResistant(mod.tag);
        } else {
          creature.addVulnerability(mod.tag);
        }
        break;
    }
  }
}

function getTagKindLower(tag: WeaponTag): string {
  return typeof tag === 'string' ? tag.toLowerCase() : tag.kind.toLowerCase();
}

function parseWeaponTag(raw: string): WeaponTag {
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  const simple = SIMPLE_WEAPON_TAGS[lower];
  if (simple) {
    return simple;
  }

  const sweepingMatch = trimmed.match(/^sweeping\s*\((\d+)\)$/i);
  if (sweepingMatch) {
    return { kind: 'Sweeping', count: Number(sweepingMatch[1]) };
  }

  return trimmed as WeaponTag;
}

function getSweepingCount(tags: readonly WeaponTag[]): number {
  let total = 0;
  for (const tag of tags) {
    if (typeof tag === 'object' && tag.kind === 'Sweeping') {
      total += tag.count;
    }
  }
  return total;
}

function hasTag(tags: readonly WeaponTag[], targetLower: string): boolean {
  return tags.some((tag) => getTagKindLower(tag) === targetLower);
}

function matchesWeaponAction(
  action: CombatActionSpec,
  targetWeapon: WeaponSnapshot | undefined,
  weaponIndex?: number,
): action is AttackActionSpec {
  if (action.kind !== 'attack') {
    return false;
  }
  if (!targetWeapon) {
    return true;
  }
  if (action.sourceKind !== 'weapon' && !action.isStrike) {
    return false;
  }
  if (action.weaponIndex !== undefined && weaponIndex !== undefined) {
    return action.weaponIndex === weaponIndex;
  }
  return action.name.toLowerCase().includes(targetWeapon.name.toLowerCase());
}

/**
 * Purely applies post-snapshot passive modifications (`crit_accuracy`,
 * `weapon_dice_increment`, `strike_accuracy`, `weapon_tag`) and returns a new
 * `CombatantSnapshot` without mutating the input snapshot.
 */
export function applySnapshotPassives(
  snapshot: CombatantSnapshot,
  mods: readonly SnapshotPassiveMod[],
): CombatantSnapshot {
  if (mods.length === 0) {
    return snapshot;
  }

  const weapons: WeaponSnapshot[] = snapshot.weapons.map((weapon) => ({
    ...weapon,
    rawTags: [...weapon.rawTags],
  }));
  const actions: CombatActionSpec[] = snapshot.actions.map((action) => ({ ...action }));

  for (const mod of mods) {
    if (mod.kind === 'strike_higher_power') {
      for (let i = 0; i < actions.length; i++) {
        const action = actions[i];
        if (action.kind === 'attack' && (action.isStrike || action.sourceKind === 'weapon')) {
          actions[i] = {
            ...action,
            useHigherPower: true,
          };
        }
      }
      continue;
    }

    if (mod.kind === 'crit_accuracy') {
      if (mod.weaponIndex !== undefined) {
        const target = weapons[mod.weaponIndex];
        if (!target) {
          continue;
        }
        weapons[mod.weaponIndex] = {
          ...target,
          critAccuracyBonus: target.critAccuracyBonus + mod.bonus,
        };
        for (let i = 0; i < actions.length; i++) {
          const action = actions[i];
          if (matchesWeaponAction(action, target, mod.weaponIndex)) {
            actions[i] = {
              ...action,
              critAccuracyBonus: action.critAccuracyBonus + mod.bonus,
            };
          }
        }
      } else {
        for (let i = 0; i < weapons.length; i++) {
          weapons[i] = {
            ...weapons[i],
            critAccuracyBonus: weapons[i].critAccuracyBonus + mod.bonus,
          };
        }
        for (let i = 0; i < actions.length; i++) {
          const action = actions[i];
          if (action.kind === 'attack') {
            actions[i] = {
              ...action,
              critAccuracyBonus: action.critAccuracyBonus + mod.bonus,
            };
          }
        }
      }
      continue;
    }

    if (mod.kind === 'weapon_dice_increment') {
      if (mod.weaponIndex !== undefined) {
        const target = weapons[mod.weaponIndex];
        if (!target) {
          continue;
        }
        weapons[mod.weaponIndex] = {
          ...target,
          damageDice: addDiceIncrementToPool(target.damageDice, mod.bonus),
        };
        for (let i = 0; i < actions.length; i++) {
          const action = actions[i];
          if (matchesWeaponAction(action, target, mod.weaponIndex)) {
            actions[i] = {
              ...action,
              damageDice: addDiceIncrementToPool(action.damageDice, mod.bonus),
            };
          }
        }
      } else {
        for (let i = 0; i < weapons.length; i++) {
          weapons[i] = {
            ...weapons[i],
            damageDice: addDiceIncrementToPool(weapons[i].damageDice, mod.bonus),
          };
        }
        for (let i = 0; i < actions.length; i++) {
          const action = actions[i];
          if (action.kind === 'attack' && (action.isStrike || action.sourceKind === 'weapon')) {
            actions[i] = {
              ...action,
              damageDice: addDiceIncrementToPool(action.damageDice, mod.bonus),
            };
          }
        }
      }
      continue;
    }

    if (mod.kind === 'strike_accuracy') {
      if (mod.weaponIndex !== undefined) {
        const target = weapons[mod.weaponIndex];
        if (!target) {
          continue;
        }
        weapons[mod.weaponIndex] = {
          ...target,
          accuracy: target.accuracy + mod.bonus,
        };
        for (let i = 0; i < actions.length; i++) {
          const action = actions[i];
          if (matchesWeaponAction(action, target, mod.weaponIndex)) {
            actions[i] = {
              ...action,
              weaponAccuracy: action.weaponAccuracy + mod.bonus,
            };
          }
        }
      } else {
        for (let i = 0; i < weapons.length; i++) {
          weapons[i] = {
            ...weapons[i],
            accuracy: weapons[i].accuracy + mod.bonus,
          };
        }
        for (let i = 0; i < actions.length; i++) {
          const action = actions[i];
          if (action.kind === 'attack' && (action.isStrike || action.sourceKind === 'weapon')) {
            actions[i] = {
              ...action,
              weaponAccuracy: action.weaponAccuracy + mod.bonus,
            };
          }
        }
      }
      continue;
    }

    if (mod.kind === 'weapon_override') {
      const target = weapons[mod.weaponIndex];
      if (!target) {
        continue;
      }
      const nextAccuracy =
        mod.accuracy !== undefined ? Math.max(target.accuracy, mod.accuracy) : target.accuracy;
      const nextDamageDice =
        mod.damageDice !== undefined
          ? addDiceIncrementToPool(
              DicePool.xdy(mod.damageDice.count, mod.damageDice.size),
              snapshot.weaponDiceIncrement,
            )
          : target.damageDice;
      weapons[mod.weaponIndex] = {
        ...target,
        accuracy: nextAccuracy,
        damageDice: nextDamageDice,
      };
      for (let i = 0; i < actions.length; i++) {
        const action = actions[i];
        if (matchesWeaponAction(action, target, mod.weaponIndex)) {
          actions[i] = {
            ...action,
            weaponAccuracy: nextAccuracy,
            damageDice: nextDamageDice,
          };
        }
      }
      continue;
    }

    // mod.kind === 'weapon_tag'
    const targetIndices =
      mod.weaponIndex !== undefined
        ? mod.weaponIndex >= 0 && mod.weaponIndex < weapons.length
          ? [mod.weaponIndex]
          : []
        : weapons.map((_, index) => index);

    const removeLower = mod.removeTag ? parseTagKey(mod.removeTag) : null;
    const addParsed = mod.addTag ? parseWeaponTag(mod.addTag) : null;
    const addLower = addParsed ? getTagKindLower(addParsed) : null;

    for (const idx of targetIndices) {
      const weapon = weapons[idx];
      const prevIsKeen = weapon.isKeen;
      const prevIsImpact = weapon.isImpact;
      const prevSweeping = getSweepingCount(weapon.rawTags);

      let nextTags = [...weapon.rawTags];
      if (removeLower !== null) {
        nextTags = nextTags.filter((tag) => getTagKindLower(tag) !== removeLower);
      }
      if (addParsed !== null && addLower !== null) {
        if (typeof addParsed === 'object' || !hasTag(nextTags, addLower)) {
          nextTags.push(addParsed);
        }
      }

      const nextIsHeavy = hasTag(nextTags, 'heavy');
      const nextIsLight = hasTag(nextTags, 'light');
      const nextIsImpact = hasTag(nextTags, 'impact');
      const nextIsKeen = hasTag(nextTags, 'keen');
      const nextIsProjectile = hasTag(nextTags, 'projectile');
      const nextIsThrown = hasTag(nextTags, 'thrown');
      const nextSweeping = getSweepingCount(nextTags);

      const keenDelta = (nextIsKeen ? 2 : 0) - (prevIsKeen ? 2 : 0);
      const sweepingDelta = nextSweeping - prevSweeping;

      weapons[idx] = {
        ...weapon,
        rawTags: nextTags,
        isHeavy: nextIsHeavy,
        isLight: nextIsLight,
        isImpact: nextIsImpact,
        isKeen: nextIsKeen,
        isProjectile: nextIsProjectile,
        isThrown: nextIsThrown,
        isRanged: nextIsProjectile || nextIsThrown,
        sweepingCount: Math.max(0, weapon.sweepingCount + sweepingDelta),
        critAccuracyBonus: weapon.critAccuracyBonus + keenDelta,
      };

      const targetForMatch = mod.weaponIndex !== undefined ? weapons[idx] : undefined;
      for (let i = 0; i < actions.length; i++) {
        const action = actions[i];
        if (!matchesWeaponAction(action, targetForMatch, mod.weaponIndex)) {
          continue;
        }
        let nextImpactThreshold = action.impactMissThreshold;
        if (!prevIsImpact && nextIsImpact && nextImpactThreshold === 0) {
          nextImpactThreshold = 5;
        } else if (prevIsImpact && !nextIsImpact) {
          nextImpactThreshold = 0;
        }
        let nextIsSubdual = action.isSubdual;
        if (removeLower === 'subdual') {
          nextIsSubdual = false;
        }
        if (addLower === 'subdual') {
          nextIsSubdual = true;
        }
        actions[i] = {
          ...action,
          critAccuracyBonus: action.critAccuracyBonus + keenDelta,
          sweepingCount: action.ignoreSweeping
            ? 0
            : Math.max(0, action.sweepingCount + sweepingDelta),
          impactMissThreshold: nextImpactThreshold,
          isSubdual: nextIsSubdual,
        };
      }
    }
  }

  return {
    ...snapshot,
    weapons,
    actions,
  };
}

function parseTagKey(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  const sweepingMatch = trimmed.match(/^sweeping\s*\(\d+\)$/);
  if (sweepingMatch) {
    return 'sweeping';
  }
  return trimmed;
}
