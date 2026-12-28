# Reference Ledger: Rules-Compiler Token Efficiency

- **Status:** Completed (base `938a3e2b6`; all `verify` gates PASS except pre-existing `stock_characters.test.ts` 5000ms timeout — 116/117 test files, 1212/1213 tests green; CLI smoke tests green)
- **Plan Date:** 2026-12-27
- **Baseline `HEAD`:** `Rise` `938a3e2b6` (working tree clean prior to plan files); `verify --gates eol,feats-lock,typecheck,lint` PASS (`eol`: 535 LF, `feats-lock`: `sha256=f68c42d9a830`, `typecheck`: 0 errors, `lint`: 0 errors / 0 warnings).
- **Summary:** Addresses the token-usage bottlenecks identified in Antigravity session `3373b4a2-12f1-4317-b9d2-a3ed20d2b8d3` (`9,414,498` raw tokens, `3,213,557.25` weighted prompt-eq cost at `1:0.25:4`, `151` model calls, `1,176s` wall clock) by adding deterministic compiler scripts (`check:patterns`, `audit:rules` `--stats`/`--summary`/`--names`), updating Rise + global planning/compiler skills, and patching draft sub-plans `rules_compiler_spells_e.md` and `rules_compiler_spells_f.md`. Retain permanently even if the paired plan is later deleted.

---

## 1. Canonical Domain / Spec Citations

N/A — developer tooling, compiler diagnostics, and agent workflow skills only; no Rise tabletop rules or combat mechanics are modified.

---

## 2. Grounded Codebase Snapshot (`HEAD`)

| File | Lines / Bytes | Key Symbols / Verified Behavior |
| --- | ---: | --- |
| `typescript/src/compiler/pattern_dsl.ts` | 650 lines | Slot kinds (`L182-233`): `int`, `dice`, `...` (rest), `effect`, `defense`, inline `a\|b\|c`, enum keys. `validateRegistry` (`L466-518`) throws formatted string on collision/duplicate ID. |
| `typescript/src/compiler/parser/clause_patterns.ts` | 95 lines | Calls `createPatternRegistry` at module load (`L76`), combining all `18` `parser/patterns/*.ts` arrays. |
| `typescript/src/compiler/parser/patterns/*.ts` | 19 files | `18` pattern modules exporting exactly one `*_PATTERNS` array (`1` core, `7` maneuver, `10` spell) + `shared.ts` (`0` `*_PATTERNS` exports); `0` files call `createPatternRegistry`. |
| `typescript/src/compiler/combinators.ts` | — | `createCursor(source, tokens?)` (`L32`); `ParseResult<T>` returns `{ ok: true, value, cursor }` (`L22-29`). |
| `typescript/src/compiler/lexer.ts` | — | Exports `lex(source)` (`L131`). |
| `typescript/src/compiler/normalize.ts` | — | Exports `normalizeUnitText(raw)` (`L488`). |
| `typescript/src/compiler/parser/ability_parser.ts` | 266 lines | Exports `parseActiveAbility(normalizedText, sourceKey)` (`L225`). |
| `typescript/src/compiler/parser/functions_like_delta.ts` | — | Exports `parseAbilityFromUnit(unit)` (`L786`); reads `metadata.functionsLikeBase` + `metadata.baseNormalizedText` (`L787-794`). |
| `typescript/src/compiler/lower/action_lower.ts` | 583 lines | Exports `lowerActiveAbility(parsed, meta, escapeHatches?)` (`L414`); `ActionLowerMeta` (`L53-60`). |
| `typescript/src/scripts/audit_rules.ts` | 1,497 lines | Monolith; edit only `AuditCliArgs`/`parseAuditCliArgs` (`L150-340`) and summary formatter (`L1372-1497`). `hasFailures` (`L1351`) checks integrity failures (duplicates, missing bases, unclassified), not unparsed spells. |
| `typescript/src/scripts/audit_rules_unparsed.ts` | 203 lines | `collectUnparsedAbilityUnits` + `formatUnparsedAuditReport`; supports `filter`, `terms`, `cluster`, `minCount`, `limit`. |
| `typescript/src/scripts/audit_rules_corpus.ts` | 57 lines | Thin CLI entrypoint; strips `units`/`parheadRecords` on `--json` (`L33`). |
| `typescript/src/scripts/audit_rules.test.ts` | 557 lines | Exact `toEqual` checks on `parseAuditCliArgs` (`L147-290`), exact error check `/--filter, --terms, --limit, and --cluster require --unparsed/` (`L257-268`). |
| `typescript/src/compiler/skill_map.test.ts` | 55 lines | Enforces `55` pure non-test `.ts` files in `src/compiler/` (`L45`) and `rules-compiler/SKILL.md <= 6,500` bytes (`L52`). |
| `typescript/package.json` | 74 lines | Existing scripts include `audit:rules`, `plan:check`, `verify`. Does not contain `check:patterns`. |
| `.agent/skills/rules-compiler/SKILL.md` | 51 lines / 3,931 B | Headroom: `2,569` bytes under `6,500`-byte cap. Stale text at `L16` cites `52-file module table`. |
| `.agent/skills/rules-compiler/MODULE_MAP.md` | 69 lines | Pure count `55`; `src/scripts/` companions listed separately (`L65-69`). |
| `.agent/skills/project-plan/SKILL.md` | 17 lines / 2,360 B | Rise planning overrides. |
| `~/.gemini/config/skills/create-project-plan/SKILL.md` | 114 lines / 12,330 B | Global planning workflow. |
| `~/.gemini/config/skills/create-project-plan/references/execution-plan-template.md` | 96 lines / 5,932 B | Execution mode matrix, step header template, worker handoff rules. |
| `~/.gemini/config/skills/create-project-plan/references/review-domain-and-design.md` | 53 lines | Phase 5 Lens 2 checklist. |
| `.agent/planning/rules_compiler_spells_e.md` | 154 lines | Draft sub-plan (`5f-e`); Worker Gates omit `prettier --write`, `Set-Location typescript;`, `check:patterns`, and Wave 0 dump. |
| `.agent/planning/rules_compiler_spells_f.md` | 168 lines | Draft sub-plan (`5f-f`); same Worker Gate and brief gaps. |

### Symmetric Set Diff (`clause_patterns.ts` vs. `parser/patterns/*.ts`)

| Set A | Set B | `A ∩ B` | `A \ B` | `B \ A` |
| --- | --- | ---: | --- | --- |
| `parser/patterns/*.ts` exports (`18`) | Spread in `clause_patterns.ts` (`18`) | `18` | None | None |

---

## 3. Enforcement-Tier Decisions

| Concern / Invariant | Chosen Tier | Why This Tier |
| --- | --- | --- |
| Pattern template syntax & collision attribution | `Type/Script` (`pattern_dsl.ts` + `check_patterns.ts`) | Eliminates multi-turn vitest/audit trial-and-error with deterministic file/`priorityGroup` output. |
| Active-ability status & delta/LaTeX counts | `Script` (`audit_rules_stats.ts` + `audit:rules --stats`) | Replaces ad-hoc scratch scripts (`check_5fd_stats.ts`) and 362 KB JSON dumps. |
| `rules-compiler/SKILL.md` size & module parity | `Test/verify` (`skill_map.test.ts`) | Already enforced automatically at `<= 6,500` B and `55` pure files. |
| Pattern/test API cheatsheet & Wave 0 hygiene | `Skill` (`rules-compiler`, `project-plan`, `create-project-plan`) | Workflow/authoring guidance for LLM planners and workers; cannot be fully type-checked. |

---

## 4. Replacement Equivalence Matrix

N/A — purely additive CLI flags, extracted pure validation helper, and skill/plan updates; `createPatternRegistry` error strings and existing `audit:rules` flags remain unchanged.

---

## 5. Helper-Body & Cross-Ref Spot-Checks

- **`clause_patterns.ts:76` load-time throw & Windows dynamic imports:** Statically importing `clause_patterns.ts` inside `check_patterns.ts` would throw immediately on any collision before building the `patternId -> file` map. `check_patterns.ts` dynamically imports each `parser/patterns/*.ts` file via `pathToFileURL(fullPath).toString()` (`convert_monsters_to_ui.ts:3,456`) inside `try/catch`, guarded by the CommonJS/`tsx` CLI entrypoint pattern (`verify.ts:1280-1282`, not `import.meta.url` since `tsconfig.json:5` uses `"module": "commonjs"`).
- **`types.ts:16-21` `CompileStatus` has no `'escape_hatch'` variant:** Escape-hatch attacks return `status: 'complete'` with `output.escapeHatch: true` (`kind: 'attack'`) and `diagnostics.some((d) => d.escapeHatch === true)` (`action_lower.ts:275-296`). Also note `status: 'unsupported_engine_gap'` with `reasonCode: 'UNPARSED_CLAUSE'` (`action_lower.ts:441-446`) is distinct from `status: 'unsupported'` (`action_lower.ts:521-525`).
- **`pattern_dsl.ts:482-485` guard:** `validateRegistry` only adds a def to `expanded` when `!isDuplicateId && slotsValid`; keep this guard in `collectPatternRegistryIssues` so `pattern_dsl.test.ts:259-302` keeps passing verbatim.
- **`audit_rules.ts:1351` exit code semantics:** `report.hasFailures` reflects corpus integrity errors (duplicates, missing bases, unclassified units), not unparsed spells—Step 3#4 in session `3373b4a2` failed only because `--summary` did not exist.
- **`audit_rules.test.ts:147-290` exact CLI assertions:** `parseAuditCliArgs` is asserted with `toEqual`, so adding `stats: false, summary: false` requires updating those expectations in the same step.
- **`skill_map.test.ts:52` byte budget:** Adding the Pattern & Test Cheatsheet to `rules-compiler/SKILL.md` must keep UTF-8 byte length `<= 6,500` (baseline `3,931` B; target `<= ~5,600` B).
- **Session `3373b4a2` evidence:** Step 3 (`f677151a`) cost `1,022,481` (`41` calls, `99,784` max ctx, `9` command failures); Step 4 (`a7fe7052`) cost `924,411` (`43` calls, `97,817` max ctx, `3` command failures + `1` hook block on `steps/25/output.txt`); `shared.ts` was read `4×` across `4` agents (`~491k` est. re-read tokens).

---

## 6. Prior-Art / Cross-Repo Pitfalls

- `token_efficiency_followup.md` (existing prior plan) added `--terms`, `--cluster`, `--out`, and `--silent` JSON guidance; this plan builds additively on top of `audit_rules_unparsed.ts` and `audit_rules_corpus.ts` without duplicating those flags or renaming files.
- `audit_rules.ts` is `1,497L`; extracting stats aggregation to `audit_rules_stats.ts` follows the same pattern used by `audit_rules_unparsed.ts` (`203L`) and keeps `audit_rules.ts` growth minimal.

---

## 7. Key Trade-Offs, Rejected Alternatives & Multi-Part Headroom

- **Standalone `check:patterns` over `--check-registry` on `audit:rules`:** Keeps collision checks fast (no 6-corpus TS AST scan) and decoupled from `clause_patterns.ts` load-time throws.
- **Keep `stats: false, summary: false` explicit in `AuditCliArgs`:** Matches existing boolean fields (`clusterUnparsed`, `json`, `unparsed`, `cluster`) cleanly at the small cost of updating `audit_rules.test.ts:147-290`.
- **Exclude `stock_characters.test.ts`:** Explicitly scoped out by user decision.
- **LOC headroom:**
  - `typescript/src/scripts/audit_rules.ts`: `1,497L` → `~1,535L` (minimal CLI/summary slice only; heavy stats live in `audit_rules_stats.ts` `~120L`).
  - `typescript/src/compiler/pattern_dsl.ts`: `650L` → `~675L`.
  - `.agent/skills/rules-compiler/SKILL.md`: `3,931 B` → `~5,400–5,800 B` (`~700–1,100 B` headroom below `6,500 B` cap).
