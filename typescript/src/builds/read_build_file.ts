import { listBuildGroupFiles, readRawBuildJson, resolveBuildFilePath } from './build_file_paths';
import { loadBuildSpec, type LoadBuildOptions } from './build_loader';
import type { BuildDiagnostic, CharacterBuildSpec, LoadedBuild } from './build_spec_types';
import { assertValidBuildSpec, parseBuildSpec } from './build_validator';

export { DEFAULT_BUILDS_DIR, listBuildGroupFiles, resolveBuildFilePath } from './build_file_paths';

export interface ReadBuildFileOptions {
  throwOnError?: boolean; // default true
  strict?: boolean; // default false
}

export interface BuildFileEntry {
  filePath: string;
  spec: CharacterBuildSpec | null;
  diagnostics: BuildDiagnostic[];
}

export function readBuildFile(
  buildPath: string,
  options: ReadBuildFileOptions = {},
): BuildFileEntry {
  const throwOnError = options.throwOnError ?? true;
  const strict = options.strict ?? false;
  const filePath = resolveBuildFilePath(buildPath);
  const raw = readRawBuildJson(filePath);
  const { spec, diagnostics } = parseBuildSpec(raw);

  if (throwOnError) {
    assertValidBuildSpec(diagnostics, strict);
  }

  return { filePath, spec, diagnostics };
}

export function readBuildGroup(
  buildGroup: string,
  options: ReadBuildFileOptions = {},
): BuildFileEntry[] {
  return listBuildGroupFiles(buildGroup).map((file) => readBuildFile(file, options));
}

export function loadBuildFile(
  buildPath: string,
  options: ReadBuildFileOptions & LoadBuildOptions = {},
): LoadedBuild {
  const strict = options.strict ?? false;
  const entry = readBuildFile(buildPath, {
    throwOnError: options.throwOnError,
    strict,
  });

  if (!entry.spec) {
    assertValidBuildSpec(entry.diagnostics, strict);
    throw new Error(
      `Invalid build spec: validation returned no compiled spec for "${entry.filePath}".`,
    );
  }

  return loadBuildSpec(entry.spec, {
    ...options,
    initialDiagnostics: entry.diagnostics,
  });
}
