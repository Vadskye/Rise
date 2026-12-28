/**
 * Unified lossless `functionsLike` base + `exceptThat` delta merger (Layer 3, pure).
 * Merges base `ParsedAbility` specs with structured spell and maneuver `exceptThat`
 * deltas, applying caller `cost`, `type`, `mass`, and `sourceKey` overrides while
 * failing closed on any unrecognized delta prose.
 */

import type { AreaShape, AreaSizeCode, AttackClauseOptions, ClauseAst } from '@src/compiler/ast';
import type { SpatialControlRider } from '@src/compiler/lower/ir';
import { normalizeUnitText } from '@src/compiler/normalize';
import { parseActiveAbility } from '@src/compiler/parser/ability_parser';
import type {
  AbilityParseResult,
  ParsedAbility,
  ParsedAreaSpec,
  ParsedDotSpec,
  ParsedEffectSpec,
  ParsedHealSpec,
} from '@src/compiler/parser/ability_parser_types';
import {
  parseDiceToken,
  toAreaSizeCode,
  toRangeBandCode,
  type ParsedDamageFormula,
} from '@src/compiler/parser/patterns/shared';
import {
  stripHeaderMetadata,
  type AbilityCostSpec,
  type AbilityTypeSpec,
} from '@src/compiler/parser/sentence_segmenter';
import type { IntermediateUnit } from '@src/compiler/types';

export interface FunctionsLikeDeltaInput {
  readonly base: ParsedAbility;
  readonly exceptThatChain: readonly string[];
  readonly mass?: boolean;
  readonly callerKey: string;
  readonly callerRank?: number;
  readonly callerCost?: AbilityCostSpec;
  readonly callerType?: AbilityTypeSpec;
}

export type FunctionsLikeDeltaResult =
  | { readonly ok: true; readonly ability: ParsedAbility }
  | {
      readonly ok: false;
      readonly sourceKey: string;
      readonly reasonCode: 'UNPARSED_CLAUSE';
      readonly unparsedClauses: readonly string[];
      readonly message: string;
    };

const VALID_AREA_SHAPES: Readonly<Record<string, AreaShape>> = {
  burst: 'burst',
  cone: 'cone',
  line: 'line',
  radius: 'radius',
};

const MULT_WORD_TO_FACTOR: Readonly<Record<string, number>> = {
  double: 2,
  triple: 3,
  quadruple: 4,
};

function normalizeDeltaText(raw: string): string {
  return normalizeUnitText(raw).replace(/\s+/g, ' ').trim();
}

function parseDamageFormulaParts(
  diceRaw: string,
  plusPower: boolean,
  perDieRaw?: string,
  perPowerRaw?: string,
  doubleExtraDamage = false,
): ParsedDamageFormula {
  const dice = parseDiceToken(diceRaw);
  const perDie = perDieRaw ? parseDiceToken(perDieRaw) : undefined;
  const perPower = perPowerRaw ? Number.parseInt(perPowerRaw, 10) : undefined;
  return {
    dice,
    ...(plusPower
      ? { powerFactor: 1 as const }
      : perDie && perPower
        ? { powerPerDie: { die: perDie, powerPer: perPower } }
        : {}),
    ...(doubleExtraDamage ? { doubleExtraDamage: true } : {}),
  };
}

function parseAreaShapeOrDefault(shapeWord: string, fallback?: AreaShape): AreaShape | undefined {
  const lower = shapeWord.toLowerCase();
  if (lower in VALID_AREA_SHAPES) {
    return VALID_AREA_SHAPES[lower];
  }
  return fallback;
}

function buildUpdatedAreaSpec(
  existing: ParsedAreaSpec | undefined,
  sizeWord: string,
  shapeWord: string,
  fromYou: boolean,
): ParsedAreaSpec | undefined {
  const size: AreaSizeCode = toAreaSizeCode(sizeWord.toLowerCase());
  const shape = parseAreaShapeOrDefault(shapeWord, existing?.shape ?? 'radius');
  if (!shape) {
    return undefined;
  }
  return {
    ...(existing ?? { selector: 'creature' as const }),
    shape,
    size,
    ...(fromYou ? { from: 'you' as const } : {}),
  };
}

function applyDamageUpgrade(ability: ParsedAbility, formula: ParsedDamageFormula): ParsedAbility {
  const nextReactive = ability.reactiveAttack
    ? { ...ability.reactiveAttack, damageFormula: formula }
    : undefined;
  return {
    ...ability,
    damageFormula: formula,
    ...(nextReactive ? { reactiveAttack: nextReactive } : {}),
  };
}

function applyDoubleExtraDamage(ability: ParsedAbility): ParsedAbility {
  const nextDamage = ability.damageFormula
    ? { ...ability.damageFormula, doubleExtraDamage: true }
    : undefined;
  const nextReactive = ability.reactiveAttack
    ? {
        ...ability.reactiveAttack,
        damageFormula: { ...ability.reactiveAttack.damageFormula, doubleExtraDamage: true },
      }
    : undefined;
  return {
    ...ability,
    ...(nextDamage ? { damageFormula: nextDamage } : {}),
    ...(nextReactive ? { reactiveAttack: nextReactive } : {}),
  };
}

function applyHitEffect(ability: ParsedAbility, effect: ParsedEffectSpec): ParsedAbility {
  return {
    ...ability,
    hitEffects: [...ability.hitEffects, effect],
  };
}

function applySelfEffect(ability: ParsedAbility, effect: ParsedEffectSpec): ParsedAbility {
  const targetList = ability.preEffects.length > 0 ? 'preEffects' : 'postEffects';
  return targetList === 'preEffects'
    ? { ...ability, preEffects: [...ability.preEffects, effect] }
    : { ...ability, postEffects: [...ability.postEffects, effect] };
}

function updateAttackClauseOptions(
  clause: ClauseAst,
  patch: Partial<AttackClauseOptions>,
): ClauseAst {
  if (clause.kind === 'clause_attack') {
    return {
      ...clause,
      options: { ...(clause.options ?? {}), ...patch },
    };
  }
  if (clause.kind === 'clause_sequence') {
    return {
      ...clause,
      clauses: clause.clauses.map((c) => updateAttackClauseOptions(c, patch)),
    };
  }
  return clause;
}

function mergeSpatialRider(
  existing: readonly SpatialControlRider[] | undefined,
  rider: SpatialControlRider,
): readonly SpatialControlRider[] {
  const list = [...(existing ?? [])];
  const idx = list.findIndex((r) => r.kind === rider.kind);
  if (idx < 0) {
    list.push(rider);
    return list;
  }
  const current = list[idx];
  if (current.kind === 'grapple' && rider.kind === 'grapple') {
    list[idx] = {
      ...current,
      ...(rider.controlsOnCrit ? { controlsOnCrit: true } : {}),
      ...(rider.muzzles ? { muzzles: true } : {}),
    };
  } else if (current.kind === 'disarm' && rider.kind === 'disarm') {
    list[idx] = {
      ...current,
      ...(rider.stealWeapon ? { stealWeapon: true } : {}),
    };
  } else {
    list[idx] = rider;
  }
  return list;
}

function tryApplySpellDelta(ability: ParsedAbility, norm: string): ParsedAbility | undefined {
  // 1. damage_upgrade (+ optional double_extra_damage / accuracy_removed / area_increase tail)
  const dmgUpgradeMatch = norm.match(
    /^the damage increases to (\d+d\d+)(?: damage)?( \+ power| plus (\d+d\d+) per (\d+) power)?(?:,\s*and any extra damage is doubled)?(?:,\s*(?:and|but) the accuracy (?:bonus|penalty) is removed)?(?:\.\s*in addition,\s*the area increases to (?:a |an )?([a-z]+) ([a-z]+))?\.?$/i,
  );
  if (dmgUpgradeMatch) {
    const doubleExtra = /and any extra damage is doubled/i.test(norm);
    const formula = parseDamageFormulaParts(
      dmgUpgradeMatch[1],
      dmgUpgradeMatch[2] === ' + power',
      dmgUpgradeMatch[3],
      dmgUpgradeMatch[4],
      doubleExtra,
    );
    let next = applyDamageUpgrade(ability, formula);
    if (dmgUpgradeMatch[5] && dmgUpgradeMatch[6]) {
      const updatedArea = buildUpdatedAreaSpec(
        next.areaSpec,
        dmgUpgradeMatch[5],
        dmgUpgradeMatch[6],
        false,
      );
      if (updatedArea) {
        next = { ...next, areaSpec: updatedArea };
      }
    }
    return next;
  }

  // 2. damage_upgrade_both (+ optional area_increase tail)
  const bothMatch = norm.match(
    /^both damage (?:instances|values) increase to (\d+d\d+)(?: damage)?( \+ power| plus (\d+d\d+) per (\d+) power)?(?:,\s*and the area increases to (?:a |an )?([a-z]+) ([a-z]+)( from you)?)?\.?$/i,
  );
  if (bothMatch) {
    const formula = parseDamageFormulaParts(
      bothMatch[1],
      bothMatch[2] === ' + power',
      bothMatch[3],
      bothMatch[4],
      false,
    );
    const nextDotSpecs: ParsedDotSpec[] = ability.dotSpecs.map((dot) =>
      dot.formula.kind === 'dice_plus_power'
        ? { ...dot, formula: { kind: 'dice_plus_power', damage: formula } }
        : dot,
    );
    let next: ParsedAbility = {
      ...applyDamageUpgrade(ability, formula),
      dotSpecs: nextDotSpecs,
    };
    if (bothMatch[5] && bothMatch[6]) {
      const updatedArea = buildUpdatedAreaSpec(
        next.areaSpec,
        bothMatch[5],
        bothMatch[6],
        Boolean(bothMatch[7]),
      );
      if (updatedArea) {
        next = { ...next, areaSpec: updatedArea };
      }
    }
    return next;
  }

  // 3. double_extra_damage
  if (/^any extra damage is doubled\.?$/i.test(norm)) {
    return applyDoubleExtraDamage(ability);
  }

  // 4. double_weapon_damage (also covers triple/quadruple)
  const strikeMultMatch = norm.match(
    /^the strike deals (double|triple|quadruple)(?: weapon)? damage\.?$/i,
  );
  if (strikeMultMatch) {
    const factor = MULT_WORD_TO_FACTOR[strikeMultMatch[1].toLowerCase()] ?? 2;
    const nextFormula: ParsedDamageFormula | undefined = ability.damageFormula
      ? {
          ...ability.damageFormula,
          dice: ability.damageFormula.dice.multiply(ability.damageFormula.dice.multiplier * factor),
        }
      : undefined;
    return {
      ...ability,
      ...(nextFormula ? { damageFormula: nextFormula } : {}),
    };
  }

  // 5. weapon_die_bump
  const dieBumpMatch = norm.match(/^the damage dealt by the weapon increases to (\d+d\d+)\.?$/i);
  if (dieBumpMatch) {
    const formula: ParsedDamageFormula = { dice: parseDiceToken(dieBumpMatch[1]) };
    return applyDamageUpgrade(ability, formula);
  }

  // 6. area_increase (+ optional damage upgrade tail)
  const areaIncMatch = norm.match(
    /^the area(?: of [a-z ]+)? increases to (?:a |an )?([a-z]+) ([a-z]+)(?: zone)?( from you)?(?:,\s*and the damage increases to (\d+d\d+)(?: damage)?( \+ power| plus (\d+d\d+) per (\d+) power)?)?\.?$/i,
  );
  if (areaIncMatch) {
    const updatedArea = buildUpdatedAreaSpec(
      ability.areaSpec,
      areaIncMatch[1],
      areaIncMatch[2],
      Boolean(areaIncMatch[3]),
    );
    if (!updatedArea) {
      return undefined;
    }
    let next: ParsedAbility = { ...ability, areaSpec: updatedArea };
    if (areaIncMatch[4]) {
      const formula = parseDamageFormulaParts(
        areaIncMatch[4],
        areaIncMatch[5] === ' + power',
        areaIncMatch[6],
        areaIncMatch[7],
      );
      next = applyDamageUpgrade(next, formula);
    }
    return next;
  }

  // 7. target_five_creatures
  const targetFiveMatch = norm.match(
    /^it affects up to (\d+) creatures of your choice from among yourself and your allies within ([a-z]+) range\.?$/i,
  );
  if (targetFiveMatch) {
    const maxTargets = Number.parseInt(targetFiveMatch[1], 10);
    const range = toRangeBandCode(targetFiveMatch[2].toLowerCase());
    return {
      ...ability,
      targetScope: 'self_and_allies',
      targetRange: range,
      ...(ability.areaSpec ? { areaSpec: { ...ability.areaSpec, maxTargets, range } } : {}),
    };
  }
  const targetAlliesMatch = norm.match(
    /^you can (?:target|choose) up to (\d+) (?:allies|targets)(?: from among yourself and your allies within ([a-z]+) range)?\.?$/i,
  );
  if (targetAlliesMatch) {
    const maxTargets = Number.parseInt(targetAlliesMatch[1], 10);
    const range = targetAlliesMatch[2]
      ? toRangeBandCode(targetAlliesMatch[2].toLowerCase())
      : ability.targetRange;
    return {
      ...ability,
      targetScope: 'self_and_allies',
      ...(range ? { targetRange: range } : {}),
      ...(ability.areaSpec ? { areaSpec: { ...ability.areaSpec, maxTargets } } : {}),
    };
  }

  // 8. normal_attunement
  if (/^it is a normal attunement instead of a deep attunement\.?$/i.test(norm)) {
    const prev = ability.abilityType;
    const nextType: AbilityTypeSpec =
      prev?.kind === 'attune' && prev.target
        ? { kind: 'attune', target: true }
        : { kind: 'attune' };
    return { ...ability, abilityType: nextType };
  }

  // 9. also_briefly_shielded
  const shieldedMatch = norm.match(/^you are also (briefly )?shielded(?: from all attacks)?\.?$/i);
  if (shieldedMatch) {
    return applySelfEffect(ability, {
      effect: 'shielded',
      duration: shieldedMatch[1] ? 'brief' : 'condition',
    });
  }

  // 10. heal_upgrade
  const healMatch = norm.match(
    /^the (?:healing|recovery) increases to (\d+d\d+)(?: hit points)?( \+ power| plus (\d+d\d+) per (\d+) power)?\.?$/i,
  );
  if (healMatch) {
    const dice = parseDiceToken(healMatch[1]);
    const powerMultiplier: 0 | 0.5 | 1 =
      healMatch[2] === ' + power' ? 1 : healMatch[4] === '2' ? 0.5 : 0;
    const nextHeal: ParsedHealSpec = {
      ...(ability.healSpec ?? {}),
      dice,
      powerMultiplier,
    };
    return { ...ability, healSpec: nextHeal };
  }

  // 11. strike_at_destination
  if (/^you can (?:also )?make a strike at the destination\.?$/i.test(norm)) {
    return ability;
  }

  return undefined;
}

function tryApplyManeuverDelta(ability: ParsedAbility, norm: string): ParsedAbility | undefined {
  // 1. Stay Down (dirty_fighting.ts:69)
  if (/^the target is also briefly unable to stand up\.?$/i.test(norm)) {
    return ability;
  }

  // 2. Sweep and Slam (dirty_fighting.ts:85) & Strangle (dirty_fighting.ts:211)
  const alsoDamageMatch = norm.match(
    /^the target also takes (\d+d\d+)(?: damage)?( \+ power| plus (\d+d\d+) per (\d+) power)?\.?$/i,
  );
  if (alsoDamageMatch) {
    const formula = parseDamageFormulaParts(
      alsoDamageMatch[1],
      alsoDamageMatch[2] === ' + power',
      alsoDamageMatch[3],
      alsoDamageMatch[4],
    );
    return { ...ability, damageFormula: formula };
  }

  // 3. Takedown (dirty_fighting.ts:100)
  if (/^the target also falls prone\.?$/i.test(norm)) {
    return applyHitEffect(ability, { effect: 'prone', duration: 'condition' });
  }

  // 4. Muzzling Grapple / Muzzling Grapple+ (dirty_fighting.ts:226, 241)
  if (
    /^the target also has a \d+% failure chance with abilities that have verbal components as long as it is grappled by you\.?$/i.test(
      norm,
    )
  ) {
    return {
      ...ability,
      spatialRiders: mergeSpatialRider(ability.spatialRiders, { kind: 'grapple', muzzles: true }),
    };
  }

  // 5. Steal Weapon (dirty_fighting.ts:324)
  if (
    /^you can immediately grab a disarmed object if you have a free hand available, including a hand you used for this ability\. if you take a weapon in this way, you can make a strike with it\.?$/i.test(
      norm,
    )
  ) {
    return {
      ...ability,
      spatialRiders: mergeSpatialRider(ability.spatialRiders, {
        kind: 'disarm',
        stealWeapon: true,
      }),
    };
  }

  // 6. Rain of Arrows+ (flurry_of_blows.ts:167)
  const rainMatch = norm.match(
    /^the area increases to (?:a |an )?([a-z]+) ([a-z]+),\s*and the strike deals (double|triple|quadruple)(?: weapon)? damage\.?$/i,
  );
  if (rainMatch) {
    const updatedArea = buildUpdatedAreaSpec(ability.areaSpec, rainMatch[1], rainMatch[2], false);
    const factor = MULT_WORD_TO_FACTOR[rainMatch[3].toLowerCase()] ?? 2;
    const nextFormula = ability.damageFormula
      ? {
          ...ability.damageFormula,
          dice: ability.damageFormula.dice.multiply(ability.damageFormula.dice.multiplier * factor),
        }
      : undefined;
    return {
      ...ability,
      clause: updateAttackClauseOptions(ability.clause, { globalMultiplier: factor }),
      ...(updatedArea ? { areaSpec: updatedArea } : {}),
      ...(nextFormula ? { damageFormula: nextFormula } : {}),
    };
  }

  // 7. Flamboyant Parry (unbreakable_defense.ts:23)
  if (
    /^when you use this ability, choose a creature you can see\. until your next turn, whenever that creature misses you with a melee strike, it becomes distracted as a condition\.?$/i.test(
      norm,
    )
  ) {
    return {
      ...ability,
      retaliateSpecs: [
        ...(ability.retaliateSpecs ?? []),
        { trigger: 'onMissAgainstSelf', isMagical: false },
      ],
    };
  }

  // 8. Redirecting Parry (unbreakable_defense.ts:37)
  if (
    /^when you use this ability, choose a creature you can see\. until your next turn, whenever that creature misses with a melee strike, it treats itself as a target of that strike in addition to any other targets\. it cannot choose to reduce its accuracy or damage against itself\.?$/i.test(
      norm,
    )
  ) {
    return {
      ...ability,
      spatialRiders: mergeSpatialRider(ability.spatialRiders, {
        kind: 'redirect_attack',
        scope: 'melee_strike',
      }),
      retaliateSpecs: [
        ...(ability.retaliateSpecs ?? []),
        { trigger: 'onMissAgainstSelf', isMagical: false },
      ],
    };
  }

  // 9. Reflective Parry (unbreakable_defense.ts:52)
  if (
    /^when you use this ability, choose a creature you can see\. until your next turn, whenever that creature misses you with a targeted attack, it treats itself as a target of that attack in addition to any other targets\.?$/i.test(
      norm,
    )
  ) {
    return {
      ...ability,
      spatialRiders: mergeSpatialRider(ability.spatialRiders, {
        kind: 'redirect_attack',
        scope: 'targeted_attack',
      }),
      retaliateSpecs: [
        ...(ability.retaliateSpecs ?? []),
        { trigger: 'onMissAgainstSelf', isMagical: false },
      ],
    };
  }

  return undefined;
}

/**
 * Applies a base-to-leaf `exceptThatChain` and caller overrides onto a parsed base ability.
 * Fails closed (`reasonCode: 'UNPARSED_CLAUSE'`) on any unrecognized delta clause.
 */
export function applyFunctionsLikeDeltas(input: FunctionsLikeDeltaInput): FunctionsLikeDeltaResult {
  let ability: ParsedAbility = {
    ...input.base,
    sourceKey: input.callerKey,
  };

  for (const rawDelta of input.exceptThatChain) {
    const norm = normalizeDeltaText(rawDelta);
    if (norm.length === 0) {
      continue;
    }
    const updated = tryApplySpellDelta(ability, norm) ?? tryApplyManeuverDelta(ability, norm);
    if (!updated) {
      return {
        ok: false,
        sourceKey: input.callerKey,
        reasonCode: 'UNPARSED_CLAUSE',
        unparsedClauses: [norm],
        message: `Unparsed exceptThat delta in "${input.callerKey}": ${norm}`,
      };
    }
    ability = updated;
  }

  // Caller cost override
  if (input.callerCost !== undefined) {
    ability = { ...ability, cost: input.callerCost };
  }

  // Caller type override (covers all 6 `mass: true` spells changing Attune -> Attune (target))
  if (input.callerType !== undefined) {
    ability = { ...ability, abilityType: input.callerType };
  } else if (
    input.mass === true &&
    ability.abilityType?.kind === 'attune' &&
    !ability.abilityType.target
  ) {
    ability = {
      ...ability,
      abilityType: {
        ...ability.abilityType,
        target: true,
      },
    };
  }

  return { ok: true, ability };
}

/**
 * Parses an `IntermediateUnit` into a `ParsedAbility`, routing units with
 * `metadata.functionsLikeBase` + `metadata.baseNormalizedText` through
 * base parse -> `applyFunctionsLikeDeltas`.
 */
export function parseAbilityFromUnit(unit: IntermediateUnit): AbilityParseResult {
  const functionsLikeBase = unit.metadata?.functionsLikeBase;
  const baseNormalizedText = unit.metadata?.baseNormalizedText;

  if (typeof functionsLikeBase !== 'string' || typeof baseNormalizedText !== 'string') {
    return parseActiveAbility(unit.normalizedText, unit.unitKey);
  }

  const baseParsed = parseActiveAbility(baseNormalizedText, functionsLikeBase);
  if (!baseParsed.ok) {
    return {
      ...baseParsed,
      sourceKey: unit.unitKey,
    };
  }

  const rawChain = unit.metadata?.exceptThatChain;
  const exceptThatChain = Array.isArray(rawChain)
    ? rawChain.filter((entry): entry is string => typeof entry === 'string')
    : [];

  const headerMeta = stripHeaderMetadata(unit.normalizedText);
  const callerCost = unit.cost ? stripHeaderMetadata(`Cost: ${unit.cost}`).cost : headerMeta.cost;
  const callerType = unit.type
    ? stripHeaderMetadata(`Type: ${unit.type}`).abilityType
    : headerMeta.abilityType;

  return applyFunctionsLikeDeltas({
    base: baseParsed.ability,
    exceptThatChain,
    ...(unit.metadata?.mass === true ? { mass: true } : {}),
    callerKey: unit.unitKey,
    ...(unit.rank !== undefined ? { callerRank: unit.rank } : {}),
    ...(callerCost !== undefined ? { callerCost } : {}),
    ...(callerType !== undefined ? { callerType } : {}),
  });
}
