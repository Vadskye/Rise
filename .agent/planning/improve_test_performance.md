# Improve Vitest Suite Performance

**Plan file:** `.agent/planning/improve_test_performance.md`
**Baseline `HEAD`:** `15580145b` (clean working tree)

---

## §0 Baseline & Session Protocol

### Verified Baseline (`HEAD` = `15580145b`, Windows, 16 cores, Vitest v5.0.5)
- `git status --short`: clean.
- `npm.cmd run verify -- --gates stale-js,typecheck,test-isolation`: **3/3 green** (`stale-js`, `typecheck`, `test-isolation`).
- `npm.cmd run test` (default `isolate: true`): **51/51 files, 716/716 tests, 11.59s wall-clock** (`tests 45%, transform 26%, import 24%, setup 4%, worker 1%`; 51 workers spawned, ~473ms startup each).
- `npx.cmd vitest run --no-isolate`: **51/51 files, 716/716 tests, 10.09s wall-clock** (-1.50s / -13%).
- Baseline file timings (default `isolate: true` vs `--no-isolate`):
  - `src/scripts/determine_damage_scaling.test.ts` (5 tests): **9,454ms** / 7,913ms *(critical path; `unknown class` test alone = 2,242ms)*
  - `src/scripts/determine_power_scaling.test.ts` (5 tests): **9,442ms** / 8,022ms *(critical path; `unknown class` test alone = 2,272ms)*
  - `src/character_sheet/stock_characters.test.ts` (248 tests): **6,283ms** / 4,815ms *(`loads every stock character` = 4,366ms / 2,893ms)*
  - `src/combat/combat_scenario.test.ts` (13 tests): **1,271ms** / 801ms
  - `src/combat/parse_attack_effect.test.ts` (19 tests): **834ms** / 559ms
  - Other 46 files combined (426 tests): **2,393ms** / ~1,400ms *(median file = 22ms)*
- Stock-character micro-benchmark (warm, single-process):
  - `totalNames`: 244 (232 numbered, 12 non-numbered); `addAllCharacters()`: **0.7ms** (lazy closure registration).
  - Building all 232 numbered chars: **2,326.4ms** (~10.0ms/char); `onlySorcerer1to21`: **204.7ms** (11.4× faster); `onlySorcerer10`: **8.3ms** (280× faster).
  - `autoClone()` across 244 cached chars: **598.8ms** (~2.45ms/clone, because `clone()` runs `setProperties()` on an already-subscribed sheet).

### Session Protocol
- **Checkbox helper:** Mark completed items with `npm.cmd run plan:check -- .agent/planning/improve_test_performance.md "<substring>"`.
- **Oversized file rule:** Do **not** read `typescript/src/character_sheet/creature.ts` or `sheet_worker.ts` whole. Only read/edit `creature.ts:297-304` for `clone()`.
- **Stop-and-flag rule:** If `HEAD` drifts from `15580145b` in any touched file or a `§2` contract no longer matches live types, stop and flag before editing.
- **Token hygiene:** Batch independent reads/edits in parallel; finish all edits in a step before running verification; run `verify` once per wave gate; do not load unrelated domain/LaTeX skills.

### Execution Plan (`Coordinator` vs. `Worker`)

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1 | `inline` | — | — | `inherit` | targeted vitest + `stale-js,typecheck` |
| 2 | Step 2 | `subagent` | Wave 1 | — | `flash` | targeted vitest (`stock_characters.test.ts`) + `typecheck` |
| 3 | Step 3, Step 4 | `parallel` | Wave 2 | Yes (0 file overlap) | `inherit` | workers: targeted tests only; coordinator: `stale-js,typecheck,test-isolation` |
| 4 | Step 5 | `inline` | Wave 3 | — | `inherit` | full `npm.cmd run verify` (`stale-js,typecheck,lint,prettier-check,test,test-isolation`) + timing check |

---

## §1 Goal, Non-Goals & High-Level Design

### Goal & Measurable End State
Cut `npm run test` wall-clock runtime from **11.59s** to **~2.5s–3.5s** while keeping all domain invariants green (0 test failures, `verify` 6/6 green):
1. Eliminate full-roster (232-char) instantiation in `runDamageScalingAnalysis` / `runPowerScalingAnalysis` when filtering by class or level.
2. Eliminate redundant Roll20 recalculation cascades during `Creature.clone()` and redundant cloning for read-only `StockCharacters` lookups.
3. Sample representative levels (`1, 5, 10, 15, 21`) for per-character combat smoke tests in `stock_characters.test.ts` (keeping all **244** HP load checks).
4. Enable `isolate: false` in `vitest.config.ts` to remove ~1.5s of 51-worker startup and repeated `vitest.setup.ts` import overhead.
5. Replace the no-op `addAllCharacters()` test in `get_spell_by_name.test.ts` with a real spellcaster load test and cache `StockCharacters` / `Barbarian 5` in `parse_attack_effect.test.ts`.

### Non-Goals
- Do not modify `sheet_worker.ts` listener logic or Roll20 runtime semantics.
- Do not alter `combat_scenario.test.ts` Monte Carlo simulation counts (already ~0.8–1.3s, well off the critical path).
- Do not rename `vitest.config.ts` to `.mjs` (referenced by `tsconfig.test.json`; out of scope).
- Do not migrate callers in unrelated CLI scripts (`debug_stock_combat.ts`, `explain_stock_character.ts`, `identify_monster_outliers.ts`, `simulate_fight.ts`, `player_self_hit_rate.ts`) beyond keeping `getCharacter()` backwards-compatible.

### Why This Design
- **Silent snapshot cloning (`copyStateFrom` before `runHandleEverything()`):** `Property` stores `public value` directly and `RepeatingSection.onChange()` automatically attaches listeners to pre-existing rows (`repeating_section.ts:117`). Copying raw property values first and attaching listeners second keeps clones 100% reactive for subsequent mutations while skipping the redundant full recalculation cascade on clone creation.
- **Explicit `StockCharacterMetadata` on `addCharacter()`:** Avoids coupling filtering to character name strings. All 11 class files already map 1:1 to `RiseCharacterClass`; `misc.ts` (`Target Dummy`, `Target Dummy 1000`) leaves metadata undefined.
- **Backwards-compatible `getCharacterReadOnly()`:** Mutating callers (`combat_scenario.test.ts`, `parse_attack_effect.test.ts`, `stock_characters.test.ts` smoke tests) keep isolated clones via `getCharacter()`, while read-only callers avoid unnecessary clones.
- **`test-isolation` gate compatibility:** `verify.ts:317` only checks that files referencing `StockCharacters` also contain `clearAllCharacterSheets`. Moving `clearAllCharacterSheets()` from `beforeEach` to `beforeAll` preserves the gate.

### Key Risks
- **Shared module state under `isolate: false`:** Already verified 716/716 pass with `--no-isolate`. Note that `stock_characters.test.ts:12`, `combat_scenario.test.ts:34`, and `parse_archetype_active_ability.test.ts:9` call `clearAllCharacterSheets()` at import/collection time (outside `beforeAll`), which relies on file collection/execution order not racing under `isolate: false`. Applying `isolate: false` in Step 5 cleanly separates config risk from code/test refactors.
- **Shallow `activeAbilities` copy in `Creature.clone()`:** `creature.ts:301` shallow-copies `newCreature.activeAbilities = { ...this.activeAbilities }`, so pre-existing ability objects share references with the cached prototype (e.g., `parseAttackEffect()` mutates `ability.weapon` in place at `parse_attack_effect.ts:38-44`). Keep this in mind when reusing a base creature in `parse_attack_effect.test.ts`.
- **Mutating a `getCharacterReadOnly()` result:** Any caller that mutates the returned `Creature` would corrupt the cached prototype in `StockCharacters`. Only use `getCharacterReadOnly()` in verified read-only paths.

---

## §2 Concrete Contracts

### §2.1 Silent Sheet State Copy (`copyStateFrom` + `createCharacterSheetFromSnapshot`)
- `RepeatingSectionRow.setPropertySilent(propertyName: string, value: SimpleValue): void`
  - Rejects `propertyName.startsWith('repeating_')` (same guard as `getProperty()`).
  - Lazily creates `Property` if missing and assigns `.value = value` without firing `SetSignal`.
- `RepeatingSection.copyStateFrom(source: RepeatingSection): void`
  - For each `rowId` in `source.rows`, creates the row via `this.getRow(rowId)` and copies every property from `source.rows[rowId].getAllProperties()` using `setPropertySilent()` without firing `SetSignal`.
- `CharacterSheet.copyStateFrom(source: CharacterSheet): void`
  - Copies `this.latestRowId = source.latestRowId`.
  - Copies every defined top-level property via `this.getProperty(name).value = prop.value` without firing `SetSignal`.
  - For each section name in `source.repeatingSections`, calls `this.getRepeatingSection(sectionName).copyStateFrom(sourceSection)`.
- `current_character_sheet.ts`:
  ```ts
  export function createCharacterSheetFromSnapshot(
    characterName: string,
    sourceSheet: CharacterSheet,
  ): CharacterSheet {
    if (characterSheetExists(characterName)) {
      throw new Error(`Character sheet ${characterName} already exists.`);
    }
    const sheet = new CharacterSheet(characterName);
    sheet.copyStateFrom(sourceSheet);
    characters[characterName] = sheet;
    setCurrentCharacterSheet(characterName);
    runHandleEverything();
    return sheet;
  }
  ```
- `Creature.clone(newName: string): Creature` (`creature.ts:297-304`):
  - Replaces `createCharacterSheet(newName)` + `newSheet.setProperties(this.sheet.getAllProperties())` with `createCharacterSheetFromSnapshot(newName, this.sheet)`.
  - Preserves `newCreature.activeAbilities = { ...this.activeAbilities }` and `newCreature.targetPreference = this.targetPreference`.

### §2.2 `StockCharacters` Metadata & Read-Only Accessor
In `typescript/src/character_sheet/stock_characters.ts`:
```ts
import type { RiseCharacterClass } from '@src/character_sheet/rise_data';

export interface StockCharacterMetadata {
  baseClass: RiseCharacterClass;
  level?: number;
}
```
- `addCharacter(name: string, initializer: CharacterInitializer, metadata?: StockCharacterMetadata): void`
  - Stores `metadata` in `private metadata: Record<string, StockCharacterMetadata>` when provided (preserving duplicate-name error check).
- `getCharacterMetadata(name: string): StockCharacterMetadata | undefined`
  - Returns `this.metadata[name]`.
- `getCharacterReadOnly(name: string): Creature | null`
  - Same lazy lookup/build logic as `getCharacter(name)`, except returns the cached `Creature` instance directly **without** calling `.autoClone()`.
- `getCharacter(name: string): Creature | null`
  - Delegates to `this.getCharacterReadOnly(name)?.autoClone() ?? null` (preserves exact existing clone semantics and avoids duplicating initialization logic).

### §2.3 Metadata Convention for Stock Class Files
- Numbered entries (`for (let level = 1; level <= 21; level++)`): pass `{ baseClass: '<class>', level }`.
- Unnumbered base entries (`'Barbarian'`, `'Cleric'`, ..., `'Wizard'`): pass `{ baseClass: '<class>' }` (`level` omitted).
- `misc.ts` (`'Target Dummy'`, `'Target Dummy 1000'`): omit metadata.

### §2.4 Scaling Analysis Filtering
In both `runDamageScalingAnalysis` (`determine_damage_scaling.ts`) and `runPowerScalingAnalysis` (`determine_power_scaling.ts`):
- Replace the eager `if (!/\s\d+$/.test(name)) continue; const char = stock.getCharacter(name);` loop with:
  1. Read `const meta = stock.getCharacterMetadata(name);`.
  2. Skip unless `meta && meta.level !== undefined && meta.baseClass.toLowerCase() === targetClass && (options.level === undefined || meta.level === options.level)`. (Omitting metadata-less entries also avoids eagerly building `'Target Dummy 1000'`, so unknown-class queries instantiate **0** characters.)
  3. Only for matching candidates, call `stock.getCharacterReadOnly(name)` and keep the existing `char.base_class` / `options.level` guard.

### §2.5 Smoke Test Sampling
In `typescript/src/character_sheet/stock_characters.test.ts`:
- `const SMOKE_TEST_LEVELS = new Set([1, 5, 10, 15, 21]);`
- Filter `smokeNames = names.filter((name) => { const meta = stock.getCharacterMetadata(name); return meta?.level !== undefined && SMOKE_TEST_LEVELS.has(meta.level); })`.
- Produces **55** smoke tests (11 classes × 5 levels) + **4** existing tests (`getCharacter returns a clone`, `getMonster returns a clone`, `loads every stock character with positive hit points` across all **244** characters, `automated armor selection`) = **59** total tests.

---

## §3 Ordered Implementation Steps

### Step 1: Fast Silent Cloning & `StockCharacters` Metadata API
- **Contracts:** `§2.1`, `§2.2`
- **Files:**
  - `typescript/src/character_sheet/repeating_section/repeating_section_row.ts`
  - `typescript/src/character_sheet/repeating_section/repeating_section.ts`
  - `typescript/src/character_sheet/character_sheet.ts`
  - `typescript/src/character_sheet/character_sheet.test.ts`
  - `typescript/src/character_sheet/current_character_sheet.ts`
  - `typescript/src/character_sheet/creature.ts` *(edit lines 297–304 only)*
  - `typescript/src/character_sheet/stock_characters.ts`
- **Worker Gate:** `npx.cmd vitest run src/character_sheet/character_sheet.test.ts src/character_sheet/current_character_sheet.test.ts src/character_sheet/creature.test.ts src/character_sheet/repeating_section/repeating_section.test.ts src/character_sheet/stock_characters.test.ts` and `npm.cmd run verify -- --gates stale-js,typecheck` (in `typescript/`).
- **Model:** `inherit`
- **Checklist:**
  - [x] Add `setPropertySilent()` to `RepeatingSectionRow`.
  - [x] Add `copyStateFrom()` to `RepeatingSection` (copies rows/properties silently without emitting signals).
  - [x] Add `copyStateFrom()` to `CharacterSheet` (preserves `latestRowId`, copies top-level properties and repeating sections silently).
  - [x] Add `createCharacterSheetFromSnapshot()` to `current_character_sheet.ts`.
  - [x] Update `Creature.clone()` (`creature.ts:297-304`) to use `createCharacterSheetFromSnapshot()`.
  - [x] Add `StockCharacterMetadata`, optional `metadata` param on `addCharacter()`, `getCharacterMetadata()`, and `getCharacterReadOnly()` to `stock_characters.ts`, and delegate `getCharacter()` through `getCharacterReadOnly()?.autoClone()`.
  - [x] Add targeted unit test assertions in `character_sheet.test.ts` verifying `copyStateFrom()` copies properties & repeating rows without firing signals, preserves `latestRowId`, and that subsequent mutations after `createCharacterSheetFromSnapshot()` still trigger recalculation (e.g., changing `level` or `elite`).
  - [x] Run a quick single-process check confirming `clone()` does not regress behavior and record cloning ms delta (expected drop from ~2.45ms/clone).

### Step 2: Populate Metadata Across All 11 Stock Class Files
- **Contracts:** `§2.2`, `§2.3`
- **Files:**
  - `typescript/src/character_sheet/stock_characters/barbarians.ts`
  - `typescript/src/character_sheet/stock_characters/clerics.ts`
  - `typescript/src/character_sheet/stock_characters/druids.ts`
  - `typescript/src/character_sheet/stock_characters/fighters.ts`
  - `typescript/src/character_sheet/stock_characters/monks.ts`
  - `typescript/src/character_sheet/stock_characters/paladins.ts`
  - `typescript/src/character_sheet/stock_characters/rangers.ts`
  - `typescript/src/character_sheet/stock_characters/rogues.ts`
  - `typescript/src/character_sheet/stock_characters/sorcerers.ts`
  - `typescript/src/character_sheet/stock_characters/votives.ts`
  - `typescript/src/character_sheet/stock_characters/wizards.ts`
- **Worker Gate:** `npx.cmd vitest run src/character_sheet/stock_characters.test.ts` and `npm.cmd run verify -- --gates typecheck` (in `typescript/`).
- **Model:** `flash`
- **Checklist:**
  - [x] Pass `{ baseClass: '<class>' }` to each unnumbered `stock.addCharacter(...)` call across all 11 files.
  - [x] Pass `{ baseClass: '<class>', level }` to each numbered `stock.addCharacter(...)` call across all 11 files.
  - [x] Leave `misc.ts` untouched (no class metadata on target dummies).

### Step 3: Filter Scaling Analyses by Metadata & Reuse `StockCharacters` in Tests
- **Contracts:** `§2.2`, `§2.4`
- **Files:**
  - `typescript/src/scripts/determine_damage_scaling.ts`
  - `typescript/src/scripts/determine_power_scaling.ts`
  - `typescript/src/scripts/determine_damage_scaling.test.ts`
  - `typescript/src/scripts/determine_power_scaling.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/scripts/determine_damage_scaling.test.ts src/scripts/determine_power_scaling.test.ts` (in `typescript/`).
- **Wave Gate:** Coordinator runs `npm.cmd run verify -- --gates stale-js,typecheck,test-isolation` after Wave 3 completes.
- **Model:** `inherit`
- **Checklist:**
  - [x] Update `runDamageScalingAnalysis()` to filter via `getCharacterMetadata()` before calling `getCharacterReadOnly()` per `§2.4`.
  - [x] Update `runPowerScalingAnalysis()` identically.
  - [x] In `determine_damage_scaling.test.ts`, import `beforeAll`, move `clearAllCharacterSheets()`, `new StockCharacters()`, and `stock.addAllCharacters()` to `beforeAll` (removing per-test rebuilds), and use `getCharacterReadOnly('Sorcerer 7')` for the read-only test.
  - [x] In `determine_power_scaling.test.ts`, apply the same `beforeAll` import/setup + `getCharacterReadOnly('Sorcerer 7')` change.
  - [x] Verify unknown-class tests throw in `< 50ms` (0 characters built) and `level: 10` tests complete in `< 50ms`.

### Step 4: Clean Up Outlier Test Suites (`stock_characters`, `parse_attack_effect`, `get_spell_by_name`)
- **Contracts:** `§2.2`, `§2.5`
- **Files:**
  - `typescript/src/character_sheet/stock_characters.test.ts`
  - `typescript/src/combat/parse_attack_effect.test.ts`
  - `typescript/src/abilities/mystic_spheres/get_spell_by_name.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/character_sheet/stock_characters.test.ts src/combat/parse_attack_effect.test.ts src/abilities/mystic_spheres/get_spell_by_name.test.ts` (in `typescript/`).
- **Wave Gate:** Coordinator runs `npm.cmd run verify -- --gates stale-js,typecheck,test-isolation` after Wave 3 completes.
- **Model:** `inherit`
- **Checklist:**
  - [x] In `stock_characters.test.ts`, switch `loads every stock character with positive hit points` and `automated armor selection` to `stock.getCharacterReadOnly(...)` (keep `getCharacter returns a clone` using `getCharacter()`).
  - [x] In `stock_characters.test.ts`, sample `SMOKE_TEST_LEVELS = new Set([1, 5, 10, 15, 21])` for combat smoke tests (55 smoke tests, 59 total tests in file) while keeping `loads every stock character with positive hit points` iterating over all `names` (all 244 characters; existing `expect(names.length > 0)` check unchanged).
  - [x] In `parse_attack_effect.test.ts`, import `beforeAll`, hoist `clearAllCharacterSheets()`, `new StockCharacters()`, `stock.addAllCharacters()`, and a base `Barbarian 5` (with `is_monster: true` + `triggerRecalculation()`) into `beforeAll`; in `beforeEach`, clone the base via `baseCreature.autoClone()` instead of rebuilding from scratch 19 times (verify tests that mutate pre-existing abilities remain isolated—no test should rely on mutated `Steady Slam` state across cases). Keep `Savage Rush` loading `stock.getCharacter('Barbarian 11')`.
  - [x] In `get_spell_by_name.test.ts`, replace the no-op `should work when loading all characters` test with a real test calling `stock.getCharacterReadOnly()` for `'Wizard 1'`, `'Cleric 1'`, and `'Druid 1'` and asserting each is truthy (keeping `clearAllCharacterSheets()` so `test-isolation` passes).

### Step 5: Enable `isolate: false` & Final Verification Gate
- **Contracts:** None
- **Files:**
  - `typescript/vitest.config.ts`
- **Worker Gate:** None (`inline` final step).
- **Final Gate:** `npm.cmd run verify -- --gates stale-js,typecheck,lint,prettier-check,test,test-isolation` (in `typescript/`).
- **Model:** `inherit`
- **Checklist:**
  - [x] Set `isolate: false` under `test:` in `typescript/vitest.config.ts`.
  - [ ] Run `npm.cmd run verify -- --gates stale-js,typecheck,lint,prettier-check,test,test-isolation` and confirm 6/6 gates pass.
  - [x] Record final wall-clock duration and per-file timings for `determine_damage_scaling.test.ts`, `determine_power_scaling.test.ts`, `stock_characters.test.ts`, and `parse_attack_effect.test.ts` against the **11.59s** baseline.
