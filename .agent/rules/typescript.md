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

# Testing (`tap` + `dist-test/`)

- **Full suite / gates**: Run `npm.cmd run verify` (or `npm.cmd run test`) from `typescript/`.
- **Single test file**: Build first, then run `tap` against the compiled JS — `tsconfig.test.json` strips the `src/` prefix:
  ```powershell
  npm.cmd run build:test; npx.cmd tap dist-test/scripts/foo.test.js
  ```
- **Test style**: Use real implementations instead of mocks where feasible, and import `tap` with `import t from 'tap';`. See `.agent/skills/test-design/SKILL.md` for deeper guidance.
