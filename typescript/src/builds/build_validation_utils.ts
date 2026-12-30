import type { BuildDiagnostic } from './build_spec_types';

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function pushUniqueString(target: string[], value: string): void {
  if (!target.includes(value)) {
    target.push(value);
  }
}

export function addBuildError(
  diagnostics: BuildDiagnostic[],
  code: BuildDiagnostic['code'],
  path: string,
  message: string,
): void {
  diagnostics.push({ severity: 'error', code, path, message });
}

export function addBuildWarning(
  diagnostics: BuildDiagnostic[],
  code: BuildDiagnostic['code'],
  path: string,
  message: string,
): void {
  diagnostics.push({ severity: 'warning', code, path, message });
}
