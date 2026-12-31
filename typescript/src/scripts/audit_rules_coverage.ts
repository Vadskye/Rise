/**
 * Unified 6-corpus coverage audit (`audit:rules -- --coverage`).
 * Classifies every unit in `report.units` into exactly one `CompileStatus` bucket,
 * evaluates escape-hatch graduation readiness via `evaluateEscapeHatches`, and ranks
 * blocking clauses across all non-excluded failures.
 */

import {
  ESCAPE_HATCH_REGISTRY,
  evaluateEscapeHatches,
  type EscapeHatchEntry,
  type EscapeHatchRegistry,
} from '@src/compiler/escape_hatches';
import { StrictCompileError } from '@src/compiler/lower';
import { lowerActiveAbility } from '@src/compiler/lower/action_lower';
import { compileArchetypePassive } from '@src/compiler/lower/archetype_passive_lower';
import { compileArchetypeSubChoice } from '@src/compiler/lower/archetype_subchoice_lower';
import { compileAugment } from '@src/compiler/lower/augment_lower';
import { compileFeatFeature } from '@src/compiler/lower/feat_passive_lower';
import { compileMaterial } from '@src/compiler/lower/material_lower';
import { normalizeForClustering } from '@src/compiler/normalize';
import { parseAbilityFromUnit } from '@src/compiler/parser/functions_like_delta';
import type {
  CompileDiagnostic,
  CompileReasonCode,
  CompileResult,
  CompileStatus,
  CorpusKind,
  IntermediateUnit,
} from '@src/compiler/types';
import {
  DRAGON_TYPES_DATA,
  MATERIALS_DATA,
  type DragonTypeRecord,
  type MaterialRecord,
} from '@src/generated/materials.generated';
import type { ClassifiedUnit } from '@src/scripts/audit_rules';
import {
  collectActiveAbilityStats,
  type ActiveAbilityCorpus,
} from '@src/scripts/audit_rules_stats';

export interface CoverageStatusCounts {
  complete: number;
  partial: number;
  unsupported: number;
  unsupported_engine_gap: number;
  excluded_non_combat: number;
}

export interface CorpusCoverageRow {
  corpus: CorpusKind;
  total: number;
  combatRelevant: number;
  counts: CoverageStatusCounts;
  combatCompletePct: number;
  totalCompletePct: number;
  escapeHatchCount: number;
  graduationReadyCount: number;
}

export interface BlockingClauseEntry {
  corpus: CorpusKind;
  reasonCode: CompileReasonCode;
  clauseText: string;
  count: number;
  exampleUnitKeys: string[];
}

export interface SixCorpusCoverageReport {
  rows: CorpusCoverageRow[];
  totals: Omit<CorpusCoverageRow, 'corpus'>;
  topBlockers: BlockingClauseEntry[];
}

export interface CollectSixCorpusCoverageOptions {
  readonly limit?: number;
  readonly escapeHatches?: EscapeHatchRegistry;
  readonly materials?: readonly MaterialRecord[];
  readonly dragonType?: DragonTypeRecord;
}

const CORPUS_ORDER: readonly CorpusKind[] = [
  'archetype',
  'augment',
  'feat_feature',
  'maneuver',
  'cantrip',
  'spell',
  'ritual',
  'material',
];

const DEFAULT_BLOCKER_LIMIT = 25;
const MAX_EXAMPLE_KEYS = 5;

function createEmptyCounts(): CoverageStatusCounts {
  return {
    complete: 0,
    partial: 0,
    unsupported: 0,
    unsupported_engine_gap: 0,
    excluded_non_combat: 0,
  };
}

function isActiveAbilityCorpus(corpus: CorpusKind): corpus is ActiveAbilityCorpus {
  return corpus === 'maneuver' || corpus === 'cantrip' || corpus === 'spell';
}

function toIntermediateUnit(
  unit: ClassifiedUnit,
): IntermediateUnit & { readonly embeddedAbilities?: ClassifiedUnit['embeddedAbilities'] } {
  return {
    corpus: unit.corpus,
    unitKey: unit.unitKey,
    name: unit.name,
    rawText: unit.rawText,
    normalizedText: unit.normalizedText,
    ...(unit.sourcePath !== undefined ? { sourcePath: unit.sourcePath } : {}),
    ...(unit.metadata !== undefined ? { metadata: unit.metadata } : {}),
    ...(unit.level !== undefined ? { level: unit.level } : {}),
    ...(unit.embeddedAbilities !== undefined ? { embeddedAbilities: unit.embeddedAbilities } : {}),
  };
}

function computePct(numerator: number, denominator: number): number {
  return (numerator / Math.max(1, denominator)) * 100;
}

function normalizeBlockerClause(raw: string | undefined, fallback: string): string {
  const candidate = (raw ?? '').trim();
  const text = candidate.length > 0 ? candidate : fallback;
  const normalized = normalizeForClustering(text).trim();
  return normalized.length > 0 ? normalized : fallback;
}

interface UnitEvaluation {
  readonly status: CompileStatus;
  readonly escapeHatch: boolean;
  readonly diagnostics: readonly CompileDiagnostic[];
}

function evaluateActiveAbilityUnit(unit: ClassifiedUnit): UnitEvaluation {
  // Reuse active-ability status bucketing from `audit_rules_stats.ts`.
  const stats = collectActiveAbilityStats([unit]);
  if (stats.complete === 1) {
    return { status: 'complete', escapeHatch: false, diagnostics: [] };
  }

  const parsed = parseAbilityFromUnit(unit);
  if (!parsed.ok) {
    const clauses = parsed.unparsedClauses.filter((c) => c.trim().length > 0);
    const clauseText =
      clauses.length > 0 ? clauses.join('; ') : parsed.message || unit.normalizedText;
    return {
      status: 'unsupported',
      escapeHatch: false,
      diagnostics: [
        {
          corpus: unit.corpus,
          unitKey: unit.unitKey,
          status: 'unsupported',
          reasonCode: 'UNPARSED_CLAUSE',
          clauseText,
        },
      ],
    };
  }

  const lowered = lowerActiveAbility(parsed.ability, {
    corpus: unit.corpus,
    unitKey: unit.unitKey,
    name: unit.name,
  });

  if (stats.escapeHatch === 1) {
    const status: CompileStatus =
      lowered.status === 'complete' || lowered.status === 'partial' ? lowered.status : 'partial';
    return {
      status,
      escapeHatch: true,
      diagnostics: lowered.diagnostics,
    };
  }

  if (stats.unsupportedEngineGap === 1) {
    return {
      status: 'unsupported_engine_gap',
      escapeHatch: false,
      diagnostics: lowered.diagnostics,
    };
  }

  if (stats.unsupportedUnparsedClause === 1) {
    return {
      status: 'unsupported',
      escapeHatch: false,
      diagnostics: lowered.diagnostics,
    };
  }

  return {
    status: lowered.status,
    escapeHatch: false,
    diagnostics: lowered.diagnostics,
  };
}

function evaluateNonActiveUnit(
  unit: ClassifiedUnit,
  materialByName: ReadonlyMap<string, MaterialRecord>,
  dragonType: DragonTypeRecord | undefined,
): UnitEvaluation {
  const intermediate = toIntermediateUnit(unit);

  if (unit.corpus === 'archetype') {
    try {
      const res = compileArchetypePassive(intermediate);
      return { status: res.status, escapeHatch: false, diagnostics: res.diagnostics };
    } catch (err) {
      if (err instanceof StrictCompileError) {
        return {
          status: err.result.status,
          escapeHatch: false,
          diagnostics: err.result.diagnostics,
        };
      }
      const message = err instanceof Error ? err.message : String(err);
      return {
        status: 'unsupported',
        escapeHatch: false,
        diagnostics: [
          {
            corpus: unit.corpus,
            unitKey: unit.unitKey,
            status: 'unsupported',
            reasonCode: 'UNPARSED_CLAUSE',
            clauseText: message,
          },
        ],
      };
    }
  }

  if (unit.corpus === 'augment') {
    try {
      const res =
        unit.owner === '5g'
          ? compileArchetypeSubChoice(intermediate)
          : compileAugment(intermediate);
      return { status: res.status, escapeHatch: false, diagnostics: res.diagnostics };
    } catch (err) {
      if (err instanceof StrictCompileError) {
        return {
          status: err.result.status,
          escapeHatch: false,
          diagnostics: err.result.diagnostics,
        };
      }
      const message = err instanceof Error ? err.message : String(err);
      return {
        status: 'unsupported',
        escapeHatch: false,
        diagnostics: [
          {
            corpus: unit.corpus,
            unitKey: unit.unitKey,
            status: 'unsupported',
            reasonCode: 'UNPARSED_CLAUSE',
            clauseText: message,
          },
        ],
      };
    }
  }

  if (unit.corpus === 'feat_feature') {
    try {
      const res = compileFeatFeature(intermediate);
      return { status: res.status, escapeHatch: false, diagnostics: res.diagnostics };
    } catch (err) {
      if (err instanceof StrictCompileError) {
        return {
          status: err.result.status,
          escapeHatch: false,
          diagnostics: err.result.diagnostics,
        };
      }
      const message = err instanceof Error ? err.message : String(err);
      return {
        status: 'unsupported',
        escapeHatch: false,
        diagnostics: [
          {
            corpus: unit.corpus,
            unitKey: unit.unitKey,
            status: 'unsupported',
            reasonCode: 'UNPARSED_CLAUSE',
            clauseText: message,
          },
        ],
      };
    }
  }

  if (unit.corpus === 'material') {
    const record = materialByName.get(unit.name.trim().toLowerCase());
    if (!record) {
      return {
        status: 'unsupported',
        escapeHatch: false,
        diagnostics: [
          {
            corpus: unit.corpus,
            unitKey: unit.unitKey,
            status: 'unsupported',
            reasonCode: 'UNPARSED_CLAUSE',
            clauseText: `Material record not found for "${unit.name}".`,
          },
        ],
      };
    }
    try {
      compileMaterial(record, record.requiresDragonType ? dragonType : undefined);
      return { status: 'complete', escapeHatch: false, diagnostics: [] };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        status: 'unsupported',
        escapeHatch: false,
        diagnostics: [
          {
            corpus: unit.corpus,
            unitKey: unit.unitKey,
            status: 'unsupported',
            reasonCode: 'UNPARSED_CLAUSE',
            clauseText: message,
          },
        ],
      };
    }
  }

  // Non-excluded ritual fallback (all real rituals are `excluded_non_combat`).
  return {
    status: 'unsupported',
    escapeHatch: false,
    diagnostics: [
      {
        corpus: unit.corpus,
        unitKey: unit.unitKey,
        status: 'unsupported',
        reasonCode: 'NON_COMBAT_CLAUSE',
        clauseText: `Ritual corpus unit "${unit.unitKey}" is outside combat lowering.`,
      },
    ],
  };
}

function evaluateUnit(
  unit: ClassifiedUnit,
  materialByName: ReadonlyMap<string, MaterialRecord>,
  dragonType: DragonTypeRecord | undefined,
): UnitEvaluation {
  if (unit.owner === 'excluded_non_combat') {
    return { status: 'excluded_non_combat', escapeHatch: false, diagnostics: [] };
  }
  if (isActiveAbilityCorpus(unit.corpus)) {
    return evaluateActiveAbilityUnit(unit);
  }
  return evaluateNonActiveUnit(unit, materialByName, dragonType);
}

interface MutableBlockerBucket {
  corpus: CorpusKind;
  reasonCode: CompileReasonCode;
  clauseText: string;
  count: number;
  exampleSet: Set<string>;
}

/**
 * Computes a unified coverage report across all 8 `CorpusKind` rows (conceptually 6 families)
 * with exact per-corpus partition invariants and top ranked blocking clauses.
 */
export function collectSixCorpusCoverage(
  units: readonly ClassifiedUnit[],
  options: CollectSixCorpusCoverageOptions = {},
): SixCorpusCoverageReport {
  const limit = options.limit ?? DEFAULT_BLOCKER_LIMIT;
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error(`Invalid --limit value: "${String(limit)}"`);
  }

  const escapeHatches = options.escapeHatches ?? ESCAPE_HATCH_REGISTRY;
  const materials = options.materials ?? MATERIALS_DATA;
  const dragonType = options.dragonType ?? DRAGON_TYPES_DATA[0];

  const materialByName = new Map<string, MaterialRecord>();
  for (const record of materials) {
    materialByName.set(record.name.trim().toLowerCase(), record);
  }

  const rowMap = new Map<
    CorpusKind,
    {
      corpus: CorpusKind;
      total: number;
      combatRelevant: number;
      counts: CoverageStatusCounts;
      escapeHatchCount: number;
      graduationReadyCount: number;
    }
  >();

  for (const corpus of CORPUS_ORDER) {
    rowMap.set(corpus, {
      corpus,
      total: 0,
      combatRelevant: 0,
      counts: createEmptyCounts(),
      escapeHatchCount: 0,
      graduationReadyCount: 0,
    });
  }

  const unitByKey = new Map<string, ClassifiedUnit>();
  const evaluations = new Map<string, UnitEvaluation>();
  const blockers = new Map<string, MutableBlockerBucket>();

  for (const unit of units) {
    unitByKey.set(unit.unitKey, unit);
    const row = rowMap.get(unit.corpus)!;
    const evaluation = evaluateUnit(unit, materialByName, dragonType);
    evaluations.set(unit.unitKey, evaluation);

    row.total++;
    row.counts[evaluation.status]++;
    if (evaluation.status !== 'excluded_non_combat') {
      row.combatRelevant++;
    }
    if (evaluation.escapeHatch) {
      row.escapeHatchCount++;
    }

    if (
      evaluation.status !== 'complete' &&
      evaluation.status !== 'excluded_non_combat' &&
      !evaluation.escapeHatch
    ) {
      const diags: readonly CompileDiagnostic[] =
        evaluation.diagnostics.length > 0
          ? evaluation.diagnostics
          : [
              {
                corpus: unit.corpus,
                unitKey: unit.unitKey,
                status: evaluation.status,
                reasonCode: 'UNPARSED_CLAUSE',
                clauseText: unit.normalizedText || unit.unitKey,
              },
            ];

      for (const diag of diags) {
        if (diag.status === 'excluded_non_combat') {
          continue;
        }
        const clauseText = normalizeBlockerClause(
          diag.clauseText,
          unit.normalizedText || unit.unitKey,
        );
        const key = `${unit.corpus}\0${diag.reasonCode}\0${clauseText}`;
        let bucket = blockers.get(key);
        if (!bucket) {
          bucket = {
            corpus: unit.corpus,
            reasonCode: diag.reasonCode,
            clauseText,
            count: 0,
            exampleSet: new Set<string>(),
          };
          blockers.set(key, bucket);
        }
        bucket.count++;
        if (bucket.exampleSet.size < MAX_EXAMPLE_KEYS) {
          bucket.exampleSet.add(unit.unitKey);
        }
      }
    }
  }

  // Evaluate graduation readiness for registered escape hatches present in this unit set.
  const scopedHatches: Record<string, EscapeHatchEntry> = {};
  for (const [key, entry] of Object.entries(escapeHatches)) {
    if (unitByKey.has(key)) {
      scopedHatches[key] = entry;
    }
  }

  const hatchEvaluations = evaluateEscapeHatches(scopedHatches, (entry): CompileResult => {
    const unit = unitByKey.get(entry.unitKey);
    if (!unit) {
      return {
        corpus: entry.corpus,
        unitKey: entry.unitKey,
        status: 'unsupported',
        diagnostics: [],
      };
    }
    const existing = evaluations.get(entry.unitKey);
    const ev = existing ?? evaluateUnit(unit, materialByName, dragonType);
    // An entry is graduation-ready when it compiles cleanly without relying on an escape hatch.
    const status: CompileStatus =
      ev.escapeHatch && ev.status === 'complete' ? 'partial' : ev.status;
    return {
      corpus: entry.corpus,
      unitKey: entry.unitKey,
      status,
      diagnostics: ev.diagnostics,
    };
  });

  for (const hatchEval of hatchEvaluations) {
    if (hatchEval.graduationReady) {
      const row = rowMap.get(hatchEval.entry.corpus);
      if (row) {
        row.graduationReadyCount++;
      }
    }
  }

  const rows: CorpusCoverageRow[] = CORPUS_ORDER.map((corpus) => {
    const row = rowMap.get(corpus)!;
    return {
      corpus: row.corpus,
      total: row.total,
      combatRelevant: row.combatRelevant,
      counts: row.counts,
      combatCompletePct: computePct(row.counts.complete, row.combatRelevant),
      totalCompletePct: computePct(row.counts.complete, row.total),
      escapeHatchCount: row.escapeHatchCount,
      graduationReadyCount: row.graduationReadyCount,
    };
  });

  const totalCounts = createEmptyCounts();
  let total = 0;
  let combatRelevant = 0;
  let escapeHatchCount = 0;
  let graduationReadyCount = 0;

  for (const row of rows) {
    total += row.total;
    combatRelevant += row.combatRelevant;
    totalCounts.complete += row.counts.complete;
    totalCounts.partial += row.counts.partial;
    totalCounts.unsupported += row.counts.unsupported;
    totalCounts.unsupported_engine_gap += row.counts.unsupported_engine_gap;
    totalCounts.excluded_non_combat += row.counts.excluded_non_combat;
    escapeHatchCount += row.escapeHatchCount;
    graduationReadyCount += row.graduationReadyCount;
  }

  const topBlockers: BlockingClauseEntry[] = [...blockers.values()]
    .sort(
      (a, b) =>
        b.count - a.count ||
        a.corpus.localeCompare(b.corpus) ||
        a.reasonCode.localeCompare(b.reasonCode) ||
        a.clauseText.localeCompare(b.clauseText),
    )
    .slice(0, limit)
    .map((b) => ({
      corpus: b.corpus,
      reasonCode: b.reasonCode,
      clauseText: b.clauseText,
      count: b.count,
      exampleUnitKeys: [...b.exampleSet].sort(),
    }));

  return {
    rows,
    totals: {
      total,
      combatRelevant,
      counts: totalCounts,
      combatCompletePct: computePct(totalCounts.complete, combatRelevant),
      totalCompletePct: computePct(totalCounts.complete, total),
      escapeHatchCount,
      graduationReadyCount,
    },
    topBlockers,
  };
}

function formatCoverageRowLine(label: string, row: Omit<CorpusCoverageRow, 'corpus'>): string {
  const c = row.counts;
  return (
    `  ${label.padEnd(13)} total=${String(row.total).padStart(4)}  ` +
    `combat=${String(row.combatRelevant).padStart(4)}  ` +
    `complete=${String(c.complete).padStart(4)} (${row.combatCompletePct.toFixed(1).padStart(5)}% combat, ${row.totalCompletePct.toFixed(1).padStart(5)}% total)  ` +
    `partial=${c.partial}  unsup=${c.unsupported}  gap=${c.unsupported_engine_gap}  excl=${c.excluded_non_combat}  ` +
    `hatch=${row.escapeHatchCount}  gradReady=${row.graduationReadyCount}`
  );
}

/**
 * Formats a `SixCorpusCoverageReport` as a compact human-readable table plus top blockers.
 */
export function formatSixCorpusCoverage(report: SixCorpusCoverageReport): string {
  const lines: string[] = [
    '=== Rise 6-Corpus Coverage Audit ===',
    ...report.rows.map((row) => formatCoverageRowLine(row.corpus, row)),
    formatCoverageRowLine('TOTAL', report.totals),
  ];

  lines.push('');
  lines.push(`Top Blockers (shown=${report.topBlockers.length}):`);
  if (report.topBlockers.length === 0) {
    lines.push('  (none)');
  } else {
    for (const blocker of report.topBlockers) {
      const examples = blocker.exampleUnitKeys.join(', ');
      lines.push(
        `  ${String(blocker.count).padStart(3)}x [${blocker.corpus}] ${blocker.reasonCode}: ${blocker.clauseText} (e.g. ${examples})`,
      );
    }
  }

  return lines.join('\n');
}
