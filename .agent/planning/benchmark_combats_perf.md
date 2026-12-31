# Combat Benchmark Performance Plan

## §0 Baseline, Session Protocol & Execution Plan

- **Companion Reference:** [benchmark_combats_perf_reference.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/benchmark_combats_perf_reference.md) (baseline profiling data, call counts, caller checks, trade-offs; **omit** from execution worker prompts by default).
- **Baseline `HEAD`:** `6df28793dff5b90aac17413e3d17577394cc1223`
- **Pre-existing Dirty Files (do NOT edit or revert):**
  - `.agent/planning/stock_builds_all_classes.md` (`M`)
  - `.agent/planning/stock_builds_all_classes_reference.md` (`M`)
  - `typescript/src/scripts/balance_diagnostics.ts` (`MM`)
  - `typescript/src/scripts/balance_diagnostics.test.ts` (`MM`)
- **Baseline Checks (`HEAD`):**
  - `Set-Location typescript; npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` → **PASS** (`eol` 584 LF files, `feats-lock` 89 feats/428 features/32 embedded, `typecheck` 0 errors, `lint` 0 errors/0 warnings).
  - `Set-Location typescript; npm.cmd run benchmark_combats -- --build-groups stock,custom --seed 42` (`tsx`) → **21.71s wall / 17.82s reported** (24 cells, 4,800 combats, 25,749 turns).
  - Pure `tsc`-compiled `node dist/scripts/run_benchmark_combats.js --build-groups stock,custom --seed 42` → **13.32s wall / 11.69s reported** (**−39% wall / −34% runtime** from removing `tsx` overhead alone).
- **Session Protocol:**
  - All steps run `inline` (coupled pure-combat edits well below subagent break-even).
  - Stop and flag immediately if `HEAD`, a `§2` contract, or a baseline `--seed 42` cell diverges unexpectedly.
  - Batch independent reads/edits; run `npx.cmd prettier --write <touched-files>` before targeted tests in every Worker Gate.
  - Toggle checkboxes deterministically via `npm.cmd run plan:check -- <plan-file> [match-substring...]`.
  - Keep `typescript/src/scripts/balance_diagnostics.ts` untouched throughout.
  - Do not load unrelated domain/test skills for pure runner/doc steps.

### Execution Plan (`Coordinator` vs. `Worker`)

Follow the **Mode** column strictly when invoked with `"Implement benchmark_combats_perf.md"`:

- **`inline`:** Execute directly in this session; run the listed gate before advancing.

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1 | `inline` | — | — | `inherit` | targeted test + baseline snapshot capture |
| 2 | Step 2 | `inline` | Wave 1 | — | `inherit` | prettier + targeted combat unit tests + parity smoke |
| 3 | Step 3 | `inline` | Wave 2 | — | `inherit` | prettier + `combat_context.test.ts` + `action_ai.test.ts` + parity smoke |
| 4 | Step 4 | `inline` | Wave 3 | — | `inherit` | prettier + `action_ai.test.ts` + `combat_turn.test.ts` + parity smoke |
| 5 | Step 5 | `inline` | Wave 4 | — | `inherit` | cold & warm `npm.cmd run benchmark_combats` + stale-mtime check |
| 6 | Step 6 | `inline` | Wave 5 | — | `inherit` | full `verify` + `--compare` report + reference ledger update |

---

## §1 Goal, Non-Goals & High-Level Design

**Goal:** Cut `npm run benchmark_combats -- --build-groups stock,custom --seed 42` wall-clock time from **21.71s** (17.82s sim) to **≤ 4.0s warm / ≤ 13.0s cold rebuild** (with **≤ 2.5s** sim runtime inside `node dist/`), keeping exact discrete outcomes and bounded floating-point EV parity.

**Measured Root Causes (see reference ledger §2):**
1. **`action_ai.ts` = 81.5% inclusive** in compiled JS (`evaluateTargetEv` 22.9% self, `scoreVariant` 14.2%, `buildD10Pmf` 11.4%). `evaluateOutcome` is called **63.17M times** (inside the 1..30 PMF loop), `buildD10Pmf` runs 20 predicate closures + string template key **2.47M times**, and `scoreActionForTargets` re-derives `DerivedAttackContext` and `AttackAdjustmentResult` up to 4× per action/target across DE/dual variants.
2. **Heap allocation churn in leaf modules:** `deriveEffectModifiers` (6.87M calls, **99.4% empty** `effects[]`), `getVitalWoundModifiers` (6.75M calls, **82.8% empty** `wounds[]`), `evaluateTargetLegality` (5.69M `{ allowed: true }` objects), `evaluateUnconditionalExtraDamage` (2.44M objects), `resolveModifiers` (`new Map()` × 2 per call), and `DicePool.empty()` inside `deriveAttackContext` (3.38M calls).
3. **`combat_context.ts` closure & tag overhead:** `buildExplosionPredicate` allocates 2 closures on every call (6.75M closures; triggers **2,142 ms** of `tsx` `__name` + `set filename` overhead!). `normalizeTagString` runs regexes **539,069 times** for **8 unique raw strings**. `action.tags` is empty in **94.6%** and `action.hooks` in **91.3%** of calls.
4. **`tsx` runner overhead:** **+8.39s wall / +6.13s runtime** vs `tsc`-compiled `node dist/scripts/run_benchmark_combats.js`.

**Acceptance Criteria:**
- Warm `npm.cmd run benchmark_combats -- --build-groups stock,custom --seed 42` completes in **≤ 4.0s wall** (down from 21.71s) and reported sim runtime **≤ 2.5s** (down from 17.82s).
- `profile_benchmark_combats.ts --compare` passes parity against the `HEAD` baseline JSON: **0** cells missing/added, **0** Win%/Draw% shifts > 0.0 pp, **0** Avg Turns shifts > 0.00, **0** DPR shifts > 0.01 (or explicitly documented if an exact FP tie flips).
- Full `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint,prettier-check,test` passes with 0 errors and 0 warnings.
- `balance_diagnostics.ts` and `balance_diagnostics.test.ts` remain untouched.

**Non-Goals:**
- No `worker_threads` parallelism (excluded to keep `balance_diagnostics.ts` untouched and deterministic single-thread perf clean).
- No changes to `balance:matrix` script in `package.json` or `combat_turn.ts` resolution math.
- No CI wall-clock timing assertions in `*.test.ts`.
- No edits to `monster_ui/`, `rust/`, or `.tex` files.

**Why this approach:** Fixing allocations, redundant variant derivations, closed-form PMF math, cached predicates, and compiled JS execution eliminates every measured hotspot (>90% of CPU time) with zero change to Rise rules or `balance_diagnostics.ts`.

**Risks:**
- Mutating a returned frozen singleton would throw `TypeError` in strict mode → mitigated by auditing all callers (reference ledger §5) and running the full combat test suite at each step.
- Stale `dist/` after editing `src/` → mitigated by deterministic `mtime` scan across `src/**/*.ts` (excluding `*.test.ts`) and `tsconfig.json` inside `scripts/run_benchmark_combats.mjs`.
- Floating-point rounding flipping an exact AI tie → mitigated by `--compare` parity audit with exact tolerance reporting.

---

## §2 Concrete Contracts

### §2.1 Precomputed Masks on `ExplosionPredicate` (`typescript/src/combat/dice.ts`)
```ts
export interface ExplosionPredicate {
  firstDie(roll: number): boolean;
  bonusDie(roll: number): boolean;
  maxExplosions?: number;
  suppressed?: boolean;
  /** Optional 10-bit roll masks (bit r-1 = roll r in 1..10) for zero-closure PMF keying. */
  readonly firstMask?: number;
  readonly bonusMask?: number;
}

export const DEFAULT_EXPLOSION_PREDICATE: ExplosionPredicate = Object.freeze({
  firstDie: (roll: number) => roll === 10,
  bonusDie: (roll: number) => roll === 10,
  maxExplosions: 2,
  firstMask: 512,
  bonusMask: 512,
});
```

### §2.2 Cached `ExplosionPredicate` Factory (`typescript/src/combat/combat_context.ts`)
```ts
/**
 * Returns a frozen, cached ExplosionPredicate for (firstMin, bonusMin, primed, suppressed)
 * with precomputed 10-bit masks. Avoids allocating closures on hot paths.
 */
export function getCachedExplosionPredicate(
  firstMin: number,
  bonusMin: number,
  primed: boolean,
  suppressed: boolean,
): ExplosionPredicate;
```
- Clamp `firstMin`/`bonusMin` to integers in `1..10`.
- Bitmask formula: `mask(min) = (0x3ff << (min - 1)) & 0x3ff`; `primed ? 0x3ff : mask(firstMin)`.
- Cache key (integer): `(((primed ? 1 : 0) * 2 + (suppressed ? 1 : 0)) * 11 + fMin) * 11 + bMin`.
- Frozen `EMPTY_DICE_POOL = Object.freeze(new DicePool(Object.freeze([]) as { size: number }[]))` reused for `ctx.extraDamageDice`.

### §2.3 Shared Frozen Leaf Singletons & Memoization
- `effects.ts`: `EMPTY_EFFECT_MODIFIERS: Readonly<DerivedEffectModifiers>` (container and arrays frozen; empty `Set` instances are read-only by convention since `Object.freeze` does not block `Set.prototype.add` — guard with a 1-line invariant comment: `/** Shared empty singleton; callers must not mutate returned arrays or Sets. */`).
- `vital_wounds.ts`: `EMPTY_VITAL_WOUND_MODIFIERS: Readonly<VitalWoundModifiers>` (all zeros, frozen). Returned when `wounds.length === 0`.
- `ability_behaviors.ts`: `ALLOWED_LEGALITY: AttackLegalityResult = Object.freeze({ allowed: true })`. Returned from `evaluateActionLegality` and `evaluateTargetLegality` when no behavior restricts legality. Reuse frozen `EMPTY_DICE_POOL` when suppressing extra damage.
- `combat_math.ts`: `EMPTY_UNCONDITIONAL_EXTRA = Object.freeze({ flatBonus: 0, extraDice: EMPTY_DICE_POOL })` returned by `evaluateUnconditionalExtraDamage` when both `extraDamagePowerFactor` and `extraDamagePowerPerDie` are `undefined`.
- `tag_utils.ts`: module-level `Map<string, string>` cache (cap `4096` entries; clear when exceeded before inserting). Return cached value immediately on hit.

### §2.4 `buildD10Pmf` Numeric Key & Sparse Non-Zero Support (`typescript/src/combat/action_ai.ts`)
```ts
interface PmfEntry {
  readonly pmf: readonly number[]; // frozen length-31 array (public contract)
  readonly nonZeroRolls: readonly number[]; // ascending indices k in 1..30 with pmf[k] > 0
}
```
- Cache key (28-bit SMI integer):
  `const modeCode = rollMode === 'normal' ? 0 : rollMode === 'focused' ? 1 : 2;`
  `const key = (((maxExp * 1024 + firstMask) * 1024 + bonusMask) * 4 + modeCode) * 16 + minRoll;`
- Read `predicate.firstMask` / `predicate.bonusMask` directly when defined; fall back to `computePredicateMask` for arbitrary custom predicates.
- `buildD10Pmf` continues to return `entry.pmf` (frozen `readonly number[]`, length 31, identical references on cache hit).

### §2.5 Benchmark Parity & Timing Helper (`typescript/src/scripts/profile_benchmark_combats.ts`)
```ts
export interface BenchmarkBaselineSnapshot {
  readonly seed: number;
  readonly iterations: number;
  readonly buildGroups: readonly string[];
  readonly durationMs: number;
  readonly totalCombats: number;
  readonly totalTurns: number;
  readonly report: BalanceMatrixReport;
}

export interface CellParityDiff {
  readonly key: string; // `${buildName}::${level}::${encounter}::${monsterRole ?? ''}`
  readonly kind: 'missing' | 'added' | 'mismatch';
  readonly field: string;
  readonly baseline: string;
  readonly current: string;
  readonly delta?: number;
}

export interface BenchmarkComparison {
  readonly baselineDurationMs: number;
  readonly currentDurationMs: number;
  readonly speedupFactor: number;
  readonly baselineMsPerTurn: number;
  readonly currentMsPerTurn: number;
  readonly diffs: CellParityDiff[];
  readonly ok: boolean; // true iff 0 diffs exceeding tolerances
}

export function compareBenchmarkReports(
  baseline: BenchmarkBaselineSnapshot,
  current: BenchmarkBaselineSnapshot,
  tolerances?: { winRatePp?: number; drawRatePp?: number; avgTurns?: number; dpr?: number; cvPct?: number },
): BenchmarkComparison;

export function formatBenchmarkComparison(comparison: BenchmarkComparison): string;
```
Default tolerances: `{ winRatePp: 0, drawRatePp: 0, avgTurns: 0.005, dpr: 0.01, cvPct: 0.5 }`. CLI flags: `--save-baseline <path>`, `--compare <path>`, `--iterations <n>` (default `200`), `--seed <n>` (default `42`), `--build-groups <csv>` (default `stock,custom`), `--out-profile <path>` (optional `.cpuprofile`).

### §2.6 Cached Compiled Node Launcher (`typescript/scripts/run_benchmark_combats.mjs`)
- Entry target: `typescript/dist/scripts/run_benchmark_combats.js`.
- Freshness check: rebuild if entry is missing OR `tsconfig.json` OR any non-test `.ts` file under `src/` (excluding `*.test.ts`) has `mtimeMs > entryMtimeMs`.
- Rebuild command (run synchronously with `cwd = typescript/`):
  `npx.cmd tsc -p tsconfig.json --incremental` (using `--tsBuildInfoFile tsconfig.tsbuildinfo`, already in `.gitignore` and `npm run clean`), then `npx.cmd tsc-alias -p tsconfig.json`. Use `process.platform === 'win32'` to select `node_modules/.bin/tsc.cmd` vs `tsc` (or `node node_modules/typescript/bin/tsc` + `node node_modules/tsc-alias/dist/bin/index.js` directly — zero `.cmd` shim overhead).
- Invoke `node dist/scripts/run_benchmark_combats.js` forwarding `process.argv.slice(2)` with `stdio: 'inherit'`, exiting with child status code.

---

## §3 Ordered Steps

### Step 1: Add Benchmark Timing & Parity Script and Capture Baseline
- **Contracts:** `§2.5`
- **Files:**
  - `typescript/src/scripts/profile_benchmark_combats.ts` [new]
  - `typescript/src/scripts/profile_benchmark_combats.test.ts` [new]
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/scripts/profile_benchmark_combats.ts src/scripts/profile_benchmark_combats.test.ts && npx.cmd vitest run src/scripts/profile_benchmark_combats.test.ts && npx.cmd tsx src/scripts/profile_benchmark_combats.ts --save-baseline scratch/bench_baseline.json --seed 42 --iterations 200 --build-groups stock,custom`
- **Wave / Final Gate:** Confirm `scratch/bench_baseline.json` exists and reports 24 cells / 4,800 combats.
- **Model:** `inherit`

- [x] Implement `compareBenchmarkReports`, `formatBenchmarkComparison`, `saveBaseline`, and optional `inspector` CPU profile dump in `profile_benchmark_combats.ts` (keep `main()` guarded behind `require.main === module`; reuse `runBalanceMatrix` from `./balance_diagnostics`).
- [x] Add focused unit tests in `profile_benchmark_combats.test.ts` covering identical reports (`ok: true`, 0 diffs), missing/added cell detection, tolerance boundary checks (winRate, avgTurns, dpr), and `formatBenchmarkComparison` output.
- [x] Capture `typescript/scratch/bench_baseline.json` on unmodified `HEAD` (verify `typescript/scratch/` is untracked/temp or clean it in Step 6).

### Step 2: Add Zero-Alloc Fast Paths to Pure Combat Leaf Modules
- **Contracts:** `§2.1, §2.3`
- **Files:**
  - `typescript/src/combat/dice.ts`
  - `typescript/src/combat/effects.ts`
  - `typescript/src/combat/vital_wounds.ts`
  - `typescript/src/combat/ability_behaviors.ts`
  - `typescript/src/combat/combat_math.ts`
  - `typescript/src/core_mechanics/tag_utils.ts`
  - `typescript/src/core_mechanics/tag_utils.test.ts`
  - `typescript/src/combat/combat_math.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/combat/dice.ts src/combat/effects.ts src/combat/vital_wounds.ts src/combat/ability_behaviors.ts src/combat/combat_math.ts src/core_mechanics/tag_utils.ts src/core_mechanics/tag_utils.test.ts src/combat/combat_math.test.ts && npx.cmd vitest run src/combat/dice.test.ts src/combat/effects.test.ts src/combat/vital_wounds.test.ts src/combat/ability_behaviors.test.ts src/combat/combat_math.test.ts src/core_mechanics/tag_utils.test.ts`
- **Wave / Final Gate:** `Set-Location typescript; npx.cmd tsx src/scripts/profile_benchmark_combats.ts --compare scratch/bench_baseline.json`
- **Model:** `inherit`

- [x] `dice.ts`: add optional `readonly firstMask?: number; readonly bonusMask?: number;` to `ExplosionPredicate`; export frozen `DEFAULT_EXPLOSION_PREDICATE` with `firstMask: 512, bonusMask: 512`.
- [x] `effects.ts`: add frozen `EMPTY_EFFECT_MODIFIERS` (with 1-line invariant comment that callers must not mutate returned arrays/sets); return it immediately when `combatant.effects.length === 0`.
- [x] `vital_wounds.ts`: add frozen `EMPTY_VITAL_WOUND_MODIFIERS`; return it immediately when `wounds.length === 0`.
- [x] `ability_behaviors.ts`: add frozen `ALLOWED_LEGALITY = Object.freeze({ allowed: true })` and frozen `EMPTY_DICE_POOL`; return them from `evaluateActionLegality`, `evaluateTargetLegality`, and suppression branches of `evaluateAttackAdjustments`.
- [x] `combat_math.ts`:
  - Add frozen `EMPTY_UNCONDITIONAL_EXTRA` (using frozen `EMPTY_DICE_POOL`) and return it when `extraDamagePowerFactor === undefined && extraDamagePowerPerDie === undefined`.
  - Add fast paths in `resolveModifiers` for `entries.length === 0` (`return 0`), `entries.length === 1` (zero Map/Array allocations; handles `maxTotal` and `minTotal` identically to the general path), and `entries.length === 2` (inline same-key non-stacking + cap/floor check).
  - Add fast path in `resolveDefense` for `defensesToCheck.length === 1 && specificMods.length === 0` (avoid `[...sharedMods, ...specificMods]` spread and loop overhead).
- [x] `tag_utils.ts`: memoize `normalizeTagString` in a module-level `Map<string, string>` (cap `4096`; clear on overflow before inserting). Add a cache-consistency unit test in `tag_utils.test.ts`.
- [x] Add focused `combat_math.test.ts` cases covering `resolveModifiers` `len === 1` and `len === 2` with same-key stacking, `enhancement` key sharing, `maxTotal`, and `minTotal` edge cases.

### Step 3: Optimize `combat_context.ts` Closure, Tag & Allocation Hot Path
- **Contracts:** `§2.2, §2.3`
- **Files:**
  - `typescript/src/combat/combat_context.ts`
  - `typescript/src/combat/combat_context.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/combat/combat_context.ts src/combat/combat_context.test.ts && npx.cmd vitest run src/combat/combat_context.test.ts`
- **Wave / Final Gate:** `Set-Location typescript; npx.cmd tsx src/scripts/profile_benchmark_combats.ts --compare scratch/bench_baseline.json` (confirm parity and verify `tsx` `__name` overhead drops sharply)
- **Model:** `inherit`

- [x] Export `getCachedExplosionPredicate(firstMin, bonusMin, primed, suppressed)` returning frozen cached `ExplosionPredicate` objects with precomputed `firstMask` and `bonusMask`; replace closure creation inside `buildExplosionPredicate`.
- [x] Short-circuit `action.hooks.length === 0` inside `buildExplosionPredicate` directly to `getCachedExplosionPredicate(10, 10, primed, suppressed)`.
- [x] Short-circuit `action.tags.length === 0` inside `deriveAttackContext`: skip `tags.map(...)`, `evaluateTagDefenses(...)`, `sympatheticLink` tag checks, `isAuditoryImmune`, `isImmuneByTagImmunities`, and `effectResistant`/`effectVulnerable` tag scans (still honor `targetEffects.resistantAll` / `vulnerableAll` / `isTargetImmuneByEffect`!).
- [x] Skip `getVitalWoundModifiers` when `vitalWounds.wounds.length === 0` for both attacker and target.
- [x] Skip spreading `attackerEffects.accuracyModifiers` / `targetEffects.defenseModifiers` when length is `0`, and skip `clonePerDefenseModifiers` when `targetState.effects.length === 0` (assign fresh `{}` only if target has per-defense vital wound or mental penalty writes).
- [x] Replace `DicePool.empty()` on line 387 with frozen `EMPTY_DICE_POOL`.
- [x] Skip `evaluateTargetLegality` call when `!action.unitKey`.
- [x] Add tests in `combat_context.test.ts` verifying `getCachedExplosionPredicate` returns identical frozen references with exact `firstMask`/`bonusMask` across `(firstMin, bonusMin, primed, suppressed)`, and empty-tags combatant still respects `resistantAll`/`vulnerableAll`/`isTargetImmuneByEffect`.

### Step 4: Optimize `action_ai.ts` PMF Lookup, Outcome Math & Variant Context Reuse
- **Contracts:** `§2.4`
- **Files:**
  - `typescript/src/combat/action_ai.ts`
  - `typescript/src/combat/action_ai.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/combat/action_ai.ts src/combat/action_ai.test.ts && npx.cmd vitest run src/combat/action_ai.test.ts src/combat/combat_turn.test.ts`
- **Wave / Final Gate:** `Set-Location typescript; npx.cmd tsx src/scripts/profile_benchmark_combats.ts --compare scratch/bench_baseline.json` (confirm parity and major speedup)
- **Model:** `inherit`

- [x] Upgrade `pmfCache` to `Map<number, PmfEntry>` using the `§2.4` 28-bit integer key, reading `predicate.firstMask`/`bonusMask` directly when defined (fallback to `computePredicateMask` otherwise). Keep exported `buildD10Pmf` returning frozen `entry.pmf`.
- [x] Inline `expectedPoolDamage` calculation without allocating `pool.maximize()` (`const max = maximized || pool.maximized; sum += max ? die.size : (die.size + 1) / 2`).
- [x] In `evaluateTargetEv`:
  - Replace the per-roll `evaluateOutcome(...)` call (63.17M calls) with precomputed `missCutoff = effectiveDefense - totalAccuracy` and `critShift = totalAccuracy + critOnlyBonus - effectiveDefense`, iterating over `pmfEntry.nonZeroRolls`. Hoist `isHalfOnMissSuppressed(ctx, action)` outside the loop.
  - Split the fast common path (`!secondary && !action.halfOnMiss && impactThreshold === 0`) from the secondary/halfOnMiss/impact path, keeping identical `Math.floor` and `ctx.damageMultiplierTaken === 0.5` semantics.
  - Skip allocating `extraMods` when `accuracyBonus === 0`, `(!adjustments || adjustments.accuracyBonus === 0)`, `rerollAccBonus === 0`, and `attackerState.effects.length === 0` (or no `CONDITIONAL_MISS_PENALTY_PREFIX` effect matches `targetSnapshot.id`).
  - Skip calling `evaluateConditionalMultiplier` when `!action.conditionalMultiplier`, `evaluateUnconditionalExtraDamage` when `!action.extraDamagePowerFactor && !action.extraDamagePowerPerDie`, and `computeDebuffAndHookBonus` when `action.debuffsToApply.length === 0 && action.hooks.length === 0 && !attackerSnapshot.simHints.prebuffAbilityNames?.length`.
  - Guard `evaluateTargetLegality` and `evaluateAttackAdjustments` fast checks: when `!action.unitKey`, skip `evaluateTargetLegality`, and skip `evaluateAttackAdjustments` when `!action.unitKey && !action.noExtraIfCritImmune && action.extraDamageRequires === undefined && !action.doubleExtraIfFullyUnaware`.
- [x] In `scoreActionForTargets`: compute `ctxByTarget` and `adjustmentsByTarget` **once** for `validCandidates` (reusing `firstCtx` as `ctxByTarget[0]`), pass them into `scoreVariant` for `normal` and `DE`. Reuse the same arrays for `dual` and `dual+DE` when `dualAction.isProjectile === action.isProjectile && dualAction.isRanged === action.isRanged && dualAction.unitKey === action.unitKey && dualAction.extraDamageDice === action.extraDamageDice && dualAction.extraDamageFlat === action.extraDamageFlat`; re-derive only when any of those fields differ.
- [x] Add focused `action_ai.test.ts` checks verifying: `buildD10Pmf` precomputed-mask parity with closure predicates, `evaluateTargetEv` parity for `cannotCrit`, `halfOnMiss`, `impactMissThreshold`, `damageMultiplierTaken === 0.5`, `conditionalExtra`, and `isSteeled` cases, and `scoreActionForTargets` parity when dual-strike changes `isRanged`/`isProjectile`.

### Step 5: Switch `npm run benchmark_combats` to Cached Compiled Node Runner
- **Contracts:** `§2.6`
- **Files:**
  - `typescript/scripts/run_benchmark_combats.mjs` [new]
  - `typescript/package.json`
- **Worker Gate:** `Set-Location typescript; npm.cmd run benchmark_combats -- --build-groups stock,custom --seed 42` (first run builds `dist/`; second run skips compile and completes in ≤ 4.0s wall; verify mtime invalidation by touching one non-test file in `src/scripts/` and confirming rebuild triggers)
- **Wave / Final Gate:** Confirm `git status --short` shows no unexpected tracked build artifacts (`dist/` and `tsconfig.tsbuildinfo` stay ignored).
- **Model:** `inherit`

- [x] Create `typescript/scripts/run_benchmark_combats.mjs` implementing the `§2.6` freshness scan (non-test `.ts` files under `src/` plus `tsconfig.json` vs `dist/scripts/run_benchmark_combats.js`), invoking `tsc` (`--incremental --tsBuildInfoFile tsconfig.tsbuildinfo`) and `tsc-alias` via `node` directly (no `.cmd` shim overhead) only when stale, then running `node dist/scripts/run_benchmark_combats.js` with forwarded CLI args.
- [x] Update `typescript/package.json` script `"benchmark_combats"` to `"node scripts/run_benchmark_combats.mjs"`. Leave `"balance:matrix"` unchanged.
- [x] Verify both cold build (after deleting `dist/scripts/run_benchmark_combats.js`) and warm execution (no rebuild), plus stale-file detection and error-exit propagation on invalid CLI args (e.g. `--iterations 0` exits non-zero).

### Step 6: Full Verification, Final Benchmark & Reference Ledger Closure
- **Contracts:** `None`
- **Files:**
  - `.agent/planning/benchmark_combats_perf.md`
  - `.agent/planning/benchmark_combats_perf_reference.md`
- **Worker Gate:** `Set-Location typescript; node dist/scripts/profile_benchmark_combats.js --compare scratch/bench_baseline.json --seed 42 --iterations 200 --build-groups stock,custom --out-profile scratch/after.cpuprofile && npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint,prettier-check,test`
- **Wave / Final Gate:** Clean temporary `typescript/scratch/` benchmark files after recording final metrics; confirm `balance_diagnostics.ts` / `balance_diagnostics.test.ts` remain untouched.
- **Model:** `inherit`

- [x] Run final compiled `--compare` parity + timing check and capture before/after table (wall clock, reported sim ms, ms/turn, top remaining CPU consumers).
- [x] Run full `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint,prettier-check,test` (cancel and bisect if >60s hang).
- [x] Update `benchmark_combats_perf_reference.md` `Status:` to `Completed (<commit>)` with final before/after numbers and mark all checkboxes via `npm.cmd run plan:check -- --all .agent/planning/benchmark_combats_perf.md`.
- [x] Remove temporary `typescript/scratch/bench_baseline.json` and `typescript/scratch/after.cpuprofile`.

---

## §4 Retrospective & Follow-Up Work

### Outcome vs. Target (`--build-groups stock,custom --seed 42 --iterations 200`)

| Metric | Baseline (`tsx`, `9c862f9c`) | Plan Target | Actual (Compiled) | Status |
| --- | ---: | ---: | ---: | --- |
| Reported sim runtime | `14,218 ms` | `≤ 2,500 ms` | **`5,377 ms`** (`2.64×`) | Significant win; missed stretch target |
| Throughput | `0.5517 ms/turn` | — | **`0.2086 ms/turn`** | `2.64×` |
| Warm wall clock | — (`~21.7s` in prior plan baseline) | `≤ 4.0s` | **`7.89s`** (`5.38s` sim + `~2.5s` startup/load) | Missed stretch target |
| Cold wall clock | — | `≤ 13.0s` | **`15.98s`** (full `tsc` + `tsc-alias` + run) | Slightly over target |
| Parity (`--compare`) | baseline (24 cells, 4,800 combats, 25,772 turns) | 0 diffs | **OK (0 diffs exceeding tolerances)** | Met |

### What Went Well

- **Baseline-first parity harness paid off immediately:** Capturing `scratch/bench_baseline.json` before editing and running `--compare` after every step caught zero drift and gave crisp per-step attribution (`14,218ms → 11,515ms → 10,367ms → 6,838ms → 5,377ms`).
- **Every targeted hotspot was completely eliminated from the CPU profile:** `buildD10Pmf` (11.4% → <0.8%), `deriveEffectModifiers` (6.3% → <0.8%), `normalizeTagString` (2.4% → <0.8%), `evaluateAttackAdjustments` (1.1% → <0.8%), `getVitalWoundModifiers` (0.6% → <0.8%), `clonePerDefenseModifiers` (0.5% → <0.8%), and `tsx` `__name` / `set filename` overhead (15.6% → gone).
- **Exact parity preserved on the first try:** All 24 cells, 4,800 combats, and 25,772 turns matched with 0 diffs across `winRatePp`, `drawRatePp`, `avgTurns`, `dpr`, and `cvPct`.
- **Plan scope discipline:** Pre-existing `balance_diagnostics.ts` / `balance_diagnostics.test.ts` stayed untouched, and all edits stayed cleanly isolated in pure combat modules and the new runner.
- **Step-by-step unit tests caught subtle contract details:** Checking `DicePool.averageDamage()` before inlining `expectedPoolDamage` preserved `pool.multiplier` and `pool.weak` semantics without bugs.

### What Went Poorly / Surprises

- **Aggressive wall-clock / sim-runtime target:** The `≤ 2.5s` sim / `≤ 4.0s` warm wall targets assumed larger gains from single-thread JS tuning alone. After removing all leaf churn, `tsx` overhead, and redundant variant derivations, the remaining `5.38s` is genuine per-turn AI simulation work, plus `~2.5s` of Node/module/build-load startup.
- **`tsc --incremental` silently skips missing outputs:** Deleting `dist/scripts/run_benchmark_combats.js` while leaving `tsconfig.tsbuildinfo` intact caused `tsc --incremental` to treat the build as up to date and exit without emitting the entry JS. We fixed this in `scripts/run_benchmark_combats.mjs` by deleting `tsconfig.tsbuildinfo` whenever `!fs.existsSync(entryPath)`.
- **Minor typecheck gaps in newly written tests:** Running `vitest` alone missed 3 test-only TS issues (fixed before closing):
  - `Object.freeze(new DicePool(...))` drops private methods in TypeScript unless cast back to `DicePool`.
  - New test fixtures used string literals that didn't match strict unions (`'protected'` vs `'braced'`, `'round'` vs `'fixed'` + `instanceId`, `'Fighter'` vs `'fighter'`, `p10`/`p50` vs `median`, `impactMissThreshold: 2` vs `0 | 5 | 8`).
- **Parallel `verify` CPU contention:** Running `verify --gates ...,typecheck,lint,prettier-check,test` in parallel caused 4 heavy suites (`stock_characters`, `stock_monsters`, `audit_rules`, `audit_rules_coverage`) to hit Vitest's 5s default timeout. All 4 passed easily (1.4s–2.5s each) when re-run standalone.
- **Plan baseline `HEAD` drifted before execution:** The plan cited `6df28793` with 4 dirty files, while execution started on `9c862f9c` with a clean tree (aside from the two planning docs). Capturing a fresh baseline snapshot at Step 1 handled this cleanly.
- **Pre-existing unrelated failure:** `src/scripts/balance_diagnostics.test.ts` (`buildMarkdownSummary aligns table columns and pipe delimiters visually`) failed during `verify` and was left untouched per plan scope.

### Useful Avenues for Potential Future Work

Ordered roughly by expected payoff vs. complexity (grounded in the post-optimization compiled CPU profile of 3,601 samples):

1. **`worker_threads` cell-level parallelism (biggest remaining wall-clock win, ~2.5×–4×):**
   - Because each of the 24 benchmark cells is completely independent and deterministically seeded, distributing cells across `os.cpus().length - 1` workers can cut the `5.38s` sim to `~1.0–1.5s`.
   - Requires coordinating with `balance_diagnostics.ts` (deferred here to keep it untouched).
2. **Closed-form / cached `evaluateTargetEv` (23.5% self time, largest remaining single-thread hotspot):**
   - Even with `nonZeroRolls`, `evaluateTargetEv` still loops over every non-zero PMF bucket per `(action, target, variant)`. Precomputing cumulative survival / tail tables (`P(roll >= k)` and `E[critCount | roll >= k]`) per PMF entry turns the per-roll loop into **O(1)** arithmetic on the fast path (`!secondary && !halfOnMiss && impactThreshold === 0`).
3. **Reduce `scoreVariant` (13.7%) and `scoreActionForTargets` (6.7%) object/allocation churn:**
   - Avoid allocating intermediate `{ targetId, ev }[]`, `.filter(...)`, and `.slice(...)` arrays on every action evaluation, especially when `maxTargets === 1` (single-target top-1 scan needs zero sorting or array allocation).
4. **Trim `deriveAttackContext` (7.3%) + `deriveTargetsContextAndAdjustments` (4.0%) for repeat calls within a turn:**
   - When an actor evaluates multiple strikes/actions against the same target on the same turn (no state mutation between candidate scores), attacker/target effect modifiers, vital wound checks, and engagement modifiers are identical. Caching a lightweight per-`(attackerId, targetId)` snapshot for the duration of `selectBestAction` avoids re-deriving them per action.
5. **Fast startup / smaller warm build-load overhead (`~2.5s`):**
   - Investigate the `~2.5s` gap between `WARM_WALL_MS` (`7.89s`) and reported sim (`5.38s`). Common culprits are loading unused modules eagerly or compiling/loading `stock_characters` / `stock_monsters` data on startup; lazy-loading or caching parsed JSON could shave `~1–2s` off every run.
6. **Follow-up cleanup / hardening:**
   - Investigate and fix the pre-existing `balance_diagnostics.test.ts` table-alignment assertion separately.
   - Consider running `typecheck` in Worker Gates (or adding a fast `tsc -p tsconfig.test.json --noEmit` check) for newly added test files so strict union mismatches surface before Step 6.
