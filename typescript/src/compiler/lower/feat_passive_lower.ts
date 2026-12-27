/**
 * Feat passive IR lowerer (Layer 3, pure).
 * Lowers all 23 level <= 11 `feat_feature` rows across the 8 Stage `5c` feats:
 * 21 passive rows into `CompiledPassiveIR`, 1 embedded active ability
 * (`Ghostblade:6:0` `Spectral Slice`) delegated to `action_lower.ts`, and
 * 1 excluded non-combat row (`Toughness:6:1` `Sleepless`).
 * Zero imports from `src/combat/`, `src/builds/`, `classes/archetypes`, or Node I/O.
 */

import type { EscapeHatchRegistry } from '@src/compiler/escape_hatches';
import {
  assertStrictCompileResult,
  lowerAst,
  parseOnly,
  type LowerResult,
} from '@src/compiler/lower';
import { compileActiveAbility } from '@src/compiler/lower/action_lower';
import type { CompiledActionIR, CompiledPassiveIR } from '@src/compiler/lower/ir';
import { normalizeUnitText } from '@src/compiler/normalize';
import {
  extractEmbeddedAbilities,
  parsePassiveAbility,
  type ParsedPassive,
} from '@src/compiler/parser/passive_parser';
import type { CompileResult, IntermediateUnit } from '@src/compiler/types';

/** Canonical sorted list of the 8 feats covered by the Stage `5c` starter-build slice. */
export const STAGE_5C_FEATS: readonly string[] = [
  'Ghostblade',
  'Greatweapon Warrior',
  'Mystic Synthesist',
  'Prepared Spellcasting',
  'Sphere Focus: Pyromancy',
  'Toughness',
  'Twin-Weapon Fighting',
  'Weapon Focus',
];

/** Non-combat feat features explicitly classified `excluded_non_combat` in Stage `5c`. */
export const EXCLUDED_FEAT_FEATURE_KEYS: ReadonlySet<string> = new Set([
  'feat_feature:Toughness:6:1',
]);

/** Discriminated output produced when compiling a single `feat_feature` unit. */
export type FeatFeatureCompileOutput =
  | { readonly kind: 'passive'; readonly ir: CompiledPassiveIR }
  | { readonly kind: 'action'; readonly ir: CompiledActionIR }
  | { readonly kind: 'excluded' };

/** Options accepted by `compileFeatFeature`. */
export interface CompileFeatFeatureOptions {
  /** Optional character level for level-scaled embedded active abilities (e.g. Spectral Slice). */
  readonly level?: number;
  /** Optional escape-hatch registry override forwarded to `action_lower.ts`. */
  readonly escapeHatches?: EscapeHatchRegistry;
}

interface EmbeddedAbilityCarrier {
  readonly embeddedAbilities?: readonly {
    readonly name: string;
    readonly rawText: string;
    readonly actionTypeRaw?: string;
  }[];
}

const EMBEDDED_HEADER_RE =
  /^[^\n]*?(?:Standard action|Minor action|Move action|Triggered action|Free action|Elite action)\s*/i;

/**
 * Resolves the embedded active ability unit for delegated feat features such as
 * `Ghostblade:6:0` (`Spectral Slice`), accepting either `FeatFeatureUnit` records
 * from `extractFeatUnits()` or flat `IntermediateUnit` records from `audit_rules`.
 */
function resolveEmbeddedActionUnit(unit: IntermediateUnit): IntermediateUnit | undefined {
  const carrier = unit as IntermediateUnit & EmbeddedAbilityCarrier;
  const firstEmbedded = carrier.embeddedAbilities?.[0];
  if (firstEmbedded) {
    return {
      corpus: 'feat_feature',
      unitKey: unit.unitKey,
      name: firstEmbedded.name,
      ...(unit.level !== undefined ? { level: unit.level } : {}),
      rawText: firstEmbedded.rawText,
      normalizedText: normalizeUnitText(firstEmbedded.rawText),
    };
  }

  const { embeddedAbilities } = extractEmbeddedAbilities(unit.normalizedText, unit.name);
  if (embeddedAbilities.length === 0) {
    return undefined;
  }
  const block = embeddedAbilities[0];
  const body = block.rawBody.replace(EMBEDDED_HEADER_RE, '').trim();
  return {
    corpus: 'feat_feature',
    unitKey: unit.unitKey,
    name: block.name,
    ...(unit.level !== undefined ? { level: unit.level } : {}),
    rawText: body,
    normalizedText: body,
  };
}

/**
 * Parses a passive `feat_feature` `IntermediateUnit` into a `CompileResult<ParsedPassive>`.
 * Fails closed (`status: 'unsupported'`) on empty or unrecognized passive prose.
 */
export function parseFeatFeatureUnit(unit: IntermediateUnit): CompileResult<ParsedPassive> {
  const parsed = parsePassiveAbility(unit.normalizedText, unit.name, unit.unitKey);
  if (!parsed.ok) {
    return {
      corpus: unit.corpus,
      unitKey: unit.unitKey,
      status: 'unsupported',
      diagnostics: [
        {
          corpus: unit.corpus,
          unitKey: unit.unitKey,
          status: 'unsupported',
          reasonCode: parsed.reasonCode,
          clauseText: parsed.message,
        },
      ],
    };
  }
  return {
    corpus: unit.corpus,
    unitKey: unit.unitKey,
    status: 'complete',
    ast: parsed.passive,
    diagnostics: [],
  };
}

/**
 * Lowers a `ParsedPassive` feat feature into a pure `CompiledPassiveIR` record.
 * Validates corpus kind and rejects empty modifier lists fail-closed.
 */
export function lowerFeatPassive(
  parsed: ParsedPassive,
  unit: IntermediateUnit,
): LowerResult<CompiledPassiveIR> {
  if (unit.corpus !== 'feat_feature') {
    return {
      corpus: unit.corpus,
      unitKey: unit.unitKey,
      status: 'unsupported',
      diagnostics: [
        {
          corpus: unit.corpus,
          unitKey: unit.unitKey,
          status: 'unsupported',
          reasonCode: 'UNPARSED_CLAUSE',
          clauseText: `Corpus "${unit.corpus}" cannot lower through feat_passive_lower.`,
        },
      ],
    };
  }

  if (parsed.mods.length === 0) {
    return {
      corpus: unit.corpus,
      unitKey: unit.unitKey,
      status: 'unsupported',
      diagnostics: [
        {
          corpus: unit.corpus,
          unitKey: unit.unitKey,
          status: 'unsupported',
          reasonCode: 'UNPARSED_CLAUSE',
          clauseText: `Feat feature "${unit.unitKey}" produced no passive modifiers or markers.`,
        },
      ],
    };
  }

  return {
    corpus: unit.corpus,
    unitKey: unit.unitKey,
    status: 'complete',
    output: {
      unitKey: unit.unitKey,
      name: unit.name,
      mods: parsed.mods,
    },
    diagnostics: [],
  };
}

/**
 * Compiles a single `feat_feature` unit strictly fail-closed:
 * - Excluded non-combat rows (`Toughness:6:1` `Sleepless`) return `excluded_non_combat`.
 * - Embedded active abilities (`Ghostblade:6:0` `Spectral Slice`) delegate to `action_lower.ts`.
 * - All other rows parse and lower into `CompiledPassiveIR`.
 */
export function compileFeatFeature(
  unit: IntermediateUnit,
  options?: CompileFeatFeatureOptions,
): CompileResult<FeatFeatureCompileOutput> {
  if (unit.corpus !== 'feat_feature') {
    assertStrictCompileResult({
      corpus: unit.corpus,
      unitKey: unit.unitKey,
      status: 'unsupported',
      diagnostics: [
        {
          corpus: unit.corpus,
          unitKey: unit.unitKey,
          status: 'unsupported',
          reasonCode: 'UNPARSED_CLAUSE',
          clauseText: `Expected corpus "feat_feature", received "${unit.corpus}".`,
        },
      ],
    });
  }

  if (EXCLUDED_FEAT_FEATURE_KEYS.has(unit.unitKey)) {
    return {
      corpus: unit.corpus,
      unitKey: unit.unitKey,
      status: 'excluded_non_combat',
      ast: { kind: 'excluded' },
      diagnostics: [
        {
          corpus: unit.corpus,
          unitKey: unit.unitKey,
          status: 'excluded_non_combat',
          reasonCode: 'NON_COMBAT_CLAUSE',
          clauseText: `Excluded non-combat feat feature "${unit.unitKey}" (${unit.name}).`,
        },
      ],
    };
  }

  const embeddedActionUnit = resolveEmbeddedActionUnit(unit);
  if (embeddedActionUnit) {
    const actionIr = compileActiveAbility(embeddedActionUnit, {
      ...(options?.level !== undefined ? { level: options.level } : {}),
      ...(options?.escapeHatches ? { escapeHatches: options.escapeHatches } : {}),
    });
    return {
      corpus: unit.corpus,
      unitKey: unit.unitKey,
      status: 'complete',
      ast: { kind: 'action', ir: actionIr },
      diagnostics: [],
    };
  }

  const parsedResult = assertStrictCompileResult(parseOnly(unit, parseFeatFeatureUnit));
  const loweredResult = assertStrictCompileResult(
    lowerAst(parsedResult.ast!, unit, lowerFeatPassive),
  );
  return {
    corpus: loweredResult.corpus,
    unitKey: loweredResult.unitKey,
    status: loweredResult.status,
    ast: { kind: 'passive', ir: loweredResult.output! },
    diagnostics: loweredResult.diagnostics,
  };
}
