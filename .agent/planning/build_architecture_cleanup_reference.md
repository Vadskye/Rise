# Reference Ledger: Build Parsing & Loading Architecture Cleanup

- **Status:** Draft
- **Plan Date:** 2026-12-29
- **Baseline `HEAD`:** `Rise` `998cf5c4d8e28a7a8f5257a2aac13dc88f151000` (`fix remaining tests`); clean working tree; pre-existing lint failures verbatim:
  - `src/builds/build_loader.test.ts:1:13` (`fs` unused), `:15:7` (`BUILDS_DIR` unused)
  - `src/builds/outlier_builds.test.ts:1:13` (`fs` unused), `:16:10` (`CharacterBuildSpec` unused), `:21:7` (`OUTLIERS_DIR` unused), `:22:7` (`BUILDS_DIR` unused)
  - `src/combat/combat_scenario.ts:237:11` (`seed` unused) — out of scope
  - `src/combat/random_seed.ts:2:21` (`Math.random()` restricted syntax) — out of scope
  - `src/scripts/run_benchmark_combats.ts:6:3` (`DEFAULT_LEVELS` unused) — out of scope
  - `src/scripts/simulate_fight.ts:166:3` (`verbose` unused) — out of scope
- **Summary:** Standalone ledger documenting duplicated helpers/indexes, `COMPILED_FEATS` equivalence, build JSON fixture validation state, `audit_rules.ts` purity constraint, and design trade-offs for cleaning up `typescript/src/builds/`. Retain permanently even if the paired plan is later deleted.

---

## 1. Canonical Domain / Spec Citations

N/A — this is a pure TypeScript module-architecture cleanup with zero game-mechanics or `.tex` rule changes.

## 2. Grounded Codebase Snapshot (`HEAD`)

| File | Lines / Bytes | Key Symbols / Verified Behavior |
| --- | ---: | --- |
| `typescript/src/builds/read_build_file.ts` | 16 lines / 832 B | `DEFAULT_BUILDS_DIR`, `readBuildFile` (unchecked `as CharacterBuildSpec` cast with `TODO`) |
| `typescript/src/builds/build_spec_types.ts` | 210 lines / 6,884 B | `CharacterBuildSpec` (contains Roll20 draft fields `rawArchetypes`, `unmappedEntries`), `BuildAbilities` (contains `unmappedRaw`), `LoadedBuild`, `BuildDiagnostic` |
| `typescript/src/builds/build_normalizer.ts` | 140 lines / 5,125 B | `ensureManeuverIndex`, `ensureSpellIndex`, `isPlainObject`, `pushUniqueString`, `normalizeBuildSpec` |
| `typescript/src/builds/build_validator.ts` | 685 lines / 21,207 B | Hardcoded 77-entry `COMPILED_FEATS`, `KNOWN_BASE_CLASS_MAP`, `ensureFeatMaps`, `isPlainObject`, `isFiniteNumber`, `addError`, `addWarning`, `validateBuildSpec` (re-calls `normalizeBuildSpec`), `assertValidBuildSpec` |
| `typescript/src/builds/material_augment_validator.ts` | 428 lines / 15,017 B | Duplicate `isPlainObject`, `isFiniteNumber`, `addError`, `addWarning`, `ensureAbilityRankMaps`, local `PARHEAD_RE`, `lookupMaterial`, `lookupDragonType`, `validateSpecialMaterials`, `validateAugments` |
| `typescript/src/builds/material_augment_adapter.ts` | 594 lines / 20,959 B | Duplicate `ensureAbilityRankCache` (called only at line 541); already imports `splitParheadSections` from `@src/compiler/frontends` |
| `typescript/src/builds/build_loader.ts` | 404 lines / 14,733 B | `withBuiltCreature(raw: unknown, ...)` (normalizes + validates every call), `loadBuildSpec(spec: CharacterBuildSpec, ...)` |
| `typescript/src/builds/build_parity.ts` | 389 lines / 14,799 B | `diffCompiledVsLegacyBuild(raw: CharacterBuildSpec, ...)` calls `withBuiltCreature` twice (4× normalize, 2× validate per diff) |
| `typescript/src/builds/creature_to_build_spec.ts` | 252 lines / 8,331 B | Emits `abilities.unmappedRaw` when non-empty; local `pushUnique`; imports `lookup*CanonicalName` from `build_normalizer.ts` |
| `typescript/src/scripts/balance_diagnostics.ts` | 700 lines | `loadBuildsFromBuildGroup` (line 632) manually calls `readdirSync`, filters `.json`, sorts, and loops `readBuildFile` |
| `typescript/src/scripts/simulate_fight.ts` | 314 lines | `loadBuildFromFile` (line 77) bypasses `readBuildFile`, casts `JSON.parse(rawText)` to `CharacterBuildSpec` |
| `typescript/src/scripts/audit_rules.ts` | 1,637 lines | Lines 3–4 mandate no runtime import of `archetype_registry.ts` / `Creature`; defines local `MinimalBuildSpec` (with nonexistent `abilities.cantrips`), `resolveBuildFilePath` (line 412), and `loadMinimalBuildSpec` (line 429) |
| `typescript/src/character_sheet/sheet_worker.ts` | 3,795 lines | Line 3772 emits untyped `{ ..., rawArchetypes, abilities: { maneuvers: [], spells: [], unmappedRaw } }` JSON string |

### Symmetric Set Diffs

| Set A | Set B | `A ∩ B` | `A \ B` | `B \ A` |
| --- | --- | ---: | --- | --- |
| `COMPILED_FEATS` (`build_validator.ts:69`) | `STAGE_5C_FEATS ∪ STAGE_5G1_FEATS ∪ STAGE_5G2B_FEATS` (`feat_passive_lower.ts:34,51,133`) | 77 | `[]` | `[]` |

### Corpus Validation Audit (`typescript/data/builds/`, 15 JSON files)

| Group | Files | Validation Result on `HEAD` |
| --- | ---: | --- |
| `stock/` | 5 (`barbarian_11`, `cleric_11`, `fighter_11`, `rogue_11`, `wizard_11`) | All 5 valid (`errors=0, warnings=0`) |
| `outliers/` | 7 (`augment_dual_stacker`, `buff_stacking_caster`, `crit_explosion_striker`, `diamondsteel_crit_striker`, `dual_strike_stacker`, `stamina_burst`, `stamina_mighty_burst`) | All 7 valid (`errors=0, warnings=1..3`) |
| `custom/` | 3 (`loonette`, `sevrin`, `stanky`) | All 3 fail validation (`spec=NULL`): `loonette` (1 `UNKNOWN_ARMOR`), `sevrin` (7 errors: feat casing, armor, weapons), `stanky` (7 errors: free-text feats, armor, shield, weapons). All 3 contain `rawArchetypes` and `abilities.unmappedRaw`. |

### Pre-Tested Negative `rg` Matches on `HEAD`
- `allCombatStyles|allMysticSpheres` in `src/builds/` (excluding `compiler_adapter.ts`): matches in `build_normalizer.ts`, `material_augment_validator.ts`, `material_augment_adapter.ts`.
- `function (isPlainObject|isFiniteNumber|addError|addWarning|ensureManeuverIndex|ensureSpellIndex|ensureAbilityRankMaps|ensureAbilityRankCache)` in `src/builds/`: matches across those 3 files + `build_validator.ts`.
- `PARHEAD_RE` in `src/builds/`: matches `material_augment_validator.ts:128,137,138,141`.
- `export const COMPILED_FEATS` in `src/builds/`: matches `build_validator.ts:69`.
- `JSON\.parse\(fs\.readFileSync` in target files: matches `read_build_file.ts:16`, `audit_rules.ts:431` (and `simulate_fight.ts` uses `rawText` intermediate).
- `validateBuildSpec` across `typescript/src`: matches `build_validator.ts`, `build_loader.ts`, `build_validator.test.ts`, `creature_to_build_spec.test.ts`.
- `cantrips` in `typescript/data/builds/`: 0 matches (all cantrips reside in `abilities.spells`).

## 3. Enforcement-Tier Decisions

| Concern / Invariant | Chosen Tier | Why This Tier |
| --- | --- | --- |
| Canonical vs. Roll20 draft shape | `Type` (`RawBuildDraft` vs. `CharacterBuildSpec`) | User chose type-level separation + targeted tests over new ESLint rules for `src/builds/`. |
| Pure `build_file_paths.ts` (no `Creature` in `audit_rules.ts`) | `Type` / module split | Isolating Node `fs`/`path` helpers keeps `audit_rules.ts` fast and pure without adding ESLint rules. |
| Single `COMPILED_FEATS` source | `Script/Type` (`feat_passive_lower.ts` export) | Compiler owns which feats compile; `src/builds/` already imports from `src/compiler/` one-way. |
| Build IO validation & ability lookup | `Targeted vitest` (`build_io_and_index.test.ts`) | Directly exercises `stock/`, `custom/` (`throwOnError` true vs. false), cantrip `rank: 0`, and stripped draft keys. |

## 4. Replacement Equivalence Matrix

| Old (`X`) | New (`Y`) | Behavioral Diff / Edge Cases | Golden Snapshot / Parity Gate |
| --- | --- | --- | --- |
| `readBuildFile(path)` unchecked cast | `readBuildFile(path, { throwOnError = true, strict = false })` | Now validates via `parseBuildSpec` and returns `{ filePath, spec, diagnostics }`; throws on `custom/*.json` unless `throwOnError: false`. | `build_io_and_index.test.ts` covers `stock/fighter_11.json` + `custom/sevrin.json`. |
| `validateBuildSpec(raw)` (double-normalizes) | `parseBuildSpec(raw)` + `validateNormalizedBuildSpec(normalized)` | Normalizes once; strips `unmappedEntries` and `abilities.unmappedRaw` from returned `spec` after emitting `UNMAPPED_ROLL20_ENTRY`. | `build_validator.test.ts` + `creature_to_build_spec.test.ts` preserve all diagnostic codes. |
| `loadBuildSpec(spec)` / `withBuiltCreature(raw)` | `loadBuildSpec(spec)` / `withBuiltCreature(spec)` + `loadRawBuild(raw)` | Direct `loadBuildSpec`/`withBuiltCreature` no longer validate/normalize; invalid raw fixtures call `loadRawBuild`. | `build_loader.test.ts` migrates invalid-class tests to `loadRawBuild`; all 13 baseline test files pass. |
| Hardcoded `COMPILED_FEATS` (`build_validator.ts`) | `COMPILED_FEATS` exported from `feat_passive_lower.ts` | Identical 77-element set (verified 0 symmetric diff). | `build_validator.test.ts` keeps `COMPILED_FEATS.size === 77` and sample membership checks. |
| `audit_rules.ts` `resolveBuildFilePath` + `MinimalBuildSpec.abilities.cantrips` | `build_file_paths.ts` + `MinimalBuildSpec` without `cantrips` | Identical path resolution & error string (`Build file not found for "..."`); cantrips already match via `abilities.spells` fallback. | `audit_rules.test.ts:400-460` unchanged assertions. |
| Local `PARHEAD_RE` in `material_augment_validator.ts` | `splitParheadSections` (`@src/compiler/frontends`) | Uses the same compiler splitter already used in `material_augment_adapter.ts:17`. | `build_validator.test.ts` + `materials_augments.test.ts`. |

## 5. Helper-Body & Cross-Ref Spot-Checks

- `creature_to_build_spec.test.ts:151-161`: asserts `loaded.spec.unmappedEntries` and `loaded.spec.abilities.unmappedRaw`; must migrate to checking `normalizeBuildSpec(exported)` + `UNMAPPED_ROLL20_ENTRY` warnings once those fields leave `CharacterBuildSpec`.
- `build_loader.test.ts:204,226`: asserts `loadBuildSpec(invalidSpec)` throws `/UNKNOWN_CLASS/`; must migrate to `loadRawBuild(...)` when `loadBuildSpec` drops inline validation.
- `audit_rules.test.ts:450`: asserts `/Build file not found/` error text; preserved verbatim in `build_file_paths.ts`.
- `species_parity.test.ts:107-120`, `caster_parity.test.ts:238-251`, `martial_parity.test.ts:201-205`: all pass already-valid `CharacterBuildSpec` objects into `withBuiltCreature` (zero migration needed).
- `build_normalizer.ts:47-53` vs. `material_augment_validator.ts:151-155`: former did not `.trim()` on lookup; `ability_index.ts` standardizes on `.trim().toLowerCase()`.

## 6. Prior-Art / Cross-Repo Pitfalls

- `audit_rules.ts:3-4` explicitly forbids runtime imports of `builds/archetype_registry.ts` / `Creature`. Importing `read_build_file.ts` directly from `audit_rules.ts` would transitively load `Creature` through `build_validator.ts` → `archetype_registry.ts`. Splitting pure Node IO into `build_file_paths.ts` avoids this trap.
- `src/compiler/` cannot import from `src/builds/` (enforced in `typescript/eslint.config.mjs`). Exporting `COMPILED_FEATS` from `src/compiler/lower/feat_passive_lower.ts` respects the one-way dependency.

## 7. Key Trade-Offs, Rejected Alternatives & Multi-Part Headroom

- **Decisions:**
  - Validate inside `readBuildFile` (with `throwOnError: false` opt-out) over raw-only IO — catches malformed JSON at the boundary by default while still letting Roll20 draft tooling inspect `custom/*.json`.
  - Separate `parseBuildSpec` / `loadRawBuild` / `loadBuildSpec` over reverting `7993951`'s parameter narrowing — eliminates 4× normalization in `build_parity.ts` and makes type signatures honest.
  - Separate `RawBuildDraft` / `NormalizedBuildDraft` over keeping draft fields on `CharacterBuildSpec` — prevents downstream confusion over whether a spec is normalized.
  - Split `build_file_paths.ts` out of `read_build_file.ts` — avoids pulling `Creature` into `audit_rules.ts`.
  - Keep `src/builds/` enforcement in TypeScript types + tests over new ESLint rules — matches user preference and avoids extra config churn.
- **Projected LOC Headroom:**
  - `build_validator.ts`: 685 → ~110 lines (domain rules moved to `build_domain_validators.ts`, ~350 lines; `COMPILED_FEATS` removed).
  - `material_augment_validator.ts`: 428 → ~330 lines (shared helpers, ability index, `splitParheadSections`).
  - `build_normalizer.ts`: 140 → ~95 lines.
  - `read_build_file.ts`: 16 → ~60 lines (+ `build_file_paths.ts` ~55 lines).
- **Parent Roadmap Sync:** Standalone cleanup following commit `7993951`; no parent roadmap file requires updates.
