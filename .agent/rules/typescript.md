---
trigger: model_decision
description: Applied when editing TypeScript (.ts) files to ensure adherence to Rise project coding and formatting standards.
globs: "**/*.tex, rust/**/*.rs, typescript/**/*.ts"
---

# Coding Guidelines

- **Simplicity**: Prioritize clarity and simplicity over defensive edge-case handling.
- **Errors Are Fine**: Throw a clear error rather than limping forward on unexpected state.
- **LaTeX Backslashes**: Escape backslashes in TypeScript strings (high-level find/replace may need `\\\\` for a literal `\\` in final output).
- **Path Aliases**: Use `@src/` for imports under `typescript/src/` (`current_character_sheet` relative imports, `no-explicit-any`, `no-unused-vars`, stale `.js` files, and `StockCharacters` test isolation are enforced by ESLint / `npm.cmd run verify`).

# Testing (`vitest`)

- **Full suite / gates**: Run `npm.cmd run verify` (or `npm.cmd run test`) from `typescript/`.
- **Single test file**: Run `vitest` directly against the `.test.ts` file:
  ```powershell
  npx.cmd vitest run src/scripts/foo.test.ts
  ```
- **Test style**: Use real implementations instead of mocks where feasible, and import helpers from `'vitest'` (`describe`, `it`, `expect`, `beforeEach`, etc.). See `.agent/skills/test-design/SKILL.md` for deeper guidance.
