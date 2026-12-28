# Stage 5h-a: Practical Compiler Cutover & Balance Readiness

> **Document Type:** Grounded sub-plan for the currently feasible subset of Stage `5h` in [rules_compiler_plan.md](file:///c:/kevin/github/Rise/.agent/planning/rules_compiler_plan.md). Enables default-on compiled builds and simulations for practical testing and balance evaluations **before** migrating the remaining `340` `unsupported_engine_gap` abilities, `2` fail-closed `fnLikeDelta` spells, and `53` deferred archetype/feat embedded blocks.
> **Companion Reference:** [rules_compiler_practical_cutover_reference.md](file:///c:/kevin/github/Rise/.agent/planning/rules_compiler_practical_cutover_reference.md) _(permanently retained ledger; omit from execution worker prompts by default)_.

---

## §0 Baseline, Session Protocol & Execution Plan

- **Verified `HEAD` (Rise):** `878f29252` (`spells_f`). Clean working tree prior to authoring this plan.
- **Verified baseline gate:** `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` (from `typescript/`):
  - `eol`: PASS (`546` checked files use LF)
  - `feats-lock`: PASS (`89` feats, `428` features, `32` embedded abilities, `sha256=f68c42d9a830`)
  - `typecheck`: PASS (`0` errors on `tsconfig.json` & `tsconfig.test.json`)
  - `lint`: PASS (`0` errors, `0` warnings)
- **Verified corpus baseline (`audit:rules -- --stats`):**
  - `maneuver`: `302/302` parsed (`300` complete, `1` escapeHatch, `1` engineGap)
  - `cantrip`: `11/11` parsed (`5` complete, `0` escapeHatch, `6` engineGap)
  - `spell`: `913/915` parsed (`579` complete, `1` escapeHatch, `333` engineGap, `2` failed: `amnesiac charm`, `deep earthen anchor`, `0` unparsedClause)
  - `archetype`: `65/65` (`456` rows, `8/8` sub-choices); `feat_feature`: `77/77` (`337` combat rows); `material`: `15/15`; `augment`: `51/51`.
- **Verified cutover diagnostic (`useCompiler: true` on `HEAD`):**
  - `8/8` starter/outlier builds load without throwing (`stock_fighter_11.json` and `stock_wizard_11.json` emit `4` verified `.tex`-wins `PARITY_MISMATCH` warnings each).
  - `33/33` stock characters (`11` classes × levels `2, 11, 20`) load without throwing (`8` clean, `25` with `.tex`-wins `PARITY_MISMATCH` warnings).
- **Session & stop-and-flag rules:**
  - Never read or rewrite `creature.ts` or `sheet_worker.ts` whole.
  - Keep `typescript/src/compiler/` strictly pure and acyclic (`typescript/eslint.config.mjs`). Add **0** new compiler modules (`MODULE_MAP.md` and `skill_map.test.ts` stay unchanged).
  - Do **not** delete `parse_attack_effect.ts`, `parse_archetype_active_ability.ts`, `applyArchetypeActiveAbilities()`, or `*Modifiers()` in this plan (all remain required as fallback/oracle until Stage `5h-b`).
  - Do **not** modify `martial_parity.test.ts`, `caster_parity.test.ts`, `species_parity.test.ts`, or `build_parity.ts` (all already pass explicit `useCompiler: false` / `useCompiler: true`).
  - Toggle checkboxes deterministically with `npm.cmd run plan:check`. Omit `*_reference.md` from execution worker prompts. Workers return `<= 15` lines and never start the next wave.

### Execution Plan (`Coordinator` vs. `Worker`)

- **`inline`:** Execute directly in this session; run the listed gate before advancing.
- **`subagent`:** Dispatch via `invoke_subagent` with only the step's checklist, listed `§2` contracts, and Worker Gate.
- **`parallel`:** Dispatch listed steps concurrently (strictly disjoint files). Coordinator runs static gate post-wave.

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1 | `inline` | — | — | `inherit` | targeted + `typecheck,lint` |
| 2 | Step 2 | `inline` | Wave 1 | — | `inherit` | targeted + `typecheck,lint` |
| 3 | Step 3, Step 4 | `parallel` | Wave 2 | Yes (`scripts/` vs `builds/*.test.ts`) | `inherit` | Worker: targeted; Wave: `typecheck,lint` |
| 4 | Step 5 | `inline` | Wave 3 | — | `inherit` | smoke CLI + full `npm.cmd run verify` |

---

## §1 Goal, Non-Goals & High-Level Design

### Goal

Make the Rise rules compiler the **default execution path** for `loadBuildSpec()` and `simulate_fight.ts` (`--buildN` and stock-character `--teamN`) with **zero crashes on unmigrated spells** and **explicit compiled / fallback / dropped reporting**, while keeping legacy parsers and `*Modifiers()` strictly as runtime fallbacks and regression oracles.

### Measurable Acceptance Criteria

1. `compileBuildUnits()` stays strictly fail-closed by default (`actionMode?: 'strict' | 'fallback'`), and in `'fallback'` mode collects every non-complete active ability (`unsupported_engine_gap` or `unsupported`) into `CompiledBuildIR.actionFallbacks` without throwing `StrictCompileError` while keeping archetypes, feats, materials, and augments fail-closed.
2. `loadBuildSpec()` defaults to `useCompiler: true`, runs `compileBuildUnits` with `actionMode: 'fallback'`, keeps `parseAttackEffect` as the fallback inside `mergeCompiledActions`, emits `COMPILER_ACTION_FALLBACK` or `COMPILER_ACTION_DROPPED` warnings for every fallback entry (inspected **before** `mergeCompiledActions`), and returns `LoadedBuild.compileSummary`.
3. `simulate_fight.ts` runs compiled by default for both `--buildN` and stock-character `--teamN` (without spurious legacy `PARITY_MISMATCH` warnings), keeps monster `--teamN` on `buildSnapshotForCreature`, adds `--legacy` opt-out for A/B comparisons, and prints a concise compiler coverage line.
4. Legacy-vs-compiled parity suites (`martial_parity`, `caster_parity`, `species_parity`, `diffCompiledVsLegacyBuild`) remain intact and pass unchanged; `creature_to_build_spec.test.ts` and `starter_builds.test.ts` preserve legacy snapshot round-trip checks with explicit `useCompiler: false` and add default-compiled assertions.
5. Full `npm.cmd run verify` passes, and both compiled-default and `--legacy` `simulate_fight` smoke runs exit `0`.

### Non-Goals

- Implementing engine hooks for the `340` `unsupported_engine_gap` abilities or fixing the `2` fail-closed `fnLikeDelta` spells (`amnesiac charm`, `deep earthen anchor`).
- Wiring the `53` deferred archetype/feat embedded blocks or removing `applyArchetypeActiveAbilities()` / `parse_archetype_active_ability.ts`.
- Deleting `*Modifiers()`, `parse_attack_effect.ts`, or migrating the `11` `stock_characters/*.ts` files.
- Modifying `debug_stock_combat.ts` (remains an ad-hoc legacy debug script until `5h-b`).

### Why This Design

- **Why `actionMode: 'fallback'` in `compileBuildUnits` instead of `try/catch` in `build_loader.ts`:** Catching `StrictCompileError` around the whole build would abort on the first gap spell and lose all remaining compiled actions. Handling `actionUnits` per-unit in `compileBuildUnits` keeps strict fail-closed semantics for unit tests and `corpus.test.ts`, keeps archetypes/feats/materials/augments strict (already `100%` compiled), and collects every fallback record cleanly in one pass.
- **Why inspect pre-merge `snapshot.actions` for `fallback` vs `dropped`:** `mergeCompiledActions()` preserves any action already produced by `buildSnapshotForCreature()` (`parseAttackEffect`). Comparing each `ActionFallbackIR.name` against pre-merge `snapshot.actions` (lowercased, trimmed) distinguishes actions still simulated by legacy regex (`COMPILER_ACTION_FALLBACK`) from actions truly omitted (`COMPILER_ACTION_DROPPED`).
- **Why `stockCharacterToBuildSpec(stock, name)` omits `includeSheetSnapshot` in `simulate_fight.ts`:** Stock characters originate from legacy `*Modifiers()`, which carries `25/33` verified `.tex`-wins stat drifts. Omitting `sheetSnapshot` avoids polluting `--teamN --strict` balance runs with known legacy-drift warnings.

### Risks & Rollback

- **Risk:** Callers using `loadBuildSpec(raw, { strict: true })` against builds containing `.tex`-wins drift or gap spells will now throw on `PARITY_MISMATCH` / `COMPILER_ACTION_FALLBACK` / `COMPILER_ACTION_DROPPED`. **Mitigation:** Audited all `loadBuildSpec` callers on `HEAD`; only `starter_builds.test.ts:115` and `creature_to_build_spec.test.ts:56` pass `strict: true` (updated in Step 4).
- **Risk:** Silent omission of `Elite Cleanse` from `compileSummary` (added directly via `creature.addManeuver('Elite Cleanse')` in `build_loader.ts:276` rather than `spec.abilities.maneuvers`). **Mitigation:** Documented in reference ledger; `Elite Cleanse` continues through `parseAttackEffect` until `5h-b`.
- **Rollback:** Pass `{ useCompiler: false }` to `loadBuildSpec()` or `--legacy` to `simulate_fight.ts`; zero destructive deletions occur in `5h-a`.

---

## §2 Concrete Contracts

### §2.1 Pure Fallback IR & Result (`typescript/src/compiler/lower/ir.ts`, `action_lower.ts`, `compile_build.ts`)

```ts
// ir.ts — add imports from '@src/compiler/types': CompileReasonCode, CompileStatus, CorpusKind
export interface ActionFallbackIR {
  readonly corpus: CorpusKind;
  readonly unitKey: string;
  readonly name: string;
  readonly status: Exclude<CompileStatus, 'complete' | 'excluded_non_combat'>;
  readonly reasonCode: CompileReasonCode;
  readonly message: string;
}

// Add optional field on CompiledBuildIR (omitted when empty; materials/augments remain []):
export interface CompiledBuildIR {
  readonly passives: readonly CompiledPassiveIR[];
  readonly actions: readonly CompiledActionIR[];
  readonly materials?: readonly CompiledMaterialIR[];
  readonly augments?: readonly CompiledAugmentIR[];
  readonly escapeHatchUnitKeys: readonly string[];
  readonly excludedUnitKeys: readonly string[];
  readonly actionFallbacks?: readonly ActionFallbackIR[];
}
```

```ts
// action_lower.ts
export type ActiveAbilityCompileResult =
  | { readonly ok: true; readonly action: CompiledActionIR }
  | {
      readonly ok: false;
      readonly result: LowerResult<CompiledActionIR>;
      readonly fallback: ActionFallbackIR;
    };

export function compileActiveAbilityResult(
  unit: IntermediateUnit,
  options?: {
    readonly escapeHatches?: EscapeHatchRegistry;
    readonly rank?: number;
    readonly level?: number;
  },
): ActiveAbilityCompileResult;
```

```ts
// compile_build.ts — add optional field on BuildCompileInput:
readonly actionMode?: 'strict' | 'fallback'; // defaults to 'strict'
```

- When `!parsed.ok`, `compileActiveAbilityResult` sets `status: 'unsupported'`, `reasonCode: parsed.reasonCode`, `message: parsed.message`, and constructs `result` via `failActionResult(...)`.
- When `lowered.status === 'excluded_non_combat'`, throw an invariant `Error` (`Unexpected excluded_non_combat status for active ability "${unit.unitKey}"`) so TypeScript narrows `lowered.status` to `Exclude<CompileStatus, 'complete' | 'excluded_non_combat'>`.
- When `lowered.status !== 'complete'`, `compileActiveAbilityResult` sets `status: lowered.status`, `reasonCode: lowered.diagnostics[0]?.reasonCode ?? 'UNPARSED_CLAUSE'`, `message: lowered.diagnostics.map((d) => `${d.reasonCode}${d.clauseText ? ` (${d.clauseText})` : ''}`).join('; ') || `${unit.unitKey} returned ${lowered.status}``.
- If `lowered.status === 'complete'` without `lowered.output`, still throws `Error` (invariant preserved).
- `compileActiveAbility()` delegates directly to `compileActiveAbilityResult()`: on `!res.ok`, calls `assertStrictCompileResult(res.result)` (identical `StrictCompileError` behavior).
- In `compileBuildUnits()`: `archetypeUnits`, `featUnits`, `materialEntries`, and `augmentUnits` always stay strict. When `actionMode === 'fallback'`, `actionUnits` collects `!res.ok` into `actionFallbacks` instead of throwing; `actionFallbacks` is included on the returned `CompiledBuildIR` only when `actionFallbacks.length > 0`.

### §2.2 Build Diagnostics & Summary (`typescript/src/builds/build_spec_types.ts`, `build_loader.ts`)

```ts
// build_spec_types.ts — add to BuildDiagnostic['code'] union:
| 'COMPILER_ACTION_FALLBACK'
| 'COMPILER_ACTION_DROPPED'

export interface BuildCompileSummary {
  readonly compiledActions: number; // compiled.actions.length (actionUnits + archetype/feat embedded, incl. escape hatches; excludes material embeddedAction & Elite Cleanse)
  readonly fallbackActions: number; // actionFallbacks present in pre-merge non-default/non-weapon snapshot.actions
  readonly droppedActions: number;  // actionFallbacks absent from pre-merge non-default/non-weapon snapshot.actions
  readonly escapeHatchUnitKeys: readonly string[];
  readonly excludedUnitKeys: readonly string[];
}

// Add optional field on LoadBuildOptions (in build_loader.ts):
readonly actionMode?: 'strict' | 'fallback'; // defaults to 'strict' in withBuiltCreature, 'fallback' in loadBuildSpec

// Add optional field on LoadedBuild (populated whenever useCompiler is true):
export interface LoadedBuild {
  spec: CharacterBuildSpec;
  snapshot: CombatantSnapshot;
  diagnostics: BuildDiagnostic[];
  parityDiffs: ParityDiffEntry[];
  compileSummary?: BuildCompileSummary;
}
```

- In `build_loader.ts`:
  - `withBuiltCreature`: `const useCompiler = options.useCompiler ?? true;` and `const actionMode = options.actionMode ?? 'strict';` — pass `actionMode` to `compileBuildUnits({ ...extractBuildCompileInput(typedSpec), actionMode })`. Direct `withBuiltCreature()` callers (`build_parity.ts`, `*_parity.test.ts`) stay strict fail-closed and never silently swallow fallback records.
  - `loadBuildSpec`: pass `{ ...options, actionMode: options.actionMode ?? 'fallback' }` to `withBuiltCreature()`.
  - **Before** calling `mergeCompiledActions`, build `const legacyActionNames = new Set(snapshot.actions.filter((a) => a.sourceKind !== 'default' && a.sourceKind !== 'elite_default' && a.sourceKind !== 'weapon').map((a) => a.name.trim().toLowerCase()));`. For each `fb` of `compiled.actionFallbacks ?? []`:
    - If `legacyActionNames.has(fb.name.trim().toLowerCase())`: increment `fallbackActions` and push `{ severity: 'warning', code: 'COMPILER_ACTION_FALLBACK', path: fb.unitKey, message: \`${fb.name} fell back to legacy parser (${fb.status}: ${fb.reasonCode}): ${fb.message}\` }`.
    - Else: increment `droppedActions` and push `{ severity: 'warning', code: 'COMPILER_ACTION_DROPPED', path: fb.unitKey, message: \`${fb.name} dropped (no compiler or legacy action; ${fb.status}: ${fb.reasonCode}): ${fb.message}\` }`.
  - Duplicate entries in `spec.abilities.maneuvers` / `spells` are not deduplicated by `build_validator.ts`, so duplicates would emit duplicate fallback warnings and counts (known behavior).
  - Populate `compileSummary` on the returned `LoadedBuild` whenever `compiled` is defined.
  - Note: `escapeHatch` abilities (`maneuver:two-weapon rend`, `spell:delayed fireball`) return `ok: true` from `compileActiveAbilityResult`, so they count in `compiledActions` and `escapeHatchUnitKeys` (never in `fallbackActions` or `droppedActions`).

### §2.3 `simulate_fight.ts` CLI & Helpers (`typescript/src/scripts/simulate_fight.ts`)

- Add CLI option: `.option('--legacy', 'Use legacy *Modifiers() and regex-only action parsing')`.
- Export pure helpers (for unit testing in `simulate_fight.test.ts`):
  ```ts
  export function formatCompileSummary(summary: BuildCompileSummary): string;
  // e.g. "Compiler: 6 compiled, 1 fallback, 0 dropped (1 escape hatch)"
  // Pluralize "escape hatch" / "escape hatches"; omit parenthetical when escapeHatchUnitKeys.length === 0.

  export interface ResolvedSide {
    readonly displayName: string;
    readonly snapshot: CombatantSnapshot;
    readonly loaded?: LoadedBuild;
    readonly isMonster?: boolean;
  }

  export function resolveSideSnapshot(params: {
    readonly sideLabel: string;
    readonly buildPath?: string;
    readonly teamName?: string;
    readonly stock: StockCharacters | null;
    readonly legacy: boolean;
  }): ResolvedSide;
  ```
- Routing rules in `resolveSideSnapshot`:
  1. `buildPath` set → read JSON, call `loadBuildSpec(rawJson, { teamName: sideLabel, throwOnError: false, strict: false, useCompiler: !legacy })`.
  2. `teamName` set, `!legacy`, `stock?.hasCharacter(teamName)` → call `stockCharacterToBuildSpec(stock, teamName)` (no `includeSheetSnapshot`) → `loadBuildSpec(spec, { teamName: sideLabel, throwOnError: false, strict: false, useCompiler: true })`.
  3. `teamName` set, `!legacy`, not a stock character (monster) → wrap `cloneMonster(teamName)` in `try/catch` throwing ``Could not find character or monster named "${teamName}"`` (preserving existing `resolveCreature()` error message); return `buildSnapshotForCreature(monster, sideLabel)` with `isMonster: true`. Callers must invoke `loadAllMonsters()` beforehand (already called in `main()` when `!build1 || !build2`).
  4. `teamName` set, `legacy` → `buildSnapshotForCreature(resolveCreature(teamName, stock!), sideLabel)`.
- In `main()`: run `CombatScenario.fromSnapshots(...)` whenever `Boolean(build1 || build2 || !legacy)`. Whenever `side.loaded` is defined, run `formatDiagnostics`, `formatParityDiffs`, log `formatCompileSummary(side.loaded.compileSummary)` if present, and accumulate `hasErrors`/`hasWarnings` (so `--strict` applies uniformly to both `--buildN` and compiled stock `--teamN`, while `--team1 --team2 --legacy --strict` remains a no-op with no `LoadedBuild` diagnostics). Keep `new CombatScenario([...])` only when both teams use `--teamN` **and** `--legacy` is set. When `isMonster` is true, log `[${sideLabel}: ${displayName}] Monster: snapshot only (no BuildSpec).`.

---

## §3 Ordered Implementation Steps

### Step 1: Add Pure Fallback-Reporting Action Mode (`compile_build.ts`)

- **Contracts:** `§2.1`
- **Files:** `typescript/src/compiler/lower/ir.ts`, `typescript/src/compiler/lower/action_lower.ts`, `typescript/src/compiler/compile_build.ts`, `typescript/src/compiler/lower/action_lower.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/compiler/lower/ir.ts src/compiler/lower/action_lower.ts src/compiler/compile_build.ts src/compiler/lower/action_lower.test.ts; npx.cmd vitest run src/compiler/lower/action_lower.test.ts src/compiler/corpus.test.ts src/compiler/skill_map.test.ts; npm.cmd run verify -- --gates typecheck,lint`
- **Checklist:**
  - [x] Add `ActionFallbackIR` and optional `actionFallbacks?: readonly ActionFallbackIR[]` to `typescript/src/compiler/lower/ir.ts`.
  - [x] Extract `compileActiveAbilityResult()` in `typescript/src/compiler/lower/action_lower.ts` and delegate `compileActiveAbility()` through it (preserving exact `StrictCompileError` behavior and `complete`-without-`output` guard).
  - [x] Add `actionMode?: 'strict' | 'fallback'` to `BuildCompileInput` in `typescript/src/compiler/compile_build.ts`; keep default `'strict'`, keep archetype/feat/material/augment units strict in both modes, and collect non-complete `actionUnits` into `actionFallbacks` (omitting field when empty) in `'fallback'` mode.
  - [x] Add unit tests in `typescript/src/compiler/lower/action_lower.test.ts` verifying: (a) `compileActiveAbilityResult` on a complete ability, an `unsupported_engine_gap` spell (`spell:time stop`), and an unparsed spell (`spell:amnesiac charm`); (b) `compileBuildUnits` throws `StrictCompileError` by default / `'strict'` and returns `actionFallbacks` in `'fallback'` mode without throwing; (c) escape-hatch ability (`spell:delayed fireball`) reports `ok: true` with `escapeHatch: true` and does not enter `actionFallbacks`.

### Step 2: Default `useCompiler: true` & Emit Fallback Diagnostics in `build_loader.ts`

- **Contracts:** `§2.2`
- **Files:** `typescript/src/builds/build_spec_types.ts`, `typescript/src/builds/build_loader.ts`, `typescript/src/builds/build_loader.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/builds/build_spec_types.ts src/builds/build_loader.ts src/builds/build_loader.test.ts; npx.cmd vitest run src/builds/build_loader.test.ts src/builds/static_passives.test.ts src/builds/materials_augments.test.ts; npm.cmd run verify -- --gates typecheck,lint`
- **Checklist:**
  - [x] Add `'COMPILER_ACTION_FALLBACK' | 'COMPILER_ACTION_DROPPED'` to `BuildDiagnostic['code']`, define `BuildCompileSummary`, and add `compileSummary?: BuildCompileSummary` to `LoadedBuild` in `typescript/src/builds/build_spec_types.ts`.
  - [x] Add `actionMode?: 'strict' | 'fallback'` to `LoadBuildOptions`, flip `useCompiler` default to `true` in `withBuiltCreature()` (with `actionMode` defaulting to `'strict'`), and have `loadBuildSpec()` pass `actionMode: options.actionMode ?? 'fallback'` in `typescript/src/builds/build_loader.ts`.
  - [x] Inspect pre-merge non-default/non-weapon `snapshot.actions` (lowercased trimmed `name`) against `compiled.actionFallbacks`, emit `COMPILER_ACTION_FALLBACK` or `COMPILER_ACTION_DROPPED` warnings with the `§2.2` message template, and populate `compileSummary` on `LoadedBuild` whenever `compiled` is defined.
  - [x] Add tests in `typescript/src/builds/build_loader.test.ts` proving: (a) omitting `useCompiler` uses the compiler by default (e.g. `outlier_buff_stacking_caster.json` has `Arcane Surge`, `Haste`, `Fire Shield`); (b) a build with `'Windblade'` (`unsupported_engine_gap`, covered by `parseAttackEffect` → `COMPILER_ACTION_FALLBACK`) and `'Amnesiac Charm'` (unparsed, `parseAttackEffect` returns `null` → `COMPILER_ACTION_DROPPED`) loads without throwing when `strict: false`, emits both warnings, and matches `compileSummary` counts exactly; (c) `strict: true` throws on those warnings; (d) an escape-hatch ability (`Delayed Fireball`) counts in `compiledActions` and `escapeHatchUnitKeys` only; (e) `withBuiltCreature(..., { useCompiler: true })` stays fail-closed by default (throws `StrictCompileError` on `'Windblade'`).
  - _(Expected intermediate state: `starter_builds.test.ts:115` and `creature_to_build_spec.test.ts:56` fail on `strict: true` until Step 4 completes.)_

### Step 3: Wire `simulate_fight.ts` to Compiler Default with `--legacy` Opt-Out

- **Contracts:** `§2.3`
- **Files:** `typescript/src/scripts/simulate_fight.ts`, `typescript/src/scripts/simulate_fight.test.ts` (new)
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/scripts/simulate_fight.ts src/scripts/simulate_fight.test.ts; npx.cmd vitest run src/scripts/simulate_fight.test.ts`
- **Checklist:**
  - [x] Add `--legacy` option, exported `formatCompileSummary()`, and exported `resolveSideSnapshot()` in `typescript/src/scripts/simulate_fight.ts` following `§2.3` routing rules.
  - [x] Update `main()` to use `CombatScenario.fromSnapshots()` whenever `!legacy || build1 || build2`, print compiler summary / monster snapshot notice per side, and preserve `new CombatScenario([...])` strictly for `--team1 --team2 --legacy`.
  - [x] Add `typescript/src/scripts/simulate_fight.test.ts` (calling `loadAllMonsters()` in setup) covering: (a) `formatCompileSummary` with `0`, `1`, and `2` escape hatches; (b) stock character (`Fighter 11`) with `legacy: false` returns `loaded.compileSummary` and `0` `PARITY_MISMATCH` warnings; (c) stock character with `legacy: true` returns `loaded: undefined`; (d) monster (`'Goblin Skirmisher'`) returns `isMonster: true` without throwing, and unknown name throws `Could not find character or monster named "..."`; (e) `--buildN` JSON path uses compiler by default and respects `legacy: true`.

### Step 4: Align Round-Trip & Starter Build Tests (Preserve Parity Oracles)

- **Contracts:** `§1` Criteria #4
- **Files:** `typescript/src/builds/creature_to_build_spec.test.ts`, `typescript/src/builds/starter_builds.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/builds/creature_to_build_spec.test.ts src/builds/starter_builds.test.ts; npx.cmd vitest run src/builds/creature_to_build_spec.test.ts src/builds/starter_builds.test.ts src/builds/martial_parity.test.ts src/builds/caster_parity.test.ts src/builds/species_parity.test.ts`
- **Checklist:**
  - [x] In `typescript/src/builds/creature_to_build_spec.test.ts`, pass `{ useCompiler: false, strict: true }` on the legacy `stockCharacterToBuildSpec` round-trip check, and add a compiled-default check confirming all `33` stock cases (`11` classes × levels `2, 11, 20`) load cleanly with default `useCompiler: true` (`0` errors, only `PARITY_MISMATCH` / `COMPILER_ACTION_FALLBACK` / `COMPILER_ACTION_DROPPED` warnings if any).
  - [x] In `typescript/src/builds/starter_builds.test.ts`, keep legacy `sheetSnapshot` strict check explicitly passing `{ useCompiler: false, strict: true }` for stock baselines, and assert default `loadBuildSpec(raw, { throwOnError: false })` (omitting `useCompiler`) matches `EXPECTED_STAT_DELTAS` on `stock_fighter_11.json` / `stock_wizard_11.json` (`PARITY_MISMATCH`) and loads all `4` outlier builds with `0` errors and defined `compileSummary`.
  - [x] Confirm `martial_parity.test.ts`, `caster_parity.test.ts`, and `species_parity.test.ts` pass untouched.

### Step 5: Smoke CLI, Docs Sync & Full Verification Gate

- **Contracts:** `§1` Criteria #1–5
- **Files:** `.agent/planning/rules_compiler_plan.md`, `.agent/planning/combat_simulator_roadmap.md`, `.agent/planning/rules_compiler_practical_cutover_reference.md`
- **Wave / Final Gate:** `Set-Location typescript; npm.cmd run simulate_fight -- --team1 "Fighter 11" --team2 "Wizard 11" --iterations 25 --seed 1; npm.cmd run simulate_fight -- --team1 "Fighter 11" --team2 "Wizard 11" --iterations 25 --seed 1 --legacy; npm.cmd run verify`
- **Checklist:**
  - [x] Verify both compiled-default and `--legacy` `simulate_fight` smoke runs exit `0` and print expected summary lines (compiled shows `Compiler: ...`; `--legacy` omits it).
  - [x] Sync `.agent/planning/rules_compiler_plan.md` §0 tracker (`5h-a` **Done**, `5h-b` pending) and `.agent/planning/combat_simulator_roadmap.md` Phase 5 status note; mark `rules_compiler_practical_cutover_reference.md` `Status: Completed (<commit>)` and tick plan checkboxes with `npm.cmd run plan:check`.
  - [x] Run full `npm.cmd run verify` (in `typescript/`) and confirm all default gates pass (`eol,feats-lock,typecheck,lint,prettier-check,test,validate:stamina,validate:monsters`).
