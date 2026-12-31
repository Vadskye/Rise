# Reference Ledger: Generate Stock Builds On the Fly for All 11 Classes

- **Status:** Completed (`d13a464b7` + uncommitted working-tree changes)
- **Plan Date:** 2026-12-31
- **Baseline `HEAD`:** `Rise` `5f74e88f3`
- **Summary:** Retires static `typescript/data/builds/stock/*.json` files in favor of on-the-fly generation from `StockCharacters` / `stockCharacterToBuildSpec` via `generateStockBuildSpecs()`. Expands `--build-groups stock` to all 11 standard character classes (default level `11`, honoring `--levels <csv>` when passed), keeps `read_build_file.ts` purely filesystem-backed, expands `archetype_passive_lower.test.ts` to all 33 archetypes / 113 active rows, and repurposes `create_stock_character.ts` as an inspection CLI. Retain permanently even if the paired plan is later deleted.

---

## 1. Canonical Domain / Spec Citations

| Topic / Rule                                | Canonical Source (`file:line`)                               | Current Code (`file:line`)                                                         | Status                                                                   |
| ------------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| 11 standard classes & archetype progression | `comprehensive_codex/Classes.tex:20-48`                      | `typescript/src/builds/creature_to_build_spec.ts:20-39` (`STOCK_CLASS_ARCHETYPES`) | Match — 11 keys, ranks `[4, 4, 3]` at level 11 via `getArchetypeRanks`   |
| Stock character definitions (levels 1–21)   | `typescript/src/character_sheet/stock_characters/*.ts` (11)  | All 11 call `applyCompiledArchetypeToCreature(...)`                                | Match — single source of truth; legacy `*Modifiers()` retired `46a95183d`|

## 2. Grounded Codebase Snapshot (`HEAD` `5f74e88f3`)

| File                                                            | Lines / Key Symbols                                                                                                                                                  |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `typescript/src/builds/creature_to_build_spec.ts`               | 267 L — exports `STOCK_CLASS_ARCHETYPES` (L20–39) and `stockCharacterToBuildSpec` (L254–267).                                                                       |
| `typescript/src/scripts/create_stock_character.ts`              | 27 L — hardcoded `Barbarian 11` script; 0 callers.                                                                                                                  |
| `typescript/src/scripts/run_benchmark_combats.ts`               | 120 L — already parses `--levels <csv>` and `--build-groups <csv>` and forwards both to `runBalanceMatrixParallel`.                                                 |
| `typescript/src/scripts/balance_diagnostics.ts`                 | 888 L — `collectLevelBasedCellJobs` (L684–712) already uses `stockCharacterToBuildSpec`; `collectBuildGroupCellJobs` (L719–754) currently calls `readBuildGroup`.   |
| `typescript/src/builds/read_build_file.ts`                      | 64 L — filesystem-only reader; intentionally left unchanged for `custom/` and `outliers/`.                                                                          |
| `typescript/src/builds/build_io_and_index.test.ts`              | 146 L — currently references `stock/fighter_11.json` and `listBuildGroupFiles('stock')`.                                                                            |
| `typescript/src/builds/outlier_builds.test.ts`                  | 325 L — uses `stock/fighter_11.json` as sparring partner at L202.                                                                                                   |
| `typescript/src/scripts/balance_diagnostics.test.ts`            | 467 L — hardcodes `13` (`1 stock_party + 5 stock_solo + 7 outlier_solo`) and calls `readBuildGroup('stock')` at L353–375.                                         |
| `typescript/src/compiler/corpus.test.ts`                        | 577 L — `STARTER_BUILD_PATHS` (L182–194) lists 4 outliers + 4 stock JSONs; `expect(builds).toHaveLength(8)` at L203.                                                |
| `typescript/src/compiler/lower/feat_passive_lower.test.ts`      | 660 L — `STARTER_BUILD_PATHS` (L44–53) mirrors the same 8 builds.                                                                                                   |
| `typescript/src/compiler/lower/archetype_passive_lower.test.ts` | 665 L — `loadActiveArchetypeUnits()` (L32–65) reads `data/builds/stock/*.json` via `fs.readdirSync`; asserts `15` archetypes / `52` rows at L99–103.                |

## 3. Baseline Probes (`HEAD` `5f74e88f3`)

- `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint`:
  - `eol`: PASS (569 LF files)
  - `feats-lock`: PASS (89 feats, 428 features, 32 embedded abilities, `sha256=1cb92d09421b`)
  - `typecheck`: PASS (0 errors)
  - `lint`: pre-existing unrelated error — `src/equipment/armor.test.ts:12:3: 'SHIELDS' is defined but never used.`
- `rg -n "Modifiers\(" typescript/src/classes/archetypes/`: **0 matches** (legacy manual modifiers already retired).
- Scratch probe over all 11 standard classes @ L11 via `stockCharacterToBuildSpec(stock, ..., { includeSheetSnapshot: false, source: 'stock' })`:
  - All 11 classes: `parse=0e/0w`, `load=0e/0w`.
  - Archetype passive coverage: `archetypes=33`, `activeUnits=113`, `incomplete=0`, `emptyMods=0`, `embeddedSlugs=41`.

## 4. Key Design Decisions (User-Confirmed)

1. **Delete all 5 `typescript/data/builds/stock/*.json` files** and generate stock builds purely in memory from `StockCharacters`.
2. **Handle `'stock'` inside `balance_diagnostics.ts`** via `generateStockBuildSpecs()` while keeping `read_build_file.ts` purely filesystem-backed.
3. **Expand `archetype_passive_lower.test.ts`** to all 11 standard classes now (`33` archetypes / `113` active `RankAbility` rows / `41` embedded ability slugs).
4. **Default `--build-groups stock` to level `11`**, reusing the existing `--levels <csv>` CLI flag when provided.
