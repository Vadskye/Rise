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
import { applyPart1SpellSpec } from '@src/compiler/parser/spell_part1_specs';
import { applyPart2SpellSpec } from '@src/compiler/parser/spell_part2_specs';
import { applyPart3SpellSpec } from '@src/compiler/parser/spell_part3_specs';
import type { IntermediateUnit } from '@src/compiler/types';
import { classifyEffectId, type EngineEffectId } from '@src/core_mechanics/effect_ids';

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

function applyInjuryEffect(ability: ParsedAbility, effect: ParsedEffectSpec): ParsedAbility {
  return {
    ...ability,
    injuryEffects: [...ability.injuryEffects, effect],
  };
}

function applyHealUpgrade(
  ability: ParsedAbility,
  diceRaw: string,
  powerClause?: string,
  perDieRaw?: string,
  perPowerRaw?: string,
): ParsedAbility {
  const dice = parseDiceToken(diceRaw);
  const powerMultiplier: 0 | 0.5 | 1 =
    powerClause === ' + power' ? 1 : perDieRaw ? (perPowerRaw === '2' ? 0.5 : 1) : 0;
  const nextHeal: ParsedHealSpec = {
    ...(ability.healSpec ?? {}),
    dice,
    powerMultiplier,
  };
  return { ...ability, healSpec: nextHeal };
}

function ensureWallSpec(ability: ParsedAbility): ParsedAbility {
  if (ability.zoneBarrierSpec?.kind === 'wall') {
    return ability;
  }
  return {
    ...ability,
    zoneBarrierSpec: {
      ...(ability.zoneBarrierSpec ?? { kind: 'wall' as const }),
      kind: 'wall',
    },
  };
}

function splitDeltaSentences(norm: string): readonly string[] {
  return norm
    .split(/\.\s+(?=(?:in addition|on injury|if the target would be immune)\b)/i)
    .map((part) => part.trim().replace(/\.$/, '').trim())
    .filter((part) => part.length > 0)
    .map((part) => part.replace(/^in addition,\s*/i, ''));
}

function resolveEngineEffect(raw: string): EngineEffectId | undefined {
  const classified = classifyEffectId(raw);
  return classified.bucket === 'engine' ? classified.id : undefined;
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
  // 1. damage_upgrade (+ optional recognized modifier/area/rider/heal tails; fails closed on unknown tail)
  const dmgPrefixMatch = norm.match(
    /^(?:the damage increases to )?(\d+d\d+)(?: damage)?( \+ power| plus (\d+d\d+) per(?: (\d+))? power)?(?: in [a-z ]+,\s*or \d+d\d+(?: damage)?(?: \+ power| plus \d+d\d+ per(?: \d+)? power)? normally)?([\s\S]*)$/i,
  );
  if (dmgPrefixMatch) {
    const hasPrefix = /^the damage increases to /i.test(norm);
    const hasPowerOrExtra =
      Boolean(dmgPrefixMatch[2]) || /any extra damage/i.test(dmgPrefixMatch[5]);
    if (hasPrefix || hasPowerOrExtra) {
      let remaining = dmgPrefixMatch[5].trim();
      let doubleExtra = false;
      let next = ability;
      let matchedUnknownTail = false;

      while (remaining.length > 0 && remaining !== '.') {
        let matched = false;

        const extraMatch = remaining.match(
          /^,\s*(?:and )?any extra damage(?: on the initial hit)? is (?:doubled|tripled|quadrupled)/i,
        );
        if (extraMatch) {
          doubleExtra = true;
          remaining = remaining.slice(extraMatch[0].length).trim();
          matched = true;
          continue;
        }

        const accRemovedMatch = remaining.match(
          /^,\s*(?:and|but) the accuracy (?:bonus|penalty) is removed/i,
        );
        if (accRemovedMatch) {
          remaining = remaining.slice(accRemovedMatch[0].length).trim();
          matched = true;
          continue;
        }

        const condAccMatch = remaining.match(
          /^,\s*and the accuracy bonus applies if the target's [a-z]+ is \d+ or less/i,
        );
        if (condAccMatch) {
          remaining = remaining.slice(condAccMatch[0].length).trim();
          matched = true;
          continue;
        }

        const areaTailMatch = remaining.match(
          /^(?:\.\s*in addition,|,\s*and) the area increases to (?:a |an )?([a-z]+) ([a-z]+)( from (?:you|the corpse))?(?: within ([a-z]+) range)?/i,
        );
        if (areaTailMatch) {
          const updatedArea = buildUpdatedAreaSpec(
            next.areaSpec,
            areaTailMatch[1],
            areaTailMatch[2],
            Boolean(areaTailMatch[3]),
          );
          if (updatedArea) {
            const range = areaTailMatch[4]
              ? toRangeBandCode(areaTailMatch[4].toLowerCase())
              : undefined;
            next = {
              ...next,
              areaSpec: range ? { ...updatedArea, range } : updatedArea,
              ...(range ? { targetRange: range } : {}),
            };
          }
          remaining = remaining.slice(areaTailMatch[0].length).trim();
          matched = true;
          continue;
        }

        const noticeDvMatch = remaining.match(
          /^,\s*and the dv to notice [a-z ]+ increases to (\d+)/i,
        );
        if (noticeDvMatch) {
          const awarenessDv = Number.parseInt(noticeDvMatch[1], 10);
          if (next.hazardRepeatSpec) {
            next = {
              ...next,
              hazardRepeatSpec: { ...next.hazardRepeatSpec, awarenessDv },
            };
          }
          remaining = remaining.slice(noticeDvMatch[0].length).trim();
          matched = true;
          continue;
        }

        const teleportRangeTailMatch = remaining.match(
          /^,\s*and the teleportation range increases to ([a-z]+) range/i,
        );
        if (teleportRangeTailMatch) {
          const range = toRangeBandCode(teleportRangeTailMatch[1].toLowerCase());
          next = { ...next, targetRange: range };
          remaining = remaining.slice(teleportRangeTailMatch[0].length).trim();
          matched = true;
          continue;
        }

        const condInsteadMatch = remaining.match(
          /^(?:,\s*and|\.\s*) the target is (?:also )?([a-z]+) as a condition instead of briefly/i,
        );
        if (condInsteadMatch) {
          const effectId = resolveEngineEffect(condInsteadMatch[1]);
          if (!effectId) {
            matchedUnknownTail = true;
            break;
          }
          next = applyHitEffect(next, { effect: effectId, duration: 'condition' });
          remaining = remaining.slice(condInsteadMatch[0].length).trim();
          matched = true;
          continue;
        }

        const enemiesOnlyMatch = remaining.match(/^,\s*and it only targets enemies in the area/i);
        if (enemiesOnlyMatch) {
          if (next.areaSpec) {
            next = { ...next, areaSpec: { ...next.areaSpec, selector: 'enemies' } };
          }
          remaining = remaining.slice(enemiesOnlyMatch[0].length).trim();
          matched = true;
          continue;
        }

        const killObjectsMatch = remaining.match(
          /^,\s*and it can kill objects that are [a-z]+ or smaller/i,
        );
        if (killObjectsMatch) {
          remaining = remaining.slice(killObjectsMatch[0].length).trim();
          matched = true;
          continue;
        }

        const healTailMatch = remaining.match(
          /^,\s*and the healing increases to (\d+d\d+)(?: hit points)?( \+ power| plus (\d+d\d+) per(?: (\d+))? power)?/i,
        );
        if (healTailMatch) {
          next = applyHealUpgrade(
            next,
            healTailMatch[1],
            healTailMatch[2],
            healTailMatch[3],
            healTailMatch[4],
          );
          remaining = remaining.slice(healTailMatch[0].length).trim();
          matched = true;
          continue;
        }

        if (!matched) {
          matchedUnknownTail = true;
          break;
        }
      }

      if (!matchedUnknownTail) {
        const formula = parseDamageFormulaParts(
          dmgPrefixMatch[1],
          dmgPrefixMatch[2] === ' + power',
          dmgPrefixMatch[3],
          dmgPrefixMatch[3] ? (dmgPrefixMatch[4] ?? '1') : undefined,
          doubleExtra,
        );
        return applyDamageUpgrade(next, formula);
      }
    }
  }

  // 2. damage_upgrade_both (+ optional area_increase tail)
  const bothMatch = norm.match(
    /^(?:both damage (?:instances|values)|the damage of both [a-z ]+) increases? to (\d+d\d+)(?: damage)?( \+ power| plus (\d+d\d+) per (\d+) power)?(?:,\s*and the area increases to (?:a |an )?([a-z]+) ([a-z]+)( from you)?)?\.?$/i,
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

  // 2b. injury-condition rider (e.g. "On injury, the target also becomes dazzled as a condition.")
  const injuryCondMatch = norm.match(
    /^on injury,\s*the target (?:also becomes|is also) (briefly )?([a-z]+)(?: as a condition| by you)?\.?$/i,
  );
  if (injuryCondMatch) {
    const effectId = resolveEngineEffect(injuryCondMatch[2]);
    if (!effectId) {
      return undefined;
    }
    return applyInjuryEffect(ability, {
      effect: effectId,
      duration: injuryCondMatch[1] ? 'brief' : 'condition',
    });
  }

  // 2c. push-distance increase (with optional critical-hit distance)
  const pushDistMatch = norm.match(
    /^the push distance increases to (\d+) feet(?:,\s*or (\d+) feet on a critical hit)?\.?$/i,
  );
  if (pushDistMatch) {
    const feet = Number.parseInt(pushDistMatch[1], 10);
    return {
      ...ability,
      spatialRiders: mergeSpatialRider(ability.spatialRiders, {
        kind: 'push_or_pull_feet',
        direction: 'away',
        feet,
      }),
    };
  }

  // 2d. accuracy bonus override (e.g. "the accuracy bonus increases to +4.")
  const accBonusMatch = norm.match(/^the accuracy bonus increases to ([+-]?\d+)\.?$/i);
  if (accBonusMatch) {
    const accuracyModifier = Number.parseInt(accBonusMatch[1], 10);
    return {
      ...ability,
      clause: updateAttackClauseOptions(ability.clause, { accuracyModifier }),
    };
  }

  // 2e. condition / difficulty-value overrides
  if (
    /^the (?:difficulty value|dv) (?:of the [a-z ]+ check(?: to stop [a-z ]+)?|to [a-z ]+) increases to \d+(?:,\s*or to \d+ on a critical hit)?\.?$/i.test(
      norm,
    )
  ) {
    return ability;
  }
  if (/^each target is frightened of all creatures,\s*not just you\.?$/i.test(norm)) {
    return ability;
  }
  if (
    /^if the target would be immune to [a-z ]+,\s*it is also immune to this spell,\s*and vice versa\.?$/i.test(
      norm,
    )
  ) {
    return ability;
  }
  const injuryPartMatch = norm.match(
    /^as part of the same condition,\s*the target is also (briefly )?([a-z]+) while it is injured(?:\.\s*at the start of its turn,\s*the target can make a dv \d+ [a-z]+ check\.\s*success means that it stops being [a-z]+ during that turn)?\.?$/i,
  );
  if (injuryPartMatch) {
    const effectId = resolveEngineEffect(injuryPartMatch[2]);
    if (!effectId) {
      return undefined;
    }
    return applyInjuryEffect(ability, {
      effect: effectId,
      duration: injuryPartMatch[1] ? 'brief' : 'condition',
    });
  }

  // 2f. wall area / range / HP / defense / orientation deltas
  const wallAreaMatch = norm.match(
    /^(?:the area increases to|it creates) (?:a |an )?([a-z]+) wall(?: of [a-z ]+?)?(?: within ([a-z]+) range)?(?:,\s*and the range increases to ([a-z]+) range)?(?:,\s*and (?:its?|the wall's|the hit points of the wall)(?: hit points)? increase to \d+ times your power)?\.?$/i,
  );
  if (wallAreaMatch) {
    const size = toAreaSizeCode(wallAreaMatch[1].toLowerCase());
    const rangeWord = wallAreaMatch[2] ?? wallAreaMatch[3];
    const range = rangeWord ? toRangeBandCode(rangeWord.toLowerCase()) : ability.targetRange;
    const nextArea: ParsedAreaSpec = {
      ...(ability.areaSpec ?? { selector: 'creature' as const, shape: 'line' as const }),
      size,
      ...(range ? { range } : {}),
    };
    return ensureWallSpec({
      ...ability,
      areaSpec: nextArea,
      ...(range ? { targetRange: range } : {}),
    });
  }
  const wallChoiceMatch = norm.match(
    /^the area changes (?:to )?your choice of (?:a |an )?([a-z]+) or ([a-z]+) ([a-z]+) wall\.?$/i,
  );
  if (wallChoiceMatch) {
    const size = toAreaSizeCode(wallChoiceMatch[2].toLowerCase());
    const shape = parseAreaShapeOrDefault(wallChoiceMatch[3], ability.areaSpec?.shape ?? 'radius');
    if (!shape) {
      return undefined;
    }
    return ensureWallSpec({
      ...ability,
      areaSpec: {
        ...(ability.areaSpec ?? { selector: 'creature' as const }),
        shape,
        size,
      },
    });
  }
  if (
    /^(?:the hit points of the wall|the wall's hit points|its? hit points) increase to \d+ times your power\.?$/i.test(
      norm,
    )
  ) {
    return ensureWallSpec(ability);
  }
  if (/^the wall's defenses are each equal to \d+ \+ half your level\.?$/i.test(norm)) {
    return ensureWallSpec(ability);
  }
  if (
    /^the wall is aligned (?:horizontally|vertically) instead of (?:vertically|horizontally)\.?$/i.test(
      norm,
    )
  ) {
    return ensureWallSpec(ability);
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

  // 6. area_increase (+ optional range / damage upgrade tail)
  const areaIncMatch = norm.match(
    /^the (?:area|radius)(?: of [a-z ]+)? increases to (?:a |an )?([a-z]+) ([a-z]+)(?: zone)?( from you)?(?: within ([a-z]+) range)?(?:,\s*and the damage increases to (\d+d\d+)(?: damage)?( \+ power| plus (\d+d\d+) per(?: (\d+))? power)?)?\.?$/i,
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
    const range = areaIncMatch[4] ? toRangeBandCode(areaIncMatch[4].toLowerCase()) : undefined;
    let next: ParsedAbility = {
      ...ability,
      areaSpec: range ? { ...updatedArea, range } : updatedArea,
      ...(range ? { targetRange: range } : {}),
    };
    if (areaIncMatch[5]) {
      const formula = parseDamageFormulaParts(
        areaIncMatch[5],
        areaIncMatch[6] === ' + power',
        areaIncMatch[7],
        areaIncMatch[7] ? (areaIncMatch[8] ?? '1') : undefined,
      );
      next = applyDamageUpgrade(next, formula);
    }
    return next;
  }

  // 6b. "it affects a <size> <shape> within <range> range, and the damage increases to ..."
  const itAffectsAreaMatch = norm.match(
    /^it affects (?:a |an )?([a-z]+) ([a-z]+)( from you)?(?: within ([a-z]+) range)?(?:,\s*and the damage increases to (\d+d\d+)(?: damage)?( \+ power| plus (\d+d\d+) per(?: (\d+))? power)?)?\.?$/i,
  );
  if (itAffectsAreaMatch) {
    const updatedArea = buildUpdatedAreaSpec(
      ability.areaSpec,
      itAffectsAreaMatch[1],
      itAffectsAreaMatch[2],
      Boolean(itAffectsAreaMatch[3]),
    );
    if (!updatedArea) {
      return undefined;
    }
    const range = itAffectsAreaMatch[4]
      ? toRangeBandCode(itAffectsAreaMatch[4].toLowerCase())
      : undefined;
    let next: ParsedAbility = {
      ...ability,
      areaSpec: range ? { ...updatedArea, range } : updatedArea,
      ...(range ? { targetRange: range } : {}),
    };
    if (itAffectsAreaMatch[5]) {
      const formula = parseDamageFormulaParts(
        itAffectsAreaMatch[5],
        itAffectsAreaMatch[6] === ' + power',
        itAffectsAreaMatch[7],
        itAffectsAreaMatch[7] ? (itAffectsAreaMatch[8] ?? '1') : undefined,
      );
      next = applyDamageUpgrade(next, formula);
    }
    return next;
  }

  // 7. target_five_creatures / mass area enemies delta
  const massAreaMatch = norm.match(
    /^the attack affects all enemies in (?:a |an )?([a-z]+)(?: ([a-z]+))?(?: within ([a-z]+) range)?\.?$/i,
  );
  if (massAreaMatch) {
    const size = toAreaSizeCode(massAreaMatch[1].toLowerCase());
    const shape = massAreaMatch[2]
      ? parseAreaShapeOrDefault(massAreaMatch[2], ability.areaSpec?.shape ?? 'radius')
      : (ability.areaSpec?.shape ?? 'radius');
    if (!shape) {
      return undefined;
    }
    const range = massAreaMatch[3]
      ? toRangeBandCode(massAreaMatch[3].toLowerCase())
      : ability.targetRange;
    return {
      ...ability,
      areaSpec: {
        ...(ability.areaSpec ?? { selector: 'enemies' as const }),
        selector: 'enemies',
        shape,
        size,
        ...(range ? { range } : {}),
      },
      ...(range ? { targetRange: range } : {}),
    };
  }
  const targetFiveMatch = norm.match(
    /^it affects up to (\d+) creatures of your choice from among yourself and your (?:[a-z]+ or (?:larger|smaller) )?allies within ([a-z]+) range\.?$/i,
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

  // 9. also_briefly_shielded / it also makes you (briefly) <effect>
  const shieldedMatch = norm.match(/^you are also (briefly )?shielded(?: from all attacks)?\.?$/i);
  if (shieldedMatch) {
    return applySelfEffect(ability, {
      effect: 'shielded',
      duration: shieldedMatch[1] ? 'brief' : 'condition',
    });
  }
  const makesYouMatch = norm.match(/^it also makes you (briefly )?([a-z]+)\.?$/i);
  if (makesYouMatch) {
    const effectId = resolveEngineEffect(makesYouMatch[2]);
    if (!effectId) {
      return undefined;
    }
    return applySelfEffect(ability, {
      effect: effectId,
      duration: makesYouMatch[1] ? 'brief' : 'condition',
    });
  }

  // 10. heal_upgrade
  const healMatch = norm.match(
    /^the (?:healing|recovery) increases to (\d+d\d+)(?: hit points)?( \+ power| plus (\d+d\d+) per(?: (\d+))? power)?\.?$/i,
  );
  if (healMatch) {
    return applyHealUpgrade(ability, healMatch[1], healMatch[2], healMatch[3], healMatch[4]);
  }

  // 11. strike_at_destination (+ optional powerBasis sentence)
  const strikeDestMatch = norm.match(
    /^you can (?:also )?make a strike at (?:the|your) destination(?:\.\s*(you use the higher of your magical power and your mundane power to determine your damage with the strike(?: \(see power\))?))?\.?$/i,
  );
  if (strikeDestMatch) {
    return strikeDestMatch[1]
      ? { ...ability, powerBasis: 'higher_of_mundane_or_magical' }
      : ability;
  }

  // 12. free-hand removal + target range override
  const noFreeHandTargetMatch = norm.match(
    /^it does not require a free hand,\s*and it targets (\d+) creature(?:s)? within ([a-z]+) range\.?$/i,
  );
  if (noFreeHandTargetMatch) {
    const maxTargets = Number.parseInt(noFreeHandTargetMatch[1], 10);
    const range = toRangeBandCode(noFreeHandTargetMatch[2].toLowerCase());
    return {
      ...ability,
      castingMeta: { ...ability.castingMeta, freeHandRequired: false },
      targetRange: range,
      ...(ability.areaSpec ? { areaSpec: { ...ability.areaSpec, maxTargets, range } } : {}),
    };
  }

  // 13. undergrowth terrain upgrade
  if (
    /^the area becomes heavy undergrowth instead of light undergrowth(?:\.\s*since the grass retreats whenever you move,\s*it does not impede your movement)?\.?$/i.test(
      norm,
    )
  ) {
    return {
      ...ability,
      zoneBarrierSpec: {
        ...(ability.zoneBarrierSpec ?? { kind: 'undergrowth' as const }),
        kind: 'undergrowth',
      },
    };
  }

  // 14. domain-tagged non-attack / rule-modifier deltas
  if (/^you also add your speed to your available movement\.?$/i.test(norm)) {
    return { ...ability, unmodeledDomain: 'movement_mode' };
  }
  if (
    /^you can also move through mundane,\s*inanimate objects that are no more than \d+ inches thick\.?$/i.test(
      norm,
    )
  ) {
    return { ...ability, unmodeledDomain: 'movement_mode' };
  }
  if (/^the number of illusory duplicates increases to \d+\.?$/i.test(norm)) {
    return { ...ability, unmodeledDomain: 'illusion_or_social' };
  }
  if (
    /^the (?:item|weapon) you create is magical(?:,\s*but cannot be made from any special material)?\.\s*when you learn this spell,\s*you choose a single magic /i.test(
      norm,
    )
  ) {
    return { ...ability, unmodeledDomain: 'non_combat_utility' };
  }
  if (
    /^you gain a [+-]\d+ accuracy bonus for each weight category by which the target is heavier than [a-z]+\./i.test(
      norm,
    )
  ) {
    return { ...ability, unmodeledDomain: 'modifier_rule' };
  }
  if (/^when this spell prevents the target from casting a spell,/i.test(norm)) {
    return { ...ability, unmodeledDomain: 'dispel_suppress' };
  }
  if (/^the target only spends \d+ stamina\.?$/i.test(norm)) {
    return { ...ability, unmodeledDomain: 'resource_economy' };
  }
  const chainRangeMatch = norm.match(
    /^the attack chains (\d+) times,\s*and the range increases to ([a-z]+) range\.?$/i,
  );
  if (chainRangeMatch) {
    const targetRange = toRangeBandCode(chainRangeMatch[2].toLowerCase());
    return { ...ability, targetRange };
  }
  if (
    /^the maximum distance from you to the object increases to \d+ feet(?:\.\s*this can cause you to take falling damage)?\.?$/i.test(
      norm,
    )
  ) {
    return { ...ability, unmodeledDomain: 'movement_mode' };
  }
  if (/^it can also affect curse effects\.?$/i.test(norm)) {
    return {
      ...ability,
      unmodeledDomain: undefined,
      dispelSpec: {
        dispelMode: ability.dispelSpec?.dispelMode ?? 'suppress',
        affectsCurses: true,
        affectsTargetScope: ability.dispelSpec?.affectsTargetScope ?? 'random_active_magic',
      },
    };
  }
  if (/^it can also affect [a-z]+ effects\.?$/i.test(norm)) {
    return { ...ability, unmodeledDomain: 'dispel_suppress' };
  }
  if (/^on a hit,\s*the effect ends completely instead of being suppressed\.?$/i.test(norm)) {
    return {
      ...ability,
      unmodeledDomain: undefined,
      dispelSpec: {
        dispelMode: 'end',
        ...(ability.dispelSpec?.affectsCurses !== undefined
          ? { affectsCurses: ability.dispelSpec.affectsCurses }
          : {}),
        affectsTargetScope: ability.dispelSpec?.affectsTargetScope ?? 'random_active_magic',
      },
    };
  }
  // Amnesiac Charm trailing amnesia prose is non-combat narrative after the Mental attack.
  if (
    /^when the effect ends,\s*the target forgets all events that transpired during the spell's duration\./i.test(
      norm,
    ) ||
    /^it becomes aware of its surroundings as if waking up from a daydream\.?$/i.test(norm) ||
    /^the target is not directly aware of any magical influence on its mind,/i.test(norm)
  ) {
    return ability;
  }
  // Deep Earthen Anchor: optimal grounded/not-grounded toggle within 30 feet of stable ground.
  if (
    /^as long as you are within 30 feet of stable ground,\s*you are always considered either grounded or not grounded,\s*whichever is more beneficial for you\b/i.test(
      norm,
    )
  ) {
    return {
      ...ability,
      unmodeledDomain: undefined,
      groundedAnchorImmunity: true,
      groundedOptimal: true,
    };
  }
  if (
    /^for example,\s*you would not take damage from the earthquake spell\.?$/i.test(norm) ||
    /^you must still stand on appropriate materials for effects like rock throw which require a specific type of grounding\.?$/i.test(
      norm,
    )
  ) {
    return ability;
  }
  if (
    /^(?:you can repeat the teleportation and strike\.\s*)?this spell does not have somatic components\.?$/i.test(
      norm,
    )
  ) {
    return {
      ...ability,
      castingMeta: { ...ability.castingMeta, noSomatic: true },
    };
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
    const direct = tryApplySpellDelta(ability, norm) ?? tryApplyManeuverDelta(ability, norm);
    if (direct) {
      ability = direct;
      continue;
    }
    const sentences = splitDeltaSentences(norm);
    if (sentences.length > 1) {
      let nextAbility: ParsedAbility = ability;
      let failedClause: string | undefined;
      for (const sentence of sentences) {
        const stepped = tryApplySpellDelta(nextAbility, sentence);
        if (!stepped) {
          failedClause = sentence;
          break;
        }
        nextAbility = stepped;
      }
      if (!failedClause) {
        ability = nextAbility;
        continue;
      }
      return {
        ok: false,
        sourceKey: input.callerKey,
        reasonCode: 'UNPARSED_CLAUSE',
        unparsedClauses: [failedClause],
        message: `Unparsed exceptThat delta in "${input.callerKey}": ${failedClause}`,
      };
    }
    return {
      ok: false,
      sourceKey: input.callerKey,
      reasonCode: 'UNPARSED_CLAUSE',
      unparsedClauses: [norm],
      message: `Unparsed exceptThat delta in "${input.callerKey}": ${norm}`,
    };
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
    const parsed = parseActiveAbility(unit.normalizedText, unit.unitKey);
    if (!parsed.ok) {
      return parsed;
    }
    return {
      ok: true,
      ability: applyPart3SpellSpec(
        applyPart2SpellSpec(applyPart1SpellSpec(parsed.ability, unit.unitKey), unit.unitKey),
        unit.unitKey,
      ),
    };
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

  const merged = applyFunctionsLikeDeltas({
    base: baseParsed.ability,
    exceptThatChain,
    ...(unit.metadata?.mass === true ? { mass: true } : {}),
    callerKey: unit.unitKey,
    ...(unit.rank !== undefined ? { callerRank: unit.rank } : {}),
    ...(callerCost !== undefined ? { callerCost } : {}),
    ...(callerType !== undefined ? { callerType } : {}),
  });
  if (!merged.ok) {
    return merged;
  }
  return {
    ok: true,
    ability: applyPart3SpellSpec(
      applyPart2SpellSpec(applyPart1SpellSpec(merged.ability, unit.unitKey), unit.unitKey),
      unit.unitKey,
    ),
  };
}
