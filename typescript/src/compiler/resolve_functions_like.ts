/**
 * Pure, immutable `functionsLike` resolver for non-ritual abilities (Layer 1).
 * Fixes case-sensitive maneuver lookup and cross-corpus collisions (e.g.
 * 'rain of arrows', 'static shock') without global mutable caches or `structuredClone`.
 */

import type { CompileReasonCode } from '@src/compiler/types';

export type NonRitualAbilityKind = 'spell' | 'cantrip' | 'maneuver' | 'ability';

export interface FunctionsLikeSpec {
  readonly abilityType?: NonRitualAbilityKind | 'ritual';
  readonly exceptThat?: string;
  readonly mass?: boolean;
  readonly oneYear?: boolean;
  readonly name: string;
}

export interface AbilityAttackSpec {
  readonly crit?: string | null;
  readonly hit: string;
  readonly injury?: string;
  readonly halfOnMiss?: boolean;
  readonly miss?: string;
  readonly targeting: string;
}

export interface ResolvableAbility {
  readonly name: string;
  readonly rank?: number;
  readonly cost?: string;
  readonly effect?: string;
  readonly attack?: AbilityAttackSpec;
  readonly type?: string;
  readonly usageTime?: string;
  readonly tags?: readonly string[];
  readonly roles?: readonly string[];
  readonly functionsLike?: FunctionsLikeSpec;
}

export interface IndexedAbility {
  readonly kind: NonRitualAbilityKind;
  readonly ability: Readonly<ResolvableAbility>;
}

export interface AbilityIndex {
  readonly byKey: ReadonlyMap<string, IndexedAbility>;
}

export interface AbilityIndexSources {
  readonly combatStyles?: readonly { readonly maneuvers: readonly ResolvableAbility[] }[];
  readonly mysticSpheres?: readonly {
    readonly spells: readonly ResolvableAbility[];
    readonly cantrips?: readonly ResolvableAbility[];
  }[];
  readonly abilities?: readonly ResolvableAbility[];
}

function makeAbilityKey(kind: NonRitualAbilityKind | 'ritual', name: string): string {
  return `${kind}:${name.trim().toLowerCase()}`;
}

/**
 * Universal combat abilities referenced via `functionsLike: { abilityType: 'ability' }`.
 * Contains strictly `{ trip, grapple }` sourced verbatim from `comprehensive_codex/Combat.tex`.
 */
export const UNIVERSAL_ABILITIES: Readonly<
  Record<'trip' | 'grapple', Readonly<ResolvableAbility>>
> = Object.freeze({
  // Verbatim from comprehensive_codex/Combat.tex:785-790
  trip: Object.freeze({
    name: 'Trip',
    usageTime: 'Standard action',
    tags: Object.freeze(['Brawling', 'Physical']),
    attack: Object.freeze({
      targeting:
        'Make a \\glossterm{brawling attack} vs. Brawn using a free hand against a creature you \\glossterm{touch}.',
      hit: 'The target becomes \\prone.',
    }),
  }),
  // Verbatim from comprehensive_codex/Combat.tex:711-719
  grapple: Object.freeze({
    name: 'Grapple',
    usageTime: 'Standard action',
    tags: Object.freeze(['Brawling', 'Physical', 'Size-Based']),
    attack: Object.freeze({
      targeting:
        'Make a \\glossterm{brawling attack} with a free hand against the Brawn and Reflex defenses of one creature you \\glossterm{touch}.',
      hit: 'You and the target are \\grappled by each other.\nFor details, see \\pcref{Grappling}.',
      crit: 'You also control the grapple (see \\pcref{Controlling a Grapple}).',
    }),
  }),
});

/**
 * Builds an immutable, case-insensitive `AbilityIndex` keyed by `${kind}:${name.toLowerCase()}`.
 * Zero module-level mutable state.
 */
export function buildAbilityIndex(sources: AbilityIndexSources): AbilityIndex {
  const entries = new Map<string, IndexedAbility>();

  for (const [name, ability] of Object.entries(UNIVERSAL_ABILITIES)) {
    entries.set(makeAbilityKey('ability', name), Object.freeze({ kind: 'ability', ability }));
  }

  if (sources.abilities) {
    for (const ability of sources.abilities) {
      entries.set(
        makeAbilityKey('ability', ability.name),
        Object.freeze({ kind: 'ability', ability }),
      );
    }
  }

  if (sources.combatStyles) {
    for (const style of sources.combatStyles) {
      for (const maneuver of style.maneuvers) {
        entries.set(
          makeAbilityKey('maneuver', maneuver.name),
          Object.freeze({ kind: 'maneuver', ability: maneuver }),
        );
      }
    }
  }

  if (sources.mysticSpheres) {
    for (const sphere of sources.mysticSpheres) {
      for (const spell of sphere.spells) {
        entries.set(
          makeAbilityKey('spell', spell.name),
          Object.freeze({ kind: 'spell', ability: spell }),
        );
      }
      if (sphere.cantrips) {
        for (const cantrip of sphere.cantrips) {
          entries.set(
            makeAbilityKey('cantrip', cantrip.name),
            Object.freeze({ kind: 'cantrip', ability: cantrip }),
          );
        }
      }
    }
  }

  return Object.freeze({ byKey: entries });
}

/** Pure case-insensitive lookup inside an `AbilityIndex` (never mutates or clones). */
export function lookupAbility(
  index: AbilityIndex,
  kind: NonRitualAbilityKind,
  name: string,
): Readonly<ResolvableAbility> | undefined {
  return index.byKey.get(makeAbilityKey(kind, name))?.ability;
}

export interface ResolveFunctionsLikeOk {
  readonly ok: true;
  readonly baseKind: NonRitualAbilityKind;
  readonly base: Readonly<ResolvableAbility>;
  readonly exceptThatChain: readonly string[];
  readonly mass: boolean;
  readonly oneYear: boolean;
  readonly resolutionPath: readonly string[];
}

export interface ResolveFunctionsLikeError {
  readonly ok: false;
  readonly reasonCode: Extract<CompileReasonCode, 'MISSING_BASE_ABILITY'>;
  readonly missingKind: string;
  readonly missingName: string;
  readonly message: string;
  readonly cycle: boolean;
  readonly resolutionPath: readonly string[];
}

export type ResolveFunctionsLikeResult = ResolveFunctionsLikeOk | ResolveFunctionsLikeError;

/**
 * Resolves a non-ritual ability's `functionsLike` chain without mutating any source object.
 * - Disambiguates targets using `functionsLike.abilityType ?? callerKind`.
 * - Preserves chained `exceptThat` clauses in base-to-leaf order.
 * - Accumulates `mass` and `oneYear` modifiers across the chain.
 * - Detects cycles via a visited set keyed on `${kind}:${name.toLowerCase()}`.
 */
export function resolveFunctionsLike(
  index: AbilityIndex,
  callerKind: NonRitualAbilityKind,
  caller: Readonly<ResolvableAbility>,
): ResolveFunctionsLikeResult {
  const startKey = makeAbilityKey(callerKind, caller.name);
  const visited = new Set<string>([startKey]);
  const resolutionPath: string[] = [startKey];
  const leafToBaseExcepts: string[] = [];

  let mass = false;
  let oneYear = false;
  let currentKind: NonRitualAbilityKind = callerKind;
  let current: Readonly<ResolvableAbility> = caller;

  while (current.functionsLike) {
    const spec = current.functionsLike;
    if (spec.exceptThat !== undefined && spec.exceptThat.trim().length > 0) {
      leafToBaseExcepts.push(spec.exceptThat);
    }
    if (spec.mass === true) {
      mass = true;
    }
    if (spec.oneYear === true) {
      oneYear = true;
    }

    const targetKind = spec.abilityType ?? currentKind;
    const targetKey = makeAbilityKey(targetKind, spec.name);

    if (targetKind === 'ritual') {
      return {
        ok: false,
        reasonCode: 'MISSING_BASE_ABILITY',
        missingKind: targetKind,
        missingName: spec.name,
        message: `Non-ritual resolver cannot resolve ritual base '${targetKey}' referenced by '${startKey}'.`,
        cycle: false,
        resolutionPath,
      };
    }

    if (visited.has(targetKey)) {
      return {
        ok: false,
        reasonCode: 'MISSING_BASE_ABILITY',
        missingKind: targetKind,
        missingName: spec.name,
        message: `Cycle detected resolving '${startKey}': '${targetKey}' already visited.`,
        cycle: true,
        resolutionPath: [...resolutionPath, targetKey],
      };
    }

    const next = index.byKey.get(targetKey);
    if (!next) {
      return {
        ok: false,
        reasonCode: 'MISSING_BASE_ABILITY',
        missingKind: targetKind,
        missingName: spec.name,
        message: `Missing base ability '${targetKey}' referenced by '${makeAbilityKey(currentKind, current.name)}'.`,
        cycle: false,
        resolutionPath,
      };
    }

    visited.add(targetKey);
    resolutionPath.push(targetKey);
    currentKind = next.kind;
    current = next.ability;
  }

  return {
    ok: true,
    baseKind: currentKind,
    base: current,
    exceptThatChain: leafToBaseExcepts.reverse(),
    mass,
    oneYear,
    resolutionPath,
  };
}
