/**
 * Support metadata extraction helpers for active-ability lowering (Layer 3, pure).
 * Centralizes `spatialRiders` and `exertionConditions` propagation for Stage 5e-a
 * and provides the extension point for Stage 5e-b support/cleanse/boon lowering.
 */

import type { ExertionCondition, SpatialControlRider } from '@src/compiler/lower/ir';
import type { ParsedAbility } from '@src/compiler/parser/ability_parser';

/** Returns a detached copy of parsed spatial/control riders, or `undefined` if none exist. */
export function extractSpatialRiders(
  parsed: ParsedAbility,
): readonly SpatialControlRider[] | undefined {
  if (!parsed.spatialRiders || parsed.spatialRiders.length === 0) {
    return undefined;
  }
  return [...parsed.spatialRiders];
}

/** Returns a detached copy of parsed exertion conditions, or `undefined` if none exist. */
export function extractExertionConditions(
  parsed: ParsedAbility,
): readonly ExertionCondition[] | undefined {
  if (!parsed.exertionConditions || parsed.exertionConditions.length === 0) {
    return undefined;
  }
  return [...parsed.exertionConditions];
}
