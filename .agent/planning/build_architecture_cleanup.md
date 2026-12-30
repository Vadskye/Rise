# Build Parsing & Loading Architecture Cleanup

- **Reference Ledger:** [build_architecture_cleanup_reference.md](./build_architecture_cleanup_reference.md) (baseline evidence, set diffs, equivalence matrix, and trade-offs)

---

## §0 Baseline, Session Protocol & Execution Plan

- **Baseline `HEAD`:** `998cf5c4d8e28a7a8f5257a2aac13dc88f151000` (`fix remaining tests`, clean working tree)
- **Baseline Gates (`typescript/`):**
  - `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` → `eol` PASS (542 LF), `feats-lock` PASS (89 feats, `sha256=f68c42d9a830`), `typecheck` PASS (0 errors), `lint` FAIL (**10 pre-existing errors**: 6 in `src/builds/*.test.ts`, 2 in `src/combat/`, 2 in `src/scripts/`).
  - `npx.cmd vitest run src/builds/ src/scripts/audit_rules.test.ts src/scripts/balance_diagnostics.test.ts src/scripts/simulate_fight.test.ts --reporter=minimal` → 13 files, 162 tests PASS.
- **Stop-and-Flag Rules:**
  - Stop and report if `HEAD`, a `§2` contract, or a pre-tested baseline diverges unexpectedly.
  - Do **not** touch `src/combat/combat_scenario.ts`, `src/combat/random_seed.ts`, or `src/scripts/run_benchmark_combats.ts` (pre-existing lint errors outside scope).
  - Do **not** read or rewrite `src/character_sheet/sheet_worker.ts` whole (structural export object already conforms to `RawBuildDraft`).
- **Worker Handoff Hygiene:**
  - **Omit `build_architecture_cleanup_reference.md`** from execution worker prompts by default; pass it only to Phase 5 reviewers or when debugging a contract.
  - Inline only the step's checklist, listed `§2` contract section(s), exact file paths, and Worker Gate. Ban re-reading this full plan or unrelated skills unless a symbol is missing.
  - Run `npx.cmd prettier --write <touched-files>` before targeted tests in every Worker Gate.
  - Update checkboxes with `npm.cmd run plan:check -- .agent/planning/build_architecture_cleanup.md "<match>"` instead of echoing checklists.

### Execution Plan (`Coordinator` vs. `Worker`)

Follow the **Mode** column strictly when invoked with `"Implement .agent/planning/build_architecture_cleanup.md"`:

- **`inline`:** Execute directly in this session; run the listed gate before advancing.
- **`subagent` / `parallel`:** This session is the **Coordinator** — dispatch each step via `invoke_subagent` with only its checklist, listed `§2` contract section(s), and Worker Gate. Wait for the wave, run the Wave Gate, then start the next wave. Workers return `<= 15` lines and never start Step `N+1`.

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1 | `inline` | — | — | `inherit` | `typecheck` + targeted tests |
| 2 | Step 2 | `subagent` | Wave 1 | — | `inherit` | targeted tests + `typecheck` |
| 3 | Step 3 | `subagent` | Wave 2 | — | `inherit` | targeted tests + `typecheck` |
| 4 | Step 4 | `subagent` | Wave 3 | — | `inherit` | targeted tests + `typecheck` |
| 5 | Step 5, Step 6 | `parallel` | Wave 4 | Yes (0 overlap) | `inherit` | workers: targeted tests; parent: final verify + full test suite |

---

## §1 Goal, Non-Goals & High-Level Design

### Measurable Acceptance Criteria
1. **Zero duplicated ability/validation helpers in `src/builds/`:** `allCombatStyles` and `allMysticSpheres` are indexed **only** in `ability_index.ts` (replacing 3 separate caches); `isPlainObject` / `isFiniteNumber` / `addError` / `addWarning` / `pushUniqueString` live **only** in `build_validation_utils.ts`.
2. **Single `COMPILED_FEATS` source of truth:** `COMPILED_FEATS` (77 feats, 0 symmetric diff vs. legacy hardcoded list) is exported from `src/compiler/lower/feat_passive_lower.ts` and imported by `build_domain_validators.ts`.
3. **Single-pass parse/validate boundary:** `parseBuildSpec(raw)` normalizes once and validates once. `loadBuildSpec(spec)` and `diffCompiledVsLegacyBuild(spec)` accept a validated `CharacterBuildSpec` without re-normalizing or re-validating; `loadRawBuild(raw)` handles raw/draft inputs.
4. **Clean `RawBuildDraft` separation:** `rawArchetypes`, `unmappedEntries`, and `abilities.unmappedRaw` are removed from `CharacterBuildSpec` and isolated on `RawBuildDraft` / `NormalizedBuildDraft`.
5. **Unified build file IO without pulling `Creature` into `audit_rules.ts`:** `build_file_paths.ts` (pure `fs`/`path`) handles path resolution and raw JSON reading for `audit_rules.ts` and `read_build_file.ts`. `read_build_file.ts` validates via `parseBuildSpec` (`throwOnError` defaults to `true`, supports `false` for Roll20 `custom/*.json` drafts) and provides `readBuildGroup` and `loadBuildFile`.
6. **Zero lint errors introduced in touched files** and all **6 pre-existing `src/builds/*.test.ts` lint errors fixed**.

### Non-Goals
- No new ESLint `no-restricted-imports` rules for `src/builds/` (enforced via types and unit tests per user choice).
- No changes to the 3 `custom/*.json` Roll20 fixture files (they intentionally have unmapped/free-text errors; callers pass `throwOnError: false`).
- No fixes to pre-existing lint errors in `src/combat/` or `src/scripts/run_benchmark_combats.ts`.
- No refactoring of `compiler_adapter.ts`, `build_parity.ts` diffing logic, or `material_augment_adapter.ts` beyond replacing its duplicate rank cache.

### High-Level Design
One-way pipeline:
`build_file_paths.ts` (pure Node IO) → `read_build_file.ts` (IO + `parseBuildSpec`) → `build_normalizer.ts` (`RawBuildDraft` → `NormalizedBuildDraft`) → `build_validator.ts` + `build_domain_validators.ts` + `material_augment_validator.ts` (`parseBuildSpec` → canonical `CharacterBuildSpec` + `diagnostics`) → `build_loader.ts` / `build_parity.ts` (staging `Creature` + snapshot).

**Why:** Eliminates 4× normalization in parity diffs, stops unchecked `as CharacterBuildSpec` casts, removes 3 duplicate catalog caches, eliminates the hardcoded 77-entry `COMPILED_FEATS` list, and keeps `audit_rules.ts` free of runtime `Creature` imports.

---

## §2 Concrete Contracts

### §2.1 `typescript/src/builds/build_validation_utils.ts`
```ts
import type { BuildDiagnostic } from './build_spec_types';

export function isPlainObject(value: unknown): value is Record<string, unknown>;
export function isFiniteNumber(value: unknown): value is number;
export function pushUniqueString(target: string[], value: string): void;
export function addBuildError(
  diagnostics: BuildDiagnostic[],
  code: BuildDiagnostic['code'],
  path: string,
  message: string,
): void;
export function addBuildWarning(
  diagnostics: BuildDiagnostic[],
  code: BuildDiagnostic['code'],
  path: string,
  message: string,
): void;
```

### §2.2 `typescript/src/builds/ability_index.ts`
```ts
export interface AbilityIndexEntry {
  readonly name: string;
  readonly rank: number; // 0 for cantrips
}

export function lookupManeuver(name: string): AbilityIndexEntry | null;
export function lookupSpell(name: string): AbilityIndexEntry | null;
export function lookupManeuverCanonicalName(name: string): string | null;
export function lookupSpellCanonicalName(name: string): string | null;
```
Lookups use `name.trim().toLowerCase()` against lazy cached `Map<string, AbilityIndexEntry>` built once from `allCombatStyles` and `allMysticSpheres` (including `cantrips` at `rank: 0`).

### §2.3 `typescript/src/builds/build_file_paths.ts` (pure `node:fs` / `node:path` — zero `builds/*` imports)
```ts
export const DEFAULT_BUILDS_DIR: string; // path.resolve(__dirname, '../../data/builds')

export interface ResolveBuildPathOptions {
  readonly baseDirs?: readonly string[];
  readonly appendJsonExt?: boolean; // default true
}

export function resolveBuildFilePath(buildArg: string, options?: ResolveBuildPathOptions): string;
export function listBuildGroupFiles(buildGroup: string, buildsDir?: string): string[]; // sorted relative paths like '<group>/<file>.json'
export function readRawBuildJson(filePath: string): unknown; // JSON.parse(fs.readFileSync(filePath, 'utf8'))
```
Throws `Build file not found for "${buildArg}". Tried: ...` when missing (preserves `audit_rules.test.ts:450` expectation).

### §2.4 `COMPILED_FEATS` in `typescript/src/compiler/lower/feat_passive_lower.ts`
```ts
/** Canonical set of all compiled feats across Stage 5c, 5g-1, and 5g-2b. */
export const COMPILED_FEATS: ReadonlySet<string> = new Set([
  ...STAGE_5C_FEATS,
  ...STAGE_5G1_FEATS,
  ...STAGE_5G2B_FEATS,
]);
```

### §2.5 `RawBuildDraft`, `NormalizedBuildDraft`, and `CharacterBuildSpec` (`typescript/src/builds/build_spec_types.ts`)
- Remove `rawArchetypes` and `unmappedEntries` from `CharacterBuildSpec`.
- Remove `unmappedRaw` from `BuildAbilities`.
- Add:
```ts
export interface RawBuildAbilities extends BuildAbilities {
  unmappedRaw?: string[];
}

export interface NormalizedBuildDraft extends Omit<CharacterBuildSpec, 'abilities'> {
  abilities: RawBuildAbilities;
  unmappedEntries?: Array<{ field: string; rawValue: string }>;
}

export interface RawBuildDraft extends NormalizedBuildDraft {
  rawArchetypes?: RawArchetypeEntry[];
}

export interface ParseBuildResult {
  spec: CharacterBuildSpec | null;
  diagnostics: BuildDiagnostic[];
}
```

### §2.6 `parseBuildSpec`, `validateNormalizedBuildSpec`, and `build_domain_validators.ts`
- `build_domain_validators.ts`: exports `validateBaseClass`, `validateArchetypes`, `validateFeats`, `validateEquipmentCore`, `validateAbilitiesCore`. Imports `COMPILED_FEATS` from `@src/compiler/lower/feat_passive_lower`.
- `build_validator.ts`:
```ts
export function validateNormalizedBuildSpec(normalized: unknown): ParseBuildResult;
export function parseBuildSpec(raw: unknown): ParseBuildResult;
export function assertValidBuildSpec(diagnostics: readonly BuildDiagnostic[], strict?: boolean): void;
```
`parseBuildSpec(raw)` calls `normalizeBuildSpec(raw)` **once** and delegates to `validateNormalizedBuildSpec`. `validateNormalizedBuildSpec` emits `UNMAPPED_ROLL20_ENTRY` warnings for any surviving `unmappedEntries` / `abilities.unmappedRaw`, strips those draft-only keys from a shallow clone before returning `spec`, and never calls `normalizeBuildSpec`.

### §2.7 `typescript/src/builds/build_loader.ts` & `build_parity.ts`
```ts
export interface LoadBuildOptions {
  teamName?: string;
  throwOnError?: boolean;
  strict?: boolean;
  useCompiler?: boolean;
  actionMode?: 'strict' | 'fallback';
  creaturePassives?: readonly CreaturePassiveMod[];
  snapshotPassives?: readonly SnapshotPassiveMod[];
  initialDiagnostics?: readonly BuildDiagnostic[];
}

export function withBuiltCreature<T>(
  spec: CharacterBuildSpec,
  options: LoadBuildOptions,
  fn: (ctx: BuiltCreatureContext) => T,
): T;

export function loadBuildSpec(spec: CharacterBuildSpec, options?: LoadBuildOptions): LoadedBuild;
export function loadRawBuild(raw: unknown, options?: LoadBuildOptions): LoadedBuild;
export function diffCompiledVsLegacyBuild(
  spec: CharacterBuildSpec,
  options?: Omit<LoadBuildOptions, 'useCompiler'>,
): BuildParityResult;
```
`withBuiltCreature` clones `options.initialDiagnostics ?? []` into `diagnostics` and constructs the `Creature` directly from `spec` without normalizing or validating. `loadRawBuild` calls `parseBuildSpec(raw)` once, throws via `assertValidBuildSpec(diagnostics, strict)` if `!spec || throwOnError`, and calls `loadBuildSpec(spec, { ...options, initialDiagnostics: diagnostics })`.

### §2.8 `typescript/src/builds/read_build_file.ts`
```ts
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

export function readBuildFile(buildPath: string, options?: ReadBuildFileOptions): BuildFileEntry;
export function readBuildGroup(buildGroup: string, options?: ReadBuildFileOptions): BuildFileEntry[];
export function loadBuildFile(
  buildPath: string,
  options?: ReadBuildFileOptions & LoadBuildOptions,
): LoadedBuild;
```
When `throwOnError !== false`, `readBuildFile` throws via `assertValidBuildSpec(diagnostics, strict)` if any error (or warning when `strict: true`) is present, guaranteeing callers get a non-null `spec`. `loadBuildFile` always requires a non-null `spec` (throwing via `assertValidBuildSpec` if validation returned `spec: null`).

---

## §3 Ordered Steps

### Step 1: Add Shared Helpers, Ability Index, Build Paths & Export `COMPILED_FEATS`
- **Contracts:** `§2.1, §2.2, §2.3, §2.4`
- **Files:**
  - `typescript/src/builds/build_validation_utils.ts` [new]
  - `typescript/src/builds/ability_index.ts` [new]
  - `typescript/src/builds/build_file_paths.ts` [new]
  - `typescript/src/compiler/lower/feat_passive_lower.ts`
- **Checklist:**
  - [x] Create `build_validation_utils.ts` per `§2.1`.
  - [x] Create `ability_index.ts` per `§2.2` (trim + lowercase keys, cantrips at `rank: 0`).
  - [x] Create `build_file_paths.ts` per `§2.3` with zero imports from `src/builds/` or `Creature`.
  - [x] Export `COMPILED_FEATS` from `typescript/src/compiler/lower/feat_passive_lower.ts` per `§2.4`.
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/builds/build_validation_utils.ts src/builds/ability_index.ts src/builds/build_file_paths.ts src/compiler/lower/feat_passive_lower.ts; npm.cmd run typecheck; npx.cmd vitest run src/compiler/lower/feat_passive_lower.test.ts --reporter=minimal`
- **Wave / Final Gate:** None (single inline step)
- **Model:** `inherit`

### Step 2: Deduplicate Material & Augment Validator/Adapter
- **Contracts:** `§2.1, §2.2`
- **Files:**
  - `typescript/src/builds/material_augment_validator.ts`
  - `typescript/src/builds/material_augment_adapter.ts`
- **Checklist:**
  - [x] In `material_augment_validator.ts`: replace local `isPlainObject`, `isFiniteNumber`, `addError`, `addWarning` with `./build_validation_utils`.
  - [x] Replace `ensureAbilityRankMaps()` with `lookupManeuver` / `lookupSpell` from `./ability_index`.
  - [x] Replace local `PARHEAD_RE` loop with `splitParheadSections` from `@src/compiler/frontends`.
  - [x] In `material_augment_adapter.ts`: replace `ensureAbilityRankCache()` with `lookupManeuver` / `lookupSpell` from `./ability_index` and remove unused `allCombatStyles` / `allMysticSpheres` imports.
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/builds/material_augment_validator.ts src/builds/material_augment_adapter.ts; npm.cmd run typecheck; npx.cmd vitest run src/builds/materials_augments.test.ts src/builds/build_validator.test.ts --reporter=minimal`
- **Wave / Final Gate:** None
- **Model:** `inherit`

### Step 3: Separate `RawBuildDraft`, Split `build_validator.ts` & Deduplicate `build_normalizer.ts`
- **Contracts:** `§2.1, §2.2, §2.4, §2.5, §2.6`
- **Files:**
  - `typescript/src/builds/build_spec_types.ts`
  - `typescript/src/builds/build_normalizer.ts`
  - `typescript/src/builds/build_domain_validators.ts` [new]
  - `typescript/src/builds/build_validator.ts`
  - `typescript/src/builds/creature_to_build_spec.ts`
  - `typescript/src/builds/build_validator.test.ts`
  - `typescript/src/builds/creature_to_build_spec.test.ts`
- **Checklist:**
  - [x] Update `build_spec_types.ts` per `§2.5` (remove draft fields from `CharacterBuildSpec` / `BuildAbilities`; add `RawBuildAbilities`, `NormalizedBuildDraft`, `RawBuildDraft`, `ParseBuildResult`).
  - [x] Update `build_normalizer.ts` to use `build_validation_utils.ts` and `ability_index.ts`; remove duplicate `allCombatStyles`/`allMysticSpheres` caches and `isPlainObject`/`pushUniqueString`; re-export `lookupManeuverCanonicalName`/`lookupSpellCanonicalName` only if still needed (or update `creature_to_build_spec.ts` & `build_loader.ts` imports in Step 3/4).
  - [x] Update `creature_to_build_spec.ts` to return `NormalizedBuildDraft` (isolating `abilities.unmappedRaw` off `CharacterBuildSpec`) and reuse `pushUniqueString` + `ability_index.ts`.
  - [x] Create `build_domain_validators.ts` with `KNOWN_BASE_CLASS_MAP`, `ensureFeatMaps`, `validateBaseClass`, `validateArchetypes`, `validateFeats` (importing `COMPILED_FEATS` from `@src/compiler/lower/feat_passive_lower`), `validateEquipmentCore`, and `validateAbilitiesCore`.
  - [x] Slim `build_validator.ts` down to `validateNormalizedBuildSpec`, `parseBuildSpec`, `assertValidBuildSpec`, plus a 1-line transitional `export const validateBuildSpec = parseBuildSpec;` (removed in Step 4). Strip `unmappedEntries` and `abilities.unmappedRaw` from the returned `spec` clone after emitting `UNMAPPED_ROLL20_ENTRY` warnings.
  - [x] Update `build_validator.test.ts` (use `parseBuildSpec`, import `COMPILED_FEATS` from `@src/compiler/lower/feat_passive_lower`, type normalized assertions with `NormalizedBuildDraft`/`RawBuildDraft`) and `creature_to_build_spec.test.ts` (assert unmapped Roll20 items via `normalizeBuildSpec(exported)` + `UNMAPPED_ROLL20_ENTRY` diagnostics instead of `loaded.spec.unmappedEntries` / `loaded.spec.abilities.unmappedRaw`).
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/builds/build_spec_types.ts src/builds/build_normalizer.ts src/builds/build_domain_validators.ts src/builds/build_validator.ts src/builds/creature_to_build_spec.ts src/builds/build_validator.test.ts src/builds/creature_to_build_spec.test.ts; npm.cmd run typecheck; npx.cmd vitest run src/builds/build_validator.test.ts src/builds/creature_to_build_spec.test.ts --reporter=minimal`
- **Wave / Final Gate:** None
- **Model:** `inherit`

### Step 4: Unify `read_build_file.ts` & Fix `build_loader.ts` / `build_parity.ts` Parse Boundary
- **Contracts:** `§2.3, §2.6, §2.7, §2.8`
- **Files:**
  - `typescript/src/builds/build_validator.ts`
  - `typescript/src/builds/read_build_file.ts`
  - `typescript/src/builds/build_loader.ts`
  - `typescript/src/builds/build_parity.ts`
  - `typescript/src/builds/build_loader.test.ts`
- **Checklist:**
  - [x] Remove transitional `validateBuildSpec` alias from `build_validator.ts`.
  - [x] Rewrite `read_build_file.ts` per `§2.8` (delegates path/list/raw read to `build_file_paths.ts`, validates via `parseBuildSpec`, supports `throwOnError: false`).
  - [x] Update `build_loader.ts` per `§2.7`: remove `normalizeBuildSpec`/`validateBuildSpec` calls from `withBuiltCreature`; import canonical ability lookups from `./ability_index`; add `initialDiagnostics` threading and `loadRawBuild(raw, options)`.
  - [x] Update `build_parity.ts` to take a validated `CharacterBuildSpec` and pass it directly to `withBuiltCreature` twice (zero normalization/validation overhead).
  - [x] Update `build_loader.test.ts`: remove unused `fs` and `BUILDS_DIR` (fixes 2 lint errors), migrate invalid-class tests (`loadBuildSpec(invalidSpec)` / `bad_class`) to `loadRawBuild`, and assert non-null `spec` from `readBuildFile` (or use `loadBuildFile`).
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/builds/build_validator.ts src/builds/read_build_file.ts src/builds/build_loader.ts src/builds/build_parity.ts src/builds/build_loader.test.ts; npm.cmd run typecheck; npx.cmd vitest run src/builds/ --reporter=minimal`
- **Wave / Final Gate:** None
- **Model:** `inherit`

### Step 5: Migrate Script Callers (`balance_diagnostics.ts`, `simulate_fight.ts`, `audit_rules.ts`)
- **Contracts:** `§2.3, §2.8`
- **Files:**
  - `typescript/src/scripts/balance_diagnostics.ts`
  - `typescript/src/scripts/simulate_fight.ts`
  - `typescript/src/scripts/audit_rules.ts`
- **Checklist:**
  - [x] In `balance_diagnostics.ts`: replace `loadBuildsFromBuildGroup`'s manual `readdirSync`/sort loop with `readBuildGroup(buildGroup, { throwOnError: true })` and pass each validated `entry.spec!` to `loadBuildSpec(entry.spec!, { ...options, initialDiagnostics: entry.diagnostics })` (matches `HEAD`, which threw on `custom/*.json`); switch line 449 (`stockCharacterToBuildSpec(...)` → `NormalizedBuildDraft`) to `loadRawBuild`.
  - [x] In `simulate_fight.ts`: replace `loadBuildFromFile`'s manual `fs.readFileSync` + `JSON.parse` cast with `loadBuildFile(path.resolve(process.cwd(), filePath), { teamName, useCompiler: !legacy, throwOnError: false, strict: false })` (throws only if validation yields `spec: null`, preserving error behavior on invalid JSON/classes); switch line 109 (`stockCharacterToBuildSpec(...)` → `NormalizedBuildDraft`) to `loadRawBuild`. Leave the pre-existing unused `verbose` parameter at line 166 unchanged.
  - [x] In `audit_rules.ts`: delete local `resolveBuildFilePath` and `MinimalBuildSpec.abilities.cantrips`; import `resolveBuildFilePath` and `readRawBuildJson` from `@src/builds/build_file_paths` (zero `Creature` runtime import!). Preserve `cantrip` matching via `spellNames` (`!existingSpellKeys.has(buildAbilityUnitKey('spell', unit.name))`).
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/scripts/balance_diagnostics.ts src/scripts/simulate_fight.ts src/scripts/audit_rules.ts; npx.cmd vitest run src/scripts/audit_rules.test.ts src/scripts/balance_diagnostics.test.ts src/scripts/simulate_fight.test.ts --reporter=minimal`
- **Wave / Final Gate:** Paired with Step 6; Coordinator runs final gate below.
- **Model:** `inherit`

### Step 6: Clean Up Remaining Build Test Lint Errors & Add Targeted Unit Tests
- **Contracts:** `§2.1, §2.2, §2.3, §2.6, §2.8`
- **Files:**
  - `typescript/src/builds/outlier_builds.test.ts`
  - `typescript/src/builds/build_io_and_index.test.ts` [new]
- **Checklist:**
  - [x] In `outlier_builds.test.ts`: remove unused `fs`, `CharacterBuildSpec`, `OUTLIERS_DIR`, `BUILDS_DIR` (fixes remaining 4 `src/builds/*.test.ts` lint errors) and switch `readBuildFile(...).spec` calls cleanly to typed non-null specs (or `loadBuildFile`).
  - [x] Create `build_io_and_index.test.ts` covering:
    - `ability_index.ts`: trim + case-insensitive maneuver/spell/cantrip lookup (`rank: 0` for cantrips), unknown returns `null`.
    - `build_file_paths.ts`: `resolveBuildFilePath` (with/without `.json`, missing throws `/Build file not found/`), `listBuildGroupFiles('stock')` sorted.
    - `read_build_file.ts`: `readBuildFile('stock/fighter_11.json')` validates cleanly; `readBuildFile('custom/sevrin.json')` throws by default; `readBuildFile('custom/sevrin.json', { throwOnError: false })` returns `spec: null` with expected error diagnostics; `readBuildGroup('stock')` returns 5 valid builds.
    - `parseBuildSpec` / `loadBuildSpec`: `build_normalizer` runs once per `parseBuildSpec` call and `spec` returned by `parseBuildSpec` has no `rawArchetypes`, `unmappedEntries`, or `abilities.unmappedRaw`.
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/builds/outlier_builds.test.ts src/builds/build_io_and_index.test.ts; npx.cmd vitest run src/builds/outlier_builds.test.ts src/builds/build_io_and_index.test.ts --reporter=minimal`
- **Wave / Final Gate:**
  - Negative `rg` gates (run from repo root; expect 0 matches):
    - `rg -n "allCombatStyles|allMysticSpheres" typescript/src/builds --glob "!ability_index.ts" --glob "!compiler_adapter.ts" --glob "!*.test.ts"`
    - `rg -n "function (isPlainObject|isFiniteNumber|addError|addWarning|ensureManeuverIndex|ensureSpellIndex|ensureAbilityRankMaps|ensureAbilityRankCache)" typescript/src/builds --glob "!*.test.ts"`
    - `rg -n "\bvalidateBuildSpec\b" typescript/src`
    - `rg -n "PARHEAD_RE" typescript/src/builds`
    - `rg -n "export const COMPILED_FEATS" typescript/src/builds`
    - `rg -n "JSON\.parse\(" typescript/src/builds/read_build_file.ts typescript/src/scripts/audit_rules.ts typescript/src/scripts/simulate_fight.ts`
  - Verify gates (`typescript/`): `npm.cmd run verify -- --gates eol,feats-lock,typecheck,prettier-check` + `npx.cmd eslint "src/builds/**/*.ts" src/compiler/lower/feat_passive_lower.ts src/scripts/audit_rules.ts src/scripts/balance_diagnostics.ts src/scripts/simulate_fight.ts` (note: pre-existing `simulate_fight.ts:166` unused arg if untouched) + `npm.cmd run test`
- **Model:** `inherit`
