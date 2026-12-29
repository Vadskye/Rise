# Reference Ledger: Phase 6a Balance Diagnostics, Telemetry & Damage Investigation

- **Status:** Completed (`2026-12-28`, Phase `6a`; `6b` pending post-`5h-b`)
- **Plan Date:** 2026-12-28
- **Baseline `HEAD`:** `Rise` `be5b9ed86` (`practical cutover`); clean working tree.
- **Summary:** Companion evidence ledger for Phase `6a` (early outlier diagnostics + 6-corpus coverage audit + benchmark matrix + initial damage investigation report), designed to re-run unchanged as Phase `6b` after Stage `5f` tail and `5h-b` retirement complete. Retain permanently even if the paired plan is deleted.

---

## 1. Canonical Domain / Spec Citations

| Topic / Rule | Canonical Source (`file:line`) | Current Code (`file:line`) | Status (Match / Bug / Intentional) |
| --- | --- | --- | --- |
| Attack outcome order & multi-crits | `comprehensive_codex/Combat.tex:13-36` | `typescript/src/combat/combat_math.ts:403-598` | Match (crit-only bonus checked post-hit; additive breakdown sums strictly to `finalDamage`) |
| Exploding `d10` attack rolls (2-explosion cap) | `comprehensive_codex/Combat.tex:39-41` | `typescript/src/combat/dice.ts:65,107,113,136`, `combat_turn.ts:965-1007`, `action_economy.ts:910-941` | **Intentional** — `Combat.tex` defines unbounded explosions; `maxExplosions: 2` is a simulator cap; `explosionBonus` is orthogonal counterfactual |
| Vital Wounds & negative-HP reset | `comprehensive_codex/Combat.tex:113-176` | `typescript/src/combat/combat_scenario.ts:297,403` | Match (`averageVitalWoundsByTeam` exposed) |
| Retaliation / Reactive Attack damage accounting | `core_book/Glossary.tex:598-604` | `typescript/src/combat/combat_turn.ts:658-668` | **Bug** — `executeRetaliations` discards `reactiveResult.resolutions[id].breakdown` without recording DPR |
| Ongoing / DoT / zone / delayed damage attribution | `comprehensive_codex/Combat.tex:84-109` | `typescript/src/combat/combat_turn.ts:1463,1515,1549` | **Bug / Gap** — all three tick types write into `dpr.extraFlat` instead of dedicated buckets |
| Weapon special materials (`15`) & Dragon Types | `comprehensive_codex/Equipment.tex:718-815`, `Feats.tex:670` | `typescript/src/builds/material_augment_adapter.ts:1-645` | Match (active when `useCompiler: true` and `specialMaterials` populated; none of the 8 starter builds equip materials or augments) |

## 2. Grounded Codebase Snapshot (`HEAD` `be5b9ed86`)

| File | Lines / Bytes | Key Symbols / Verified Behavior |
| --- | ---: | --- |
| `typescript/src/combat/combat_types.ts` | 549L / 15,226B | `DprAttribution` (13 additive + `explosionBonus` + `totalDamage`), `TeamFightStats`, `CombatSimulationResult`, `DelayedDamageEntry` (L299) |
| `typescript/src/combat/combat_scenario.ts` | 570L / 17,893B | `emptyDprAttribution` (L96), `addDprAttribution` (L115), `scaleDprAttribution` (L132), `runSimulationIterations` (L232-311), `CombatScenario.fromSnapshots` (L172) |
| `typescript/src/combat/combat_turn.ts` | 1,614L / 54,454B | `recordDpr` (L119), `executeRetaliations` (L612-670), primary `recordDpr` call (L1012), delayed tick (L1463), zone DoT tick (L1515), DoT tick (L1549) |
| `typescript/src/combat/action_economy.ts` | 984L / 29,026B | `executeReactiveAttack` (L759-984); computes `damageResult.breakdown` incl. `explosionBonus` (L887-941) |
| `typescript/src/combat/combat_math.ts` | 660L / 20,877B | `computeDamageBreakdown` (L372-600); exact additive invariant |
| `typescript/src/scripts/run_benchmark_combats.ts` | 110L / 3,661B | Legacy `Creature`-only stock-party matrix for levels `[2,5,8,11,14,17,20]`; no JSON/seed/DPR/TTK percentiles/outliers |
| `typescript/src/scripts/audit_rules_corpus.ts` | 87L / 3,208B | Thin CLI entrypoint for `audit:rules` (`--stats`, `--summary`, `--unparsed`, `--json`, `--out`) |
| `typescript/src/scripts/audit_rules_stats.ts` | 173L / 5,817B | Covers only 3 corpora (`maneuver`, `cantrip`, `spell`), not `archetype`, `augment`, `feat_feature`, `material` |
| `typescript/src/scripts/audit_rules.ts` | 1,620L / 52,644B | `parseAuditCliArgs` (L343-365 guards `--limit` to `--unparsed`), `runRulesAudit`, dynamic relevance classification across all 8 `CorpusKind` values |
| `typescript/src/scripts/audit_rules.test.ts` | — | Lines 152,163,189,199,209,219,231,253,264 assert exact `.toEqual()` shape of `parseAuditCliArgs(...)` |
| `typescript/src/builds/build_loader.ts` | 436L / 14,713B | `loadBuildSpec` defaults to `useCompiler: true`, `actionMode: 'strict'` (L170-171); file-loader helper defaults `actionMode ?? 'fallback'` (L322) |
| `typescript/src/compiler/corpus.test.ts` | 562L / 21,626B | `MIN_COMPILED = 1698`, `MAX_ESCAPE_HATCHES = 2`; line 184-193 asserts `data/builds/*.json` has length `8` |
| `typescript/src/builds/starter_builds.test.ts` | 365L | Line 102-109 asserts exact 8 starter build filenames in `typescript/data/builds/` |

### Corpus Audit Baseline (`audit:rules --summary` / `--stats` on `be5b9ed86`)

- Counts: `65` archetypes / `456` rank abilities, `70` `\parhead` (`8` `\subparhead` folded), `89` feats / `428` features (`+32` embedded), `302` maneuvers, `21` cantrips + `957` spells, `169` rituals, `15` materials + `12` Dragon Types.
- Combat-relevant denominators: `archetype=456`, `augment=59` (`5d=51, 5g=8`), `feat_feature=337`, `maneuver=302`, `cantrip=11`, `spell=915`, `ritual=0`, `material=15`.
- Active ability stats (`maneuver`/`cantrip`/`spell`): `total checked=1228, parsed=1226, failed=2 [complete=884, escapeHatch=2, engineGap=340, unparsedClause=0]`:
  - `maneuver`: `302/302` parsed (`complete=300, escapeHatch=1, engineGap=1`).
  - `cantrip`: `11/11` parsed (`complete=5, engineGap=6`).
  - `spell`: `913/915` parsed (`failed=2, complete=579, escapeHatch=1, engineGap=333`).

### Literal `DprAttribution` Sites Checked (`rg`)

- Runtime: `combat_types.ts:156`, `combat_scenario.ts:96,115,132,248,258,275,285,296,429`, `combat_turn.ts:119-137`.
- Tests (`DprAttribution` + `TeamFightStats`): `action_ai.test.ts:158-179`, `combat_context.test.ts:161-183`, `effects.test.ts:28-51`, `hook_dispatch.test.ts:17-40`, `materials_augments.test.ts:26-49`, `martial_sim_smoke.test.ts:10-27` (`sumDprComponents`).
- `DamageBreakdown` (separate type in `dice.ts:45` and `combat_math.ts:319,481,598`) is unchanged.

## 3. Enforcement-Tier Decisions

| Concern / Invariant | Chosen Tier | Why This Tier |
| --- | --- | --- |
| Additive `DprAttribution` sum invariant (excl. `explosionBonus`) | Script / Test (`combat_scenario.test.ts`, `martial_sim_smoke.test.ts`, `balance_diagnostics.test.ts`) | Verified across unit and simulated runs |
| 6-corpus partition (`sum(statuses) === total`) | Script / Test (`audit_rules_coverage.test.ts`) | Catches silently unclassified units or double-counting |
| Starter build directory isolation (`8` top-level JSONs) | Existing Test (`starter_builds.test.ts:102`, `corpus.test.ts:193`) | Placing new outlier builds in `data/builds/outliers/` preserves existing locks |
| Configurable outlier CI gate (`--fail-on-outlier`) | Script CLI (`run_benchmark_combats.ts` / `balance:matrix`) | Report-only by default during tuning; opt-in non-zero exit when bands are locked |

## 4. Replacement Equivalence Matrix

| Old (`X`) | New (`Y`) | Behavioral Diff / Edge Cases | Golden Snapshot / Parity Gate |
| --- | --- | --- | --- |
| Legacy `run_benchmark_combats.ts` (`Creature` + `createStandardAdventuringParty`) | Upgraded `run_benchmark_combats.ts` (`loadBuildSpec` + `CombatScenario.fromSnapshots` + `--legacy`) | Adds seeded RNG, JSON/MD outputs, DPR attribution, Vital Wounds, TTK percentiles, solo/outlier matrix, and outlier flagging; `--legacy` retains old `Creature` path for comparison | `balance_diagnostics.test.ts` seeded reproducibility + additive DPR invariant |
| Tick damage folded into `dpr.extraFlat` (`combat_turn.ts:1463,1515,1549`) | Separate `delayedDamage`, `zoneDamage`, `dotDamage` on `DprAttribution` | `totalDamage` unchanged; `extraFlat` now reflects attack extra flat damage only | `combat_scenario.test.ts` + `martial_sim_smoke.test.ts` additive sum check |
| Dropped retaliation breakdown (`combat_turn.ts:658-668`) | `recordSourceDpr` records `res.breakdown` into team/combatant/ability DPR | Increases reported `totalDamage` strictly when retaliations (e.g. *Fire Shield*) deal damage | `combat_scenario.test.ts` retaliation test |

## 5. Helper-Body & Cross-Ref Spot-Checks

- `executeRetaliations()` (`combat_turn.ts:612-670`): executes `executeReactiveAttack()` and calls `handleCreatureDeath()`, never calls `recordDpr()`. `RetaliationHookPayload` (`hook_dispatch.ts:68-75`) has no `sourceName` field; `executeReactiveAttack()` returns `{ blockedByChaining, resolutions, defeatedIds }`.
- `delayed_effects.ts:14`: generates monotonic per-instance IDs (`delayed_${state.nextEffectOrder++}`), so delayed DPR ability attribution must use stable `'delayed'`.
- `executeEndOfTurnEffects` (`combat_turn.ts:1450-1565`): delayed damage (L1463), zone DoT (L1515), and regular DoT (L1549) all increment `dpr.extraFlat` and `dpr.totalDamage` directly. Regular DoT guards on `sourceSnapshot && state.teamStats[sourceSnapshot.teamName]`.
- `starter_builds.test.ts:102-109` and `corpus.test.ts:182-193`: both call `fs.readdirSync(BUILDS_DIR).filter(name => name.endsWith('.json'))` (non-recursive), so `typescript/data/builds/outliers/*.json` leaves both tests untouched.
- `audit_rules_corpus.ts:27-35`: `--stats` exits early via `if/else` chain; adding `--coverage` keeps `--stats`, `--summary`, and `--unparsed` behavior backward-compatible. `compileMaterial` (`material_lower.ts:117-123`) takes `(MaterialRecord, DragonTypeRecord?)` rather than `IntermediateUnit`, and `graduationReady` lives on `EvaluatedEscapeHatch` (`escape_hatches.ts:33,111`).
- Existing augment & maneuver constraints verified: `Double Damage` (`nonstyle_maneuvers.ts:24-29`) is rank 4 (`excessRank = 0` at `PrimalWarrior` rank 4), whereas `Muscle Burst` (`brute_force.ts:239-246`) is rank 3 (`excessRank = 1`, `+2` dmg). `Pure Diamondsteel` routes to `crit_accuracy` (`material_augment_adapter.ts:359-365`), not `materialBonus`. `Heartpiercer` (`perfect_precision.ts:137-155`) is rank 1 (`excessRank = 3`). `StockCharacters` exposes levels `1..21` for all 11 classes (`stock_characters/*.ts:12`), including `Barbarian 11`.

## 6. Prior-Art / Cross-Repo Pitfalls

- `combat_scenario.ts`: both `Evil Twins` and `4x` non-elite swarms collide on `snapshots[member.id]` in `CombatScenario.fromSnapshots()` (`L172`) unless duplicate member IDs are rewritten (`withUniqueMemberIds`).
- PowerShell 5.1 / `audit_rules`: `--out` path is resolved relative to `typescript/` when run via `Set-Location typescript; npm.cmd run audit:rules -- ...`.
- `combat_turn.ts` `dprByCombatant` must key on `snapshot.id` (not `snapshot.name`) because `4x` non-elite swarm enemies share the same display name.

## 7. Key Trade-Offs, Rejected Alternatives & Multi-Part Headroom

- **Decisions:**
  - *Phase `6a` now vs. wait for `5h-b`:* Run `6a` on `be5b9ed86` because `5c`, `5d`, `5e`, `5g`, and `5h-a` are already done and default-on; re-run unchanged as `6b` after `5f` tail and `5h-b`.
  - *Separate `dotDamage`/`zoneDamage`/`delayedDamage` on `DprAttribution` (not `DamageBreakdown`):* Fixes attribution accuracy without churning `combat_math.ts` or `action_economy.ts`.
  - *New fixtures under `data/builds/outliers/`:* Keeps the 8 starter builds and their locked tests pristine.
  - *Tiered ratio bands (`1.5x` / `2.0x` DPR, `0.67x` TTK) + `--fail-on-outlier`:* Informative during tuning without breaking CI before balance fixes land.
  - *Upgrade `run_benchmark_combats.ts` in place (with `balance:matrix` alias):* Avoids two competing benchmark runners while retaining `--legacy` mode for comparison.
- **Multi-Part LOC Headroom & Cross-Doc Sync:**
  - `combat_turn.ts`: `1,614L` → `~1,650L` (minimal surgical edits; defer decomposition to a separate refactor if needed).
  - `audit_rules.ts`: `1,620L` → `~1,635L` (flag only; logic lives in new `audit_rules_coverage.ts`).
  - `run_benchmark_combats.ts`: `110L` → `~145L` (thin CLI wrapper; matrix & outlier logic live in new `balance_diagnostics.ts`).
  - Parent roadmap: sync `combat_simulator_roadmap.md` Phase 6 row on `6a` completion.
