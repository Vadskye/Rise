---
name: rules-compiler
description: Architecture, module map, purity boundary, vertical-slice conventions, and audit commands for the Rise rules-text compiler (`typescript/src/compiler/`).
---

# Rise Rules-Text Compiler

Pure, deterministic, acyclic compiler infrastructure that parses Rise rules text across the 6 combat corpora (archetypes, archetype augments, feat features, maneuvers, cantrips/spells, and weapon special materials) into typed ASTs lowered onto immutable combat hooks.

## Purity Boundary & Acyclic DAG (`typescript/src/compiler/`)

ESLint (`typescript/eslint.config.mjs`) enforces that non-test `.ts` files in `src/compiler/` import **no** Node/compiler I/O (`fs`, `path`, `process`, `typescript`), **no** `Creature` / `weapons` / `damage_calculation` / `sheet_worker` / `extract_feats` / `builds/` / `classes/archetypes` / `stock_characters/` / `combat/`, and use **no** `JSON.stringify`, `Math.random()`, or `setCurrentCharacterSheet`.

**[MODULE_MAP.md](MODULE_MAP.md)** holds the full module table (`skill_map.test.ts` enforces 1:1 parity) and `src/scripts/` companions — read it **only** when locating, adding, or moving a module.

### Directory Growth Convention (Stage `5c`+)

Keep Stage `5a` flat (`13` pure modules). When real-corpus lowering modules multiply in Stage `5c`+, split into `src/compiler/parser/` and `src/compiler/lower/` subdirectories and keep `MODULE_MAP.md` updated in lockstep (`skill_map.test.ts`).

## Conventions & Gates

1. **4-File Vertical Slice Rule:** Every new clause/mechanic lands end-to-end across AST/visitor (`ast.ts`, `visitor.ts`), parser (`pattern_dsl.ts`/domain parser), lowerer (`lower.ts`), and tests (including negative/reject tests for optional clauses and parameter-invariance checks).
2. **Rule-of-Two Gate:** Escape hatches are keyed by full namespaced `unitKey` (never bare name). Any closed `EscapeHatchCategory` reaching `>= 2` entries emits `[RULE OF TWO CANDIDATE]` in `audit:rules` and must be promoted into a general compiler construct rather than adding another bespoke hatch.
3. **Dynamic Overrides Workflow:** Automatic rules in `src/scripts/audit_rules.ts` classify the bulk of every corpus (`ritual`, `narrative`/`mobility`-only spells, maneuvers, combat spells, materials, `Combat`/`Casting` feats, `* Maneuver`/`* Spell` augments). Add an entry to `src/compiler/data/combat_relevance_overrides.ts` **only** for judgment calls (e.g., combat-relevant `Skill`/`General`/`Ancestry` feat features, non-augment `* Spell` headers like `Soulwoven Spell`, or combat-relevant non-augment `\parhead` headers like `Sphere Specialization` and `Covenant of ...`).
4. **Pure-Leaf Sharing:** Share `normalizeTagString` from `@src/core_mechanics/tag_utils` and effect ID partitions from `@src/core_mechanics/effect_ids`. Never import `combat/ability_adapter.ts` into pure modules.

## Pattern & Test Cheatsheet

- **Template syntax (`pattern_dsl.ts`):** `{name:int}`, `{name:dice}`, `{name:effect}`, `{name:defense}`, `{name:<enumKey>}`, `{name:a|b|c}`, `{name:...}` (final top-level slot only), `[flag:...]` (non-nested, explicit `flag:` prefix). `keyword`, `rest`, and `optional` are internal AST `kind`s, **not** template keywords.
- **Test imports & return shapes:**
  - `createCursor` (`@src/compiler/combinators`), `lex` (`@src/compiler/lexer`), `normalizeUnitText` (`@src/compiler/normalize`)
  - `activeAbilityRegistry.parse(createCursor(raw))` → `{ ok: true, value }`
  - `parseActiveAbility(text, key)` (`@src/compiler/parser/ability_parser`) → `{ ok: true, ability }`
- **CWD:** Run `vitest` / `prettier` / `tsx` from `typescript/` (`Set-Location typescript;`), never `npx.cmd --prefix typescript vitest`.

## Audit & Verification Commands (from `typescript/`)

```powershell
# Standalone pattern-DSL load & collision checker (reports file, priorityGroup, priority)
npm.cmd run check:patterns
npm.cmd run check:patterns -- --json

# Full 6-corpus audit with clause clustering and Rule-of-Two checks
npm.cmd run audit:rules -- --cluster-unparsed --min-count 3

# Compact lowering stats (mutually exclusive buckets + per-corpus) or totals/warnings summary
npm.cmd run audit:rules -- --stats [--json]
npm.cmd run audit:rules -- --summary [--json]

# Filtered unparsed active-ability units (capped to --limit, default 40)
# --names <csv> matches case-insensitive unit.name, unitKey, or bare key after ':' (no --filter/--terms)
npm.cmd run audit:rules -- --corpus <kind> --unparsed [--filter <regex> | --names <csv>] [--terms] [--cluster] [--limit <n>] [--out <path>]

# Machine-readable audit output (use --silent when piping JSON)
npm.cmd run --silent audit:rules -- --json [--out <path>]

# Plan checkbox helper (--all and --section are mutually exclusive)
npm.cmd run plan:check -- [--uncheck] [--all | --section <heading>] <plan-file> [match-substring...]

# Pre-flight typecheck/registry load before parallel vitest on schema/registry edits
npm.cmd run typecheck

# Monotonic corpus ratchet & MODULE_MAP.md 1:1 module map parity
npx.cmd vitest run src/compiler/corpus.test.ts src/compiler/skill_map.test.ts src/scripts/audit_rules.test.ts

# Full batched verification gate
npm.cmd run verify
```
