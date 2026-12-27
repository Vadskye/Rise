import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CharacterBuildSpec } from '@src/builds/build_spec_types';
import { extractBuildCompileInput } from '@src/builds/compiler_adapter';
import { compileBuildUnits } from '@src/compiler/compile_build';
import {
  ESCAPE_HATCH_REGISTRY,
  evaluateEscapeHatches,
  findRuleOfTwoCandidates,
} from '@src/compiler/escape_hatches';
import { parseOnly } from '@src/compiler/lower';
import { parseActiveAbility } from '@src/compiler/parser/ability_parser';
import type { IntermediateUnit } from '@src/compiler/types';
import { runRulesAudit } from '@src/scripts/audit_rules';

/**
 * Monotonic corpus ratchet for the Rise rules compiler.
 * Raise `MIN_COMPILED` and tighten `MAX_ESCAPE_HATCHES` as Stages 5d-5h land.
 */
const MIN_COMPILED = 100;
const MAX_ESCAPE_HATCHES = 2;

const BUILDS_DIR = path.resolve(__dirname, '../../data/builds');

function loadAllStarterBuilds(): CharacterBuildSpec[] {
  return fs
    .readdirSync(BUILDS_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((filename) => JSON.parse(fs.readFileSync(path.join(BUILDS_DIR, filename), 'utf8')));
}

describe('corpus ratchet', () => {
  it('enforces Stage 5c corpus invariants, compiled floor, and escape-hatch ceilings', () => {
    const report = runRulesAudit();
    const builds = loadAllStarterBuilds();
    expect(builds).toHaveLength(8);

    const compiledUnitKeys = new Set<string>();
    const unitByKey = new Map<string, IntermediateUnit>();

    for (const spec of builds) {
      const input = extractBuildCompileInput(spec);
      for (const action of input.actionUnits) {
        unitByKey.set(action.unitKey, action);
      }
      const ir = compileBuildUnits(input);
      for (const passive of ir.passives) {
        compiledUnitKeys.add(passive.unitKey);
      }
      for (const action of ir.actions) {
        compiledUnitKeys.add(action.unitKey);
      }
    }

    const compiled = compiledUnitKeys.size;
    const escapeHatchCount = Object.keys(ESCAPE_HATCH_REGISTRY).length;
    const ruleOfTwoCandidates = findRuleOfTwoCandidates(ESCAPE_HATCH_REGISTRY);

    // Run real shadow parse via parseOnly() on every registered escape hatch.
    // An entry is graduationReady only if its bespoke/delayed marker is gone
    // and full AST parsing succeeds cleanly.
    const graduationReady = evaluateEscapeHatches(ESCAPE_HATCH_REGISTRY, (entry) => {
      const unit = unitByKey.get(entry.unitKey);
      if (!unit) {
        return {
          corpus: entry.corpus,
          unitKey: entry.unitKey,
          status: 'unsupported',
          diagnostics: [],
        };
      }
      return parseOnly(unit, (u) => {
        const result = parseActiveAbility(u.normalizedText, u.unitKey);
        if (!result.ok) {
          return {
            corpus: u.corpus,
            unitKey: u.unitKey,
            status: 'unsupported',
            diagnostics: [
              {
                corpus: u.corpus,
                unitKey: u.unitKey,
                status: 'unsupported',
                reasonCode: result.reasonCode,
                clauseText: result.unparsedClauses.join('; '),
              },
            ],
          };
        }
        const stillNeedsHatch =
          result.ability.bespokeRider !== undefined || result.ability.delayedHook !== undefined;
        return {
          corpus: u.corpus,
          unitKey: u.unitKey,
          status: stillNeedsHatch ? 'unsupported_engine_gap' : 'complete',
          ...(stillNeedsHatch ? {} : { ast: result.ability.clause }),
          diagnostics: [],
        };
      });
    }).filter((ev) => ev.graduationReady);

    expect(compiled).toBeGreaterThanOrEqual(MIN_COMPILED);
    expect(escapeHatchCount).toBeLessThanOrEqual(MAX_ESCAPE_HATCHES);
    expect(ruleOfTwoCandidates).toEqual([]);
    expect(report.duplicateUnitKeys).toEqual([]);
    expect(graduationReady).toEqual([]);
    expect(report.unclassifiedUnitKeys).toEqual([]);
    expect(report.missingFunctionsLikeBases).toEqual([]);
  });
});
