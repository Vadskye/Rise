/**
 * Filtered diagnostics for active ability units that fail `parseActiveAbility`.
 */

import { parseAbilityFromUnit } from '@src/compiler/parser/functions_like_delta';
import {
  clusterUnparsedClauses,
  type ClassifiedUnit,
  type ClauseCluster,
} from '@src/scripts/audit_rules';

export interface UnparsedUnitEntry {
  readonly unitKey: string;
  readonly corpus: 'maneuver' | 'cantrip' | 'spell';
  readonly unparsedClauses: readonly string[];
  readonly message: string;
}

export interface UnparsedAuditSummary {
  readonly totalChecked: number;
  readonly totalParsed: number;
  readonly totalFailed: number;
  readonly matchingFailed: number;
  readonly shown: number;
  readonly truncated: number;
  readonly entries: readonly UnparsedUnitEntry[];
  readonly clusters?: readonly ClauseCluster[];
}

export interface UnparsedAuditOptions {
  /** Case-insensitive RegExp source matched against `unitKey`, `unparsedClauses`, or `message`. */
  readonly filter?: string;
  /** Case-insensitive literal substrings matched with OR semantics against `unitKey`, `unparsedClauses`, or `message`. */
  readonly terms?: readonly string[];
  /**
   * Case-insensitive exact names matched against `unit.name`, full `unitKey`, or bare key after `:`.
   * Note: bare names match across corpora on collisions (e.g. `cantrip:` vs. `spell:` or maneuver vs. spell)
   * unless prefixed with `<corpus>:` or combined with `--corpus`.
   */
  readonly names?: readonly string[];
  /** When true, cluster normalized unparsed clauses across all matched entries before `--limit` slicing. */
  readonly cluster?: boolean;
  /** Minimum cluster size when `cluster` is true (default `2`, integer `>= 1`). */
  readonly minCount?: number;
  /** Maximum number of failed entries to include in `entries` (default `40`, integer `>= 1`). */
  readonly limit?: number;
}

const DEFAULT_UNPARSED_LIMIT = 40;

function isActiveAbilityCorpus(
  corpus: ClassifiedUnit['corpus'],
): corpus is 'maneuver' | 'cantrip' | 'spell' {
  return corpus === 'maneuver' || corpus === 'cantrip' || corpus === 'spell';
}

/**
 * Parses combat-relevant maneuver, cantrip, and spell units with `parseActiveAbility`
 * and collects a filtered, truncated summary of failures.
 */
export function collectUnparsedAbilityUnits(
  units: readonly ClassifiedUnit[],
  options?: UnparsedAuditOptions,
): UnparsedAuditSummary {
  const limit = options?.limit ?? DEFAULT_UNPARSED_LIMIT;
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error(`Invalid --limit value: "${String(options?.limit)}"`);
  }

  if (options?.filter !== undefined && options?.terms !== undefined) {
    throw new Error('--filter and --terms are mutually exclusive.');
  }
  if (
    options?.names !== undefined &&
    (options?.filter !== undefined || options?.terms !== undefined)
  ) {
    throw new Error('--names cannot be combined with --filter or --terms.');
  }

  if (
    options?.minCount !== undefined &&
    (!Number.isInteger(options.minCount) || options.minCount < 1)
  ) {
    throw new Error(`Invalid --min-count value: "${String(options.minCount)}"`);
  }

  const filterRegex = options?.filter !== undefined ? new RegExp(options.filter, 'i') : undefined;
  let normalizedTerms: readonly string[] | undefined;
  if (options?.terms !== undefined) {
    normalizedTerms = options.terms
      .map((term) => term.trim().toLowerCase())
      .filter((term) => term.length > 0);
    if (normalizedTerms.length === 0) {
      throw new Error('Invalid --terms value: expected at least one non-empty term.');
    }
  }
  let namesSet: ReadonlySet<string> | undefined;
  if (options?.names !== undefined) {
    const normalizedNames = options.names
      .map((name) => name.trim().toLowerCase())
      .filter((name) => name.length > 0);
    if (normalizedNames.length === 0) {
      throw new Error('Invalid --names value: expected at least one non-empty name.');
    }
    namesSet = new Set(normalizedNames);
  }

  let totalChecked = 0;
  let totalParsed = 0;
  let totalFailed = 0;
  const matched: UnparsedUnitEntry[] = [];

  for (const unit of units) {
    if (unit.owner === 'excluded_non_combat' || !isActiveAbilityCorpus(unit.corpus)) {
      continue;
    }

    totalChecked++;
    const res = parseAbilityFromUnit(unit);
    if (res.ok) {
      totalParsed++;
      continue;
    }

    totalFailed++;
    const entry: UnparsedUnitEntry = {
      unitKey: unit.unitKey,
      corpus: unit.corpus,
      unparsedClauses: res.unparsedClauses,
      message: res.message,
    };

    if (filterRegex !== undefined) {
      const matchesFilter =
        filterRegex.test(entry.unitKey) ||
        filterRegex.test(entry.message) ||
        entry.unparsedClauses.some((clause) => filterRegex.test(clause));
      if (!matchesFilter) {
        continue;
      }
    } else if (normalizedTerms !== undefined) {
      const keyLower = entry.unitKey.toLowerCase();
      const messageLower = entry.message.toLowerCase();
      const matchesTerms = normalizedTerms.some(
        (term) =>
          keyLower.includes(term) ||
          messageLower.includes(term) ||
          entry.unparsedClauses.some((clause) => clause.toLowerCase().includes(term)),
      );
      if (!matchesTerms) {
        continue;
      }
    } else if (namesSet !== undefined) {
      const keyLower = entry.unitKey.toLowerCase();
      const colonIdx = keyLower.indexOf(':');
      const bareKey = colonIdx >= 0 ? keyLower.slice(colonIdx + 1) : keyLower;
      const matchesNames =
        namesSet.has(unit.name.toLowerCase()) || namesSet.has(keyLower) || namesSet.has(bareKey);
      if (!matchesNames) {
        continue;
      }
    }

    matched.push(entry);
  }

  let clusters: readonly ClauseCluster[] | undefined;
  if (options?.cluster === true) {
    const clauses: { unitKey: string; text: string }[] = [];
    for (const entry of matched) {
      const nonEmptyClauses = entry.unparsedClauses.filter((clause) => clause.trim().length > 0);
      if (nonEmptyClauses.length > 0) {
        for (const text of nonEmptyClauses) {
          clauses.push({ unitKey: entry.unitKey, text });
        }
      } else {
        clauses.push({ unitKey: entry.unitKey, text: entry.message });
      }
    }
    clusters = clusterUnparsedClauses(clauses, options.minCount ?? 2);
  }

  const matchingFailed = matched.length;
  const entries = matched.slice(0, limit);
  const shown = entries.length;
  const truncated = matchingFailed - shown;

  return {
    totalChecked,
    totalParsed,
    totalFailed,
    matchingFailed,
    shown,
    truncated,
    entries,
    ...(clusters !== undefined ? { clusters } : {}),
  };
}

/**
 * Formats an `UnparsedAuditSummary` as a compact human-readable report.
 */
export function formatUnparsedAuditReport(summary: UnparsedAuditSummary): string {
  const lines: string[] = [
    `Unparsed Ability Units: ${summary.totalFailed}/${summary.totalChecked} failed (${summary.totalParsed} parsed)`,
  ];

  if (summary.matchingFailed !== summary.totalFailed || summary.truncated > 0) {
    lines.push(
      `Showing ${summary.shown} of ${summary.matchingFailed} matching failed units (${summary.totalFailed} total failed).`,
    );
  }

  for (const entry of summary.entries) {
    const detail = entry.unparsedClauses.some((clause) => clause.length > 0)
      ? entry.unparsedClauses.join(' | ')
      : entry.message;
    lines.push(`- [${entry.unitKey}] (${entry.corpus}): ${detail}`);
  }

  if (summary.truncated > 0) {
    lines.push(`... and ${summary.truncated} more`);
  }

  if (summary.clusters !== undefined) {
    lines.push('');
    lines.push(`Clusters (total=${summary.clusters.length}):`);
    for (const c of summary.clusters.slice(0, 25)) {
      lines.push(`  ${c.count}x ${c.pattern} (e.g. ${c.exampleUnitKeys.join(', ')})`);
    }
  }

  return lines.join('\n');
}
