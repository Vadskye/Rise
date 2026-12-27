/**
 * Namespaced escape-hatch registry and Rule-of-Two evaluation (Layer 0).
 * Keeps zero mutable module globals; callers pass registries explicitly and
 * apply temporary overrides through `withScopedEscapeHatches`.
 */

import type { CompileReasonCode, CompileResult, CorpusKind } from '@src/compiler/types';

export type EscapeHatchCategory =
  | 'delayed_damage'
  | 'retaliation'
  | 'heal_wound'
  | 'extra_action'
  | 'zone_barrier'
  | 'bespoke_syntax'
  | 'conditional_scaling';

export interface EscapeHatchEntry {
  readonly unitKey: string;
  readonly corpus: CorpusKind;
  readonly category: EscapeHatchCategory;
  readonly reasonCode: CompileReasonCode;
  readonly rationale: string;
  readonly sourceClause?: string;
}

export type EscapeHatchRegistry = Readonly<Record<string, EscapeHatchEntry>>;

export interface EscapeHatchEvaluation {
  readonly unitKey: string;
  readonly entry: EscapeHatchEntry;
  readonly shadowStatus: CompileResult['status'];
  readonly graduationReady: boolean;
}

export type ShadowParseFn = (entry: EscapeHatchEntry) => CompileResult;

export interface RuleOfTwoCandidate {
  readonly category: EscapeHatchCategory;
  readonly count: number;
  readonly unitKeys: readonly string[];
}

/**
 * Production escape-hatch registry. Immutable and Rule-of-Two clean (max 1 entry per category).
 * Both entries still execute their core modeled combat action; only the bespoke 1-of-1 rider
 * or Cold-destroy bead anchor is excluded from automated compilation.
 */
export const ESCAPE_HATCH_REGISTRY: EscapeHatchRegistry = Object.freeze({
  'maneuver:two-weapon rend': {
    unitKey: 'maneuver:two-weapon rend',
    corpus: 'maneuver',
    category: 'bespoke_syntax',
    reasonCode: 'BESPOKE_ESCAPE_HATCH',
    rationale:
      'Core dual strike with reroll-lower executes normally; bespoke bleed-equal-to-strike-damage rider is deferred as a 1-of-1 escape hatch.',
    sourceClause:
      'Hit: The target briefly bleeds for damage equal to the damage dealt by the strike.',
  },
  'spell:delayed fireball': {
    unitKey: 'spell:delayed fireball',
    corpus: 'spell',
    category: 'delayed_damage',
    reasonCode: 'MISSING_HOOK_DELAYED_DMG',
    rationale:
      'Core delayed detonation executes via delayed_damage hook; Cold-destroy bead and midair coordinate anchor are deferred as a 1-of-1 escape hatch.',
    sourceClause:
      'It is immune to most forms of damage, but if it takes damage from a Cold ability, it is destroyed and this spell has no further effect.',
  },
});

function assertNamespacedEntry(key: string, entry: EscapeHatchEntry): void {
  const colonIdx = key.indexOf(':');
  if (colonIdx <= 0 || colonIdx === key.length - 1) {
    throw new Error(
      `Escape-hatch key "${key}" must use a full namespaced unitKey ("<corpus>:<name>").`,
    );
  }
  if (key !== entry.unitKey) {
    throw new Error(`Escape-hatch key "${key}" does not match entry.unitKey "${entry.unitKey}".`);
  }
  const expectedPrefix = `${entry.corpus}:`;
  if (!key.startsWith(expectedPrefix)) {
    throw new Error(`Escape-hatch key "${key}" must start with corpus prefix "${expectedPrefix}".`);
  }
}

function isEntryList(
  overrides: EscapeHatchRegistry | readonly EscapeHatchEntry[],
): overrides is readonly EscapeHatchEntry[] {
  return Array.isArray(overrides);
}

/**
 * Runs `shadowParseFn` against every registered escape hatch in deterministic key order.
 * Flags entries as `graduationReady` when the shadow parse now returns `complete`.
 */
export function evaluateEscapeHatches(
  entries: EscapeHatchRegistry,
  shadowParseFn: ShadowParseFn,
): readonly EscapeHatchEvaluation[] {
  const sortedKeys = Object.keys(entries).sort();
  return sortedKeys.map((key) => {
    const entry = entries[key];
    assertNamespacedEntry(key, entry);
    const result = shadowParseFn(entry);
    return {
      unitKey: entry.unitKey,
      entry,
      shadowStatus: result.status,
      graduationReady: result.status === 'complete',
    };
  });
}

/**
 * Identifies escape-hatch categories containing at least 2 distinct entries,
 * signaling that a shared grammar or engine hook should replace bespoke handling.
 */
export function findRuleOfTwoCandidates(
  entries: EscapeHatchRegistry,
): readonly RuleOfTwoCandidate[] {
  const grouped = new Map<EscapeHatchCategory, string[]>();
  for (const [key, entry] of Object.entries(entries)) {
    assertNamespacedEntry(key, entry);
    const list = grouped.get(entry.category);
    if (list) {
      list.push(entry.unitKey);
    } else {
      grouped.set(entry.category, [entry.unitKey]);
    }
  }

  const candidates: RuleOfTwoCandidate[] = [];
  for (const [category, unitKeys] of grouped.entries()) {
    if (unitKeys.length >= 2) {
      candidates.push({
        category,
        count: unitKeys.length,
        unitKeys: [...unitKeys].sort(),
      });
    }
  }

  candidates.sort((a, b) => b.count - a.count || a.category.localeCompare(b.category));
  return candidates;
}

/**
 * Executes `fn` with an immutable merged escape-hatch registry without mutating
 * `base` or any module global. Runs `onCleanup` in a `finally` block on both
 * normal return and thrown error.
 */
export function withScopedEscapeHatches<T>(
  base: EscapeHatchRegistry,
  overrides: EscapeHatchRegistry | readonly EscapeHatchEntry[],
  fn: (scoped: EscapeHatchRegistry) => T,
  onCleanup?: () => void,
): T {
  const merged: Record<string, EscapeHatchEntry> = { ...base };
  if (isEntryList(overrides)) {
    for (const entry of overrides) {
      assertNamespacedEntry(entry.unitKey, entry);
      merged[entry.unitKey] = entry;
    }
  } else {
    for (const [key, entry] of Object.entries(overrides)) {
      assertNamespacedEntry(key, entry);
      merged[key] = entry;
    }
  }
  const scoped: EscapeHatchRegistry = Object.freeze(merged);
  try {
    return fn(scoped);
  } finally {
    onCleanup?.();
  }
}
