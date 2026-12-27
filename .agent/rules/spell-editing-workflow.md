---
trigger: model_decision
description: When making bulk edits to spell or maneuver definitions across mystic sphere files
---

# Spell and Maneuver Editing Workflow

- **Verification**: Run `npm.cmd run verify -- --gates typecheck,lint,test,validate:stamina,validate:monsters` (or `npm.cmd run test`) from `typescript/`. You do **not** need to run `bin/rtgen.ps1` or `npm.cmd run generate_latex` to verify text changes.
- **Research Approach**: Spell and maneuver definitions are plain TypeScript objects under `typescript/src/abilities/`. Use targeted `rg` searches and `read_file` slices, then edit directly with `edit_file` (do not write throwaway AST parsers for bulk text edits).
- **Bulk Edits**: Search for the pattern across the relevant sphere/style directory, inspect surrounding context (name, rank, structure), batch edits per file using `edit_file` `Edits`, and run tests once after all edits complete.
- **Mighty Variants (`functionsLike`)**: "Mighty" spell variants typically inherit from a base spell via `functionsLike.exceptThat`. When moving phrasing between a base spell and its Mighty variant, update both `attack.hit` and `functionsLike.exceptThat`.
