# Phase 6a Damage Balance & Telemetry Investigation Report

- **Date:** 2026-12-28
- **Baseline `HEAD`:** `be5b9ed86` (`practical cutover`)
- **Pipeline:** Compiler-first (`useCompiler: true`, `actionMode: 'fallback'`)
- **Seed & Iterations:** `--seed 42 --iterations 200` (23 cells × 200 fights = 4,600 fights; wall-clock **8.16s**)
- **Artifacts:**
  - [coverage_audit_6a.json](file:///c:/Users/vadsk/github/Rise/.agent/reports/coverage_audit_6a.json)
  - [balance_matrix_6a.json](file:///c:/Users/vadsk/github/Rise/.agent/reports/balance_matrix_6a.json)

---

## 1. Executive Summary & Top Flagged Outliers

Two level-11 solo outlier builds triggered both **`severe_dpr`** (`>= 2.00x`) and **`fast_kill`** (`<= 0.67x`) flags against their same-class `Rogue 11` baseline (`evil_twins`, 200 iterations, seed `42`):

| Build | Encounter | Win% | Avg Turns (TTK Ratio) | Total DPR (DPR Ratio) | `critBonus` | `explosionBonus` (orthogonal) | Top Ability |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | :--- |
| **Outlier Diamondsteel Crit Striker** | `1x Rogue 11` | 100.0% | 3.00 (**0.33x**) | **33.68** (**5.55x**) | 17.69 (52.5%) | 1.66 | `Desperate Pierce` (99.7%) |
| **Outlier Crit Explosion Striker** | `1x Rogue 11` | 100.0% | 3.26 (**0.35x**) | **30.39** (**5.01x**) | 14.43 (47.5%) | 1.24 | `Desperate Pierce` (100.0%) |

**Why the gap is so large (5.0x–5.6x):**
- `Rogue 11` (`stock_rogue_11`) deals only **6.06 DPR** (`Crush the Fallen`, 100%) and takes 9.21 turns on average to finish a mirror duel — the lowest solo DPR of all 5 stock level-11 classes (`Barbarian 27.31`, `Cleric 22.33`, `Fighter 15.52`, `Wizard 14.62`, `Rogue 6.06`).
- Both Rogue outliers spam **`Desperate Pierce`** (`baseDamage` ~7.0, `power` 3.0, `extraFlat` 6.0) and convert accuracy + `Pure Diamondsteel` (`+2` crit accuracy bonus) into massive **`critBonus`** (`14.43` → `17.69`, roughly half of total DPR). `Pure Diamondsteel` adds **+3.29 DPR (+10.8%)** and **+3.26 `critBonus`** over the non-material `Outlier Crit Explosion Striker`.

### Notable Non-Flagged Diagnostic Findings
1. **Material/augment telemetry routing gap (`hook_dispatch.ts:163-172`):** Dice-based `extra_damage` hooks (e.g., `Pure Adamantine` `1d8`, `Pure Starmetal` `1d6`) route into `dpr.extraDice` instead of `dpr.materialBonus` because `hook_dispatch.ts` only populates `extraDamageBySource[effect.source]` for `effect.flat`. This is directly visible in `balance_matrix_6a.json`:
   - `Outlier Augment Dual Stacker` shows `extraDice: 0.33, materialBonus: 0.00` (vs. `0.00` on `Outlier Dual Strike Stacker`).
   - `Outlier Stamina Mighty Burst` shows `extraDice: 2.97, materialBonus: 0.00` (vs. `0.00` on `Outlier Stamina Burst`).
2. **Material hook attachment gap (`material_augment_adapter.ts:284-298`):** `matchesActionForWeaponIndex` only attaches material hooks to actions with a matching `weaponIndex` or whose name includes the weapon name, leaving maneuver strikes (`weaponIndex: undefined`) without material hooks.
3. **Grimoire monster-level gaps:** Available monster levels in `Grimoire` are `[1, 2, 3, 4, 5, 7, 8, 9, 12, 16]`. As a result, `solo_elite` was skipped at levels `2, 11, 14, 17, 20`, and `non_elite_swarm` / `solo_non_elite` were skipped at levels `8, 11, 14, 17, 20`.
4. **DoT attribution now separated cleanly:** `Outlier Buff Stacking Caster` reports `dotDamage: 8.07` (`dot:burn`, **52.1%** of its `15.49` total DPR) separately from `extraFlat: 0.00`.

---

## 2. Stock Party Level-Sweep Matrix (`[2, 5, 8, 11, 14, 17, 20]`)

| Lvl | Encounter | Enemy | Win% | Draw% | Avg Turns (min / med / p90 / max) | Vital Wounds | Avg HP% | Total DPR | `critBonus` | `explosionBonus` | Top Ability (Share%) |
| ---: | :--- | :--- | ---: | ---: | :--- | ---: | ---: | ---: | ---: | ---: | :--- |
| 2 | `evil_twins` | Evil Twins (L2) | 50.5% | 0.0% | 5.74 (3 / 6 / 8 / 12) | 11.26 | 8.9% | 18.58 | 2.95 | 1.08 | `Reflex Cone Rank 1` (48.3%) |
| 2 | `non_elite_swarm` | 4x Warg | 98.0% | 0.0% | 3.10 (2 / 3 / 5 / 11) | 5.07 | 56.1% | 17.27 | 2.22 | 1.23 | `Reflex Cone Rank 1` (49.4%) |
| 5 | `evil_twins` | Evil Twins (L5) | 47.5% | 0.0% | 6.91 (3 / 7 / 10 / 12) | 11.44 | 10.2% | 25.14 | 5.17 | 1.57 | `Reflex Cone Rank 2` (39.2%) |
| 5 | `non_elite_swarm` | 4x Stygian Leech | 99.0% | 0.0% | 5.02 (3 / 4 / 8 / 11) | 5.65 | 50.2% | 32.91 | 6.00 | 1.80 | `Reflex Cone Rank 2` (40.9%) |
| 5 | `solo_elite` | 1x Gelatinous Cube | 100.0% | 0.0% | 3.42 (2 / 3 / 4 / 6) | 3.44 | 48.5% | 40.92 | 11.25 | 0.99 | `Armor Bolt Rank 2` (46.4%) |
| 8 | `evil_twins` | Evil Twins (L8) | 50.0% | 0.0% | 7.70 (4 / 8 / 10 / 13) | 11.53 | 9.4% | 33.78 | 6.01 | 1.94 | `Reflex Cone Rank 3` (42.9%) |
| 8 | `solo_elite` | 1x Corpsetree | 87.5% | 0.0% | 4.69 (2 / 4 / 7 / 9) | 8.86 | 17.9% | 34.39 | 7.65 | 2.38 | `Desperate Pierce` (39.7%) |
| 11 | `evil_twins` | Evil Twins (L11) | 50.5% | 0.0% | 7.57 (4 / 7 / 10 / 14) | 11.08 | 9.0% | 49.88 | 10.03 | 3.10 | `Reflex Cone Rank 4` (48.9%) |
| 14 | `evil_twins` | Evil Twins (L14) | 44.0% | 0.0% | 7.86 (4 / 8 / 10 / 12) | 11.63 | 6.7% | 68.85 | 27.11 | 3.68 | `Heartpiercer+` (46.9%) |
| 17 | `evil_twins` | Evil Twins (L17) | 48.0% | 0.0% | 6.86 (4 / 7 / 9 / 11) | 11.22 | 10.1% | 111.13 | 40.77 | 3.42 | `Heartpiercer+` (39.7%) |
| 20 | `evil_twins` | Evil Twins (L20) | 52.0% | 0.0% | 6.79 (3 / 7 / 9 / 11) | 10.89 | 10.2% | 143.14 | 49.25 | 6.54 | `Reflex Cone Rank 7` (41.5%) |

---

## 3. Level-11 Solo & Outlier DPR Attribution (`evil_twins`)

All rows satisfy the exact additive `DprAttribution` invariant (including `dotDamage`, `zoneDamage`, `delayedDamage`, and excluding orthogonal `explosionBonus`). `drawRate` is `0.0%` for all cells.

| Build | Kind | Win% | Avg Turns | Base | Power | ExtraDice | ExtraFlat | Crit | HoM | DoT | Mat | Aug | Expl (orth.) | Total DPR | Ratio vs. Class | Top Ability (Share%) |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| Cleric 11 | `stock_solo` | 48.5% | 4.19 | 20.41 | 0.00 | 0.00 | 0.00 | 1.92 | 0.00 | 0.00 | 0.00 | 0.00 | 1.89 | 22.33 | — | `Fortitude Bolt Rank 4` (99.8%) |
| Fighter 11 | `stock_solo` | 53.5% | 7.36 | 3.31 | 4.80 | 0.00 | 5.76 | 1.66 | 0.00 | 0.00 | 0.00 | 0.00 | 0.21 | 15.52 | — | `Desperate Pierce` (99.8%) |
| Rogue 11 | `stock_solo` | 49.0% | 9.21 | 3.86 | 1.55 | 0.00 | 0.00 | 0.66 | 0.00 | 0.00 | 0.00 | 0.00 | 0.66 | 6.06 | — | `Crush the Fallen` (100.0%) |
| Wizard 11 | `stock_solo` | 46.5% | 4.60 | 12.93 | 0.00 | 0.00 | 0.00 | 1.68 | 0.00 | 0.00 | 0.00 | 0.00 | 0.30 | 14.62 | — | `Armor Bolt Rank 4` (99.6%) |
| Barbarian 11 | `stock_solo` | 52.5% | 5.56 | 6.72 | 14.87 | 0.00 | 2.99 | 2.72 | 0.00 | 0.00 | 0.00 | 0.00 | 2.55 | 27.31 | — | `Desperate Smash` (99.7%) |
| Outlier Buff Stacking Caster | `outlier_solo` | 53.0% | 4.51 | 6.79 | 0.00 | 0.00 | 0.00 | 0.63 | 0.00 | 8.07 | 0.00 | 0.00 | 0.62 | 15.49 | 1.06x | `dot:burn` (52.1%), `Mighty Fan of Flames` (47.9%) |
| Outlier Crit Explosion Striker | `outlier_solo` | 100.0% | 3.26 | 6.96 | 3.00 | 0.00 | 6.00 | 14.43 | 0.00 | 0.00 | 0.00 | 0.00 | 1.24 | **30.39** | **5.01x** | `Desperate Pierce` (100.0%) |
| Outlier Dual Strike Stacker | `outlier_solo` | 1.5% | 5.80 | 2.38 | 0.85 | 0.00 | 0.51 | 0.43 | 5.03 | 0.00 | 0.00 | 0.00 | 0.43 | 9.20 | 0.59x | `Smallsword` (55.5%), `Twinblade Exposure` (44.5%) |
| Outlier Augment Dual Stacker | `outlier_solo` | 4.0% | 5.70 | 2.34 | 0.91 | 0.33 | 0.63 | 1.21 | 5.31 | 0.00 | 0.00 | 0.00 | 1.22 | 10.74 | 0.69x | `Smallsword` (57.1%), `Twinblade Exposure` (42.9%) |
| Outlier Stamina Burst | `outlier_solo` | 64.5% | 5.14 | 15.68 | 10.42 | 0.00 | 0.00 | 7.53 | 0.00 | 0.00 | 0.00 | 0.00 | 0.79 | 33.63 | 1.23x | `Greataxe` (100.0%) |
| Outlier Stamina Mighty Burst | `outlier_solo` | 68.0% | 5.13 | 14.67 | 11.24 | 2.97 | 0.00 | 6.21 | 0.00 | 0.00 | 0.00 | 0.00 | 0.74 | 35.09 | 1.28x | `Greataxe` (90.8%), `Double Damage` (9.2%) |
| Outlier Diamondsteel Crit Striker | `outlier_solo` | 100.0% | 3.00 | 7.01 | 3.00 | 0.00 | 5.98 | 17.69 | 0.00 | 0.00 | 0.00 | 0.00 | 1.66 | **33.68** | **5.55x** | `Desperate Pierce` (99.7%) |

(`zoneDamage` and `delayedDamage` were `0.00` across all 23 cells because no build in the current stock/outlier roster triggers those hooks in solo/party `evil_twins`.)

---

## 4. Unified 6-Corpus Coverage Audit Summary

Output of `npm.cmd run audit:rules -- --coverage --json --out ../.agent/reports/coverage_audit_6a.json`:

| Corpus | Total | Combat-Relevant | Complete | Unsupported | Engine Gap | Excluded | Combat Complete% | Total Complete% | Escape Hatches | Graduation Ready |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `archetype` | 456 | 456 | 456 | 0 | 0 | 0 | 100.0% | 100.0% | 0 | 0 |
| `augment` | 70 | 59 | 59 | 0 | 0 | 11 | 100.0% | 84.3% | 0 | 0 |
| `feat_feature` | 428 | 337 | 312 | 25 | 0 | 91 | 92.6% | 72.9% | 0 | 0 |
| `maneuver` | 302 | 302 | 301 | 0 | 1 | 0 | 99.7% | 99.7% | 1 | 0 |
| `cantrip` | 21 | 11 | 5 | 0 | 6 | 10 | 45.5% | 23.8% | 0 | 0 |
| `spell` | 957 | 915 | 580 | 2 | 333 | 42 | 63.4% | 60.6% | 1 | 0 |
| `ritual` | 169 | 0 | 0 | 0 | 0 | 169 | 0.0% | 0.0% | 0 | 0 |
| `material` | 15 | 15 | 15 | 0 | 0 | 0 | 100.0% | 100.0% | 0 | 0 |
| **Totals** | **2,418** | **2,095** | **1,728** | **27** | **340** | **323** | **82.5%** | **71.5%** | **2** | **0** |

**Pending `5f` tail / `5h-b` items:**
- `2` active escape hatches (`maneuver:elite cleanse`, `1` spell).
- `340` `unsupported_engine_gap` active abilities (`333` spells, `6` cantrips, `1` maneuver) — top missing hook families include `MISSING_HOOK_DAMAGE_REDUCTION`, `MISSING_HOOK_MOVEMENT_MODE`, `MISSING_HOOK_POLYMORPH`, `MISSING_HOOK_RESOURCE_ECONOMY`, `MISSING_HOOK_RETALIATION`, and `MISSING_HOOK_ZONE_BARRIER`.
- `25` unsupported combat-relevant `feat_feature` entries (`UNPARSED_CLAUSE`) and `2` unsupported spells.
- Legacy `*Modifiers()`, `parse_attack_effect.ts`, and `parse_archetype_active_ability.ts` retirement remains deferred to `5h-b`.

---

## 5. Root-Cause Tuning Recommendations & Phase `6b` Re-Run Commands

1. **Fix `hook_dispatch.ts` dice bucket attribution:** Route `effect.dice` inside `extra_damage` hooks into `extraDamageBySource[effect.source]` so `Pure Adamantine` (`1d8`) and `Pure Starmetal` (`1d6`) appear in `dpr.materialBonus` rather than `dpr.extraDice`.
2. **Fix `material_augment_adapter.ts` maneuver strike matching:** Attach weapon material hooks to maneuver strikes using the equipped weapon (currently `weaponIndex: undefined` drops material hooks).
3. **Investigate `Desperate Pierce` / `critBonus` stacking on Rogue builds:** Both flagged outliers hit `5.0x–5.6x` Rogue 11 DPR primarily because `Rogue 11` uses low-damage `Crush the Fallen` (`6.06` DPR) while the outliers spam `Desperate Pierce` (`30–34` DPR, ~50% from `critBonus`). Evaluate both Rogue 11 baseline action selection/DPR and `Pure Diamondsteel` crit-accuracy stacking (`+3.29` DPR / `+3.26` `critBonus`).
4. **Investigate AI action scoring for `Dual Strike` & augmented maneuvers:** Both `Outlier Dual Strike Stacker` (`1.5%` win rate vs. `Fighter 11`) and `Outlier Augment Dual Stacker` (`4.0%` win rate) lost heavily to `Fighter 11` (`Desperate Pierce`) because their `action_ai` picked low-damage `Smallsword`/`Twinblade Exposure` over `Two-Weapon Rend`/`Twinblade Carver`.
5. **Expand `Grimoire` monster level coverage** (especially level `11`) so `solo_elite`, `solo_non_elite`, and `non_elite_swarm` cells execute across the full `[2, 5, 8, 11, 14, 17, 20]` sweep.

### Exact Phase `6b` Re-Run Commands

Run unchanged after Stage `5f` tail and `5h-b` retirement land:

```powershell
Set-Location typescript
npm.cmd run audit:rules -- --coverage --json --out ../.agent/reports/coverage_audit_6b.json
npm.cmd run balance:matrix -- --seed 42 --iterations 200 --out-json ../.agent/reports/balance_matrix_6b.json
```
