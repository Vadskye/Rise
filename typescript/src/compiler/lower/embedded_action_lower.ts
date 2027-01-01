/**
 * Embedded active/attune/triggered/sustainability ability router (Layer 3, pure).
 * Delegates engine-supported combat blocks to `parseActiveAbility` + `lowerActiveAbility`
 * (setting `isMagical` explicitly from `block.macro.startsWith('magical')` on
 * `self_buff`/`heal`), and classifies unmodeled companion/formation/utility/choice
 * blocks honestly without throwing or silently dropping mechanics.
 *
 * Acyclic invariant: `action_lower.ts` and `action_support_lower.ts` never import
 * back from `embedded_action_lower.ts`.
 * Zero imports from `src/combat/`, `src/builds/`, `classes/archetypes`, or Node I/O.
 */

import type { EscapeHatchRegistry } from '@src/compiler/escape_hatches';
import { lowerActiveAbility } from '@src/compiler/lower/action_lower';
import {
  KNOWN_ENGINE_GAP_REASONS,
  KNOWN_ENGINE_GAP_SPATIAL_EXCLUSIONS,
  NON_COMBAT_REASONS,
  NON_COMBAT_SPATIAL_EXCLUSIONS,
  PENDING_CHOICE_REASONS,
} from '@src/compiler/lower/embedded_action_classifications';
import { EMBEDDED_FORM_OVERRIDES } from '@src/compiler/lower/embedded_form_overrides';
import {
  EMBEDDED_STRIKE_OVERRIDES,
  type EmbeddedOverrideBuilder,
} from '@src/compiler/lower/embedded_strike_overrides';
import { EMBEDDED_SUPPORT_OVERRIDES } from '@src/compiler/lower/embedded_support_overrides';
import type { CompiledActionIR, SpatialExclusionKind } from '@src/compiler/lower/ir';
import { parseActiveAbility } from '@src/compiler/parser/ability_parser';
import {
  resolveEmbeddedAbilitySlug,
  type EmbeddedAbilityBlock,
} from '@src/compiler/parser/passive_embedded';
import type { CompileReasonCode } from '@src/compiler/types';

/** Router-local discriminated outcome for a single embedded LaTeX ability block. */
export type EmbeddedActionOutcome =
  | { readonly status: 'compiled'; readonly slug: string; readonly ir: CompiledActionIR }
  | {
      readonly status: 'unsupported_engine_gap' | 'pending_choice';
      readonly slug: string;
      readonly reasonCode: CompileReasonCode;
      readonly reason: string;
      readonly spatialExclusion?: SpatialExclusionKind;
    };

/** Context forwarded to `routeEmbeddedAbility`. */
export interface EmbeddedActionContext {
  readonly corpus: 'archetype' | 'feat_feature';
  readonly unitKey: string;
  readonly rank?: number;
  readonly level?: number;
  readonly escapeHatches?: EscapeHatchRegistry;
}

const EMBEDDED_NAME_SPLIT_RE =
  /\s*(?:Standard action|Minor action|Move action|Triggered(?: action)?|Free action|One minute|Full-round action|Immediate action|\d+\s+hours?)/i;

const EMBEDDED_HEADER_RE =
  /^[^\n]*?(?:Standard action|Minor action|Move action|Triggered(?: action)?|Free action|Elite action|One minute|Full-round action|Immediate action|\d+\s+hours?)(?:\s+once per turn)?\s*/i;

const EMBEDDED_COMPILED_OVERRIDES: Readonly<Record<string, EmbeddedOverrideBuilder>> =
  Object.freeze({
    ...EMBEDDED_STRIKE_OVERRIDES,
    ...EMBEDDED_SUPPORT_OVERRIDES,
    ...EMBEDDED_FORM_OVERRIDES,
  });

function inferEffectiveName(block: EmbeddedAbilityBlock): string {
  const trimmed = block.rawBody.trim();
  const match = EMBEDDED_NAME_SPLIT_RE.exec(trimmed);
  if (match && match.index > 0) {
    const candidate = trimmed.slice(0, match.index).trim();
    if (candidate.length > 0 && candidate.length <= 48) {
      return candidate;
    }
  }
  return block.name;
}

function stripEmbeddedHeader(rawBody: string): string {
  return rawBody.replace(EMBEDDED_HEADER_RE, '').trim();
}

function applyMacroIsMagical(ir: CompiledActionIR, macro: string): CompiledActionIR {
  const isMagical = macro.toLowerCase().startsWith('magical');
  if (ir.kind === 'self_buff' || ir.kind === 'heal') {
    return { ...ir, isMagical };
  }
  if (ir.kind === 'attack' && isMagical && !ir.isMagical) {
    return { ...ir, isMagical: true };
  }
  return ir;
}

/**
 * Routes a single embedded LaTeX ability block through classification, active-ability
 * parsing, and IR lowering without ever throwing on unmodeled blocks.
 */
export function routeEmbeddedAbility(
  block: EmbeddedAbilityBlock,
  context: EmbeddedActionContext,
): EmbeddedActionOutcome {
  const name = inferEffectiveName(block);
  const slug = resolveEmbeddedAbilitySlug(name);

  const pendingReason = PENDING_CHOICE_REASONS[slug];
  if (pendingReason) {
    return {
      status: 'pending_choice',
      slug,
      reasonCode: 'PENDING_CHOICE',
      reason: pendingReason,
    };
  }

  const nonCombatReason = NON_COMBAT_REASONS[slug];
  if (nonCombatReason) {
    const spatialExclusion = NON_COMBAT_SPATIAL_EXCLUSIONS[slug];
    return {
      status: 'unsupported_engine_gap',
      slug,
      reasonCode: 'NON_COMBAT_CLAUSE',
      reason: nonCombatReason,
      ...(spatialExclusion ? { spatialExclusion } : {}),
    };
  }

  const engineGapReason = KNOWN_ENGINE_GAP_REASONS[slug];
  if (engineGapReason) {
    const spatialExclusion = KNOWN_ENGINE_GAP_SPATIAL_EXCLUSIONS[slug];
    return {
      status: 'unsupported_engine_gap',
      slug,
      reasonCode: 'UNPARSED_CLAUSE',
      reason: engineGapReason,
      ...(spatialExclusion ? { spatialExclusion } : {}),
    };
  }

  const overrideBuilder = EMBEDDED_COMPILED_OVERRIDES[slug];
  if (overrideBuilder) {
    return {
      status: 'compiled',
      slug,
      ir: applyMacroIsMagical(overrideBuilder(name, context), block.macro),
    };
  }

  const body = stripEmbeddedHeader(block.rawBody);
  const parsed = parseActiveAbility(body, context.unitKey);
  if (!parsed.ok) {
    return {
      status: 'unsupported_engine_gap',
      slug,
      reasonCode: parsed.reasonCode,
      reason: parsed.message,
    };
  }

  const lowered = lowerActiveAbility(
    parsed.ability,
    {
      corpus: context.corpus,
      unitKey: context.unitKey,
      name,
      ...(context.rank !== undefined ? { rank: context.rank } : {}),
      ...(context.level !== undefined ? { level: context.level } : {}),
    },
    context.escapeHatches,
  );
  if (lowered.status !== 'complete' || !lowered.output) {
    const diag = lowered.diagnostics[0];
    return {
      status: 'unsupported_engine_gap',
      slug,
      reasonCode: diag?.reasonCode ?? 'UNPARSED_CLAUSE',
      reason: diag?.clauseText ?? `Failed to lower embedded ability "${name}" (${slug}).`,
    };
  }

  return {
    status: 'compiled',
    slug,
    ir: applyMacroIsMagical(lowered.output, block.macro),
  };
}
