# Plan: Migrate Rise TypeScript Tests from `tap` to `vitest`

> **Status:** Draft (ready to execute)
> **Scope:** `typescript/src/**/*.test.ts` (51 files, 9,133 lines) + runner config, `verify.ts`, `package.json`, and agent/test docs. `typescript/monster_ui/` already runs `vitest` (`^4.1.10`) and is **out of scope**.

---

## §0 Baseline & Session Protocol

### Verified `HEAD` Baseline
- **Commit:** `1cb57cd92` (`fix tests`) — `git status --short` clean at plan authoring time.
- **Runtime:** Node `v24.13.0`, npm `11.19.0`.
- **Verify gates (`npm.cmd run verify -- --gates stale-js,typecheck,test-isolation` in `typescript/`):**
  - `[PASS] stale-js`: No stale `.js`/`.js.map` files in `typescript/src/`
  - `[PASS] typecheck`: `tsc --noEmit` clean
  - `[PASS] test-isolation`: All `StockCharacters` tests call `clearAllCharacterSheets()`
- **Current `npm.cmd run test` baseline** (measured on `89d881497` right before `1cb57cd92` fixed `sheet_worker.test.ts` and deleted `explain_stock_character.test.ts`):
  - **Wall time:** 54.3s total (`build:test` ~13s + `tap` 41.1s).
  - **Asserts:** 2,407 pass / 5 fail across 52 suites (`dist-test/scripts/explain_stock_character.test.js` is now a **stale** artifact left in `dist-test/` after deletion in `1cb57cd92`).
  - **Known pre-existing failure on `HEAD`:** `src/abilities/validate_roles.test.ts:548` — `Darkfriend` (Umbramancy, Rank 1) missing expected role `'attune'` (1 failed assertion). **Do not fix it in this migration; preserve its assertion verbatim.**
- **Corpus inventory (exact, `src/**/*.test.ts`):** 51 files, 9,133 total lines (`(Get-Content).Count`).
  - `abilities/` — 7 files, 2,864 lines
  - `character_sheet/` — 10 files, 1,619 lines
  - `classes/` — 4 files, 110 lines
  - `combat/` — 8 files, 1,181 lines
  - `core_mechanics/` — 1 file, 79 lines
  - `equipment/` — 3 files, 415 lines
  - `latex/` — 11 files, 2,264 lines
  - `monsters/` — 3 files, 232 lines
  - `scripts/` — 4 files, 369 lines
- **Dead test devDeps on `HEAD`:** `chai`, `@types/chai`, `@types/mocha` have 0 imports in `src/**/*.test.ts`.
- **Legacy `tap` files on `HEAD`:** `typescript/.taprc`, `typescript/map.mjs`, `typescript/dist-test/`.
- **Note on `tap` API usage (51 files):** `t.end` (545), `t.test` (537), `t.equal` (490), `t.match` (141), `t.ok` (117), `t.notOk` (69), `t.same` (65), `t.matchOnlyStrict` (39), `t.beforeEach` (18), `t.throws` (14), `t.matchStrict` (11), `t.matchOnly` (8), `t.notMatch` (5), `t.context` (3), `tap.ok` (2), `tap.test` (2), `t.doesNotThrow` (2), `t.afterEach` (2), `t.not` (1).

### Verification Commands (run in `typescript/`)
- **Single Vitest file:** `npx.cmd vitest run src/<path>.test.ts`
- **Directory Vitest run:** `npx.cmd vitest run src/<dir>`
- **Static gate:** `npm.cmd run verify -- --gates eol,stale-js,typecheck,lint,prettier-check,test-isolation`
- **Type-check tests (during Waves 1–2):** `npx.cmd tsc --noEmit -p tsconfig.test.json`
- **Checkbox toggle:** `npm.cmd run plan:check -- ../.agent/planning/migrate_tap_to_vitest.md "<match>"`

### Stop-and-Flag Rules & Token Hygiene
- Stop and report if `HEAD` differs from `1cb57cd92` on any file touched by the current step, or if any `§2` contract breaks under `vitest@^5.0.5`.
- Batch independent file reads and edits in parallel; do not read `typescript/src/character_sheet/creature.ts` or `sheet_worker.ts` whole.
- Workers run targeted `vitest run` on their assigned files only and return `<= 15` lines; Coordinator runs the Wave Gate after Wave 2 and the Final Gate after Wave 3.
- All files use LF line endings (`.prettierrc.yaml` enforces `endOfLine: lf`, `singleQuote: true`, `trailingComma: all`, `printWidth: 100`, `prettier-plugin-curly`).
- Keep `clearAllCharacterSheets()` in every test file referencing `StockCharacters` (`verify.ts` `gateTestIsolation()` checks this string).

### Execution Plan (`Coordinator` vs. `Worker`)
Follow the **Mode** column strictly when invoked with `"Implement .agent/planning/migrate_tap_to_vitest.md"`:
- **`inline`:** Execute directly in this session; run the listed gate before advancing.
- **`parallel`:** This session is the **Coordinator** — dispatch each step via `invoke_subagent` with only its checklist, `§2.2`–`§2.3` contracts, and Worker Gate. Wait for all Wave 2 workers, run the Wave Gate, then execute Step 9 `inline`.

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1 (Setup + spike + 2 canaries) | `inline` | — | — | `inherit` | `tsconfig.test.json` + canary `vitest run` + timing |
| 2 | Steps 2, 3, 4, 5, 6, 7, 8 (remaining 49 files) | `parallel` | Wave 1 | Yes (0 overlap) | `inherit` | workers: targeted `vitest run`; parent: Wave Gate (`verify -- --gates eol,stale-js,typecheck,lint,prettier-check,test-isolation`) |
| 3 | Step 9 (Cutover, cleanup, docs, final gate) | `inline` | Wave 2 | — | `inherit` | negative `rg` gates + full `verify` |

*(File count reconciliation: Step 1 = 2, Step 2 = 7, Step 3 = 9, Step 4 = 8, Step 5 = 4, Step 6 = 7, Step 7 = 7, Step 8 = 7; total = **51**.)*

---

## §1 Goal, Non-Goals & High-Level Design

### Goal & Acceptance Criteria
Replace `tap` with `vitest@^5.0.5` for Rise's 51 core TypeScript test files (matching `boardgame`), keeping tests co-located in `src/**/*.test.ts` and removing the `dist-test/` build step.
1. Zero imports from `tap`, `chai`, or `mocha` anywhere in `typescript/src/**/*.test.ts`.
2. `npm.cmd run test` runs `vitest run` directly against `src/**/*.test.ts` (no `build:test`, no `dist-test/`).
3. All 50 currently-passing suites pass under Vitest; `src/abilities/validate_roles.test.ts` remains the sole failure (identical `Darkfriend` missing `'attune'` role assertion).
4. `tsc --noEmit -p tsconfig.json` and `tsc --noEmit -p tsconfig.test.json` both pass cleanly.
5. `npm.cmd run verify -- --gates eol,stale-js,typecheck,lint,prettier-check,test-isolation` passes cleanly.
6. Legacy artifacts (`tap`, `chai`, `@types/chai`, `@types/mocha`, `.taprc`, `map.mjs`, `dist-test/`) and docs referencing `tap`/`dist-test/` are cleaned up/updated.

### Non-Goals
- Do **not** move test files into a top-level `test/` directory (keep co-located in `src/**/*.test.ts`).
- Do **not** modify `typescript/monster_ui/` (already on `vitest@^4.1.10`).
- Do **not** fix the pre-existing `validate_roles.test.ts` `Darkfriend` failure.
- Do **not** refactor production code beyond the config/tooling files listed in `§3`, and do **not** upgrade `@types/node` unless `tsconfig.test.json` fails to compile.
- Do **not** install `@vitest/coverage-v8` (no active script/doc uses coverage; drop the broken `tap` `coverage` script).

### Key Architectural Decisions ("Why:")
- **Keep `tsconfig.json` `"module": "commonjs"`:** Existing `tsx`/Node scripts stay untouched. Exclude `src/**/*.test.ts`, `vitest.config.ts`, `vitest.setup.ts` from `tsconfig.json` (previously `"*.test.ts"` only matched root-level files), and repurpose `tsconfig.test.json` with `"module": "ESNext"`, `"moduleResolution": "bundler"`, `"noEmit": true` (matching `boardgame/typescript/tsconfig.test.json`).
- **Explicit `setHandleEverything(handleEverything)` in `vitest.setup.ts`:** `src/character_sheet/current_character_sheet.ts:15` relies on a `try { require('./sheet_worker').handleEverything } catch {}` lazy CJS require to break a circular import (the only `require()` in `typescript/src/`). Under Vite/Vitest's ESM module runner, that require can fail silently. Registering it in `vitest.setup.ts` mirrors `monster_ui/server/creature_builder.ts:14` and avoids touching production code or repeating boilerplate in test files.
- **Default per-file isolation first:** Rise has module-level singletons (`current_character_sheet.ts`, `loadAllMonsters()`, `StockCharacters`) and 2 tests that patch `console.warn`. Step 1 benchmarks default isolation vs. `--isolate=false`; default isolation stays unless a clear speed win justifies changing it (with safe reset in `vitest.setup.ts`).
- **Install `vitest@^5.0.5` without removing `tap` until Step 9:** During Wave 2, both `tap` and `vitest` test files type-check cleanly under `tsconfig.test.json`, so no intermediate step breaks unmigrated files.

---

## §2 Concrete Contracts

### §2.1 Config & Setup Files

**`typescript/vitest.config.ts`** (uses `import path from 'path'` + `__dirname` for compatibility with `@types/node@^10.17.60` and parity with `monster_ui/vite.config.ts`):
```ts
import path from 'path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@src': path.resolve(__dirname, 'src'),
    },
  },
  test: {
    include: ['src/**/*.test.ts'],
    setupFiles: ['./vitest.setup.ts'],
    environment: 'node',
  },
});
```

**`typescript/vitest.setup.ts`**:
```ts
import { setHandleEverything } from '@src/character_sheet/current_character_sheet';
import { handleEverything } from '@src/character_sheet/sheet_worker';

// Mirror monster_ui/server/creature_builder.ts: avoid relying on lazy CJS require()
// in current_character_sheet.ts under Vitest's module runner.
setHandleEverything(handleEverything);
```

**`typescript/tsconfig.json`** — update `"exclude"` only:
```json
  "exclude": [
    "*.test.ts",
    "src/**/*.test.ts",
    "vitest.config.ts",
    "vitest.setup.ts",
    "monster_ui"
  ]
```

**`typescript/tsconfig.test.json`** — replace entire file (matches `boardgame/typescript/tsconfig.test.json`):
```json
{
  "extends": "./tsconfig.json",
  "compilerOptions": {
    "module": "ESNext",
    "moduleResolution": "bundler",
    "noEmit": true
  },
  "include": ["src/**/*.ts", "vitest.config.ts", "vitest.setup.ts"],
  "exclude": ["monster_ui"]
}
```

**`typescript/package.json`** scripts after Step 9 cutover (remove `tap`, `chai`, `@types/chai`, `@types/mocha`, `build:test`, `coverage`, and `tap` alias):
```json
"clean": "node -e \"['dist', 'tsconfig.tsbuildinfo'].forEach(d => require('fs').rmSync(d, { recursive: true, force: true }))\"",
"test": "vitest run --reporter=minimal",
"test:verbose": "vitest run --reporter=verbose",
"test:watch": "vitest",
"test:file": "vitest run"
```

### §2.2 `tap` → `vitest` Conversion Table

Import from `'vitest'` only the helpers each file uses:
`import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';`
*(No unused imports — ESLint `@typescript-eslint/no-unused-vars` is blocking on all `*.test.ts`.)*

| `tap` construct | `vitest` equivalent | Notes |
| --- | --- | --- |
| `t.test('group', (t) => { /* nested t.test */ })` | `describe('group', () => { /* nested it/describe */ })` | Never nest `it()` inside `it()`. |
| `t.test('leaf', (t) => { ...; t.end(); })` / `tap.test` / `test` | `it('leaf', () => { ... })` | Remove `t` param and all `t.end()` calls. |
| `t.beforeEach(fn)` / `t.afterEach(fn)` | `beforeEach(fn)` / `afterEach(fn)` | Place inside the matching `describe` (or top level). |
| `t.equal(a, b, msg?)` | `expect(a, msg).toBe(b)` | Custom message goes on `expect()`, not matcher. |
| `t.not(a, b, msg?)` | `expect(a, msg).not.toBe(b)` | — |
| `t.ok(v, msg?)` / `t.notOk(v, msg?)` | `expect(v, msg).toBeTruthy()` / `expect(v, msg).toBeFalsy()` | — |
| `t.same(a, b, msg?)` | `expect(a, msg).toEqual(b)` | Deep equality (matches tap's loose `same`). |
| `t.matchOnly(a, b, msg?)` | `expect(a, msg).toEqual(b)` | Exact keys, loose value equality. |
| `t.matchStrict(a, b, msg?)` | `expect(a, msg).toMatchObject(b)` | Partial object match (verify strictness if needed). |
| `t.matchOnlyStrict(a, b, msg?)` | `expect(a, msg).toStrictEqual(b)` | Exact keys and strict equality. |
| `t.match(str, substr, msg?)` | `expect(str, msg).toContain(substr)` | Use `str ?? ''` if nullable (e.g. `parsed?.effect`). |
| `t.match(str, /re/, msg?)` | `expect(str, msg).toMatch(/re/)` | — |
| `t.match(obj, partial, msg?)` | `expect(obj, msg).toMatchObject(partial)` | Includes all `getAttrs` assertions in `sheet_worker.test.ts`. |
| `t.notMatch(str, substr, msg?)` | `expect(str, msg).not.toContain(substr)` | Use `.not.toMatch(/re/)` when 2nd arg is RegExp. |
| `t.throws(fn, /re/ \| Error, msg?)` | `expect(fn, msg).toThrow(/re/ \| Error)` | **TRAP:** see `§2.3` for string 2nd args! |
| `t.doesNotThrow(fn, msg?)` | `expect(fn, msg).not.toThrow()` | — |

### §2.3 Verified Edge Cases (Do Not Regress)
1. **`t.throws(fn, string)` where the string is a message, not an error pattern:**
   - `src/latex/format/feet.test.ts:20`: `t.throws(() => feet(1.25), '1.25 feet')` → `expect(() => feet(1.25), '1.25 feet').toThrow()`.
   - `src/character_sheet/repeating_section/repeating_section.test.ts:38`: `t.throws(() => splitPropertyName('invalid_name'), 'should throw an error')` → `expect(() => splitPropertyName('invalid_name'), 'should throw an error').toThrow()`.
2. **Mixed assertions + nested `t.test()` inside the same block:**
   - `src/character_sheet/stock_characters.test.ts:38-50`: `t.test('load all characters', ...)` has direct `t.ok(...)` assertions *and* a nested `t.test('automated armor selection', ...)`. Convert outer block to `describe` and move the loop assertions into a sibling `it('loads every stock character with positive hit points', ...)`. Watch for any similar mixed block during migration.
3. **`t.context`:** Only `src/character_sheet/character_sheet.test.ts:7,11,17`. Replace with `let characterSheet: CharacterSheet;` inside `describe(...)` + `beforeEach(...)`.
4. **`console.warn` monkey-patching + `t.afterEach`:**
   - `src/latex/format/latexify.test.ts:6-15` and `src/latex/format/spell_scaling.test.ts:7-16`. Use `const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});` in `beforeEach` and `vi.restoreAllMocks()` in `afterEach`, checking `warnSpy.mock.calls` with `toStrictEqual(...)` (or keep `capturedWarnings` array with `mockImplementation((...args) => capturedWarnings.push(args))`).
5. **`Test`-typed helper functions:**
   - `src/combat/combat_scenario.test.ts:16,28` (`assertExpectedWinRate`, `assertExpectedTurnsCount`): remove `tap: Test` parameter and call `expect(...)` directly.
   - `src/latex/monsters/player_abilities.test.ts:76` (`testTargeting`): remove `localT: Test` parameter and call `expect(...)` directly.
6. **Roll20 shim callbacks (`getAttrs`, `getSectionIDs`):** Confirmed synchronous in `src/character_sheet/character_sheet.ts:151-161` — simply drop `t.end()` and run `expect(...)` inside the callback.
7. **`t.throws` with `new Error(...)`:** `src/latex/format/spell_scaling.test.ts:417-419` — verify `.toThrow(new Error("..."))` or `.toThrow("...")` passes under Vitest 5.
8. **Async callbacks:** Only `src/scripts/explain_monster.test.ts:6,10,60` and `src/character_sheet/character_sheet.test.ts:5` use `async` — drop unnecessary `async` if body has no `await`, or keep `async () => { ... }` cleanly.

---

## §3 Ordered Steps

### Step 1: Install Vitest, Add Config/Setup, Spike & Migrate 2 Canaries
- **Contracts:** `§2.1, §2.2`
- **Files:** `typescript/package.json`, `typescript/package-lock.json`, `typescript/vitest.config.ts`, `typescript/vitest.setup.ts`, `typescript/tsconfig.json`, `typescript/tsconfig.test.json`, `typescript/src/core_mechanics/dice_pool.test.ts`, `typescript/src/character_sheet/current_character_sheet.test.ts`
- **Worker Gate:** `npx.cmd tsc --noEmit -p tsconfig.json`, `npx.cmd tsc --noEmit -p tsconfig.test.json`, `npx.cmd vitest run src/core_mechanics/dice_pool.test.ts src/character_sheet/current_character_sheet.test.ts`
- **Wave / Final Gate:** None (`inline`)
- **Model:** `inherit`
- [ ] Run `npm.cmd install --save-dev vitest@^5.0.5` in `typescript/` (keep `tap` installed until Step 9).
- [ ] Create `typescript/vitest.config.ts` and `typescript/vitest.setup.ts` per `§2.1`.
- [ ] Update `typescript/tsconfig.json` `"exclude"` and replace `typescript/tsconfig.test.json` per `§2.1`.
- [ ] Migrate `src/core_mechanics/dice_pool.test.ts` (79 lines) and `src/character_sheet/current_character_sheet.test.ts` (55 lines) to Vitest.
- [ ] **Spike check:** Confirm (a) `@src/*` alias resolves, (b) `setHandleEverything(handleEverything)` runs without error or unintended side effects, (c) `tsc --noEmit -p tsconfig.test.json` succeeds with `@types/node@^10.17.60` and both `tap` + `vitest` test files coexisting, and (d) record single-file cold startup time.

### Step 2: Migrate `src/abilities/` Tests (7 files, 2,864 lines)
- **Contracts:** `§2.2, §2.3`
- **Files:** `src/abilities/mystic_spheres/get_spell_by_name.test.ts`, `src/abilities/spell_profile.test.ts`, `src/abilities/validate_roles.test.ts`, `src/abilities/validate_spell_scaling.test.ts`, `src/abilities/validate_spells_damaging_guidelines.test.ts`, `src/abilities/validate_spells_pairwise.test.ts`, `src/abilities/validate_spells_profile.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/abilities` (expect 6/7 files passing and `validate_roles.test.ts` failing **only** on the pre-existing `Darkfriend` missing `'attune'` assertion)
- **Wave / Final Gate:** Wave 2 Gate (parent)
- **Model:** `inherit`
- [ ] Migrate all 7 files per `§2.2` (`get_spell_by_name.test.ts` uses `t.doesNotThrow`; preserve `clearAllCharacterSheets()`).
- [ ] Preserve `validate_roles.test.ts`'s exact `Darkfriend` assertion (do **not** weaken or skip it).
- [ ] Run worker gate and confirm 0 `tap` imports remain in `src/abilities/`.

### Step 3: Migrate Remaining `src/character_sheet/` Tests (9 files, 1,564 lines)
- **Contracts:** `§2.2, §2.3`
- **Files:** `src/character_sheet/character_sheet.test.ts`, `src/character_sheet/creature.test.ts`, `src/character_sheet/debuffs.test.ts`, `src/character_sheet/recalculation.test.ts`, `src/character_sheet/repeating_section/repeating_section.test.ts`, `src/character_sheet/roll20_shim.test.ts`, `src/character_sheet/sheet_worker.test.ts`, `src/character_sheet/stock_characters.test.ts`, `src/character_sheet/trait_cascade.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/character_sheet` (all 10/10 files passing, including canary `current_character_sheet.test.ts`)
- **Wave / Final Gate:** Wave 2 Gate (parent)
- **Model:** `inherit`
- [ ] Migrate all 9 files per `§2.2` (skip `current_character_sheet.test.ts`, already migrated in Step 1).
- [ ] Handle `§2.3` edge cases: `repeating_section.test.ts:38` `t.throws` message arg, `character_sheet.test.ts` `t.context`, `stock_characters.test.ts:38-50` mixed parent+child `t.test`, synchronous `getAttrs`/`getSectionIDs` callbacks (53 calls in `sheet_worker.test.ts`), and `clearAllCharacterSheets()` preservation.
- [ ] Run worker gate and confirm 0 `tap` imports remain in `src/character_sheet/`.

### Step 4: Migrate `src/combat/` Tests (8 files, 1,181 lines)
- **Contracts:** `§2.2, §2.3`
- **Files:** `src/combat/combat_debuffs.test.ts`, `src/combat/combat_scenario.test.ts`, `src/combat/combat_targeting.test.ts`, `src/combat/combat_turn.test.ts`, `src/combat/cooldown_simulation.test.ts`, `src/combat/parse_archetype_active_ability.test.ts`, `src/combat/parse_attack_effect.test.ts`, `src/combat/parse_cooldown_repro.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/combat` (all 8/8 files passing)
- **Wave / Final Gate:** Wave 2 Gate (parent)
- **Model:** `inherit`
- [ ] Migrate all 8 files per `§2.2` (`parse_attack_effect.test.ts` uses `tap.test`; `combat_scenario.test.ts` drops `tap: Test` param from `assertExpectedWinRate` and `assertExpectedTurnsCount`; preserve `clearAllCharacterSheets()`).
- [ ] Handle nullable `parsed?.effect` checks in `parse_archetype_active_ability.test.ts` cleanly (`expect(parsed?.effect ?? '').toContain(...)` / `.not.toContain(...)`).
- [ ] Run worker gate and confirm 0 `tap` imports remain in `src/combat/`.

### Step 5: Migrate `src/latex/abilities/` & `src/latex/monsters/` Tests (4 files, 1,587 lines)
- **Contracts:** `§2.2, §2.3`
- **Files:** `src/latex/abilities/mystic_spheres/convert_ritual_to_latex.test.ts`, `src/latex/monsters/convert_monster_to_latex.test.ts`, `src/latex/monsters/player_abilities.test.ts`, `src/latex/monsters/replace_placeholders.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/latex/abilities src/latex/monsters` (all 4/4 files passing)
- **Wave / Final Gate:** Wave 2 Gate (parent)
- **Model:** `inherit`
- [ ] Migrate all 4 files per `§2.2`.
- [ ] Drop `localT: Test` parameter from `testTargeting` in `player_abilities.test.ts:76` and remove `type Test` import.
- [ ] Run worker gate and confirm 0 `tap` imports remain in these directories.

### Step 6: Migrate `src/latex/format/` Tests (7 files, 677 lines)
- **Contracts:** `§2.2, §2.3`
- **Files:** `src/latex/format/feet.test.ts`, `src/latex/format/join_string_list.test.ts`, `src/latex/format/latexify.test.ts`, `src/latex/format/modifier.test.ts`, `src/latex/format/spell_scaling.test.ts`, `src/latex/format/text_number.test.ts`, `src/latex/format/uppercase_first.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/latex/format` (all 7/7 files passing)
- **Wave / Final Gate:** Wave 2 Gate (parent)
- **Model:** `inherit`
- [ ] Migrate all 7 files per `§2.2`.
- [ ] Handle `§2.3` edge cases: `feet.test.ts:20` `t.throws` message arg, `latexify.test.ts` & `spell_scaling.test.ts` `console.warn` spy/restore via `vi.spyOn` + `afterEach`, and `spell_scaling.test.ts:417` `t.throws(..., new Error(...))`.
- [ ] Run worker gate and confirm 0 `tap` imports remain in `src/latex/format/`.

### Step 7: Migrate `src/classes/` & `src/equipment/` Tests (7 files, 525 lines)
- **Contracts:** `§2.2, §2.3`
- **Files:** `src/classes/archetypes.test.ts`, `src/classes/archetypes/apply_archetypes.test.ts`, `src/classes/class_skills.test.ts`, `src/classes/metadata.test.ts`, `src/equipment/data/consumables/poisons.test.ts`, `src/equipment/latex/latex_table.test.ts`, `src/equipment/weapons.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/classes src/equipment` (all 7/7 files passing)
- **Wave / Final Gate:** Wave 2 Gate (parent)
- **Model:** `inherit`
- [ ] Migrate all 7 files per `§2.2` (`poisons.test.ts` uses `tap.test`).
- [ ] Run worker gate and confirm 0 `tap` imports remain in `src/classes/` or `src/equipment/`.

### Step 8: Migrate `src/monsters/` & `src/scripts/` Tests (7 files, 601 lines)
- **Contracts:** `§2.2, §2.3`
- **Files:** `src/monsters/individual_monsters/aberrations.test.ts`, `src/monsters/monster_validation.test.ts`, `src/monsters/weapons.test.ts`, `src/scripts/determine_damage_scaling.test.ts`, `src/scripts/determine_power_scaling.test.ts`, `src/scripts/explain_monster.test.ts`, `src/scripts/verify_latex_parity.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/monsters src/scripts` (all 7/7 files passing)
- **Wave / Final Gate:** Wave 2 Gate (parent)
- **Model:** `inherit`
- [ ] Migrate all 7 files per `§2.2` (preserve `clearAllCharacterSheets()` in `determine_damage_scaling.test.ts`, `determine_power_scaling.test.ts`, `explain_monster.test.ts`).
- [ ] Run worker gate and confirm 0 `tap` imports remain in `src/monsters/` or `src/scripts/`.

### Step 9: Cutover Scripts, `verify.ts`, Cleanup & Docs
- **Contracts:** `§2.1`
- **Files:** `typescript/package.json`, `typescript/package-lock.json`, `typescript/src/scripts/verify.ts`, `typescript/src/scripts/validate_stamina.ts`, `typescript/eslint.config.mjs`, `typescript/.gitignore`, `.agent/rules/system_prompt.md`, `.agent/rules/typescript.md`, `.agent/skills/test-design/SKILL.md` (+ delete `typescript/.taprc`, `typescript/map.mjs`, `typescript/dist-test/`, `typescript/.tap/`, `typescript/tsconfig.test.tsbuildinfo`)
- **Worker Gate:** See Final Gate below.
- **Wave / Final Gate:** Full `verify` + negative `rg` gates (`inline`)
- **Model:** `inherit`
- [ ] Remove legacy devDeps: `npm.cmd uninstall tap chai @types/chai @types/mocha` in `typescript/`.
- [ ] Update `typescript/package.json` scripts per `§2.1` (remove `build:test`, `coverage`, `tap`).
- [ ] Delete `typescript/.taprc`, `typescript/map.mjs`, and (if present) `typescript/dist-test/`, `typescript/.tap/`, `typescript/tsconfig.test.tsbuildinfo` via `Remove-Item`.
- [ ] Update `typescript/src/scripts/verify.ts`:
  - `gateTypecheck()`: run both `tsc --noEmit -p tsconfig.json` and `tsc --noEmit -p tsconfig.test.json`.
  - `gateTest()`: run `npx vitest run --reporter=minimal` directly (remove `build:test` step and `tap` wording).
- [ ] Remove `dist-test` / `.tap` / `tsconfig.test.tsbuildinfo` entries from `typescript/src/scripts/validate_stamina.ts`, `typescript/eslint.config.mjs`, and `typescript/.gitignore`.
- [ ] Update `.agent/rules/system_prompt.md`, `.agent/rules/typescript.md`, and `.agent/skills/test-design/SKILL.md` to document `vitest`, `npm.cmd run test`, `npx.cmd vitest run src/<path>.test.ts`, and `beforeEach` instead of `t.beforeEach`.
- [ ] **Benchmark note:** Record full `npm.cmd run test` runtime vs. the `tap` baseline (54.3s: 13s build + 41.1s run). Optionally benchmark `--isolate=false` once and report the delta to the user without enabling it silently unless requested.
- [ ] **Negative `rg` gates (must return 0 matches):**
  - `rg -n -e "from 'tap'" -e 'from \x22tap\x22' -e "from 'chai'" -e 'from \x22chai\x22' -e "from 'mocha'" -e 'from \x22mocha\x22' -e "require\('tap'\)" typescript/src -g "*.test.ts"`
  - `rg -n "dist-test|build:test|map\.mjs|\.taprc|\btap\b" typescript/package.json typescript/eslint.config.mjs typescript/.gitignore typescript/src/scripts/verify.ts typescript/src/scripts/validate_stamina.ts`
  - `rg -n "dist-test|build:test|import t from 'tap'" .agent/rules .agent/skills`
- [ ] **Final Exit Gate:** `npm.cmd run verify -- --gates eol,stale-js,typecheck,lint,prettier-check,test-isolation` (must exit 0) and `npm.cmd run test` (expect 50/51 files passing, with `src/abilities/validate_roles.test.ts` as the sole pre-existing failure).
