/**
 * Shared pure helpers for active-ability parsing and clause folding (Layer 3, pure).
 */

import {
  effectHandle,
  type AreaSizeCode,
  type ClauseAst,
  type DurationAst,
  type RangeBandCode,
  type TargetAst,
} from '@src/compiler/ast';
import { advance, createCursor, isAtEnd, peek } from '@src/compiler/combinators';
import type { BoilerplateConstantKey } from '@src/compiler/constants_match';
import type { Token } from '@src/compiler/lexer';
import type { SpatialControlRider } from '@src/compiler/lower/ir';
import type { AbilityAccumulator, ParsedAreaSpec } from '@src/compiler/parser/ability_parser_types';
import {
  activeAbilityRegistry,
  type ExertionConditionKind,
  type ParsedClauseArea,
  type ParsedClauseItem,
} from '@src/compiler/parser/clause_patterns';
import type { EngineEffectId } from '@src/core_mechanics/effect_ids';

const BRIEF_DURATION: DurationAst = { kind: 'duration_rounds', count: 1 };
export const TARGET_ENEMY: TargetAst = { kind: 'target_single', selector: 'enemy' };
export const TARGET_SELF: TargetAst = { kind: 'target_self' };
const AREA_SIZE_RANGE: Readonly<Record<AreaSizeCode, number>> = {
  tiny: 1,
  small: 2,
  med: 3,
  large: 4,
  huge: 5,
  gargantuan: 6,
};

export function createAccumulator(): AbilityAccumulator {
  return {
    boilerplateConstants: [],
    unparsedClauses: [],
    hasAttack: false,
    attackOpts: {},
    requireInjured: false,
    hasDelayedExplode: false,
    dotSpecs: [],
    preEffects: [],
    postEffects: [],
    hitEffects: [],
    injuryEffects: [],
    rankUpgrades: [],
    exertionConditions: [],
    spatialRiders: [],
    rangePenalties: [],
    retaliateSpecs: [],
    rawHealSpecs: [],
    conditionalCleanseSeen: false,
    conditionalCleanseSpecs: [],
  };
}

export function pushOrMergeSpatialRider(
  list: SpatialControlRider[],
  rider: SpatialControlRider,
): void {
  if (rider.kind === 'grapple') {
    const idx = list.findIndex((r) => r.kind === 'grapple');
    if (idx !== -1 && list[idx].kind === 'grapple') {
      const existing = list[idx];
      list[idx] = {
        kind: 'grapple',
        ...(existing.controlsOnCrit || rider.controlsOnCrit ? { controlsOnCrit: true } : {}),
        ...(existing.muzzles || rider.muzzles ? { muzzles: true } : {}),
      };
      return;
    }
  } else if (rider.kind === 'disarm') {
    const idx = list.findIndex((r) => r.kind === 'disarm');
    if (idx !== -1 && list[idx].kind === 'disarm') {
      const existing = list[idx];
      list[idx] = {
        kind: 'disarm',
        ...(existing.stealWeapon || rider.stealWeapon ? { stealWeapon: true } : {}),
      };
      return;
    }
  } else if (rider.kind === 'prone_size_based') {
    const idx = list.findIndex((r) => r.kind === 'prone_size_based');
    if (idx !== -1) {
      list[idx] = rider;
      return;
    }
  } else if (rider.kind === 'movement_path') {
    const idx = list.findIndex((r) => r.kind === 'movement_path');
    if (idx !== -1 && list[idx].kind === 'movement_path') {
      const existing = list[idx];
      const mode = existing.mode !== 'line' ? existing.mode : rider.mode;
      list[idx] = {
        kind: 'movement_path',
        mode,
        ...(existing.invisibleDuringMove || rider.invisibleDuringMove
          ? { invisibleDuringMove: true }
          : {}),
      };
      return;
    }
  } else if (rider.kind === 'random_target') {
    const idx = list.findIndex((r) => r.kind === 'random_target');
    if (idx !== -1) {
      list[idx] = rider;
      return;
    }
  } else if (rider.kind === 'surface_blast') {
    const idx = list.findIndex((r) => r.kind === 'surface_blast');
    if (idx !== -1) {
      list[idx] = rider;
      return;
    }
  } else if (rider.kind === 'drink_potion_free_hand') {
    if (list.some((r) => r.kind === 'drink_potion_free_hand')) {
      return;
    }
  }
  list.push(rider);
}

export function pushUniqueExertion(
  list: ExertionConditionKind[],
  condition: ExertionConditionKind,
): void {
  if (!list.includes(condition)) {
    list.push(condition);
  }
}

export function toParsedAreaSpec(area: ParsedClauseArea, range?: RangeBandCode): ParsedAreaSpec {
  return {
    shape: area.shape,
    size: area.size ?? 'tiny',
    ...(range ? { range } : {}),
    selector: area.selector,
    ...(area.widthFt !== undefined ? { widthFt: area.widthFt } : {}),
    ...(area.lengthFt !== undefined ? { lengthFt: area.lengthFt } : {}),
    ...(area.maxTargets !== undefined ? { maxTargets: area.maxTargets } : {}),
    ...(area.from ? { from: area.from } : {}),
    ...(area.adjacentDuringMovement ? { adjacentDuringMovement: true } : {}),
    ...(area.groundedSameSurface ? { groundedSameSurface: true } : {}),
  };
}

function trimTrailingPeriod(tokens: readonly Token[]): readonly Token[] {
  const end = tokens.findIndex((t) => t.kind === 'eof');
  const limit = end === -1 ? tokens.length : end;
  if (limit > 0 && tokens[limit - 1].kind === 'punct' && tokens[limit - 1].value === '.') {
    return [...tokens.slice(0, limit - 1), tokens[limit]];
  }
  return tokens;
}

function stripLeadingThen(tokens: readonly Token[]): {
  readonly tokens: readonly Token[];
  readonly hadThen: boolean;
} {
  if (tokens.length >= 2 && tokens[0].kind === 'word' && tokens[0].value === 'then') {
    if (tokens[1].kind === 'punct' && tokens[1].value === ',') {
      return { tokens: tokens.slice(2), hadThen: true };
    }
  }
  return { tokens, hadThen: false };
}

export function matchClausePatterns(sentence: string): ParsedClauseItem | undefined {
  const trimmed = trimTrailingPeriod(createCursor(sentence).tokens);
  const { tokens, hadThen } = stripLeadingThen(trimmed);
  const res = activeAbilityRegistry.parse(createCursor(sentence, tokens));
  if (res.ok && isAtEnd(res.cursor)) {
    return res.value;
  }
  if (hadThen) {
    const fullRes = activeAbilityRegistry.parse(createCursor(sentence, trimmed));
    if (fullRes.ok && isAtEnd(fullRes.cursor)) {
      return fullRes.value;
    }
  }
  return undefined;
}

export function hasMeaningfulTokens(sentence: string): boolean {
  const cursor = createCursor(sentence);
  if (isAtEnd(cursor)) {
    return false;
  }
  const tok = peek(cursor);
  return !(tok.kind === 'punct' && tok.value === '.' && isAtEnd(advance(cursor)));
}

export function effectClause(
  effect: EngineEffectId,
  target: TargetAst,
  isBrief: boolean,
): ClauseAst {
  return {
    kind: 'clause_action',
    action: {
      kind: 'action_apply_effect',
      effect: effectHandle(effect),
      target,
      ...(isBrief ? { duration: BRIEF_DURATION } : {}),
    },
  };
}

export function buildTargetAst(area?: ParsedAreaSpec, range?: RangeBandCode): TargetAst {
  if (area) {
    return {
      kind: 'target_area',
      shape: area.shape,
      size: AREA_SIZE_RANGE[area.size],
      selector: 'creature',
    };
  }
  return { kind: 'target_single', selector: 'enemy', ...(range === 'short' ? { range: 1 } : {}) };
}

export function combineClauses(clauses: readonly ClauseAst[]): ClauseAst {
  if (clauses.length === 0) {
    return { kind: 'clause_all', clauses: [] };
  }
  return clauses.length === 1 ? clauses[0] : { kind: 'clause_sequence', clauses };
}

export function applyBoilerplateConstant(
  acc: AbilityAccumulator,
  key: BoilerplateConstantKey,
): void {
  acc.boilerplateConstants.push(key);
  if (key !== 'BURNING_HALF' && key !== 'BLEEDING_HALF' && key !== 'DELAYED_HALF') {
    return;
  }
  acc.attackOpts.halfOnMiss = true;
  const dotEffect = key === 'BURNING_HALF' ? 'burn' : key === 'BLEEDING_HALF' ? 'bleed' : undefined;
  if (!dotEffect) {
    return;
  }
  acc.dotSpecs = acc.dotSpecs.map((d) =>
    d.effect === dotEffect ? { ...d, noDotOnMiss: true } : d,
  );
}
