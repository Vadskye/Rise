# Reference Ledger: Analysis Script Improvements (Passive Archetype & Feat Auditing)

- **Status:** Completed (uncommitted changes on `f48d03a76`)
- **Plan Date:** 2027-01-01
- **Baseline `HEAD`:** `Rise` `36e28feae` (clean working tree; baseline `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` passed: 621 LF files, `feats-lock` OK with 89 feats / 428 features / 32 embedded abilities / `sha256=75ee0440953a`, 0 typecheck errors, 0 lint errors/warnings)
- **Summary:** Adds first-class support for passive-only archetype and feat auditing across `compileFeatFeature`, `composeBuildSpec`/`expandComponentCombinations`, `withLoadedBuild`, `formatBuildName`, `explain_character`, `run_benchmark_combats`, and a new `audit_passives.ts` diff-table script. Retain permanently even if the paired plan is later deleted.

---

## 1. Canonical Domain / Spec Citations

N/A — tooling/analysis-script enhancement with no rulebook mechanic changes. (The 22 newly excluded feat features are non-combat skill/crafting/social or item-dependent features already outside combat simulation scope.)

## 2. Grounded Codebase Snapshot (`HEAD`)

| File | Lines / Bytes | Key Symbols / Verified Behavior |
| --- | ---: | --- |
| `typescript/src/compiler/lower/feat_passive_lower.ts` | 445 lines | Checks `EXCLUDED_FEAT_FEATURE_KEYS`, `EXCLUDED_STAGE_5G1_FEAT_KEYS`, `EXCLUDED_STAGE_5G2B_FEAT_KEYS` at lines 348–352. No unified exclusion set for the remaining 12 feats. |
| `typescript/src/compiler/compile_build.ts` | 156 lines | `compileBuildUnits` calls `assertStrictCompileResult(compileFeatFeature(...))` unconditionally (even when `LoadBuildOptions.strict === false`). |
| `typescript/src/builds/build_loader.ts` | 535 lines | `LoadBuildOptions` (lines 42–50) lacks `passiveOnly`. `resolveFeatSubChoice` (line 97) is unexported and infers single-weapon `Weapon Focus` at lines 114–122. `combatState` applies `Battlerager` Rage at lines 346–365 (`-2 AD, -2 Ref`) and 474–485 (`+2 mundaneNonProjectileAccuracy`). |
| `typescript/src/builds/components/types.ts` | 60 lines / 2,222 B | `BuildComponentSelection` already has optional `feats?: readonly BuildFeatChoice[]`; lacks `isolateArchetypes`. |
| `typescript/src/builds/components/compose.ts` | 460 lines / 14,590 B | `resolveArchetypeTuple` (line 58) always pads unused slots from `STOCK_CLASS_PRESETS[baseClass].standardArchetypes`. `composeBuildSpec` starts at line 366; `listComponentOptions` at line 446. |
| `typescript/src/builds/components/combinations.ts` | 234 lines / 8,755 B | `expandComponentCombinations` supports `archetypes: 'all'` and `abilities: 'all'`, lacks `getAllFeatChoices()` and `isolateArchetypes`. |
| `typescript/src/builds/component_cli_args.ts` | 344 lines / 11,948 B | `registerComponentCliOptions` (line 33) lacks `--isolate-archetypes`; `parseComponentCombinationFlags` throws on `--feats "all"` (lines 238–242). |
| `typescript/src/combat/combat_types.ts` | 837 lines | `CombatActionSpec.sourceKind` union (lines 630–639): `'weapon' \| 'maneuver' \| 'spell' \| 'cantrip' \| 'default' \| 'elite_default' \| 'material' \| 'archetype' \| 'feat_feature'`. |
| `typescript/src/combat/benchmark/types.ts` | 134 lines / 3,836 B | `BenchmarkOptions` (lines 98–109) lacks `combatState` and `passiveOnly`. |
| `typescript/src/combat/benchmark/runner.ts` | 211 lines | `prepareBenchmarkRun` (lines 43–53) forwards options to `collectBenchmarkCellJobs`; `finalizeBenchmarkReport` (lines 74–86) constructs `BenchmarkReport`. Must forward `combatState` and `passiveOnly`. |
| `typescript/src/combat/benchmark/encounters.ts` | 498 lines / 15,178 B | Hardcodes `combatState: 'in_combat'` at lines 148, 349, 387, 394, 460. Calls `formatBuildName(entry.selection)` at line 455. |
| `typescript/src/combat/benchmark/report.ts` | 184 lines / 6,662 B | `formatBuildName` (lines 26–41) uses `BUILD_NAME_SEPARATOR = ' · '` and omits `feats` and isolation state. `formatAlignedMarkdownTable` (line 96) is exported for reuse. |
| `typescript/src/scripts/explain_character.ts` | 266 lines / 8,147 B | Defines local `parseCombatState` (line 92); stock character loading (lines 235–256) hardcodes `combatState: 'in_combat'`; lacks `--passive-only`. |
| `typescript/src/scripts/explain_character_formatters.ts` | 1,190 lines / 43,067 B | Defines duplicate local `getFeatSubChoice` at line 173 (sole caller: line 928 inside `formatCompilerSummaryLines`). |
| `typescript/src/scripts/run_benchmark_combats.ts` | 178 lines / 6,104 B | Lacks `--combat-state` and `--passive-only`. |

### Pre-Tested Negative `rg` Target

- `rg -n "getFeatSubChoice" typescript/src/scripts` currently matches **2 lines** (`explain_character_formatters.ts:173` and `:928`); target after Step 4 is **0 matches**.

### Exhaustive Non-Combat Feat Audit (`FEATS_DATA`: 89 feats, 428 features)

Across all 428 features tested via `compileFeatFeature(unit, { level: 21 })`, **406** return `'complete'` or `'excluded_non_combat'` and exactly **22 features across 12 feats** throw `StrictCompileError`:

| Feat | Failing Unit Keys | Count |
| --- | :--- | ---: |
| `Awareness Specialization` | `6:0`, `18:0` | 2 |
| `Craft Specialization` | `6:0`, `18:0` | 2 |
| `Creature Handling Specialization` | `6:0`, `6:1`, `18:0` | 3 |
| `Deception Specialization` | `6:1` | 1 |
| `Devices Specialization` | `6:0`, `18:0` | 2 |
| `Disguise Specialization` | `6:0`, `18:0` | 2 |
| `Legacy Item` | `1:0`, `6:0`, `12:0`, `18:0` | 4 |
| `Might Specialization` | `6:0`, `18:0` | 2 |
| `Perform Specialization` | `18:0` | 1 |
| `Persuasion Specialization` | `6:0` | 1 |
| `Sleight of Hand Specialization` | `6:0` | 1 |
| `Social Insight Specialization` | `18:0` | 1 |
| **Total** | | **22** |

## 3. Enforcement-Tier Decisions

| Concern / Invariant | Chosen Tier | Why This Tier |
| --- | --- | --- |
| All 89 feats compile without `StrictCompileError` | `ESLint/Type/Script/verify` (`corpus.test.ts`) | Fails CI deterministically if a future feat edit re-introduces an uncompiled feature. |
| Single-weapon `Weapon Focus` subChoice parity | Shared helper (`resolveFeatSubChoice` exported from `build_loader.ts`) | Eliminates duplicate logic between runtime loading and explainer reporting. |
| `--passive-only` strips only `'archetype'`/`'feat_feature'` actions | Typed `sourceKind` filter in `build_loader.ts` + unit test | Closed union on `CombatActionSpec.sourceKind` guarantees exhaustiveness and keeps `combatState` orthogonal. |
| `formatBuildName` backward compatibility | Unit tests in `benchmark.test.ts` | Keeps all 5 existing assertions passing verbatim when `feats`/`isolateArchetypes` are omitted. |

## 4. Replacement Equivalence Matrix

| Old (`X`) | New (`Y`) | Behavioral Diff / Edge Cases | Golden Snapshot / Parity Gate |
| --- | --- | --- | --- |
| Local `getFeatSubChoice` (`explain_character_formatters.ts:173`) | Exported `resolveFeatSubChoice` (`build_loader.ts:97`) | Identical when `feat.subChoice` is present; fixes false `missing subChoice` warning when `Weapon Focus` is auto-inferred on single-weapon builds. | New test in `explain_character.test.ts` + negative `rg` gate on `getFeatSubChoice`. |

## 5. Helper-Body & Cross-Ref Spot-Checks

- `withLoadedBuild(..., { strict: false })` (`build_loader.ts:276`): `strict: false` only governs `assertValidBuildSpec`, **not** `compileBuildUnits` (`compile_build.ts:64`), which always calls `assertStrictCompileResult`. Resolving the 22 keys as `excluded_non_combat` fixes sweeps without weakening strictness.
- `compatibility.ts:31,63`: Already skips `choice.archetype === 'Blank'` cleanly when checking archetype compatibility.
- `run_benchmark_combats.test.ts:121`: Asserts `expect(() => parseComponentCombinationFlags({ feats: 'all' }, [11])).toThrow(/--feats "all"/i);` — must be updated in Step 4.
- `benchmark.test.ts:105-160`: Asserts exact `formatBuildName` outputs without `feats` or `isolateArchetypes` — must continue passing untouched.
- `compose.test.ts:74-96`: Asserts `resolveArchetypeTuple` 2-arg padding behavior and duplicate/`>3` throws — default `isolate = false` keeps all assertions unchanged.
- `corpus.test.ts:423-440`: Tests `STAGE_5G1_FEATS` and `STAGE_5G2B_FEATS` separately; new all-89-feat sweep sits alongside them cleanly.

## 6. Prior-Art / Cross-Repo Pitfalls

N/A — no sibling repo or external reference subsystem.

## 7. Key Trade-Offs, Rejected Alternatives & Multi-Part Headroom

- **Decisions (confirmed via user quiz):**
  - `--passive-only` keeps `combatState: 'in_combat'` (Rage stays active) and strips only `'archetype'`/`'feat_feature'` actions, rather than forcing `combatState: 'baseline'`.
  - Both enhance existing CLIs **and** add dedicated `audit_passives.ts` (`npm.cmd run audit:passives`).
  - Classify the 22 failing features across 12 feats as `excluded_non_combat` in `feat_passive_lower.ts` rather than relaxing `compileBuildUnits` when `strict: false`.
  - Reuse `resolveFeatSubChoice` from `build_loader.ts` in `explain_character_formatters.ts`.
- **Multi-Part LOC Headroom:**
  - `feat_passive_lower.ts`: 445 → ~475 lines.
  - `explain_character_formatters.ts`: 1,190 → ~1,180 lines (removes duplicate helper).
  - `build_loader.ts`: 535 → ~548 lines.
  - `compose.ts`: 460 → ~470 lines.
  - `runner.ts`: 211 → ~217 lines.
  - `encounters.ts`: 498 → ~512 lines.
