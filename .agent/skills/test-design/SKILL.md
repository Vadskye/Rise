---
name: test-design
description: Rise-specific vitest test design guidelines (real implementations, deterministic RNG, isolation, and assertion quality). Use alongside the global writing-tests skill when adding or editing *.test.ts files in Rise.
---

# Rise Test Design (`vitest`)

Follow the global `writing-tests` skill (`C:\Users\vadsk\.gemini\config\skills\writing-tests\SKILL.md`), plus these Rise-specific conventions (mechanical checks like `no-explicit-any`, `no-unused-vars`, relative `current_character_sheet` imports, and `clearAllCharacterSheets()` presence are enforced automatically by ESLint and `npm.cmd run verify -- --gates lint,test-isolation`):

1. **Framework & Running**:
   - Import only the helpers used from `'vitest'` (e.g. `import { beforeEach, describe, expect, it } from 'vitest';`).
   - Run a single file via `npx.cmd vitest run src/<path>.test.ts`.
2. **Real Implementations First**:
   - Use real `Creature`, `StockCharacters`, `DicePool`, spells, maneuvers, and archetypes instead of mocking internal modules.
   - When testing combat or probabilistic mechanics, inject a deterministic/seeded RNG rather than asserting loose statistical bands when an exact invariant can be tested.
3. **Character Sheet Registry Isolation**:
   - Call `clearAllCharacterSheets()` (from `@src/character_sheet/current_character_sheet`) in `beforeEach()` when subtests create or register sheets independently, or right before module-level `stock.addAllCharacters()` when sharing a read-only fixture.
   - Never mutate a shared `StockCharacters` instance across subtests; clone or re-instantiate per test.
4. **Rule-Grounded Assertions**:
   - Anchor test expectations to canonical `.tex` rules (`Combat.tex`, `resources.tex`, `combat-math.md`) with clear assertion messages naming the rule invariant.
   - Cover boundary cases that matter in Rise: `floor` rounding away from 0 on negatives, `Miss -> Crit -> Hit` precedence, `max(defenses)` on multi-defense attacks, `0`-damage / min-`1` floors, and `max` vs. `min` modifier caps.
