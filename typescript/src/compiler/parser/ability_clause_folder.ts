/**
 * Pure clause-item folder translating `ParsedClauseItem` values into `AbilityAccumulator`
 * state for active Rise abilities (Layer 3, pure).
 */

import {
  applyBoilerplateConstant,
  pushOrMergeSpatialRider,
  pushUniqueExertion,
  toParsedAreaSpec,
} from '@src/compiler/parser/ability_parser_helpers';
import type {
  AbilityAccumulator,
  ParsedEffectSpec,
} from '@src/compiler/parser/ability_parser_types';
import type { ParsedClauseItem } from '@src/compiler/parser/clause_patterns';
import type { RawSegment } from '@src/compiler/parser/sentence_segmenter';

/** Folds one parsed clause item into the active-ability accumulator. */
export function foldClauseItem(
  acc: AbilityAccumulator,
  item: ParsedClauseItem,
  segment: RawSegment,
): void {
  if (segment.rankLevel !== undefined) {
    if (item.kind === 'rank_double_weapon_damage') {
      acc.rankUpgrades.push({ level: segment.rankLevel, kind: 'double_weapon_damage' });
    } else if (item.kind === 'rank_extra_damage') {
      acc.rankUpgrades.push({
        level: segment.rankLevel,
        kind: 'extra_damage',
        ...(item.dice ? { dice: item.dice } : {}),
        powerFactor: item.powerFactor,
      });
    } else {
      acc.unparsedClauses.push(segment.text);
    }
    return;
  }

  const opts = acc.attackOpts;
  const isInjury = segment.section === 'injury';
  const trigger = isInjury ? 'injury' : 'hit';
  const pushTargetEffect = (eff: ParsedEffectSpec): number =>
    (isInjury ? acc.injuryEffects : acc.hitEffects).push(eff);

  switch (item.kind) {
    case 'strike':
      acc.hasAttack = true;
      opts.isStrike = true;
      if (item.isMelee) {
        opts.isMelee = true;
      }
      if (item.isDualStrike) {
        opts.isDualStrike = true;
      }
      if (item.strikeCount > 1) {
        opts.strikeCount = item.strikeCount;
      } else {
        delete opts.strikeCount;
      }
      if (item.accuracyModifier !== undefined) {
        opts.accuracyModifier = item.accuracyModifier;
      }
      if (item.weaponMultiplier !== undefined) {
        opts.weaponMultiplier = item.weaponMultiplier;
      }
      if (item.globalMultiplier !== undefined) {
        opts.globalMultiplier = item.globalMultiplier;
      }
      if (item.targetRange) {
        acc.targetRange = item.targetRange;
      }
      if (item.weaponRequirement) {
        acc.weaponRequirement = item.weaponRequirement;
      }
      if (item.isAdditional) {
        opts.strikeCount = (opts.strikeCount ?? 1) + 1;
      }
      if (item.extraDamagePowerFactor !== undefined) {
        acc.extraDamagePowerFactor = item.extraDamagePowerFactor;
      }
      if (item.area) {
        acc.areaSpec = toParsedAreaSpec(item.area);
      }
      if (item.targetStableSurface) {
        acc.targetStableSurface = true;
      }
      if (item.surfaceExclusive) {
        acc.surfaceExclusive = true;
      }
      return;
    case 'strike_multiplier':
      if (item.weaponMultiplier !== undefined) {
        opts.weaponMultiplier = item.weaponMultiplier;
      }
      if (item.globalMultiplier !== undefined) {
        opts.globalMultiplier = item.globalMultiplier;
      }
      return;
    case 'strike_target_area': {
      const areaRange = item.area.range ?? acc.areaSpec?.range;
      acc.areaSpec = toParsedAreaSpec(item.area, areaRange);
      if (item.area.range) {
        acc.targetRange = item.area.range;
      }
      if (item.globalMultiplier !== undefined) {
        opts.globalMultiplier = item.globalMultiplier;
      }
      return;
    }
    case 'on_miss_half_damage':
      opts.halfOnMiss = true;
      return;
    case 'attack_single':
      acc.hasAttack = true;
      acc.defenses = item.defenses;
      acc.targetRange = item.range;
      if (item.accuracyModifier !== undefined) {
        opts.accuracyModifier = item.accuracyModifier;
      }
      return;
    case 'attack_area':
      acc.hasAttack = true;
      acc.defenses = item.defenses;
      acc.areaSpec = toParsedAreaSpec(
        {
          shape: item.shape,
          size: item.size,
          selector: item.selector ?? 'everything',
          ...(item.widthFt !== undefined ? { widthFt: item.widthFt } : {}),
          ...(item.from ? { from: item.from } : {}),
          ...(item.groundedSameSurface ? { groundedSameSurface: true } : {}),
        },
        item.range,
      );
      if (item.range) {
        acc.targetRange = item.range;
      }
      return;
    case 'line_direction_constraint':
      acc.lineConstraint = {
        directlyAway: item.directlyAway || Boolean(acc.lineConstraint?.directlyAway),
        ...(item.maxAdjacentSpaces !== undefined
          ? { maxAdjacentSpaces: item.maxAdjacentSpaces }
          : acc.lineConstraint?.maxAdjacentSpaces !== undefined
            ? { maxAdjacentSpaces: acc.lineConstraint.maxAdjacentSpaces }
            : {}),
      };
      return;
    case 'range_penalty':
      acc.rangePenalties.push({
        mode: item.mode,
        ...(item.amount !== undefined ? { amount: item.amount } : {}),
      });
      return;
    case 'exertion':
      pushUniqueExertion(acc.exertionConditions, item.condition);
      return;
    case 'defense_override':
      acc.defenseOverride = { defense: item.defense, replaces: item.replaces };
      acc.defenses = [item.defense];
      return;
    case 'secondary_hit_effect':
      opts.conditionalExtra = {
        ...opts.conditionalExtra,
        defense: item.defense,
        hitConditionEffect: item.effect,
        triggerOn: trigger,
      };
      pushTargetEffect({ effect: item.effect, duration: item.asCondition ? 'condition' : 'brief' });
      return;
    case 'secondary_hit_damage':
      opts.conditionalExtra = {
        ...opts.conditionalExtra,
        defense: item.defense,
        extraDamagePowerFactor: item.extraDamagePowerFactor,
      };
      return;
    case 'miss_accuracy_penalty':
      if (!opts.conditionalExtra) {
        acc.unparsedClauses.push(segment.text);
        return;
      }
      opts.conditionalExtra = {
        ...opts.conditionalExtra,
        missAccuracyPenalty: item.penalty,
        missPenaltyDuration: 'fixed',
      };
      return;
    case 'crit_accuracy_bonus':
      opts.critAccuracyBonus = item.bonus;
      return;
    case 'cannot_crit':
      opts.cannotCrit = true;
      return;
    case 'cannot_desperate_exertion':
      opts.cannotDesperateExertion = true;
      return;
    case 'reroll_lower':
      opts.reroll = { mode: 'lower' };
      return;
    case 'reroll_spend_stamina':
      opts.reroll = {
        mode: 'replace_with_bonus',
        staminaCost: item.staminaCost,
        accuracyBonus: item.accuracyBonus,
      };
      return;
    case 'extra_damage_prone':
      opts.extraDamage = { requires: 'prone', powerFactor: item.powerFactor };
      return;
    case 'extra_damage_sneak':
      opts.extraDamage = { requires: 'unaware_or_ally', dice: item.dice };
      return;
    case 'extra_damage_double_unaware':
      if (!opts.extraDamage) {
        acc.unparsedClauses.push(segment.text);
        return;
      }
      opts.extraDamage = { ...opts.extraDamage, doubleIfFullyUnaware: true };
      return;
    case 'extra_damage_no_crit_immune':
      if (!opts.extraDamage) {
        acc.unparsedClauses.push(segment.text);
        return;
      }
      opts.extraDamage = { ...opts.extraDamage, noIfCritImmune: true };
      return;
    case 'bleed_power_fraction':
      acc.dotSpecs.push({
        trigger,
        effect: 'bleed',
        duration: 'brief',
        formula: { kind: 'power_fraction', powerFactor: item.powerFactor },
      });
      return;
    case 'bleed_strike_damage':
      acc.dotSpecs.push({
        trigger,
        effect: 'bleed',
        duration: 'brief',
        formula: { kind: 'strike_damage' },
      });
      acc.bespokeRider = { kind: 'bleed_equal_to_strike_damage', trigger: 'hit' };
      return;
    case 'brief_effect_target':
      if (!acc.hasAttack && acc.targetScope !== undefined) {
        acc.preEffects.push({ effect: item.effect, duration: 'brief' });
      } else {
        pushTargetEffect({ effect: item.effect, duration: 'brief' });
      }
      return;
    case 'brief_effect_self':
      (item.isThen || acc.hasAttack ? acc.postEffects : acc.preEffects).push({
        effect: item.effect,
        duration: 'brief',
      });
      return;
    case 'higher_power_basis':
      acc.powerBasis = 'higher_of_mundane_or_magical';
      return;
    case 'self_hp_loss_quarter':
      acc.selfHpLossFraction = 0.25;
      return;
    case 'then_injured_dual_buff':
      acc.requireInjured = true;
      for (const effect of item.effects) {
        acc.preEffects.push({ effect, duration: 'brief' });
      }
      return;
    case 'damage_formula':
      if (acc.pendingReactiveDefenses) {
        acc.reactiveAttack = {
          trigger: 'on_melee_attack_against_self',
          duration: 'brief',
          defenses: acc.pendingReactiveDefenses,
          damageFormula: item.formula,
        };
        acc.pendingReactiveDefenses = undefined;
      } else {
        acc.damageFormula = item.formula;
      }
      return;
    case 'burn_for_damage':
      acc.dotSpecs.push({
        trigger: 'hit',
        effect: 'burn',
        duration: 'brief',
        formula: { kind: 'dice_plus_power', damage: item.formula },
      });
      return;
    case 'half_damage':
      if (segment.section === 'miss') {
        opts.halfOnMiss = true;
      } else {
        acc.unparsedClauses.push(segment.text);
      }
      return;
    case 'speed_enhancement_bonus':
      acc.speedBonus = { amount: item.amount, bonusType: 'enhancement' };
      return;
    case 'sustain_self_buff':
      acc.preEffects.push({ effect: item.effect, duration: 'brief' });
      return;
    case 'reactive_attack':
      if (item.isEmanationAura) {
        acc.hasAttack = true;
        acc.defenses = item.defenses;
        return;
      }
      acc.pendingReactiveDefenses = item.defenses;
      return;
    case 'delayed_bead_create':
      acc.beadSize = item.beadSize;
      acc.beadRange = item.range;
      return;
    case 'delayed_bead_light':
      return;
    case 'delayed_bead_cancel':
      acc.beadCancelType = item.damageType;
      return;
    case 'delayed_bead_explode':
      acc.hasAttack = true;
      acc.hasDelayedExplode = true;
      acc.defenses = item.defenses;
      acc.areaSpec = {
        shape: item.shape,
        size: item.size,
        ...(acc.beadRange ? { range: acc.beadRange } : {}),
        selector: 'everything',
      };
      if (acc.beadRange) {
        acc.targetRange = acc.beadRange;
      }
      return;
    case 'rank_double_weapon_damage':
    case 'rank_extra_damage':
      acc.unparsedClauses.push(segment.text);
      return;
    case 'brawling_attack':
      acc.hasAttack = true;
      acc.defenses = item.defenses;
      acc.targetRange = 'adjacent';
      return;
    case 'spatial_rider': {
      const rider =
        item.rider.kind === 'fling_feet'
          ? {
              ...item.rider,
              trigger:
                segment.section === 'crit'
                  ? ('crit' as const)
                  : segment.section === 'injury'
                    ? ('injury' as const)
                    : ('hit' as const),
            }
          : item.rider;
      pushOrMergeSpatialRider(acc.spatialRiders, rider);
      if (item.defense) {
        opts.conditionalExtra = { ...opts.conditionalExtra, defense: item.defense };
      }
      return;
    }
    case 'target_effect':
      if (item.defense) {
        opts.conditionalExtra = {
          ...opts.conditionalExtra,
          defense: item.defense,
          hitConditionEffect: item.effect,
          triggerOn: trigger,
        };
      }
      pushTargetEffect({ effect: item.effect, duration: item.duration });
      return;
    case 'self_effect':
      (item.isThen || acc.hasAttack ? acc.postEffects : acc.preEffects).push({
        effect: item.effect,
        duration: item.duration,
      });
      return;
    case 'target_damage_clause':
      acc.damageFormula = item.formula;
      if (item.alsoProne) {
        pushTargetEffect({ effect: 'prone', duration: 'condition' });
      }
      return;
    case 'target_unable_to_stand':
      return;
    case 'grapple_control_on_crit':
      pushOrMergeSpatialRider(acc.spatialRiders, { kind: 'grapple', controlsOnCrit: true });
      return;
    case 'grapple_muzzle':
      pushOrMergeSpatialRider(acc.spatialRiders, { kind: 'grapple', muzzles: true });
      return;
    case 'grapple_pin_penalty':
      return;
    case 'called_shot_setup':
      acc.hasAttack = true;
      opts.isStrike = true;
      if (item.globalMultiplier !== undefined) {
        opts.globalMultiplier = item.globalMultiplier;
      }
      return;
    case 'reactive_strike_ready':
      acc.hasAttack = true;
      opts.isStrike = true;
      if (item.isMelee) {
        opts.isMelee = true;
      }
      return;
    case 'boilerplate_constant':
      applyBoilerplateConstant(acc, item.key);
      return;
    case 'retaliate_clause':
      acc.retaliateSpecs.push({
        trigger: item.trigger,
        ...(item.defenses ? { defenses: item.defenses } : {}),
        ...(item.damageFormula ? { damageFormula: item.damageFormula } : {}),
        ...(item.flat !== undefined ? { flat: item.flat } : {}),
        isMagical: item.isMagical,
      });
      if (item.redirectScope) {
        pushOrMergeSpatialRider(acc.spatialRiders, {
          kind: 'redirect_attack',
          scope: item.redirectScope,
        });
      }
      return;
    case 'parry_sustain_buff':
      for (const effect of item.effects) {
        acc.preEffects.push({ effect, duration: 'brief' });
      }
      return;
    case 'target_effect_pair':
      if (item.defense) {
        opts.conditionalExtra = {
          ...opts.conditionalExtra,
          defense: item.defense,
          hitConditionEffect: item.effects[0],
          triggerOn: trigger,
        };
      }
      for (const effect of item.effects) {
        pushTargetEffect({ effect, duration: item.duration });
      }
      return;
    case 'self_effect_pair':
      for (const effect of item.effects) {
        (item.isThen || acc.hasAttack ? acc.postEffects : acc.preEffects).push({
          effect,
          duration: item.duration,
        });
      }
      return;
    case 'secondary_hit_effect_multi':
      opts.conditionalExtra = {
        ...opts.conditionalExtra,
        defense: item.defenses[0],
        hitConditionEffect: item.effect,
        triggerOn: trigger,
      };
      pushTargetEffect({ effect: item.effect, duration: item.duration });
      return;
    case 'damage_and_effect':
      if (item.formula) {
        acc.damageFormula = item.formula;
      }
      if (item.globalMultiplier !== undefined) {
        opts.globalMultiplier = item.globalMultiplier;
      }
      if (item.effect && item.duration) {
        pushTargetEffect({ effect: item.effect, duration: item.duration });
      }
      if (item.becomesCondition) {
        applyBoilerplateConstant(acc, 'CRIT_BECOMES_CONDITION');
      }
      return;
    case 'clause_annotation':
      if (item.tag === 'fragmentary_penalty') {
        if (item.accuracyModifier !== undefined) {
          opts.accuracyModifier = item.accuracyModifier;
        }
        if (item.globalMultiplier !== undefined) {
          opts.globalMultiplier = item.globalMultiplier;
        }
      } else if (item.tag === 'chargebreaker_rule' && item.accuracyModifier !== undefined) {
        opts.accuracyModifier = item.accuracyModifier;
      } else if (item.tag === 'barrage_penalty' && item.accuracyModifier !== undefined) {
        opts.accuracyModifier = item.accuracyModifier;
      }
      return;
    case 'dot_clause':
      acc.dotSpecs.push({
        trigger: item.trigger ?? trigger,
        effect: item.effect,
        duration: item.duration,
        formula: item.formula,
      });
      return;
    case 'sustain_self_effect':
      for (const effect of item.effects) {
        acc.preEffects.push({ effect, duration: 'brief' });
      }
      if (item.speedBonus !== undefined) {
        acc.speedBonus = { amount: item.speedBonus, bonusType: 'enhancement' };
      }
      return;
    case 'heal_clause':
      if (item.targetScope && acc.targetScope !== 'self_and_allies') {
        acc.targetScope = item.targetScope;
      }
      acc.rawHealSpecs.push({
        ...(item.trigger ? { trigger: item.trigger } : {}),
        ...(item.dice ? { dice: item.dice } : {}),
        ...(item.flat !== undefined ? { flat: item.flat } : {}),
        ...(item.powerMultiplier !== undefined ? { powerMultiplier: item.powerMultiplier } : {}),
        ...(item.self !== undefined ? { self: item.self } : {}),
      });
      return;
    case 'cleanse_clause':
      if (item.isConditional) {
        acc.conditionalCleanseSeen = true;
        return;
      }
      acc.removeConditions = (acc.removeConditions ?? 0) + item.count;
      if (item.targetScope && acc.targetScope !== 'self_and_allies') {
        acc.targetScope = item.targetScope;
      }
      return;
    case 'ally_boon_target':
      if (acc.targetScope !== 'self_and_allies') {
        acc.targetScope = item.targetScope;
      }
      if (item.effects) {
        for (const effect of item.effects) {
          acc.preEffects.push({ effect, duration: item.duration ?? 'brief' });
        }
      }
      return;
    case 'casting_meta': {
      const meta = acc.castingMeta ?? {};
      if (item.noSomatic) {
        meta.noSomatic = true;
      }
      if (item.freeHandRequired) {
        meta.freeHandRequired = true;
      }
      if (item.shadowedRequired) {
        meta.shadowedRequired = true;
      }
      if (item.environmentalPrereq) {
        const prereqs = meta.environmentalPrereqs ?? [];
        prereqs.push(item.environmentalPrereq);
        meta.environmentalPrereqs = prereqs;
      }
      acc.castingMeta = meta;
      return;
    }
    case 'zone_barrier_spec':
      acc.zoneBarrierSpec = {
        kind: item.barrierKind,
        ...(item.blocksPassage !== undefined ? { blocksPassage: item.blocksPassage } : {}),
        ...(item.obstructsSight !== undefined ? { obstructsSight: item.obstructsSight } : {}),
        ...(item.hpFormula !== undefined ? { hpFormula: item.hpFormula } : {}),
        ...(item.rangedPenaltyThrough !== undefined
          ? { rangedPenaltyThrough: item.rangedPenaltyThrough }
          : {}),
        ...(item.growsOverTime !== undefined ? { growsOverTime: item.growsOverTime } : {}),
      };
      return;
    case 'hazard_repeat_spec':
      acc.hazardRepeatSpec = {
        mode: item.mode,
        ...(item.openSpaceRequiredFt !== undefined
          ? { openSpaceRequiredFt: item.openSpaceRequiredFt }
          : {}),
        ...(item.awarenessDv !== undefined ? { awarenessDv: item.awarenessDv } : {}),
        ...(item.repeatFormula !== undefined ? { repeatFormula: item.repeatFormula } : {}),
      };
      return;
    case 'poison_spec':
      acc.poisonSpec = {
        ...(item.accuracyFromSpell !== undefined
          ? { accuracyFromSpell: item.accuracyFromSpell }
          : {}),
        ...(item.progressStages !== undefined ? { progressStages: item.progressStages } : {}),
        ...(item.removeSuccesses !== undefined ? { removeSuccesses: item.removeSuccesses } : {}),
        ...(item.requiresAlreadyPoisoned !== undefined
          ? { requiresAlreadyPoisoned: item.requiresAlreadyPoisoned }
          : {}),
      };
      return;
    case 'sustain_trigger_spec':
      acc.sustainTriggerSpec = {
        phase: item.phase,
        ...(item.dismissOnUse !== undefined ? { dismissOnUse: item.dismissOnUse } : {}),
        ...(item.dismissOutOfRange !== undefined
          ? { dismissOutOfRange: item.dismissOutOfRange }
          : {}),
        ...(item.iceCrystalDelta !== undefined ? { iceCrystalDelta: item.iceCrystalDelta } : {}),
      };
      return;
    case 'generic_sphere_choice':
      acc.genericSphereChoice = true;
      return;
    case 'unmodeled_domain':
      acc.unmodeledDomain = acc.unmodeledDomain ?? item.domain;
      return;
  }
}
