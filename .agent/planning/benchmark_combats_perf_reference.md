# Reference Ledger: Combat Benchmark Performance Plan

- **Status:** Completed (uncommitted on `9c862f9cc1e9627671bd9eeaa8b00a0d909f78f7`)
- **Plan Date:** 2026-12-30
- **Baseline `HEAD`:** `6df28793dff5b90aac17413e3d17577394cc1223`; dirty pre-existing files (do not touch): `.agent/planning/stock_builds_all_classes.md`, `.agent/planning/stock_builds_all_classes_reference.md`, `typescript/src/scripts/balance_diagnostics.ts`, `typescript/src/scripts/balance_diagnostics.test.ts`.
- **Summary:** Standalone profiling ledger and technical rationale for optimizing `npm run benchmark_combats -- --build-groups stock,custom` (24 cells, 4,800 combats, 25,749 turns at `--seed 42`). Baseline is **21.71s wall / 17.82s reported** via `tsx` and **13.32s wall / 11.69s reported** via `tsc`-compiled Node. Dominant hotspots are `action_ai.ts` (81.5% inclusive), `combat_context.ts` closure/tag churn (17.7% inclusive, plus 2.14s `tsx` `__name`/`set filename` overhead), and zero-effect/wound leaf allocations. Retain permanently even if the paired plan is later deleted.

---

## 1. Canonical Domain / Spec Citations

| Topic / Rule | Canonical Source (`file:line`) | Current Code (`file:line`) | Status |
| --- | --- | --- | --- |
| Attack outcome (Miss → Crit → Hit; +10 multi-crit; crit-only bonus cannot turn Miss into Hit) | `comprehensive_codex/combat/` (`combat_math.ts:255-275`) | `typescript/src/combat/combat_math.ts:258-274` | Match — inlining `missCutoff` and `critShift` in `evaluateTargetEv` preserves exact integer thresholds |
| Non-stacking modifiers (`sourceKey`, `enhancement` sharing key `'enhancement'`, capped `maxTotal`, `minTotal` last) | `characters/calculation_guidelines.tex` (`combat_math.ts:41-49`) | `typescript/src/combat/combat_math.ts:50-133` | Match — fast paths for `len === 0, 1, 2` preserve exact semantics |
| Reactive attacks suppress `empowered`/`focused`/`maximized`/`primed` | `core_book/Reference.tex` (`effects.ts:404-436`) | `typescript/src/combat/effects.ts:289-725` | Match — empty `effects[]` short-circuit does not alter non-empty path |

*(No game-mechanic changes are planned; every optimization preserves exact Rise combat rules.)*

## 2. Grounded Codebase Snapshot (`HEAD`)

### Measured Baseline Timings (`--build-groups stock,custom --seed 42 --iterations 200`)

| Execution Mode | Wall Clock | Reported Runtime | Notes |
| --- | ---: | ---: | --- |
| `npm.cmd run benchmark_combats` (`tsx`) | `21,713 ms` | `17,820 ms` | ~3.9s startup/transpile + `tsx` `__name` closure penalty |
| `node dist/scripts/run_benchmark_combats.js` (`tsc`) | `13,319 ms` | `11,690 ms` | **−39% wall / −34% runtime** with zero source edits |
| `tsc --incremental` cold compile | `8,949 ms` | — | Full `tsconfig.json` cold build |
| `tsc --incremental` warm compile | `4,494 ms` | — | Incremental warm build (avoided when `dist/` is fresh) |

### Phase Breakdown (`tsx`, pre-profiled)

- `StockMonsters.addAllMonsters()`: `1.0 ms` (lazy registration)
- Load `stock` (5 builds): `228.9 ms`
- Load `custom` (3 builds): `116.4 ms`
- Build 10 monster snapshots (L10, L11): `117.9 ms`
- **Simulation + AI total:** ~`12.8s`–`17.3s` (~96%–97% of runtime)

### CPU Profile — `tsx` Run (13,703.7 ms sampled, 24,086 samples)

Top self time:
- `evaluateTargetEv` (`action_ai.ts`): `2,384.9 ms` (`17.4%`)
- `scoreVariant` (`action_ai.ts`): `1,844.2 ms` (`13.5%`)
- `buildD10Pmf` (`action_ai.ts`): `1,371.8 ms` (`10.0%`)
- `__name` (`combat_context.ts`): `1,183.2 ms` (`8.6%`) — `esbuild`/`tsx` `keepNames` helper on closure creation
- `set filename` (`[:0]`): `958.9 ms` (`7.0%`) — paired `Object.defineProperty(..., 'name', ...)` cost
- `deriveAttackContext` (`combat_context.ts`): `943.7 ms` (`6.9%`)
- `deriveEffectModifiers` (`effects.ts`): `713.1 ms` (`5.2%`)
- `scoreActionForTargets` (`action_ai.ts`): `351.4 ms` (`2.6%`)
- `normalizeTagString` (`tag_utils.ts`): `273.6 ms` (`2.0%`)
- `(garbage collector)`: `248.5 ms` (`1.8%`)

### CPU Profile — Pure Compiled JS Run (13,258.9 ms sampled, 23,376 samples)

Top self time:
- `evaluateTargetEv` (`combat/action_ai.js`): `3,034.9 ms` (`22.9%` self / `42.9%` incl.)
- `scoreVariant` (`combat/action_ai.js`): `1,887.8 ms` (`14.2%` self / `69.9%` incl.)
- `buildD10Pmf` (`combat/action_ai.js`): `1,516.2 ms` (`11.4%` self / `12.0%` incl.)
- `deriveAttackContext` (`combat/combat_context.js`): `1,049.2 ms` (`7.9%` self / `17.7%` incl.)
- `deriveEffectModifiers` (`combat/effects.js`): `840.5 ms` (`6.3%` self)
- `scoreActionForTargets` (`combat/action_ai.js`): `350.2 ms` (`2.6%` self / `80.1%` incl.)
- `(garbage collector)`: `349.4 ms` (`2.6%` self)
- `normalizeTagString` (`core_mechanics/tag_utils.js`): `324.8 ms` (`2.4%` self)
- `resolveModifiers` (`combat/combat_math.js`): `235.1 ms` (`1.8%` self)
- `resolveAttack` (`combat/combat_turn.js`): `230.9 ms` (`1.7%` self / `5.9%` incl.)
- `canUseDesperateExertion` (`combat/action_economy.js`): `184.5 ms` (`1.4%` self — note: V8 profiler reported `57.2%` inclusive in both runs as an artifact of call placement/inlining next to `scoreVariant`; actual body in `action_economy.ts:105-126` is a 10-line switch with zero callees)
- `selectBestAction` (`combat/action_ai.js`): `176.2 ms` (`1.3%` self / `81.5%` incl.)
- `computeDebuffAndHookBonus` (`combat/action_ai.js`): `149.1 ms` (`1.1%` self / `2.7%` incl.)
- `evaluateAttackAdjustments` (`combat/ability_behaviors.js`): `143.5 ms` (`1.1%` self)
- `buildDualStrikeAction` (`combat/action_ai.js`): `124.3 ms` (`0.9%` self)
- `expectedPoolDamage` (`combat/action_ai.js`): `114.5 ms` (`0.9%` self)
- `resolveContextDefense` (`combat/combat_context.js`): `112.3 ms` (`0.8%` self)
- `computeContextAccuracy` (`combat/combat_context.js`): `94.2 ms` (`0.7%` self)
- `getBehaviorCapabilities` (`combat/ability_behaviors.js`): `84.5 ms` (`0.6%` self)
- `getVitalWoundModifiers` (`combat/vital_wounds.js`): `76.7 ms` (`0.6%` self)
- `resolveDefense` (`combat/combat_math.js`): `71.6 ms` (`0.5%` self)
- `clonePerDefenseModifiers` (`combat/combat_context.js`): `68.9 ms` (`0.5%` self)
- `buildExplosionPredicate` (`combat/combat_context.js`): `60.6 ms` (`0.5%` self)

### Exact Cross-Module Call Counts (Compiled JS, 200 iters, `--seed 42`)

| Function | Total Calls | Key Redundancy / Skew |
| --- | ---: | --- |
| `evaluateOutcome` | `63,170,880` | ~25.6× per `evaluateTargetEv` (called inside 1..30 PMF loop) |
| `deriveEffectModifiers` | `6,869,608` | **6,825,566 (99.4%) have `effects.length === 0`**; allocates 7 objects/Sets each |
| `getVitalWoundModifiers` | `6,753,340` | **5,592,137 (82.8%) have `wounds.length === 0`** |
| `evaluateTargetLegality` | `5,692,861` | Allocates `{ allowed: true }` object per call |
| `deriveAttackContext` | `3,376,670` | **2,054,484 unique per turn** (39.2% duplicate across DE/dual); 94.6% `noTags`, 91.3% `noHooks` |
| `resolveContextDefense` | `2,656,864` | **100.0% have `defenses.length === 1`** |
| `resolveDefense` | `2,656,864` | 100.0% single-defense |
| `evaluateAttackAdjustments` | `2,477,614` | Allocates defaults object per call |
| `computeContextAccuracy` | `2,466,798` | Only `55,092` (2.2%) have `extraMods` |
| `evaluateConditionalMultiplier` | `2,466,798` | Most actions lack `conditionalMultiplier` |
| `evaluateUnconditionalExtraDamage` | `2,436,843` | Allocates `{ flatBonus, extraDice: DicePool.empty() }` each call |
| `canUseDesperateExertion` | `752,408` | Called once per action |
| `normalizeTagString` | `539,069` | **Only 8 unique raw strings** (67,384× redundant regex work) |
| `selectBestAction` | `120,652` | Avg `6.83` actions/turn, `2.66` candidates/turn |

### Touched Files & Baseline LOC

| File | Lines | Bytes | Key Role / Verified Behavior |
| --- | ---: | ---: | --- |
| `typescript/src/combat/action_ai.ts` | 1,036 | 34,662 | `buildD10Pmf`, `evaluateTargetEv`, `scoreVariant`, `scoreActionForTargets`, `selectBestAction` |
| `typescript/src/combat/combat_context.ts` | 429 | 16,703 | `buildExplosionPredicate`, `deriveAttackContext`, `computeContextAccuracy`, `resolveContextDefense` |
| `typescript/src/combat/effects.ts` | 914 | 29,622 | `deriveEffectModifiers` (allocates 3 arrays/objects + 4 Sets even when `effects.length === 0`) |
| `typescript/src/combat/combat_math.ts` | 717 | 25,798 | `resolveModifiers`, `resolveDefense`, `evaluateOutcome`, `evaluateUnconditionalExtraDamage` |
| `typescript/src/combat/ability_behaviors.ts` | 636 | 22,801 | `evaluateActionLegality`, `evaluateTargetLegality`, `evaluateAttackAdjustments` |
| `typescript/src/combat/vital_wounds.ts` | 230 | 7,269 | `getVitalWoundModifiers` |
| `typescript/src/combat/dice.ts` | 211 | 6,621 | `ExplosionPredicate`, `DEFAULT_EXPLOSION_PREDICATE` |
| `typescript/src/core_mechanics/dice_pool.ts` | 149 | 4,467 | `DicePool.empty()`, `maximize()`, `averageDamage()` (read-only ref) |
| `typescript/src/core_mechanics/tag_utils.ts` | 17 | 489 | `normalizeTagString` (no memoization) |
| `typescript/src/scripts/run_benchmark_combats.ts` | 107 | 3,954 | CLI wrapper (unchanged; executed via compiled JS) |
| `typescript/package.json` | 81 | 3,842 | `"benchmark_combats"` script; `"clean"` deletes `dist` & `tsconfig.tsbuildinfo` |
| `typescript/tsconfig.json` | 73 | 6,070 | `outDir: "./dist"`, `rootDir: "./src"`, `@src/*` path alias |
| `.gitignore` | 249 | — | Already ignores `typescript/dist/` and `typescript/tsconfig.tsbuildinfo` |

### Symmetric Set Diffs

`N/A — no registries, enums, or corpus migrations.`

## 3. Enforcement-Tier Decisions

| Concern / Invariant | Chosen Tier | Why This Tier |
| --- | --- | --- |
| Pure combat modules must not import `Creature` or `weapons.ts` | `ESLint` (`typescript/eslint.config.mjs`) | Already enforced on `PURE_COMBAT_MODULES` |
| Shared empty singletons cannot be mutated at runtime | `Type` (`Readonly<...>`) + runtime `Object.freeze(...)` (plus caller audit for `Set` fields) | Catches accidental array/object writes at compile time and immediately in tests; caller audit covers `Set` fields where `Object.freeze` does not block `.add` |
| `dist/` freshness before running compiled benchmark | `Script` (`typescript/scripts/run_benchmark_combats.mjs`) | Deterministic `mtime` check guarantees zero stale-build runs without paying 4.5s `tsc` every time |
| Output parity vs baseline `--seed 42` | `Script` (`profile_benchmark_combats.ts --compare`) | Quantifies exact speedups and discrete/FP diffs without flaky wall-clock CI tests |

## 4. Replacement Equivalence Matrix

| Old (`X`) | New (`Y`) | Behavioral Diff / Edge Cases | Golden Snapshot / Parity Gate |
| --- | --- | --- | --- |
| `tsx src/scripts/run_benchmark_combats.ts` in `package.json` | `node scripts/run_benchmark_combats.mjs` → `node dist/scripts/run_benchmark_combats.js` | Identical CLI args, stdout/stderr, exit codes; `build_file_paths.ts` resolves `../../data/builds` identically from `dist/builds/` | Step 5 cold/warm/stale-mtime smoke + Step 6 `--compare` |
| Per-call closures in `buildExplosionPredicate` | Cached frozen predicates with `firstMask`/`bonusMask` | Identical `firstDie(roll)`/`bonusDie(roll)` behavior for `1..10`; `primed` still returns `true` for all rolls | `combat_context.test.ts` + `action_ai.test.ts` |
| `buildD10Pmf` string key + closure mask loop | 28-bit integer key + precomputed mask + `nonZeroRolls` | Identical frozen length-31 PMF array (`toBe` cached ref preserved); fallback handles arbitrary external predicates | `action_ai.test.ts:231-293` |
| Per-roll `evaluateOutcome` in `evaluateTargetEv` | Precomputed `missCutoff` + `critShift` over `nonZeroRolls` | Exact mathematical equivalence; preserves `cannotCrit`, `halfOnMiss`, `impactMissThreshold`, `damageMultiplierTaken === 0.5`, `isSteeled`, `conditionalExtra` | `action_ai.test.ts` + `--compare` |
| Always allocating empty effects/wounds/legality/extra | Frozen shared singletons | Identical read values; mutation throws `TypeError` (audited safe below) | Full combat unit test suite |

## 5. Helper-Body & Cross-Ref Spot-Checks

- **`deriveEffectModifiers` callers:**
  - `combat_context.ts:189` spreads `[...attackerEffects.accuracyModifiers]` (read-only).
  - `combat_context.ts:233` spreads `[...targetEffects.defenseModifiers]` (read-only).
  - `combat_context.ts:234` calls `clonePerDefenseModifiers(targetEffects.perDefenseModifiers)` (read-only).
  - `combat_context.ts:365-380` calls `.has()` only on `cannotTargetIds`, `resistantTags`, `vulnerableTags`.
  - `combat_turn.ts:591-592` reads `selfMods.blocksActions` only.
- **`buildD10Pmf` test assertion:** `action_ai.test.ts:292` asserts `expect(pmfA).toBe(pmfB)` where `predA` uses `r === 10` and `predB` uses `r >= 10` / `r > 9` (both produce mask `512` → same integer key → passes).
- **`evaluateTargetLegality` test assertion:** `ability_behaviors.test.ts:132` uses `.toEqual({ allowed: true })` (frozen singleton matches).
- **`build_file_paths.ts:4`:** `DEFAULT_BUILDS_DIR = path.resolve(__dirname, '../../data/builds')` resolves correctly from `typescript/dist/builds/build_file_paths.js` → `typescript/data/builds`.
- **`typescript/package.json:27` `"clean"`:** already removes `['dist', 'tsconfig.tsbuildinfo']`; `.gitignore` already ignores both.
- `tsc` / `tsc-alias` bin paths verified present: `typescript/node_modules/typescript/bin/tsc` and `typescript/node_modules/tsc-alias/dist/bin/index.js`.

## 6. Prior-Art / Cross-Repo Pitfalls

- `npx.cmd tsx` emits `esbuild` `keepNames` helper `__name(fn, "...")` and invokes `Object.defineProperty(fn, 'name', ...)` on every closure allocated inside `buildExplosionPredicate`, costing **2,142 ms** (`15.6%`) under `tsx`. Eliminating per-call closures speeds up *both* `tsx` callers (tests, `balance:matrix`) and compiled Node.
- Compiled `dist/` executed outside `typescript/` failed with `MODULE_NOT_FOUND: commander` when `NODE_PATH` was unset and `ENOENT: data/builds` when copied to a scratch folder without `data/`. Running directly from `typescript/dist/` avoids both issues.
- Running full `tsc --incremental` (`4.49s` warm) + `tsc-alias` on every `benchmark_combats` invocation would erase most of the speedup on small runs; guarding rebuild behind an `mtime` check gives `~0.2s` startup on repeated runs.

## 7. Key Trade-Offs, Rejected Alternatives & Multi-Part Headroom

- **Decisions:**
  - **Cached compiled JS runner (`scripts/run_benchmark_combats.mjs`) replacing `tsx` in `benchmark_combats`:** saves ~8.4s wall clock on warm runs and keeps `balance:matrix` on `tsx` untouched. Rejected running `tsc` unconditionally (adds ~5–10s per run).
  - **No `worker_threads` parallelism:** avoids editing dirty `balance_diagnostics.ts` and avoids worker spawn/IPC overhead that could exceed a ~1.5–2.5s single-thread sim.
  - **Exact discrete outcomes with minor FP EV rounding tolerance (per user decision):** avoids changing AI behavior while permitting closed-form threshold arithmetic and direct `averageDamage` loops.
  - **Frozen singletons + `WeakMap`-free short-circuits:** avoids subtle stale-cache bugs if unit tests mutate `action.tags` or `action.hooks` in place.
- **Multi-Part LOC Headroom:**
  - `action_ai.ts`: `1,036` → ~`1,060` lines (minimal delta; cohesive).
  - `combat_context.ts`: `429` → ~`465` lines.
  - `combat_math.ts`: `717` → ~`765` lines.
  - `balance_diagnostics.ts`: untouched (pre-existing dirty edits preserved).

## 8. Final Implementation Results (2026-12-30, `--build-groups stock,custom --seed 42 --iterations 200`)

| Stage / Runner | Reported Sim (ms) | Throughput (ms/turn) | Speedup vs. Step 0 `tsx` | Parity |
| --- | ---: | ---: | ---: | --- |
| Baseline (`tsx`, captured on `9c862f9c`) | `14,218 ms` | `0.5517` | `1.00×` | baseline (24 cells, 4,800 combats, 25,772 turns) |
| After Step 2 (leaf zero-alloc singletons + `tag_utils` cache, `tsx`) | `11,515 ms` | `0.4468` | `1.23×` | OK (0 diffs) |
| After Step 3 (`combat_context` cached predicates + empty guards, `tsx`) | `10,367 ms` | `0.4023` | `1.37×` | OK (0 diffs) |
| After Step 4 (`action_ai` numeric PMF + inlined outcome math + variant ctx reuse, `tsx`) | `6,838 ms` | `0.2653` | `2.08×` | OK (0 diffs) |
| After Step 5 (compiled `node dist/scripts/run_benchmark_combats.js`) | `5,377 ms` | `0.2086` | `2.64×` | OK (0 diffs) |

- Cold `npm.cmd run benchmark_combats`: `15.98s` wall (exit `0`, deletes stale `tsconfig.tsbuildinfo` when entry JS is missing so `tsc --incremental` re-emits cleanly).
- Warm `npm.cmd run benchmark_combats`: `7.89s` wall (exit `0`, skips rebuild; `5.38s` reported sim + ~`2.5s` Node/module/build-load overhead).
- Invalid arg exit propagation: `--iterations 0` exits `1`.
- Remaining top self-time consumers (compiled JS, 3,601 samples): `evaluateTargetEv` (23.5%), `scoreVariant` (13.7%), `deriveAttackContext` (7.3%), `scoreActionForTargets` (6.7%), `deriveTargetsContextAndAdjustments` (4.0%), `resolveAttack` (3.3%), `selectBestAction` (2.5%). Previously dominant `buildD10Pmf` (11.4%), `deriveEffectModifiers` (6.3%), `normalizeTagString` (2.4%), and `tsx` `__name`/`set filename` (15.6%) are all below 0.8%.
