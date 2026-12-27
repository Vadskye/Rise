/**
 * Parse/lower phase separation and fail-closed strict compile gates (Layer 3).
 * Ensures parsing never triggers lowering side effects and rejects incomplete
 * or unsupported results outside explicit audit mode.
 */

import type { ClauseAst } from '@src/compiler/ast';
import type {
  CompileDiagnostic,
  CompileResult,
  CompileStatus,
  CorpusKind,
  IntermediateUnit,
} from '@src/compiler/types';
import { assertNever } from '@src/compiler/visitor';

export type CompileMode = 'strict' | 'audit';

export interface StrictCompileOptions {
  readonly mode?: CompileMode;
}

export interface CompileStatusResult {
  readonly corpus: CorpusKind;
  readonly unitKey: string;
  readonly status: CompileStatus;
  readonly diagnostics: readonly CompileDiagnostic[];
}

export interface LowerResult<TOut> extends CompileStatusResult {
  readonly output?: TOut;
}

export type ParseUnitFn<TAst> = (unit: IntermediateUnit) => CompileResult<TAst>;
export type LowerAstFn<TAst, TOut> = (ast: TAst, unit: IntermediateUnit) => LowerResult<TOut>;

export class StrictCompileError extends Error {
  constructor(
    public readonly result: CompileStatusResult,
    public readonly mode: CompileMode,
    message: string,
  ) {
    super(message);
    this.name = 'StrictCompileError';
  }
}

function formatDiagnostics(diagnostics: readonly CompileDiagnostic[]): string {
  if (diagnostics.length === 0) {
    return 'none';
  }
  return diagnostics
    .map((diag) => {
      const clause = diag.clauseText ? ` (${diag.clauseText})` : '';
      return `${diag.reasonCode}${clause}`;
    })
    .join('; ');
}

/**
 * Pure parse-only boundary: parses an intermediate unit into an AST result
 * without invoking any lowerer. Fails closed if a parser claims `complete`
 * without returning an AST.
 */
export function parseOnly<TAst = ClauseAst>(
  unit: IntermediateUnit,
  parseFn: ParseUnitFn<TAst>,
): CompileResult<TAst> {
  const result = parseFn(unit);
  if (result.status === 'complete' && result.ast === undefined) {
    throw new Error(
      `Parser for "${unit.unitKey}" reported status "complete" without producing an AST.`,
    );
  }
  return result;
}

/**
 * Pure lowering boundary: lowers an already-parsed AST without re-parsing text.
 * Fails closed if a lowerer claims `complete` without producing an output value.
 */
export function lowerAst<TAst = ClauseAst, TOut = unknown>(
  ast: TAst,
  unit: IntermediateUnit,
  lowerFn: LowerAstFn<TAst, TOut>,
): LowerResult<TOut> {
  const result = lowerFn(ast, unit);
  if (result.status === 'complete' && result.output === undefined) {
    throw new Error(
      `Lowerer for "${unit.unitKey}" reported status "complete" without producing an output.`,
    );
  }
  return result;
}

/**
 * Fail-closed gate for compile and lower results.
 * Throws on `unsupported` and `unsupported_engine_gap` in all modes, and throws
 * on `partial` unless `options?.mode === 'audit'`.
 */
export function assertStrictCompileResult<T extends CompileStatusResult>(
  result: T,
  options?: StrictCompileOptions,
): T {
  const mode: CompileMode = options?.mode ?? 'strict';
  switch (result.status) {
    case 'complete':
    case 'excluded_non_combat':
      return result;
    case 'partial':
      if (mode === 'audit') {
        return result;
      }
      throw new StrictCompileError(
        result,
        mode,
        `Strict compile rejected "${result.unitKey}" (${result.corpus}) with status "partial". Diagnostics: ${formatDiagnostics(result.diagnostics)}`,
      );
    case 'unsupported':
    case 'unsupported_engine_gap':
      throw new StrictCompileError(
        result,
        mode,
        `Compile (${mode}) rejected "${result.unitKey}" (${result.corpus}) with status "${result.status}". Diagnostics: ${formatDiagnostics(result.diagnostics)}`,
      );
    default:
      return assertNever(result.status);
  }
}
