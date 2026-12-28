/**
 * One-shot parse and lowering statistics for active ability units (`maneuver`, `cantrip`, `spell`).
 */

import { lowerActiveAbility } from '@src/compiler/lower/action_lower';
import { parseActiveAbility } from '@src/compiler/parser/ability_parser';
import { parseAbilityFromUnit } from '@src/compiler/parser/functions_like_delta';
import type { ClassifiedUnit } from '@src/scripts/audit_rules';

export type ActiveAbilityCorpus = 'maneuver' | 'cantrip' | 'spell';

export interface ActiveAbilityStatsCounters {
  readonly totalChecked: number;
  readonly totalParsed: number;
  readonly totalFailed: number;
  readonly complete: number;
  readonly escapeHatch: number;
  readonly unsupportedEngineGap: number;
  readonly unsupportedUnparsedClause: number;
  readonly otherStatus: number;
  readonly latexListTokenFailures: number;
  readonly basePassedFunctionsLikeDeltaFailures: number;
}

export interface ActiveAbilityStats extends ActiveAbilityStatsCounters {
  readonly byCorpus: Readonly<Record<ActiveAbilityCorpus, ActiveAbilityStatsCounters>>;
}

interface MutableCounters {
  totalChecked: number;
  totalParsed: number;
  totalFailed: number;
  complete: number;
  escapeHatch: number;
  unsupportedEngineGap: number;
  unsupportedUnparsedClause: number;
  otherStatus: number;
  latexListTokenFailures: number;
  basePassedFunctionsLikeDeltaFailures: number;
}

const ACTIVE_CORPORA: readonly ActiveAbilityCorpus[] = ['maneuver', 'cantrip', 'spell'];
const LATEX_LIST_TOKEN_RE = /\\(?:begin|end)\b/;

function createMutableCounters(): MutableCounters {
  return {
    totalChecked: 0,
    totalParsed: 0,
    totalFailed: 0,
    complete: 0,
    escapeHatch: 0,
    unsupportedEngineGap: 0,
    unsupportedUnparsedClause: 0,
    otherStatus: 0,
    latexListTokenFailures: 0,
    basePassedFunctionsLikeDeltaFailures: 0,
  };
}

function isActiveAbilityCorpus(corpus: ClassifiedUnit['corpus']): corpus is ActiveAbilityCorpus {
  return corpus === 'maneuver' || corpus === 'cantrip' || corpus === 'spell';
}

/**
 * Evaluates combat-relevant `maneuver`, `cantrip`, and `spell` units with
 * `parseAbilityFromUnit` and `lowerActiveAbility`, bucketing parsed units into
 * mutually exclusive lowering outcomes that sum to `totalParsed`.
 */
export function collectActiveAbilityStats(units: readonly ClassifiedUnit[]): ActiveAbilityStats {
  const overall = createMutableCounters();
  const byCorpus: Record<ActiveAbilityCorpus, MutableCounters> = {
    maneuver: createMutableCounters(),
    cantrip: createMutableCounters(),
    spell: createMutableCounters(),
  };

  for (const unit of units) {
    if (unit.owner === 'excluded_non_combat' || !isActiveAbilityCorpus(unit.corpus)) {
      continue;
    }

    const corpusCounters = byCorpus[unit.corpus];
    overall.totalChecked++;
    corpusCounters.totalChecked++;

    const res = parseAbilityFromUnit(unit);
    if (!res.ok) {
      overall.totalFailed++;
      corpusCounters.totalFailed++;

      const textsToInspect = res.unparsedClauses.some((c) => c.length > 0)
        ? res.unparsedClauses
        : [unit.rawText];
      if (textsToInspect.some((text) => LATEX_LIST_TOKEN_RE.test(text))) {
        overall.latexListTokenFailures++;
        corpusCounters.latexListTokenFailures++;
      }

      const functionsLikeBase = unit.metadata?.functionsLikeBase;
      const baseNormalizedText = unit.metadata?.baseNormalizedText;
      if (
        typeof functionsLikeBase === 'string' &&
        typeof baseNormalizedText === 'string' &&
        parseActiveAbility(baseNormalizedText, functionsLikeBase).ok
      ) {
        overall.basePassedFunctionsLikeDeltaFailures++;
        corpusCounters.basePassedFunctionsLikeDeltaFailures++;
      }
      continue;
    }

    overall.totalParsed++;
    corpusCounters.totalParsed++;

    const lowered = lowerActiveAbility(res.ability, {
      corpus: unit.corpus,
      unitKey: unit.unitKey,
      name: unit.name,
    });

    const isEscapeHatch =
      (lowered.output?.kind === 'attack' && lowered.output.escapeHatch === true) ||
      lowered.diagnostics.some((d) => d.escapeHatch === true);

    if (isEscapeHatch) {
      overall.escapeHatch++;
      corpusCounters.escapeHatch++;
    } else if (lowered.status === 'complete') {
      overall.complete++;
      corpusCounters.complete++;
    } else if (lowered.status === 'unsupported_engine_gap') {
      overall.unsupportedEngineGap++;
      corpusCounters.unsupportedEngineGap++;
    } else if (
      lowered.status === 'unsupported' &&
      lowered.diagnostics.some((d) => d.reasonCode === 'UNPARSED_CLAUSE')
    ) {
      overall.unsupportedUnparsedClause++;
      corpusCounters.unsupportedUnparsedClause++;
    } else {
      overall.otherStatus++;
      corpusCounters.otherStatus++;
    }
  }

  return {
    ...overall,
    byCorpus,
  };
}

function formatCountersLine(label: string, c: ActiveAbilityStatsCounters): string {
  return (
    `  ${label.padEnd(9)} checked=${String(c.totalChecked).padStart(4)}  ` +
    `parsed=${String(c.totalParsed).padStart(4)}  failed=${String(c.totalFailed).padStart(4)}  ` +
    `[complete=${c.complete}, escapeHatch=${c.escapeHatch}, ` +
    `engineGap=${c.unsupportedEngineGap}, unparsedClause=${c.unsupportedUnparsedClause}, ` +
    `other=${c.otherStatus}]  ` +
    `(latexList=${c.latexListTokenFailures}, fnLikeDelta=${c.basePassedFunctionsLikeDeltaFailures})`
  );
}

/**
 * Formats an `ActiveAbilityStats` summary as a compact human-readable report.
 */
export function formatActiveAbilityStats(stats: ActiveAbilityStats): string {
  const lines: string[] = [
    '=== Active Ability Parse & Lowering Stats ===',
    formatCountersLine('total', stats),
    ...ACTIVE_CORPORA.map((corpus) => formatCountersLine(corpus, stats.byCorpus[corpus])),
  ];
  return lines.join('\n');
}
