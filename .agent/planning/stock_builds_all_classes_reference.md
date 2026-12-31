# Reference Ledger: Expand Stock Combat Benchmark to All 11 Classes

- **Status:** Draft
- **Plan Date:** 2026-12-30
- **Baseline `HEAD`:** `Rise` `255ceb546`; pre-existing untracked files: `.agent/planning/spell_coverage_part1.md`, `.agent/planning/spell_coverage_part1_reference.md`, `.agent/planning/spell_coverage_roadmap.md`
- **Summary:** Expands `typescript/data/builds/stock/` (and therefore `npm.cmd run benchmark_combats -- --build-groups stock`) from 5 classes (`barbarian`, `cleric`, `fighter`, `rogue`, `wizard`) to all 11 standard character classes by adding `druid`, `monk`, `paladin`, `ranger`, `sorcerer`, and `votive` at level 11, normalizing all 11 files without stale `sheetSnapshot` objects, parameterizing `create_stock_character.ts`, and updating hardcoded count/corpus test assertions. Retain permanently even if the paired plan is later deleted.

---

## 1. Canonical Domain / Spec Citations

| Topic / Rule                                | Canonical Source (`file:line`)                                                        | Current Code (`file:line`)                                                         | Status                                                                                                |
| ------------------------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| 11 standard classes & archetype progression | `comprehensive_codex/Classes.tex:20-48`                                               | `typescript/src/builds/creature_to_build_spec.ts:20-39` (`STOCK_CLASS_ARCHETYPES`) | Match — 11 keys, ranks `[4, 4, 3]` at level 11 via `getArchetypeRanks(11)`                            |
| Non-sphere stock caster spells              | `typescript/src/abilities/mystic_spheres/nonsphere_spells.ts:22-55`                   | `Armor Bolt Rank 4`, `Fortitude Bolt Rank 4`, `Reflex Cone Rank 4`                 | Match — identical to `cleric_11.json`, `wizard_11.json`, `natureMagicModifiers`, `pactMagicModifiers` |
| Paladin hybrid divine spells                | `typescript/src/classes/archetypes/paladin.ts` (`divineMagicModifiers`)               | `stockCharacterToBuildSpec(stock, 'Paladin 11')` extracts all 3 Rank 4 spells      | Match — combining these 3 spells with 3 martial maneuvers preserves class identity                    |
| Legacy plural weapons (`smallswords`)       | `typescript/src/character_sheet/stock_characters/rogues.ts:41-42`, `rangers.ts:41-42` | `typescript/data/builds/stock/rogue_11.json` (`"weapons": ["smallswords"]`)        | Intentional continuity — kept verbatim for `rogue_11` and `ranger_11`                                 |

## 2. Grounded Codebase Snapshot (`HEAD`)

| File                                                            |    Lines / Bytes | Key Symbols / Verified Behavior                                                                                                                                                                                                                                                 |
| --------------------------------------------------------------- | ---------------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `typescript/src/scripts/run_benchmark_combats.ts`               |            117 L | Parses `--build-groups` CSV (L48, L87–88) and forwards to `runBalanceMatrix`. No code change needed.                                                                                                                                                                            |
| `typescript/src/scripts/balance_diagnostics.ts`                 | 838 L / 24,838 B | `runBuildGroupBalanceMatrix` (L697–726) calls `readBuildGroup(options.buildGroup)` dynamically, duplicates PCs 4× (`SQUAD_SIZE = 4`), runs 3 default encounters (`evil_twins`, `standard_monsters`, `solo_elite`). No code change needed.                                       |
| `typescript/src/scripts/create_stock_character.ts`              |             27 L | Hardcoded `Barbarian 11` script; 0 callers found via `rg -n "create_stock_character" typescript/`. Safe to refactor with exported helpers.                                                                                                                                      |
| `typescript/src/builds/creature_to_build_spec.ts`               |            268 L | Exports `STOCK_CLASS_ARCHETYPES` (L20–39, 11 standard classes) and `stockCharacterToBuildSpec` (L254–268).                                                                                                                                                                      |
| `typescript/src/builds/build_file_paths.ts`                     |             41 L | `listBuildGroupFiles` (L27–37) sorts `*.json` files dynamically inside `DEFAULT_BUILDS_DIR/<group>`.                                                                                                                                                                            |
| `typescript/src/builds/build_io_and_index.test.ts`              |            130 L | Hardcodes 5 files at L62–66 and `expect(entries).toHaveLength(5)` at L93.                                                                                                                                                                                                       |
| `typescript/src/scripts/balance_diagnostics.test.ts`            |            431 L | Hardcodes `13` (`1 stock_party + 5 stock_solo + 7 outlier_solo`) at L353–362.                                                                                                                                                                                                   |
| `typescript/src/compiler/corpus.test.ts`                        |            537 L | `STARTER_BUILD_PATHS` (L182–191) lists 8 builds (4 outliers + 4 stock; omits `barbarian_11`); `expect(builds).toHaveLength(8)` at L203.                                                                                                                                         |
| `typescript/src/compiler/lower/feat_passive_lower.test.ts`      |            601 L | `STARTER_BUILD_PATHS` (L44–53) mirrors the same 8 builds.                                                                                                                                                                                                                       |
| `typescript/src/compiler/lower/archetype_passive_lower.test.ts` |            665 L | `loadActiveArchetypeUnits()` (L32, L36–51) dynamically runs `fs.readdirSync('../../../data/builds/stock')` and asserts exactly `STAGE_5C_ARCHETYPES` (15 archetypes / 52 active rows, L99–103). Must be pinned to the 5 Stage `5c` files so adding 6 classes does not break it. |
| `typescript/src/builds/outlier_builds.test.ts`                  |                — | Loads `stock/fighter_11.json` as sparring partner (L208); unaffected by `sheetSnapshot` removal.                                                                                                                                                                                |
| `typescript/src/scripts/audit_rules.test.ts`                    |                — | Filters `stock/fighter_11` (L172, L187, L405–417); unaffected by `sheetSnapshot` removal.                                                                                                                                                                                       |

### Symmetric Set Diffs

| Set A (`STOCK_CLASS_ARCHETYPES` keys, 11)                                                                       | Set B (`data/builds/stock/*.json`, 5)               | `A ∩ B` | `A \ B` (missing in `stock/`)                              | `B \ A` |
| --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ------- | ---------------------------------------------------------- | ------- |
| `barbarian`, `cleric`, `druid`, `fighter`, `monk`, `paladin`, `ranger`, `rogue`, `sorcerer`, `votive`, `wizard` | `barbarian`, `cleric`, `fighter`, `rogue`, `wizard` | 5       | `druid`, `monk`, `paladin`, `ranger`, `sorcerer`, `votive` | ∅       |

`RiseCharacterClass` (`typescript/src/character_sheet/rise_data.ts:28-57`) also includes `hybrid` and 17 uncommon species classes (`automaton`, `awakened`, `changeling`, `dragon`, `drow`, `dryad`, `eladrin`, `harpy`, `incarnation`, `kit`, `naiad`, `oozeborn`, `orc`, `tiefling`, `treant`, `troll`, `vampire`), all intentionally excluded from `stock/` (`11 + 1 + 17 = 29`).

## 3. Enforcement-Tier Decisions

| Concern / Invariant                                                                  | Chosen Tier                                                            | Why This Tier                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| All 11 standard classes present in `data/builds/stock/` with 0 errors and 0 warnings | `Script/verify` (`build_io_and_index.test.ts` calling `loadBuildSpec`) | `readBuildGroup` only validates schema; calling `loadBuildSpec` inside the test triggers `build_parity.ts` so missing files, malformed builds, or reintroduced `PARITY_MISMATCH` warnings fail deterministically in `npm.cmd run verify`. |
| `STOCK_CLASS_CURATED_ABILITIES` stays 1:1 with `STOCK_CLASS_ARCHETYPES`              | `Script/verify` (`create_stock_character.test.ts`)                     | Prevents adding a new standard class without giving it a curated stock loadout.                                                                                                                                                           |
| All stock JSONs use LF line endings                                                  | `Script/verify` (`eol` gate in `verify.ts`)                            | Existing repo gate already checks LF across all files.                                                                                                                                                                                    |
| Compiler coverage over all 11 stock builds                                           | `Script/verify` (`corpus.test.ts`, `feat_passive_lower.test.ts`)       | Expands existing starter-build ratchet from 8 → 15 builds.                                                                                                                                                                                |

## 4. Replacement Equivalence Matrix

N/A — no existing engine mechanism, parser, or API is replaced. Only `create_stock_character.ts` (0 callers) is generalized from hardcoded `Barbarian 11` to all 11 standard classes, and stale `sheetSnapshot` metadata is stripped from the 4 older JSONs (`cleric_11`, `fighter_11`, `rogue_11`, `wizard_11`) to match `barbarian_11.json`.

## 5. Helper-Body & Dry-Run Probe Spot-Checks

- **Baseline `verify` (`HEAD` `255ceb546`):** `eol` (576 LF), `feats-lock` (89 feats / 428 features), `typecheck` (0 errors), `lint` (0 errors, 0 warnings).
- **Baseline `benchmark_combats -- --build-groups stock --iterations 5 --seed 42`:** 15 cells, `0.42s`, 0 flagged outliers.
- **Pre-plan `PARITY_MISMATCH` audit (existing `data/builds/stock/*.json` with compiler on):**
  - `barbarian_11.json`: `hasSnapshot=false`, 0 warnings.
  - `cleric_11.json`: 2 warnings (`hit_points_max` 50 vs 54, `durability` 10 vs 11).
  - `fighter_11.json`: 6 warnings (`hit_points_max` 70 vs 74, `armor_defense` 15 vs 14, `brawn` 14 vs 13, `fortitude` 13 vs 12, `speed` 20 vs 30, `durability` 15 vs 16).
  - `rogue_11.json`: 2 warnings (`hit_points_max` 42 vs 46, `durability` 8 vs 9).
  - `wizard_11.json`: 4 warnings (`hit_points_max` 46 vs 50, `accuracy` 7 vs 8, `brawling_accuracy` 5 vs 6, `durability` 9 vs 10).
- **Pre-plan `PARITY_MISMATCH` audit (6 new classes via `stockCharacterToBuildSpec(..., { includeSheetSnapshot: true })`):**
  - `Druid 11`: 1 warning (`fortitude` 10 vs 11 — hardcoded `Elemental Balance (Earth)` in `druid.ts:642`).
  - `Monk 11`: 1 warning (`armor_defense` 13 vs 12 — `ki barrier` body armor + manual `Ki Barrier` modifier in `monk.ts:642`).
  - `Paladin 11`: 0 warnings.
  - `Ranger 11`: 2 warnings (`accuracy` 8 vs 9, `brawling_accuracy` 6 vs 7).
  - `Sorcerer 11`: 3 warnings (`hit_points_max` 62 vs 66, `magical_power` 12 vs 13, `durability` 13 vs 14).
  - `Votive 11`: 3 warnings (`hit_points_max` 50 vs 54, `maximum_stamina` 3 vs 5 from hardcoded `Covenant of Power (Stamina)` in `votive.ts:604`, `durability` 10 vs 11).
- **Pre-plan dry-run (all 11 classes without `sheetSnapshot`, 5 iterations, seed 42, 4v4 `evil_twins`):**
  - All 5 existing files: 0 load issues, 0 fallbacks (`barbarian_11`: 5 compiled, `cleric_11`: 3, `fighter_11`: 6, `rogue_11`: 4, `wizard_11`: 3).
  - All 6 new classes (with curated abilities, spells tested for druid/sorcerer/votive and maneuvers for monk/paladin/ranger): 0 parse issues, 0 load issues, 0 fallbacks, 0 dropped actions.
  - AI selection observations (informational, out of scope to alter): `Monk 11` preferred `Invested Blow` (`4.82` DPR, `15.40` avg turns) over `Desperate Double Flurry` / `Whirlwind` / `Pure Precision`; `Ranger 11` preferred `Smallswords` (`11.55` DPR, `8.40` avg turns) over `Two-Weapon Rend` / `Bloodletter` / `Whirlwind`; `Paladin 11` mixed `Greatsword`, `Steady Slam`, and `Lay on Hands` (`27.94` DPR, `6.60` avg turns).
- **Exact curated maneuver source lines checked on `HEAD`:**
  - `flurry_of_blows.ts`: `Desperate Double Flurry` (rank 3, L42), `Whirlwind` (rank 1, L68).
  - `perfect_precision.ts`: `Pure Precision` (rank 3, L9).
  - `brute_force.ts`: `Steady Slam` (rank 1, L129), `Ground Slam` (rank 1, L85), `Desperate Smash` (rank 3, L263).
  - `unbreakable_defense.ts`: `Cleansing Blow` (rank 3, L144), `Revitalizing Blow` (rank 3, L156).
  - `rip_and_tear.ts`: `Two-Weapon Rend` (rank 3, L67), `Bloodletter` (rank 1, L202).
- **Outlier `baseClass` coverage (`typescript/data/builds/outliers/*.json`):** `barbarian` (2), `fighter` (2), `rogue` (2), `wizard` (1). The 6 added classes have no existing outlier builds yet, so adding their stock baselines will not newly flag any outlier cells.
- **Note on `Rogue 11` pre-existing log message:** `Creature Rogue 11: Overwriting existing ability 'Sneak Attack'` appears when populating `StockCharacters` for `Rogue 11`; unrelated and out of scope.

## 6. Prior-Art / Cross-Repo Pitfalls

N/A — no sibling repo or external prior-art migration applies.

## 7. Key Trade-Offs, Rejected Alternatives & Multi-Part Headroom

- **11 standard classes only** over all 29 `RiseCharacterClass` entries — keeps `stock` focused on core player classes; uncommon species builds remain separate if ever needed.
- **Curated rank 1–3 abilities** over blank `abilities` arrays — keeps `monk`, `paladin`, `ranger`, `druid`, `sorcerer`, and `votive` consistent with the existing 5 stock builds.
- **Omit `sheetSnapshot` across all 11 files** over keeping stale snapshots — eliminates 14 pre-existing + 10 new `PARITY_MISMATCH` warnings caused by legacy manual `*Modifiers()` slated for Phase `5h` retirement.
- **Expand `STARTER_BUILD_PATHS` (8 → 15)** and add `create_stock_character.test.ts` + 11-class invariant check in `build_io_and_index.test.ts` — ensures future classes or regressions fail CI immediately.
- **LOC headroom:** No file edited approaches monolith thresholds (`create_stock_character.ts` ~110L projected, `build_io_and_index.test.ts` ~165L, `balance_diagnostics.test.ts` ~431L, `corpus.test.ts` ~545L, `feat_passive_lower.test.ts` ~609L, `archetype_passive_lower.test.ts` ~673L).
- **Cross-doc sync:** Independent of `spell_coverage_roadmap.md` and requires no `combat_simulator_roadmap.md` status edit.
