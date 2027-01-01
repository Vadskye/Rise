/**
 * Single-stream multi-sentence parser for active Rise abilities (Layer 3, pure).
 * Combines `constants_match.ts` boilerplate short-circuiting, `sentence_segmenter.ts`,
 * `ability_parser_helpers.ts`, `ability_clause_folder.ts`, and `activeAbilityRegistry`
 * to emit `ClauseAst` nodes plus lossless closed-union specs for lowering.
 */

import { defenseHandle, type AttackClauseOptions, type ClauseAst } from '@src/compiler/ast';
import { matchWholeConstant } from '@src/compiler/constants_match';
import { foldClauseItem } from '@src/compiler/parser/ability_clause_folder';
import {
  applyBoilerplateConstant,
  buildTargetAst,
  combineClauses,
  createAccumulator,
  effectClause,
  hasMeaningfulTokens,
  matchClausePatterns,
  pushUniqueExertion,
  TARGET_ENEMY,
  TARGET_SELF,
} from '@src/compiler/parser/ability_parser_helpers';
import type {
  AbilityAccumulator,
  AbilityParseResult,
  DelayedHookSpec,
  ParsedAbility,
  ParsedHealSpec,
} from '@src/compiler/parser/ability_parser_types';
import type { ExertionConditionKind } from '@src/compiler/parser/clause_patterns';
import {
  segmentSentences,
  stripHeaderMetadata,
  type AbilityCostSpec,
  type AbilityTypeSpec,
  type ClauseSection,
} from '@src/compiler/parser/sentence_segmenter';

export type { AbilityCostSpec, AbilityTypeSpec, ClauseSection };
export type {
  AbilityAccumulator,
  AbilityParseFailure,
  AbilityParseResult,
  BespokeRiderSpec,
  DelayedHookSpec,
  ParsedAbility,
  ParsedAreaSpec,
  ParsedCastingMeta,
  ParsedDotSpec,
  ParsedEffectSpec,
  ParsedHazardRepeatSpec,
  ParsedHealSpec,
  ParsedLineConstraint,
  ParsedPoisonSpec,
  ParsedRangePenalty,
  ParsedRankUpgrade,
  ParsedReactiveAttack,
  ParsedRetaliateSpec,
  ParsedSustainTriggerSpec,
  ParsedZoneBarrierSpec,
  SpellUnmodeledDomainKind,
} from '@src/compiler/parser/ability_parser_types';
export { foldClauseItem } from '@src/compiler/parser/ability_clause_folder';

/** Finalizes an accumulated active-ability parse into a lossless `ParsedAbility`. */
export function buildParsedAbility(
  acc: AbilityAccumulator,
  sourceKey: string,
  cost?: AbilityCostSpec,
  abilityType?: AbilityTypeSpec,
): ParsedAbility {
  const sequence: ClauseAst[] = [];
  if (acc.preEffects.length > 0) {
    const pre = combineClauses(
      acc.preEffects.map((e) => effectClause(e.effect, TARGET_SELF, e.duration === 'brief')),
    );
    sequence.push(
      acc.requireInjured
        ? { kind: 'clause_conditional', condition: 'if_injured', thenClause: pre }
        : pre,
    );
  }
  if (acc.hasAttack) {
    const options: AttackClauseOptions = {
      ...acc.attackOpts,
      ...(cost?.kind === 'stamina' ? { staminaCost: cost.amount } : {}),
    };
    const target = buildTargetAst(acc.areaSpec, acc.targetRange);
    const onHitClauses: ClauseAst[] = [];
    if (acc.damageFormula) {
      onHitClauses.push({
        kind: 'clause_action',
        action: { kind: 'action_deal_damage', pool: acc.damageFormula.dice, target },
      });
    }
    for (const eff of [...acc.hitEffects, ...acc.injuryEffects]) {
      onHitClauses.push(effectClause(eff.effect, TARGET_ENEMY, eff.duration === 'brief'));
    }
    for (const dot of acc.dotSpecs) {
      onHitClauses.push(effectClause(dot.effect, TARGET_ENEMY, dot.duration === 'brief'));
    }
    sequence.push({
      kind: 'clause_attack',
      defense: defenseHandle(acc.defenses?.[0] ?? 'armor_defense'),
      target,
      onHit: combineClauses(onHitClauses),
      ...(Object.keys(options).length > 0 ? { options } : {}),
    });
  }
  for (const eff of acc.postEffects) {
    sequence.push(effectClause(eff.effect, TARGET_SELF, eff.duration === 'brief'));
  }
  if (acc.reactiveAttack) {
    sequence.push({
      kind: 'clause_trigger',
      timing: 'on_hit',
      clause: {
        kind: 'clause_attack',
        defense: defenseHandle(acc.reactiveAttack.defenses[0] ?? 'armor_defense'),
        target: TARGET_ENEMY,
        onHit: {
          kind: 'clause_action',
          action: {
            kind: 'action_deal_damage',
            pool: acc.reactiveAttack.damageFormula.dice,
            target: TARGET_ENEMY,
          },
        },
      },
    });
  }
  if (acc.speedBonus) {
    sequence.push({
      kind: 'clause_action',
      action: {
        kind: 'action_passive_mod',
        mod: { kind: 'derived_stat', stat: 'speed', value: acc.speedBonus.amount },
        sourceKey,
      },
    });
  }
  const delayedHook: DelayedHookSpec | undefined =
    acc.hasDelayedExplode && acc.beadSize && acc.beadRange
      ? {
          kind: 'delayed_detonation',
          delayTurns: 1,
          timing: 'end_of_next_turn',
          beadSize: acc.beadSize,
          range: acc.beadRange,
          ...(acc.beadCancelType ? { cancelDamageType: acc.beadCancelType } : {}),
        }
      : undefined;

  const exertionConditions: ExertionConditionKind[] = [...acc.exertionConditions];
  if (cost?.kind === 'no_move_rest_of_turn') {
    pushUniqueExertion(exertionConditions, 'no_move_rest_of_turn');
  } else if (cost?.kind === 'stamina' && cost.exertionCondition) {
    pushUniqueExertion(exertionConditions, cost.exertionCondition);
  }

  const attackHealHooks: readonly ParsedHealSpec[] | undefined =
    acc.hasAttack && acc.rawHealSpecs.length > 0
      ? acc.rawHealSpecs.map((spec) => ({ ...spec, trigger: spec.trigger ?? 'onHit' }))
      : undefined;
  const healSpec: ParsedHealSpec | undefined =
    !acc.hasAttack && acc.rawHealSpecs.length > 0 ? acc.rawHealSpecs[0] : undefined;
  const conditionalCleanseOnly =
    acc.conditionalCleanseSeen &&
    !acc.hasAttack &&
    acc.rawHealSpecs.length === 0 &&
    acc.preEffects.length === 0 &&
    acc.removeConditions === undefined;

  return {
    sourceKey,
    clause: combineClauses(sequence),
    ...(cost ? { cost } : {}),
    ...(abilityType ? { abilityType } : {}),
    boilerplateConstants: acc.boilerplateConstants,
    ...(acc.castingMeta ? { castingMeta: acc.castingMeta } : {}),
    ...(acc.genericSphereChoice ? { genericSphereChoice: true } : {}),
    ...(acc.powerBasis ? { powerBasis: acc.powerBasis } : {}),
    ...(acc.hybridPowerStrengthFactor !== undefined
      ? { hybridPowerStrengthFactor: acc.hybridPowerStrengthFactor }
      : {}),
    ...(acc.defenses ? { defenses: acc.defenses } : {}),
    ...(acc.defenseOverride ? { defenseOverride: acc.defenseOverride } : {}),
    ...(acc.targetRange ? { targetRange: acc.targetRange } : {}),
    ...(acc.areaSpec ? { areaSpec: acc.areaSpec } : {}),
    ...(acc.damageFormula ? { damageFormula: acc.damageFormula } : {}),
    dotSpecs: acc.dotSpecs,
    preEffects: acc.preEffects,
    postEffects: acc.postEffects,
    hitEffects: acc.hitEffects,
    injuryEffects: acc.injuryEffects,
    ...(acc.selfHpLossFraction !== undefined ? { selfHpLossFraction: acc.selfHpLossFraction } : {}),
    ...(acc.requireInjured ? { requireInjured: acc.requireInjured } : {}),
    ...(acc.speedBonus ? { speedBonus: acc.speedBonus } : {}),
    ...(acc.accuracyBonus !== undefined ? { accuracyBonus: acc.accuracyBonus } : {}),
    ...(acc.doubleIfGainedVitalWoundSinceLastTurn
      ? { doubleIfGainedVitalWoundSinceLastTurn: true }
      : {}),
    ...(acc.deferExcessHealingToEndOfNextTurn ? { deferExcessHealingToEndOfNextTurn: true } : {}),
    ...(acc.reactiveAttack ? { reactiveAttack: acc.reactiveAttack } : {}),
    ...(acc.retaliateSpecs.length > 0 ? { retaliateSpecs: acc.retaliateSpecs } : {}),
    ...(delayedHook ? { delayedHook } : {}),
    ...(acc.bespokeRider ? { bespokeRider: acc.bespokeRider } : {}),
    rankUpgrades: acc.rankUpgrades,
    ...(exertionConditions.length > 0 ? { exertionConditions } : {}),
    ...(acc.spatialRiders.length > 0 ? { spatialRiders: acc.spatialRiders } : {}),
    ...(acc.extraDamagePowerFactor !== undefined
      ? { extraDamagePowerFactor: acc.extraDamagePowerFactor }
      : {}),
    ...(acc.weaponRequirement ? { weaponRequirement: acc.weaponRequirement } : {}),
    ...(acc.targetStableSurface ? { targetStableSurface: true } : {}),
    ...(acc.surfaceExclusive ? { surfaceExclusive: true } : {}),
    ...(acc.rangePenalties.length > 0 ? { rangePenalties: acc.rangePenalties } : {}),
    ...(acc.lineConstraint ? { lineConstraint: acc.lineConstraint } : {}),
    ...(acc.targetScope ? { targetScope: acc.targetScope } : {}),
    ...(healSpec ? { healSpec } : {}),
    ...(attackHealHooks ? { attackHealHooks } : {}),
    ...(acc.removeConditions !== undefined ? { removeConditions: acc.removeConditions } : {}),
    ...(conditionalCleanseOnly ? { conditionalCleanseOnly: true } : {}),
    ...(acc.conditionalCleanseSpecs.length > 0
      ? { conditionalCleanseSpecs: acc.conditionalCleanseSpecs }
      : {}),
    ...(acc.preventNextCondition ? { preventNextCondition: true } : {}),
    ...(acc.zoneBarrierSpec ? { zoneBarrierSpec: acc.zoneBarrierSpec } : {}),
    ...(acc.hazardRepeatSpec ? { hazardRepeatSpec: acc.hazardRepeatSpec } : {}),
    ...(acc.poisonSpec ? { poisonSpec: acc.poisonSpec } : {}),
    ...(acc.sustainTriggerSpec ? { sustainTriggerSpec: acc.sustainTriggerSpec } : {}),
    ...(acc.unmodeledDomain ? { unmodeledDomain: acc.unmodeledDomain } : {}),
    ...(acc.briefConditionImmunity ? { briefConditionImmunity: true } : {}),
    ...(acc.briefHalfHpLossBelowInjuryPoint ? { briefHalfHpLossBelowInjuryPoint: true } : {}),
    ...(acc.goadedUpgradeShortRest ? { goadedUpgradeShortRest: true } : {}),
    ...(acc.groundedAnchorImmunity ? { groundedAnchorImmunity: true } : {}),
    ...(acc.groundedOptimal ? { groundedOptimal: true } : {}),
    ...(acc.conditionImmunity && acc.conditionImmunity.length > 0
      ? { conditionImmunity: acc.conditionImmunity }
      : {}),
    ...(acc.immunePartiallyUnaware ? { immunePartiallyUnaware: true } : {}),
    ...(acc.autoResistPoison ? { autoResistPoison: true } : {}),
    ...(acc.rangedDefenseBonus !== undefined ? { rangedDefenseBonus: acc.rangedDefenseBonus } : {}),
    ...(acc.magicDefenseBonus !== undefined ? { magicDefenseBonus: acc.magicDefenseBonus } : {}),
    ...(acc.weaponTagGrant && acc.weaponTagGrant.length > 0
      ? { weaponTagGrant: acc.weaponTagGrant }
      : {}),
    ...(acc.spellRangeBonusFt !== undefined ? { spellRangeBonusFt: acc.spellRangeBonusFt } : {}),
    ...(acc.chainBonus !== undefined ? { chainBonus: acc.chainBonus } : {}),
    ...(acc.dualChoiceBuff ? { dualChoiceBuff: acc.dualChoiceBuff } : {}),
    ...(acc.ignoreVitalWoundEffect ? { ignoreVitalWoundEffect: true } : {}),
    ...(acc.grantedStandardAction ? { grantedStandardAction: true } : {}),
    ...(acc.metallicWeaponAndTarget ? { metallicWeaponAndTarget: true } : {}),
    ...(acc.damageReductionSpec ? { damageReductionSpec: acc.damageReductionSpec } : {}),
    ...(acc.dispelSpec ? { dispelSpec: acc.dispelSpec } : {}),
  };
}

/** Parses normalized active-ability rules text into a validated `ClauseAst` and lossless specs. */
export function parseActiveAbility(
  normalizedText: string,
  sourceKey = 'unknown',
): AbilityParseResult {
  const { text, cost, abilityType } = stripHeaderMetadata(normalizedText);
  if (text.length === 0) {
    return {
      ok: false,
      sourceKey,
      reasonCode: 'UNPARSED_CLAUSE',
      unparsedClauses: [''],
      message: `Empty active ability text for "${sourceKey}".`,
    };
  }
  const acc = createAccumulator();
  for (const segment of segmentSentences(text)) {
    if (!hasMeaningfulTokens(segment.text)) {
      continue;
    }
    const constantKey = matchWholeConstant(segment.text);
    if (constantKey !== undefined) {
      applyBoilerplateConstant(acc, constantKey);
      continue;
    }
    const item = matchClausePatterns(segment.text);
    if (!item) {
      acc.unparsedClauses.push(segment.text);
    } else {
      foldClauseItem(acc, item, segment);
    }
  }
  if (acc.unparsedClauses.length > 0) {
    return {
      ok: false,
      sourceKey,
      reasonCode: 'UNPARSED_CLAUSE',
      unparsedClauses: acc.unparsedClauses,
      message: `Unparsed clause(s) in "${sourceKey}": ${acc.unparsedClauses.join(' | ')}`,
    };
  }
  return { ok: true, ability: buildParsedAbility(acc, sourceKey, cost, abilityType) };
}
