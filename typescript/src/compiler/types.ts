/**
 * Core closed contracts for the Rise rules compiler (Layer 0 leaf module).
 * Zero imports so every compiler layer and audit script shares these types.
 */

export type CorpusKind =
  | 'archetype'
  | 'augment'
  | 'feat_feature'
  | 'maneuver'
  | 'spell'
  | 'cantrip'
  | 'ritual'
  | 'material';

export type CompileStatus =
  | 'complete'
  | 'partial'
  | 'unsupported'
  | 'unsupported_engine_gap'
  | 'excluded_non_combat';

export type CompileReasonCode =
  | 'MISSING_BASE_ABILITY'
  | 'MISSING_HOOK_DELAYED_DMG'
  | 'MISSING_HOOK_RETALIATION'
  | 'MISSING_HOOK_HEAL_WOUND'
  | 'MISSING_HOOK_EXTRA_ACTION'
  | 'MISSING_HOOK_ZONE_BARRIER'
  | 'MISSING_HOOK_POISON_STAGE'
  | 'MISSING_HOOK_MOVEMENT_MODE'
  | 'MISSING_HOOK_SUMMON'
  | 'MISSING_HOOK_POLYMORPH'
  | 'MISSING_HOOK_ILLUSION_SOCIAL'
  | 'MISSING_HOOK_DISPEL_SUPPRESS'
  | 'MISSING_HOOK_DAMAGE_REDUCTION'
  | 'MISSING_HOOK_RESOURCE_ECONOMY'
  | 'MISSING_HOOK_MODIFIER_RULE'
  | 'UNPARSED_CLAUSE'
  | 'NON_COMBAT_CLAUSE'
  | 'BESPOKE_ESCAPE_HATCH'
  | 'PENDING_CHOICE';

/**
 * Half-open character range [start, end) into the normalized text string.
 * Never slice raw LaTeX text with normalized SourceSpan offsets.
 */
export interface SourceSpan {
  readonly start: number;
  readonly end: number;
}

export interface CompileDiagnostic {
  readonly corpus: CorpusKind;
  readonly unitKey: string;
  readonly status: CompileStatus;
  readonly clauseText?: string;
  readonly reasonCode: CompileReasonCode;
  readonly escapeHatch?: boolean;
  readonly graduationReady?: boolean;
}

export type UnitMetadataValue = string | number | boolean | readonly string[];

export interface IntermediateUnit {
  readonly corpus: CorpusKind;
  readonly unitKey: string;
  readonly name: string;
  readonly rawText: string;
  readonly normalizedText: string;
  readonly sourcePath?: string;
  readonly rank?: number;
  readonly level?: number;
  readonly tags?: readonly string[];
  readonly roles?: readonly string[];
  readonly cost?: string;
  readonly attack?: string;
  readonly type?: string;
  readonly usageTime?: string;
  readonly metadata?: Readonly<Record<string, UnitMetadataValue>>;
}

export interface CompileResult<TAst = unknown> {
  readonly corpus: CorpusKind;
  readonly unitKey: string;
  readonly status: CompileStatus;
  readonly ast?: TAst;
  readonly diagnostics: readonly CompileDiagnostic[];
}
