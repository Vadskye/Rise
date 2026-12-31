import { evaluateDefenseEligibility } from '@src/combat/ability_behaviors';
import type {
  ActiveEffect,
  ActiveEffectDuration,
  ActiveZone,
  CombatHookEffect,
  CombatHookKind,
  DamageSourceBucket,
  EffectId,
  FightState,
  ModifierEntry,
} from '@src/combat/combat_types';
import {
  applyEffect,
  combineDicePools,
  dispelActiveMagicEffect,
  getCombatantOrThrow,
  getSnapshotOrThrow,
  removeConditions,
} from '@src/combat/effects';
import type { RiseDefense } from '@src/core_mechanics/attributes';
import { DicePool } from '@src/core_mechanics/dice_pool';

const EMOTION_CONDITION_IDS = new Set<EffectId>(['frightened', 'panicked', 'goaded']);

export interface HookDispatchOptions {
  isCrit?: boolean;
  sourceKeyPrefix?: string;
  damageDealt?: number;
}

export interface DelayedDamageHookPayload {
  sourceId: string;
  targetId: string;
  turns: number;
  tickOn: 'source_turn_end' | 'target_turn_end';
  dice?: DicePool;
  flat?: number;
  isSubdual?: boolean;
  sourceBucket: DamageSourceBucket;
}

export interface SpawnZoneHookPayload {
  sourceId: string;
  teamName: string;
  zone: Omit<ActiveZone, 'zoneId' | 'sourceId' | 'teamName'>;
}

export interface HealHookPayload {
  targetId: string;
  dice?: DicePool;
  flat?: number;
  self?: boolean;
}

export interface VitalWoundRemovalHookPayload {
  targetId: string;
  count: number;
  self?: boolean;
}

export interface GrantedActionHookPayload {
  combatantId: string;
  slot: 'standard' | 'move' | 'minor' | 'bonus_attack';
  count: number;
}

export interface SpeedChangeHookPayload {
  combatantId: string;
  delta: number;
  duration: ActiveEffectDuration;
  turns?: number;
}

export interface RetaliationHookPayload {
  actorId: string;
  targetId: string;
  damageDice?: DicePool;
  damageFlat?: number;
  isMagical?: boolean;
  defenses?: RiseDefense[];
}

export interface HookDispatchResult {
  appliedEffects: { targetId: string; effectId: EffectId }[];
  extraDamageDice: DicePool;
  extraDamageFlat: number;
  extraDamageBySource: Record<Exclude<DamageSourceBucket, 'extraFlat'>, number>;
  explosionExpansions: { minDie: number; scope: 'first' | 'bonus' | 'both' }[];
  critAccuracyModifiers: ModifierEntry[];
  repeatAttacks: { accuracyPenalty: number }[];
  staminaChanges: { combatantId: string; delta: number; isCost: boolean }[];
  delayedDamages: DelayedDamageHookPayload[];
  spawnZones: SpawnZoneHookPayload[];
  heals: HealHookPayload[];
  vitalWoundRemovals: VitalWoundRemovalHookPayload[];
  grantedActions: GrantedActionHookPayload[];
  speedChanges: SpeedChangeHookPayload[];
  retaliations: RetaliationHookPayload[];
}

/**
 * Executes serializable `CombatHookEffect` payloads matching `trigger`.
 * Pure dispatcher: no Creature, no Math.random(), no JSON.stringify, no Node I/O.
 */
export function dispatchHooks(
  state: FightState,
  actorId: string,
  targetId: string,
  trigger: CombatHookKind,
  hooks: readonly { trigger: CombatHookKind; effect: CombatHookEffect; sourceKey?: string }[],
  options?: HookDispatchOptions,
): HookDispatchResult {
  const sourceKeyPrefix = options?.sourceKeyPrefix ?? `hook:${trigger}`;
  const appliedEffects: { targetId: string; effectId: EffectId }[] = [];
  let extraDamageDice = DicePool.empty();
  let extraDamageFlat = 0;
  const extraDamageBySource: Record<Exclude<DamageSourceBucket, 'extraFlat'>, number> = {
    feat: 0,
    archetype: 0,
    material: 0,
    augment: 0,
    buff: 0,
    misc: 0,
  };
  const explosionExpansions: { minDie: number; scope: 'first' | 'bonus' | 'both' }[] = [];
  const critAccuracyModifiers: ModifierEntry[] = [];
  const repeatAttacks: { accuracyPenalty: number }[] = [];
  const staminaChanges: { combatantId: string; delta: number; isCost: boolean }[] = [];
  const delayedDamages: DelayedDamageHookPayload[] = [];
  const spawnZones: SpawnZoneHookPayload[] = [];
  const heals: HealHookPayload[] = [];
  const vitalWoundRemovals: VitalWoundRemovalHookPayload[] = [];
  const grantedActions: GrantedActionHookPayload[] = [];
  const speedChanges: SpeedChangeHookPayload[] = [];
  const retaliations: RetaliationHookPayload[] = [];

  let hookIndex = 0;
  for (const entry of hooks) {
    if (entry.trigger !== trigger) {
      continue;
    }
    hookIndex += 1;
    const effect = entry.effect;

    switch (effect.kind) {
      case 'apply_effect': {
        if (effect.injuredOnly) {
          const target = getCombatantOrThrow(state, targetId);
          const targetSnapshot = getSnapshotOrThrow(state, targetId);
          if (target.hp > targetSnapshot.injuryPoint) {
            break;
          }
        }
        const recipientId = effect.self ? actorId : targetId;
        const applied = applyEffect(state, recipientId, {
          instanceId: `${sourceKeyPrefix}:${effect.effectId}:${state.nextEffectOrder}`,
          effectId: effect.effectId,
          sourceKey: `${sourceKeyPrefix}:${effect.effectId}:${hookIndex}`,
          sourceId: actorId,
          duration: effect.duration,
          magnitude: effect.value,
          targetTag: effect.targetTag,
        });
        if (applied) {
          appliedEffects.push({ targetId: recipientId, effectId: effect.effectId });
        }
        break;
      }
      case 'extra_damage': {
        if (effect.dice) {
          extraDamageDice = combineDicePools(extraDamageDice, effect.dice);
        }
        if (effect.flat) {
          extraDamageFlat += effect.flat;
          extraDamageBySource[effect.source] += effect.flat;
        }
        break;
      }
      case 'expand_explosion':
        explosionExpansions.push({ minDie: effect.minDie, scope: effect.scope });
        break;
      case 'crit_accuracy':
        critAccuracyModifiers.push({
          sourceKey: effect.sourceKey,
          sourceKind: 'ability',
          value: effect.bonus,
        });
        break;
      case 'repeat_attack':
        repeatAttacks.push({ accuracyPenalty: effect.accuracyPenalty ?? 0 });
        break;
      case 'dot': {
        const hasDice = effect.dice.dice.length > 0 || effect.dice.flatModifier !== 0;
        const dotDice = hasDice
          ? options?.isCrit && effect.doubleOnCrit
            ? effect.dice.multiply(effect.dice.multiplier * 2)
            : effect.dice
          : undefined;
        const duration =
          effect.duration ?? (effect.effectId === 'poisoned' ? 'poison' : 'condition');
        const applied = applyEffect(state, targetId, {
          instanceId: `${sourceKeyPrefix}:${effect.effectId}:${state.nextEffectOrder}`,
          effectId: effect.effectId,
          sourceKey: `${sourceKeyPrefix}:${effect.effectId}:${hookIndex}`,
          sourceId: actorId,
          duration,
          magnitude: effect.flat,
          dotDice,
        });
        if (applied) {
          appliedEffects.push({ targetId, effectId: effect.effectId });
        }
        break;
      }
      case 'modify_stamina': {
        const actor = getCombatantOrThrow(state, actorId);
        actor.stamina.current = Math.min(
          actor.stamina.effectiveMax,
          actor.stamina.current + effect.delta,
        );
        actor.stamina.penalty =
          actor.stamina.current >= 0 ? 0 : Math.max(-4, actor.stamina.current);
        if (!effect.isCost && actor.stamina.current <= -5) {
          actor.defeated = true;
        }
        staminaChanges.push({
          combatantId: actorId,
          delta: effect.delta,
          isCost: effect.isCost,
        });
        break;
      }
      case 'delayed_damage':
        delayedDamages.push({
          sourceId: actorId,
          targetId,
          turns: effect.turns,
          tickOn: effect.tickOn,
          dice: effect.dice,
          flat: effect.flat,
          isSubdual: effect.isSubdual,
          sourceBucket: effect.sourceBucket,
        });
        break;
      case 'spawn_zone': {
        const actorSnapshot = getSnapshotOrThrow(state, actorId);
        spawnZones.push({
          sourceId: actorId,
          teamName: actorSnapshot.teamName,
          zone: effect.zone,
        });
        break;
      }
      case 'heal':
        heals.push({
          targetId: effect.self ? actorId : targetId,
          dice: effect.dice,
          flat: effect.flat,
          self: effect.self,
        });
        break;
      case 'remove_vital_wound':
        vitalWoundRemovals.push({
          targetId: effect.self ? actorId : targetId,
          count: effect.count,
          self: effect.self,
        });
        break;
      case 'grant_action':
        grantedActions.push({
          combatantId: actorId,
          slot: effect.slot,
          count: effect.count,
        });
        break;
      case 'modify_speed':
        speedChanges.push({
          combatantId: actorId,
          delta: effect.delta,
          duration: effect.duration,
          turns: effect.turns,
        });
        break;
      case 'retaliate':
        retaliations.push({
          actorId,
          targetId,
          damageDice: effect.damageDice,
          damageFlat: effect.damageFlat,
          isMagical: effect.isMagical,
          defenses: effect.defenses,
        });
        break;
      case 'conditional_cleanse': {
        if (!evaluateDefenseEligibility(state, actorId, entry.sourceKey, 'onTurnEnd').canTrigger) {
          break;
        }
        const actor = getCombatantOrThrow(state, actorId);
        if (effect.mode === 'roll_d10') {
          const roll = state.rng.rollDie(10);
          if (roll === 10) {
            const seen = new Set<string>();
            const kept: ActiveEffect[] = [];
            let removed = 0;
            for (const eff of actor.effects) {
              if (eff.duration === 'condition' && removed < 2 && !seen.has(eff.effectId)) {
                seen.add(eff.effectId);
                removed += 1;
              } else {
                kept.push(eff);
              }
            }
            actor.effects = kept;
          } else if (roll >= 7) {
            removeConditions(actor, 1);
          }
        } else {
          const count = effect.removeCount ?? 1;
          const tags = effect.tags;
          if (!tags || tags.length === 0) {
            removeConditions(actor, count);
          } else {
            const lowerTags = new Set(tags.map((t) => t.toLowerCase()));
            const kept: ActiveEffect[] = [];
            let removed = 0;
            for (const eff of actor.effects) {
              const tagMatch =
                (eff.targetTag !== undefined && lowerTags.has(eff.targetTag.toLowerCase())) ||
                (lowerTags.has('emotion') && EMOTION_CONDITION_IDS.has(eff.effectId));
              if (eff.duration === 'condition' && removed < count && tagMatch) {
                removed += 1;
              } else {
                kept.push(eff);
              }
            }
            if (removed > 0) {
              actor.effects = kept;
            }
          }
        }
        break;
      }
      case 'prevent_next_condition':
        // Checked directly in applyEffect() when an incoming condition targets the combatant.
        break;
      case 'bleed_equal_to_damage': {
        const dmg = options?.damageDealt ?? 0;
        if (dmg > 0) {
          const applied = applyEffect(state, targetId, {
            instanceId: `${sourceKeyPrefix}:bleed:${state.nextEffectOrder}`,
            effectId: 'bleed',
            sourceKey: `${sourceKeyPrefix}:bleed:${hookIndex}`,
            sourceId: actorId,
            duration: effect.duration,
            magnitude: dmg,
          });
          if (applied) {
            appliedEffects.push({ targetId, effectId: 'bleed' });
          }
        }
        break;
      }
      case 'dispel_effect': {
        dispelActiveMagicEffect(state, targetId, {
          dispelMode: effect.dispelMode,
          affectsCurses: effect.affectsCurses,
          affectsTargetScope: effect.affectsTargetScope,
        });
        break;
      }
    }
  }

  return {
    appliedEffects,
    extraDamageDice,
    extraDamageFlat,
    extraDamageBySource,
    explosionExpansions,
    critAccuracyModifiers,
    repeatAttacks,
    staminaChanges,
    delayedDamages,
    spawnZones,
    heals,
    vitalWoundRemovals,
    grantedActions,
    speedChanges,
    retaliations,
  };
}
