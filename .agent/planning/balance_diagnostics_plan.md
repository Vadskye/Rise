# Phase 6a: Balance Diagnostics, Telemetry & Damage Investigation

> **Executable Plan** for Phase 6 (early `6a` pass) of [combat_simulator_roadmap.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/combat_simulator_roadmap.md).
> Evidence, `HEAD` measurements, helper-body findings, and design rationale live in [balance_diagnostics_plan_reference.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/balance_diagnostics_plan_reference.md) (one-way link; do not attach the reference file to execution workers).

---

## §0 Baseline, Session Protocol & Execution Plan

- **Verified `HEAD`:** `be5b9ed86` (`practical cutover`). Working tree clean at planning time.
- **Verified baseline gate:** `Set-Location typescript; npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` → PASS (`eol`: 549 files LF; `feats-lock`: 89 feats, 428 features, 32 embedded, `sha256=f68c42d9a830`; `typecheck`: 0 errors; `lint`: 0 errors, 0 warnings).
- **Verified corpus baseline (`audit:rules --summary` / `--stats`):**
  - 6 corpora classified: `archetype=456` (100% combat), `augment=70` (`59` combat: `5d=51, 5g=8`), `feat_feature=428` (`337` combat), `maneuver=302` (`302` combat), `cantrip=21` (`11` combat), `spell=957` (`915` combat), `ritual=169` (`0` combat), `material=15` (`15` combat + `12` Dragon Types).
  - Active ability stats (`maneuver`/`cantrip`/`spell` only): `checked=1228, parsed=1226, failed=2 [complete=884, escapeHatch=2, engineGap=340, unparsedClause=0]`.
- **Stop-and-flag rules:**
  - Re-verify `git status --short` and `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` before editing.
  - Never read or edit `creature.ts` or `sheet_worker.ts` whole.
  - Never add files directly under `typescript/data/builds/*.json` (`starter_builds.test.ts:102` and `corpus.test.ts:193` assert exactly 8 top-level JSON files). Place new Phase 6 outlier fixtures under `typescript/data/builds/outliers/`.
  - Stop and report if a material/augment fixture triggers `SCHEMA_ERROR` or `UNKNOWN_AUGMENT`, if `DprAttribution` additive invariant drifts on any existing test, or if `run_benchmark_combats.ts` exceeds `30s` at `20` iterations / level `11`.
- **Worker context & token-hygiene rules:**
  - Omit `balance_diagnostics_plan_reference.md` from execution worker prompts.
  - Inline each step's checklist, exact file paths, `§2` contract excerpt, and Worker Gate; ban re-reading the full plan file.
  - Run `npx.cmd prettier --write <touched-files>` before targeted `vitest` inside each Worker Gate.
  - Workers run targeted tests only; Coordinator runs compile/static gates after Wave 2 and full `npm.cmd run verify` at Step 5 exit.
  - Use `npm.cmd run plan:check` to mark step checkboxes when executing.

### Execution Plan (`Coordinator` vs. `Worker`)

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1 | `inline` | — | — | `inherit` | targeted combat/build tests + `typecheck` |
| 2 | Step 2, Step 3 | `parallel` | Wave 1 | Yes (0 overlap) | `inherit` | workers: prettier + targeted tests; parent: `eol,feats-lock,typecheck,lint` |
| 3 | Step 4 | `subagent` | Wave 2 | — | `inherit` | prettier + `balance_diagnostics.test.ts` + perf sanity run |
| 4 | Step 5 | `inline` | Wave 3 | — | `inherit` | full `6a` audit + matrix run + report + full `npm.cmd run verify` |

---

## §1 Goal, Non-Goals & High-Level Design

### Goal

Deliver the Phase `6a` diagnostic toolkit and initial damage investigation report on `HEAD` (`be5b9ed86`), **re-runnable unchanged as Phase `6b`** once Stage `5f`'s tail and `5h-b` retirement land:

1. **Exact combat telemetry:** Fix dropped retaliation `recordDpr`, separate `dotDamage`, `zoneDamage`, and `delayedDamage` out of `extraFlat` while preserving the additive `DprAttribution` sum invariant, add per-combatant and per-ability DPR maps, and add TTK percentiles (`median`, `p90`, `min`, `max`) plus `drawRate`.
2. **Unified 6-corpus coverage audit:** Extend `audit:rules` with `--coverage` reporting exact `complete` / `partial` / `unsupported` / `unsupported_engine_gap` / `excluded_non_combat` counts and `%` (both `combatRelevant` and `totalCorpus`) across all 6 corpora plus ranked blocking clauses/reasonCodes.
3. **Material & augment outlier coverage:** Add 3 material/augment-equipped level-11 outlier builds under `typescript/data/builds/outliers/` without modifying the 8 starter builds.
4. **Upgraded benchmark matrix & outlier flagger:** Replace/upgrade `run_benchmark_combats.ts` in place (aliased as `npm.cmd run balance:matrix`) to run compiled `BuildSpec` stock baselines across `[2, 5, 8, 11, 14, 17, 20]` and outlier builds at level `11` against `evil_twins`, `non_elite_swarm`, and `solo_elite`, flagging configurable tiered ratios (`DPR >= 1.5x` `high`, `>= 2.0x` `severe`, `TTK <= 0.67x` `fast_kill`) with optional `--fail-on-outlier`.
5. **Phase `6a` investigation report:** Emit JSON artifacts and write `.agent/reports/damage_balance_audit.md` attributing top damage drivers and giving exact `6b` re-run commands.

### Non-Goals

- Fixing Stage `5f`'s remaining `2` failed spells or `340` `engineGap` active abilities (documented in the report, not modified here).
- Retiring legacy `*Modifiers()`, `parse_attack_effect.ts`, or `parse_archetype_active_ability.ts` (deferred to `5h-b`).
- Editing the 8 top-level starter builds in `typescript/data/builds/*.json`.
- Modifying `DamageBreakdown` in `dice.ts` / `combat_math.ts` (only direct attacks produce `DamageBreakdown`; `dotDamage`/`zoneDamage`/`delayedDamage` live on `DprAttribution`).
- Building a web UI or plotting dashboard.

### Why This Design

- **Additive `DprAttribution` extension without touching `DamageBreakdown`:** Retaliations call `executeReactiveAttack()` which already computes `DamageBreakdown` (incl. `explosionBonus`); `combat_turn.ts:658–668` simply drops the return value. Delayed/zone/DoT ticks bypass `computeDamageBreakdown()` and write straight to `dpr.extraFlat` at `combat_turn.ts:1463,1515,1549`. Putting `dotDamage`/`zoneDamage`/`delayedDamage` on `DprAttribution` fixes attribution cleanly with zero churn in `combat_math.ts` or `action_economy.ts`.
- **Subdirectory `typescript/data/builds/outliers/`:** Preserves `starter_builds.test.ts:102` and `corpus.test.ts:193` (both assert exactly 8 top-level `.json` files) with zero edits to starter test suites.
- **In-place upgrade of `run_benchmark_combats.ts`:** Reuses the existing benchmark script path while adding `--legacy` for before/after comparisons against pre-compiler `Creature` runs.
- **Risks:** `combat_turn.ts` is `1,614L` — keep edits strictly surgical at the 4 DPR recording sites (`L119`, `L658`, `L1012`, `L1463/1515/1549`). High-level `evil_twins` or solo-elite fights may occasionally hit the 100-round draw cap; `drawRate` surfaces those explicitly.

---

## §2 Concrete Contracts

### §2.1 Extended `DprAttribution` & `CombatSimulationResult` (`typescript/src/combat/combat_types.ts`)

```ts
export interface DprAttribution {
  baseDamage: number;
  power: number;
  extraDice: number;
  extraFlat: number;
  damagePenalties: number;
  critBonus: number;
  explosionBonus: number; // Orthogonal counterfactual; excluded from additive sum
  featBonus: number;
  archetypeBonus: number;
  materialBonus: number;
  augmentBonus: number;
  buffDebuffDelta: number;
  halfOnMiss: number;
  dotDamage: number;
  zoneDamage: number;
  delayedDamage: number;
  totalDamage: number; // Exact sum of all fields except explosionBonus
}

export interface TurnsPercentiles {
  min: number;
  median: number;
  p90: number;
  max: number;
}

export interface TeamFightStats {
  initialTotalHp: number;
  attacks: number;
  hits: number;
  targetAttempts: number;
  actionHits: number;
  dpr: DprAttribution;
  dprByCombatant: Record<string, DprAttribution>;
  dprByAbility: Record<string, DprAttribution>;
  vitalWoundsTaken: number;
}

export interface CombatSimulationResult {
  averageTurns: number;
  turnsPercentiles?: TurnsPercentiles;
  drawRate?: number; // % of iterations ending with winner === null
  winRates: Record<string, number>;
  averageHpPercentRemaining: Record<string, number>;
  averageHitRates: Record<string, number>;
  actionHitRates: Record<string, number>;
  targetHitRates: Record<string, number>;
  averageDprByTeam?: Record<string, DprAttribution>;
  averageDprByCombatant?: Record<string, Record<string, DprAttribution>>;
  averageDprByAbility?: Record<string, Record<string, DprAttribution>>;
  averageVitalWoundsByTeam?: Record<string, number>;
  seed?: number;
}
```

- **Rounding / percentile rule:** Sort per-fight `turns` ascending (`n = turns.length`). Nearest-rank percentile: `idx = Math.max(0, Math.min(n - 1, Math.ceil((p / 100) * n) - 1))` for `median` (`p = 50`) and `p90` (`p = 90`).
- **DPR scaling rule:** `averageDprByTeam`, `averageDprByCombatant[team][combatantName]`, and `averageDprByAbility[team][abilityName]` all divide by `Math.max(1, totalTurns)` so per-combatant and per-ability sums reconcile exactly to `averageDprByTeam[team]` (for each additive key and `totalDamage`).
- **Combatant key:** Key `dprByCombatant` strictly by `snapshot.id` so identical monster names inside `4x` swarms never overwrite each other.
- **Unified DPR helper:** Add `recordSourceDpr(state, teamName, combatantId, abilityName, applyFn)` in `combat_turn.ts`, applying `applyFn` identically to `teamStats.dpr`, `teamStats.dprByCombatant[combatantId]`, and `teamStats.dprByAbility[abilityName]`.
- **Retaliation attribution:** In `executeRetaliations()` (`combat_turn.ts:658–668`), read `const res = reactiveResult.resolutions[ret.targetId]; if (!reactiveResult.blockedByChaining && res)` and call `recordSourceDpr` with ability key `'retaliate'`, combatant key `ret.actorId`, and `res.breakdown` (`RetaliationHookPayload` has no `sourceName` field).
- **Tick attribution:**
  - Delayed damage (`combat_turn.ts:1463`): `dpr.delayedDamage += dmg`, `dpr.totalDamage += dmg`, ability key `'delayed'` (never `delayed:${entry.entryId}`, which fragments per cast), combatant key `entry.sourceId`.
  - Zone DoT (`combat_turn.ts:1515`): `dpr.zoneDamage += dmg`, `dpr.totalDamage += dmg`, ability key `zone:${zone.name}`, combatant key `zone.sourceId`.
  - Regular DoT (`combat_turn.ts:1549`): `dpr.dotDamage += dmg`, `dpr.totalDamage += dmg`, ability key `dot:${event.effectId}`, combatant key `event.sourceId` (retaining the existing `sourceSnapshot && state.teamStats[sourceSnapshot.teamName]` guard so orphaned DoTs without a known team are skipped).

### §2.2 Unified 6-Corpus Coverage Contract (`typescript/src/scripts/audit_rules_coverage.ts`)

```ts
export interface CoverageStatusCounts {
  complete: number;
  partial: number;
  unsupported: number;
  unsupported_engine_gap: number;
  excluded_non_combat: number;
}

export interface CorpusCoverageRow {
  corpus: CorpusKind;
  total: number;
  combatRelevant: number;
  counts: CoverageStatusCounts;
  combatCompletePct: number; // complete / max(1, combatRelevant) * 100
  totalCompletePct: number; // complete / max(1, total) * 100
  escapeHatchCount: number;
  graduationReadyCount: number;
}

export interface BlockingClauseEntry {
  corpus: CorpusKind;
  reasonCode: CompileReasonCode; // from @src/compiler/types
  clauseText: string;
  count: number;
  exampleUnitKeys: string[];
}

export interface SixCorpusCoverageReport {
  rows: CorpusCoverageRow[]; // All 8 CorpusKind rows (grouped conceptually as 6 families; ritual is excluded_non_combat: 169)
  totals: Omit<CorpusCoverageRow, 'corpus'>;
  topBlockers: BlockingClauseEntry[]; // Top 25 ranked by count desc
}
```

- CLI integration on `npm.cmd run audit:rules -- --coverage [--json] [--out <path>] [--corpus <kind>] [--limit <n>]`.
- `parseAuditCliArgs` allows `--limit <n>` with `--coverage` (not only `--unparsed`) and rejects `--coverage` combined with `--stats`, `--summary`, or `--unparsed`.
- Must classify every unit in `report.units` once so `complete + partial + unsupported + unsupported_engine_gap + excluded_non_combat === total`.
- Reuse active-ability status bucketing from `audit_rules_stats.ts`, evaluate `graduationReadyCount` via `evaluateEscapeHatches` (`src/compiler/escape_hatches.ts`), and map `material` units via `MATERIALS_DATA` (passing `DRAGON_TYPES_DATA[0]` when `record.requiresDragonType` is true) into `compileMaterial(record, dragonType?)`.

### §2.3 Benchmark Matrix & Outlier Flagging Contract (`typescript/src/scripts/balance_diagnostics.ts`)

```ts
export type EncounterKind = 'evil_twins' | 'non_elite_swarm' | 'solo_non_elite' | 'solo_elite';

export interface OutlierThresholds {
  highDprRatio: number; // default 1.5
  severeDprRatio: number; // default 2.0
  fastTtkRatio: number; // default 0.67
}

export interface BalanceCellResult {
  buildId: string;
  buildName: string;
  kind: 'stock_party' | 'stock_solo' | 'outlier_solo';
  baseClass: RiseBaseClass; // from @src/character_sheet/rise_data
  level: number;
  encounter: EncounterKind;
  enemyLabel: string;
  iterations: number;
  seed: number;
  winRate: number;
  drawRate: number;
  avgHpPercentRemaining: number;
  avgVitalWounds: number;
  turns: TurnsPercentiles & { average: number };
  dpr: DprAttribution;
  topAbilities: Array<{ ability: string; dpr: number; sharePct: number }>;
  dprRatioVsBaseline?: number;
  ttkRatioVsBaseline?: number;
  flags: Array<{ kind: 'high_dpr' | 'severe_dpr' | 'fast_kill'; detail: string }>;
}
```

- **Baseline pairing rule:**
  - `stock_party` cells run at each level in `--levels` (default `[2, 5, 8, 11, 14, 17, 20]`) across `evil_twins`, `non_elite_swarm` (`4x`), and `solo_elite` (`1x`).
  - `stock_solo` comprises **5** level-11 baselines: `stock_cleric_11`, `stock_fighter_11`, `stock_rogue_11`, `stock_wizard_11` (from `data/builds/stock_*_11.json`) plus `Barbarian 11` compiled from `StockCharacters` via `stockCharacterToBuildSpec`.
  - `outlier_solo` comprises **7** level-11 outliers: the 4 top-level `data/builds/outlier_*.json` files plus the 3 new `data/builds/outliers/*.json` files.
  - Both `stock_solo` and `outlier_solo` run against `evil_twins` (`1x` clone of self for `stock_solo`; `1x` same-class `stock_solo` baseline for `outlier_solo`), `solo_non_elite` (`1x` level-11 non-elite monster), and `solo_elite` (`1x` level-11 elite monster). Every `outlier_solo` cell compares DPR and average TTK strictly against its matching same-class `stock_solo` cell.
- **Outlier flags (deterministic, zero-safe):**
  - Skip ratio flags when `baseline.dpr.totalDamage <= 0` or `baseline.turns.average <= 0`.
  - If `dprRatio >= thresholds.severeDprRatio`, push `severe_dpr` (do not also push `high_dpr`). Else if `dprRatio >= thresholds.highDprRatio`, push `high_dpr`.
  - If `ttkRatio <= thresholds.fastTtkRatio`, push `fast_kill`.
- **Snapshot ID uniqueness:** Always rewrite duplicate member snapshot IDs via `withUniqueMemberIds(snapshots, suffixPrefix)` for **both** `evil_twins` (`_twin`) and `4x non_elite_swarm` (`_0`..`_3`) before calling `CombatScenario.fromSnapshots()` so `snapshots[member.id]` never collides.

---

## §3 Ordered Implementation Steps

### Step 1: Fix Retaliation & Tick Telemetry, Add Per-Source DPR & TTK Percentiles
- **Contracts:** `§2.1`
- **Files:**
  - `typescript/src/combat/combat_types.ts`
  - `typescript/src/combat/combat_scenario.ts`
  - `typescript/src/combat/combat_turn.ts`
  - `typescript/src/combat/action_ai.test.ts`
  - `typescript/src/combat/combat_context.test.ts`
  - `typescript/src/combat/effects.test.ts`
  - `typescript/src/combat/hook_dispatch.test.ts`
  - `typescript/src/builds/materials_augments.test.ts`
  - `typescript/src/builds/martial_sim_smoke.test.ts`
  - `typescript/src/combat/combat_scenario.test.ts`
- **Checklist:**
  - [x] Extend `DprAttribution` (`dotDamage`, `zoneDamage`, `delayedDamage`), `TeamFightStats` (`dprByCombatant`, `dprByAbility`), and `CombatSimulationResult` (`turnsPercentiles`, `drawRate`, `averageDprByCombatant`, `averageDprByAbility`) in `combat_types.ts`.
  - [x] Update `emptyDprAttribution`, `addDprAttribution`, `scaleDprAttribution`, `initializeFightStateWithSnapshots`, and `runSimulationIterations` in `combat_scenario.ts` to compute `turnsPercentiles`, `drawRate`, `averageDprByCombatant`, and `averageDprByAbility`.
  - [x] Add `recordSourceDpr(state, teamName, combatantId, abilityName, applyFn)` helper in `combat_turn.ts`; call it from primary attack (`L1012`), `executeRetaliations` (`L658–668`, guarding `!reactiveResult.blockedByChaining && reactiveResult.resolutions[ret.targetId]` and recording `.breakdown` under `'retaliate'`), delayed ticks (`L1463` → `delayedDamage`, key `'delayed'`), zone DoT ticks (`L1515` → `zoneDamage`, key `zone:${zone.name}`), and DoT ticks (`L1549` → `dotDamage`, key `dot:${event.effectId}`).
  - [x] Update BOTH `DprAttribution` (`dotDamage: 0, zoneDamage: 0, delayedDamage: 0`) AND `TeamFightStats` (`dprByCombatant: {}, dprByAbility: {}`) literals in the 5 test files (`action_ai.test.ts:158-179`, `combat_context.test.ts:161-183`, `effects.test.ts:28-51`, `hook_dispatch.test.ts:17-40`, `materials_augments.test.ts:26-48`), plus `sumDprComponents` in `martial_sim_smoke.test.ts:10-27`.
  - [x] Add targeted tests in `combat_scenario.test.ts` covering: retaliation damage recorded in `dpr`, `dotDamage`/`zoneDamage`/`delayedDamage` separated from `extraFlat` with exact additive sum invariant, `averageDprByCombatant` & `averageDprByAbility` summing to `averageDprByTeam`, `turnsPercentiles` (`min <= median <= p90 <= max`), and `drawRate`.
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/combat/combat_types.ts src/combat/combat_scenario.ts src/combat/combat_turn.ts src/combat/action_ai.test.ts src/combat/combat_context.test.ts src/combat/effects.test.ts src/combat/hook_dispatch.test.ts src/builds/materials_augments.test.ts src/builds/martial_sim_smoke.test.ts src/combat/combat_scenario.test.ts; npx.cmd vitest run src/combat/combat_scenario.test.ts src/combat/combat_turn.test.ts src/combat/hook_dispatch.test.ts src/combat/delayed_effects.test.ts src/combat/zones.test.ts src/builds/materials_augments.test.ts src/builds/martial_sim_smoke.test.ts`
- **Wave / Final Gate:** `Set-Location typescript; npm.cmd run typecheck`
- **Model:** `inherit`

### Step 2: Implement Unified 6-Corpus Coverage Audit (`audit:rules -- --coverage`)
- **Contracts:** `§2.2`
- **Files:**
  - `typescript/src/scripts/audit_rules_coverage.ts` [new]
  - `typescript/src/scripts/audit_rules_coverage.test.ts` [new]
  - `typescript/src/scripts/audit_rules.ts`
  - `typescript/src/scripts/audit_rules.test.ts`
  - `typescript/src/scripts/audit_rules_corpus.ts`
- **Checklist:**
  - [x] Add `coverage: boolean` (`--coverage`) to `AuditCliArgs` and `parseAuditCliArgs` in `audit_rules.ts` (`L150-166, 343-365`): allow `--limit` with `--coverage` and reject `--coverage` combined with `--stats`, `--summary`, or `--unparsed`.
  - [x] Update the 9 exact `.toEqual()` assertions in `audit_rules.test.ts` (`L152,163,189,199,209,219,231,253,264`) for `coverage: false` and add a test verifying `--coverage --limit` passes while `--coverage --stats` throws.
  - [x] Implement `collectSixCorpusCoverage(units, options)` and `formatSixCorpusCoverage(report)` in `audit_rules_coverage.ts`, emitting all 8 `CorpusKind` rows (reusing `audit_rules_stats.ts` active-ability bucketing, `evaluateEscapeHatches` for `graduationReadyCount`, `MATERIALS_DATA` + `DRAGON_TYPES_DATA[0]` for `compileMaterial`, plus `compileArchetypePassive`, `compileArchetypeSubChoice`, `compileAugment`, and `compileFeatFeature`).
  - [x] Compute `topBlockers` ranked by descending frequency across all non-excluded failures (grouping by `corpus`, typed `CompileReasonCode`, normalized `clauseText`).
  - [x] Wire `args.coverage` in `audit_rules_corpus.ts` (supports `--json`, `--out <path>`, `--corpus <kind>`, `--limit <n>`).
  - [x] Add unit tests in `audit_rules_coverage.test.ts` verifying per-corpus partition invariant (`complete + partial + unsupported + unsupported_engine_gap + excluded_non_combat === total`), percentages, `escapeHatchCount`/`graduationReadyCount`, and blocker ranking.
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/scripts/audit_rules_coverage.ts src/scripts/audit_rules_coverage.test.ts src/scripts/audit_rules.ts src/scripts/audit_rules.test.ts src/scripts/audit_rules_corpus.ts; npx.cmd vitest run src/scripts/audit_rules_coverage.test.ts src/scripts/audit_rules.test.ts`
- **Wave / Final Gate:** Post-wave `eol,feats-lock,typecheck,lint`
- **Model:** `inherit`

### Step 3: Add Material & Augment Outlier Build Fixtures
- **Contracts:** `§0` (`typescript/data/builds/outliers/` isolation rule)
- **Files:**
  - `typescript/data/builds/outliers/outlier_diamondsteel_crit_striker.json` [new]
  - `typescript/data/builds/outliers/outlier_augment_dual_stacker.json` [new]
  - `typescript/data/builds/outliers/outlier_stamina_mighty_burst.json` [new]
  - `typescript/src/builds/outlier_builds.test.ts` [new]
- **Checklist:**
  - [x] Author `outlier_diamondsteel_crit_striker.json` (level 11 Rogue: `Pure Diamondsteel` `kama`, `Adamantine` `battleaxe`, `Finishing Maneuver` on `Heartpiercer` [rank 1, `excessRank = 3`]).
  - [x] Author `outlier_augment_dual_stacker.json` (level 11 Fighter: `Pure Adamantine` `smallsword`, `Pure Diamondsteel` `morningstar`, `Mighty Maneuver` on `Two-Weapon Rend` / `Twinblade Carver` as rank permits).
  - [x] Author `outlier_stamina_mighty_burst.json` (level 11 Barbarian: `Pure Starmetal` `greataxe`, `Mighty Maneuver` on `Muscle Burst` [rank 3, `excessRank = 1`, `+2` extra damage — do not augment rank-4 non-style `Double Damage`]; `staminaPolicy: 'burnNegative'`).
  - [x] Verify every maneuver rank <= archetype rank (or explicit valid `excessRank >= 0`) and confirm `starter_builds.test.ts` and `corpus.test.ts` still see strictly 8 top-level JSON files.
  - [x] Add `outlier_builds.test.ts` asserting 0 errors via `loadBuildSpec({ useCompiler: true, actionMode: 'fallback' })`, exact additive `DprAttribution` invariants in a 20-fight seeded simulation, `Pure Diamondsteel` increasing `critAccuracyBonus` on `outlier_diamondsteel_crit_striker`, and `materialBonus >= 0` / `augmentBonus >= 0` with `> 0` where extra-damage materials/augments trigger (`outlier_augment_dual_stacker` / `outlier_stamina_mighty_burst`).
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/builds/outlier_builds.test.ts; npx.cmd vitest run src/builds/outlier_builds.test.ts src/builds/starter_builds.test.ts`
- **Wave / Final Gate:** Post-wave `eol,feats-lock,typecheck,lint`
- **Model:** `inherit`

### Step 4: Upgrade `run_benchmark_combats.ts` & Outlier Flagging Engine
- **Contracts:** `§2.1, §2.3`
- **Files:**
  - `typescript/src/scripts/balance_diagnostics.ts` [new]
  - `typescript/src/scripts/balance_diagnostics.test.ts` [new]
  - `typescript/src/scripts/run_benchmark_combats.ts`
  - `typescript/package.json`
- **Checklist:**
  - [x] Implement `balance_diagnostics.ts` with pure helpers: `classifyOutliers(cells, thresholds)`, `buildMarkdownSummary(report)`, `loadOutlierBuildFiles()`, `withUniqueMemberIds(snapshots, suffixPrefix)`, and `runBalanceMatrix(options)` using `stockCharacterToBuildSpec` + `loadBuildSpec` + `CombatScenario.fromSnapshots` (`useCompiler: !options.legacy`, `actionMode: 'fallback'`). Guard `iterations <= 0` and empty enemy lists cleanly.
  - [x] Default level sweep `[2, 5, 8, 11, 14, 17, 20]` for `stock_party` (`Cleric`, `Fighter`, `Rogue`, `Wizard`) vs. `evil_twins`, `non_elite_swarm` (`4x` via `withUniqueMemberIds`), and `solo_elite` (`1x`); graceful warning + skip if a level lacks a non-elite or elite monster.
  - [x] Run level-11 `stock_solo` (`4` `data/builds/stock_*_11.json` + `Barbarian 11` via `stockCharacterToBuildSpec`) and `outlier_solo` (`4` top-level `data/builds/outlier_*.json` + `3` `data/builds/outliers/*.json`) against `evil_twins`, `solo_non_elite` (`1x`), and `solo_elite` (`1x`); pair every `outlier_solo` against its matching same-class `stock_solo` baseline.
  - [x] Upgrade `run_benchmark_combats.ts` in place with `--iterations`, `--seed`, `--levels <csv>`, `--out-json <path>`, `--out-md <path>`, `--high-dpr-ratio`, `--severe-dpr-ratio`, `--fast-ttk-ratio`, `--fail-on-outlier`, `--legacy`, `-v/--verbose`.
  - [x] Add `"balance:matrix": "tsx src/scripts/run_benchmark_combats.ts"` to `typescript/package.json`.
  - [x] Add `balance_diagnostics.test.ts` covering boundary ratios (`1.49`/`1.5`/`2.0`, `0.67`/`0.68`, zero baseline), deterministic seeded repeatability, `withUniqueMemberIds` collision safety for both `evil_twins` and `4x non_elite_swarm`, and additive `DprAttribution` invariant on matrix output.
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/scripts/balance_diagnostics.ts src/scripts/balance_diagnostics.test.ts src/scripts/run_benchmark_combats.ts; npx.cmd vitest run src/scripts/balance_diagnostics.test.ts; npm.cmd run balance:matrix -- --seed 42 --iterations 20 --levels 11`
- **Wave / Final Gate:** `Set-Location typescript; npm.cmd run typecheck`
- **Model:** `inherit`

### Step 5: Run Phase `6a` Audit, Write Damage Balance Report & Sync Roadmap
- **Contracts:** `§2.1, §2.2, §2.3`
- **Files:**
  - `.agent/reports/damage_balance_audit.md` [new]
  - `.agent/reports/coverage_audit_6a.json` [new]
  - `.agent/reports/balance_matrix_6a.json` [new]
  - `.agent/planning/combat_simulator_roadmap.md`
- **Checklist:**
  - [x] Run `Set-Location typescript; npm.cmd run audit:rules -- --coverage --json --out ../.agent/reports/coverage_audit_6a.json`.
  - [x] Run `Set-Location typescript; npm.cmd run balance:matrix -- --seed 42 --iterations 200 --out-json ../.agent/reports/balance_matrix_6a.json` (`57` cells × `200` iters = `11,400` fights; set `NotificationTimeoutSeconds: 180` and record exact wall-clock time, seed, and command).
  - [x] Write `.agent/reports/damage_balance_audit.md` with: (1) executive summary & top flagged outliers, (2) level-sweep matrix table (`2, 5, 8, 11, 14, 17, 20`) with TTK mean/median/p90, win/draw rates, Vital Wounds, HP%, DPR, (3) level-11 solo/outlier DPR attribution table (incl. `materialBonus`, `augmentBonus`, `dotDamage`, `zoneDamage`, `delayedDamage`, orthogonal `explosionBonus`, and top ability share), (4) 6-corpus coverage audit summary (flagging pending `5f` tail & `5h-b`), and (5) root-cause tuning recommendations + exact Phase `6b` re-run commands.
  - [x] Sync `combat_simulator_roadmap.md` Phase 6 status to `In progress (6a done <commit>; 6b pending post-5h-b)`.
  - [x] Update `balance_diagnostics_plan_reference.md` `Status:` line to `Completed (<commit>)` and mark checkboxes via `npm.cmd run plan:check`.
- **Worker Gate:** `Set-Location typescript; npm.cmd run verify`
- **Wave / Final Gate:** Full default `npm.cmd run verify` (`eol,feats-lock,typecheck,lint,prettier-check,test,validate:stamina,validate:monsters`).
- **Model:** `inherit`
