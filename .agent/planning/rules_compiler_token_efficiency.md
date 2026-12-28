# Rules-Compiler Token Efficiency: Scripts, Skills & Sub-Plan Hygiene

> **Type:** Grounded cross-repo project plan addressing the token-usage findings from Antigravity session `3373b4a2-12f1-4317-b9d2-a3ed20d2b8d3` (`9.41M` raw tokens / `3.21M` weighted prompt-eq cost; Steps 3 & 4 took `60.6%` of cost and `84/151` model calls).
> **Companion Reference:** [rules_compiler_token_efficiency_reference.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_token_efficiency_reference.md) _(permanently retained ledger; omit from execution worker prompts by default)_.

---

## §0 Baseline, Session Protocol & Execution Plan

- **Verified `HEAD` (Rise):** `938a3e2b6` (working tree clean prior to these plan files).
- **Verified baseline gate:** `npm.cmd --prefix typescript run verify -- --gates eol,feats-lock,typecheck,lint` → `eol` PASS (`535` LF), `feats-lock` PASS (`sha256=f68c42d9a830`), `typecheck` PASS (`0` errors), `lint` PASS (`0` errors, `0` warnings).
- **Pure compiler count:** **`55`** non-test `.ts` files under `typescript/src/compiler/` (`skill_map.test.ts:45`). Both new TypeScript scripts (`check_patterns.ts`, `audit_rules_stats.ts`) live in `typescript/src/scripts/` (outside pure `src/compiler/`), so `skill_map.test.ts` stays at **`55`**.
- **Session & stop-and-flag rules:**
  - Keep `typescript/src/compiler/` strictly pure and acyclic (`typescript/eslint.config.mjs`). Only Step 1 edits `src/compiler/pattern_dsl.ts` (pure, zero Node imports).
  - Do **not** read or rewrite `audit_rules.ts` (`1,497L`) whole; edit only the sliced CLI-arg and formatting regions (`L150–340`, `L1372–1497`).
  - Do **not** edit `stock_characters.test.ts` or reference it in scripts/skills.
  - Keep `.agent/skills/rules-compiler/SKILL.md` `<= 6,500` bytes (`skill_map.test.ts:52`; baseline `3,931` bytes, headroom `2,569` bytes).
  - Every `vitest` / `prettier` / `tsx` Worker Gate runs from `typescript/` (`Set-Location typescript;`). Format touched `.ts` files with `npx.cmd prettier --write` before running targeted tests.
  - Omit `*_reference.md` from execution worker prompts by default. Workers return `<= 15` lines and never start Step `N+1`. Stop and flag if `HEAD`, a `§2` contract, or baseline diverges unexpectedly.
  - Flip completed checkboxes with `npm.cmd run plan:check` (run from `typescript/`).

### Execution Plan (`Coordinator` vs. `Worker`)

Follow the **Mode** column strictly when invoked with `"Implement rules_compiler_token_efficiency.md"`:

- **`inline`:** Execute directly in this session; run the listed gate before advancing.
- **`parallel`:** This session is the **Coordinator** — dispatch both Wave 1 steps via `invoke_subagent` with only each step's checklist, listed `§2` contract section(s), and Worker Gate. Wait for both workers, run the Wave Gate, then start Wave 2.

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1, Step 2 | `parallel` | — | Yes (0 overlap) | `inherit` | workers: prettier + targeted vitest; parent: `typecheck,lint` |
| 2 | Step 3 | `inline` | Wave 1 | — | `inherit` | `skill_map.test.ts` + byte check |
| 3 | Step 4 | `inline` | Wave 2 | — | `inherit` | verify edited global skill markdown |
| 4 | Step 5 | `inline` | Wave 3 | — | `inherit` | CLI smoke tests + full `npm.cmd run verify` |

---

## §1 Goal, Non-Goals & High-Level Design

### Goal

Eliminate the 4 high-cost failure loops observed in session `3373b4a2` before running `rules_compiler_spells_e.md` and `rules_compiler_spells_f.md`:
1. Add standalone `npm.cmd run check:patterns` so DSL syntax errors and `activeAbilityRegistry` collisions surface in one run with **exact file path, `priorityGroup`, and `priority`** (`pattern_dsl.ts` + `src/scripts/check_patterns.ts`).
2. Add `--stats`, `--summary`, and `--names <csv>` to `audit:rules` (new `src/scripts/audit_rules_stats.ts` + minimal wiring in `audit_rules.ts`, `audit_rules_unparsed.ts`, `audit_rules_corpus.ts`) to replace ad-hoc stats scripts, JSON dumps, and unknown-flag retries.
3. Add a compact Pattern & Test Cheatsheet (staying `<= 6,500` B) and current script docs to `Rise/.agent/skills/rules-compiler/SKILL.md`, register the 2 new `src/scripts/` files in `MODULE_MAP.md`, and tighten `Rise/.agent/skills/project-plan/SKILL.md` + global `create-project-plan` (`execution-plan-template.md`, `review-domain-and-design.md`, `SKILL.md`).
4. Patch the draft sub-plans [rules_compiler_spells_e.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_spells_e.md) and [rules_compiler_spells_f.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_spells_f.md) to adopt `prettier --write`, `Set-Location typescript;`, Wave 0 audit dump, `check:patterns`, and `audit:rules -- --stats` / `--names`.

### Measurable Acceptance Criteria

1. `npm.cmd run check:patterns` (from `typescript/`) passes cleanly on `HEAD` (exit `0`, reports `18` pattern modules + total pattern count, skipping `shared.ts`), and unit tests verify structured reporting of duplicate IDs, `invalid_slot` entries, load-time module errors, and collisions with source file path, `priorityGroup`, and `priority` (without throwing before diagnostics print).
2. `audit:rules` supports:
   - `--stats` (human-readable or `--json`): exact `totalChecked`, `totalParsed`, `totalFailed`, mutually exclusive lowering buckets (`complete`, `escapeHatch`, `unsupportedEngineGap`, `unsupportedUnparsedClause`, `otherStatus`), `latexListTokenFailures`, `basePassedFunctionsLikeDeltaFailures`, and `byCorpus` breakdown (`maneuver`, `cantrip`, `spell`).
   - `--summary` (human-readable or `--json`): compact totals + integrity warnings without unmapped-macro, missing-mechanic, or cluster tables.
   - `--names <csv>` (with `--unparsed`): filters failed active-ability units by case-insensitive exact `unit.name`, `unit.unitKey`, or bare key after `:`.
3. All existing `audit_rules.test.ts` and `pattern_dsl.test.ts` suites pass (with `parseAuditCliArgs` `toEqual` expectations updated deterministically for `stats: false, summary: false`).
4. `Rise/.agent/skills/rules-compiler/SKILL.md` stays `<= 6,500` bytes (`skill_map.test.ts` passes at `55` pure modules), fixes the stale `52`-file mention, and documents the exact `pattern_dsl.ts` template token syntax, `activeAbilityRegistry.parse(createCursor(...))` API, and new CLI commands.
5. `Rise/.agent/skills/project-plan/SKILL.md` and global `create-project-plan` (`execution-plan-template.md`, `review-domain-and-design.md`, `SKILL.md`) encode the formatter-in-Worker-Gate check, `Set-Location typescript;` requirement, Wave 0 single-dump pattern, exact `MODULE_MAP.md`/length-assertion brief guidance, and same-layer pattern brief handoff.
6. `rules_compiler_spells_e.md` and `rules_compiler_spells_f.md` reflect all updated Worker Gates, Wave 0 dump reuse, and script commands without renumbering Steps 1–5; full `npm.cmd run verify` passes.

### Non-Goals

- Modifying `stock_characters.test.ts` or investigating its timing behavior.
- Adding new `src/compiler/parser/patterns/spell_*.ts` grammar patterns (`5f-e` / `5f-f` own those).
- Changing `createPatternRegistry` thrown error text (all existing callers keep identical error strings).
- Changing `report.hasFailures` exit-code semantics in `audit_rules_corpus.ts` (it already exits `0` when corpus integrity is clean, even when spells are unparsed).

---

## §2 Concrete Contracts

### §2.1 Pure Issue Collector (`pattern_dsl.ts`) & `check_patterns.ts`

```ts
// typescript/src/compiler/pattern_dsl.ts (additive, pure)
export type PatternValidationIssueKind =
  | 'duplicate_id'
  | 'invalid_slot'
  | 'duplicate_template'
  | 'overlapping_enum'
  | 'literal_prefix_enum_collision'
  | 'literal_prefix_collision';

export interface PatternValidationIssue {
  readonly kind: PatternValidationIssueKind;
  readonly patternIds: readonly string[];
  readonly message: string;
}

export function collectPatternRegistryIssues<TOut>(
  defs: readonly PatternDef<TOut>[],
): readonly PatternValidationIssue[];
```

- Refactor `validateRegistry(defs)` to call `collectPatternRegistryIssues(defs)` (preserving the `!isDuplicateId && slotsValid` guard at `pattern_dsl.ts:482-485` and existing `validateOptionalFlagsAndRest` error messages verbatim) and throw the **exact same** formatted message (`issues.length === 1 ? issues[0].message : 'Pattern registry validation failed with N error(s):\n  1. ...'`).
- `typescript/src/scripts/check_patterns.ts` (Layer 4 CLI, allowed `fs`/`path`/`node:url`):
  - Scans non-test `*.ts` files in `src/compiler/parser/patterns/` sorted alphabetically (`19` `.ts` files: `18` pattern modules exporting one `*_PATTERNS` array + `shared.ts` exporting `0` `*_PATTERNS` arrays; `0` calling `createPatternRegistry`).
  - Loads each file via dynamic `await import(pathToFileURL(fullPath).toString())` inside `try/catch` (required on Windows under `tsx` ESM loader; matches `convert_monsters_to_ui.ts:3,456`; never statically imports `clause_patterns.ts`, which throws on load when colliding!). A syntax/template error during module load records `{ file, message }` and continues scanning remaining files.
  - Collects exported arrays matching `/_PATTERNS$/` (`Array.isArray(val)`), skips files with zero `*_PATTERNS` exports (so `shared.ts` is excluded and `moduleCount === 18`), and builds `Map<patternId, { file: string; priorityGroup?: string; priority?: number }>`.
  - Runs `collectPatternRegistryIssues(allDefs)`; for each issue, prints `kind`, `message`, and each involved `patternId`'s `file`, `priorityGroup` (or `none`), and `priority` (or `0`), plus an actionable hint (`Add matching priorityGroup and distinct priority values, or tighten literal prefix`).
  - Exits `0` with summary (`OK: <N> pattern modules, <M> patterns, 0 issues.`) when clean; exits `1` when any load or validation issue is found. Supports `--json` emitting `{ ok, moduleCount, patternCount, loadErrors, issues }` where each issue carries `{ kind, message, patterns: [{ id, file, priorityGroup, priority }] }`.
  - Export pure helper `checkLoadedPatternGroups(groups)` and guard CLI `main()` using the CommonJS/`tsx` repo convention (`verify.ts:1280-1282`: `const invokedBase = process.argv[1] ? path.basename(process.argv[1]) : ''; if (require.main === module || invokedBase === 'check_patterns.ts' || invokedBase === 'check_patterns.js')`). Do **not** use `import.meta.url` (`tsconfig.json:5` uses `"module": "commonjs"`).
- `typescript/package.json`: add `"check:patterns": "tsx src/scripts/check_patterns.ts"`.

### §2.2 `audit:rules` Flags: `--stats`, `--summary`, `--names <csv>`

```ts
// typescript/src/scripts/audit_rules.ts — AuditCliArgs (L150-163)
export interface AuditCliArgs {
  // ...existing fields unchanged...
  readonly stats: boolean;
  readonly summary: boolean;
  readonly names?: readonly string[];
}
```

- CLI validation rules in `parseAuditCliArgs(argv)`:
  - `--stats` (boolean flag, default `false`): mutually exclusive with `--unparsed` and `--summary`.
  - `--summary` (boolean flag, default `false`): mutually exclusive with `--unparsed` and `--stats`.
  - `--names <csv>`: requires `--unparsed` (error: `--names requires --unparsed.`), mutually exclusive with `--filter` and `--terms` (error: `--names cannot be combined with --filter or --terms.`). Split on `,`, trim, lowercase, drop empty entries; reject if empty (`Invalid --names value: "<raw>". Expected at least one non-empty name.`).
  - Keep existing error string `/--filter, --terms, --limit, and --cluster require --unparsed/` unchanged.
- `typescript/src/scripts/audit_rules_unparsed.ts`:
  - Extend `UnparsedAuditOptions` with `readonly names?: readonly string[]`.
  - Reject when `names` is combined with `filter` or `terms`, or empty after trim/lowercase.
  - Match each failed unit when `namesSet.has(unit.name.toLowerCase()) || namesSet.has(keyLower) || namesSet.has(bareKey)` (where `colonIdx = keyLower.indexOf(':')`, `bareKey = colonIdx >= 0 ? keyLower.slice(colonIdx + 1) : keyLower`). Document that bare names match across corpora on collisions (e.g., `cantrip:` vs. `spell:` or maneuver vs. spell) unless prefixed with `<corpus>:` or combined with `--corpus`.
- `typescript/src/scripts/audit_rules_stats.ts` (new companion module, acyclic):
  - Exports `collectActiveAbilityStats(units)` and `formatActiveAbilityStats(stats)`.
  - Evaluates combat-relevant `maneuver`, `cantrip`, and `spell` units (`unit.owner !== 'excluded_non_combat'`):
    - `parseAbilityFromUnit(unit)` → if `!ok`: increment `totalFailed`, inspect `res.unparsedClauses.some((c) => c.length > 0) ? res.unparsedClauses : [unit.rawText]` for `/\\(?:begin|end)\b/` (`latexListTokenFailures`), and if `typeof unit.metadata?.functionsLikeBase === 'string' && typeof unit.metadata?.baseNormalizedText === 'string'` and `parseActiveAbility(unit.metadata.baseNormalizedText, unit.metadata.functionsLikeBase).ok`, increment `basePassedFunctionsLikeDeltaFailures`.
    - If `ok`: call `lowerActiveAbility(res.ability, { corpus: unit.corpus, unitKey: unit.unitKey, name: unit.name })` and tally into **mutually exclusive** buckets summing to `totalParsed` (`CompileStatus` in `types.ts:16-21` has **no** `'escape_hatch'` variant; hatches return `status: 'complete'` with `escapeHatch: true` per `action_lower.ts:275-296`):
      - `isEscapeHatch`: `(lowered.output?.kind === 'attack' && lowered.output.escapeHatch === true) || lowered.diagnostics.some((d) => d.escapeHatch === true)` → `escapeHatch`
      - else `lowered.status === 'complete'` → `complete`
      - else `lowered.status === 'unsupported_engine_gap'` (including `reasonCode === 'UNPARSED_CLAUSE'` at `action_lower.ts:441-446`) → `unsupportedEngineGap`
      - else `lowered.status === 'unsupported' && lowered.diagnostics.some((d) => d.reasonCode === 'UNPARSED_CLAUSE')` (`action_lower.ts:521-525`) → `unsupportedUnparsedClause`
      - else → `otherStatus`
  - Tracks overall totals plus `byCorpus: Record<'maneuver' | 'cantrip' | 'spell', ...>`.
- `audit_rules.ts`: export `formatCompactAuditSummary(report)` (counts, per-corpus breakdown, integrity errors, Rule-of-Two warnings — omits unmapped macros, missing mechanics, and clause clusters).
- `audit_rules_corpus.ts`: update line-3 usage comment and dispatch:
  - `--stats` → `collectActiveAbilityStats` (text or JSON).
  - `--summary` → compact summary (text via `formatCompactAuditSummary`, or JSON `{ counts, corpusSummaries, duplicateUnitKeys, missingFunctionsLikeBases, excludedFunctionsLikeGaps, unclassifiedUnitKeys, ruleOfTwoWarnings, filters?, hasFailures }`).
  - `--unparsed` → pass `names` to `collectUnparsedAbilityUnits`.
  - Preserve `if (report.hasFailures) { process.exit(1); }` unchanged.

---

## §3 Ordered Steps

### Step 1: Extract Pure Validation Issues & Add `check:patterns` Script
- **Contracts:** `§2.1`
- **Files:**
  - `typescript/src/compiler/pattern_dsl.ts`
  - `typescript/src/scripts/check_patterns.ts` [new]
  - `typescript/src/scripts/check_patterns.test.ts` [new]
  - `typescript/package.json`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/compiler/pattern_dsl.ts src/scripts/check_patterns.ts src/scripts/check_patterns.test.ts; if ($LASTEXITCODE -eq 0) { npx.cmd vitest run src/compiler/pattern_dsl.test.ts src/scripts/check_patterns.test.ts }`
- **Wave / Final Gate:** `npm.cmd --prefix typescript run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [x] Export `PatternValidationIssueKind`, `PatternValidationIssue`, and `collectPatternRegistryIssues` in `pattern_dsl.ts`, delegating `validateRegistry` to it while preserving identical thrown error strings.
- [x] Create `typescript/src/scripts/check_patterns.ts` with pure exported `checkLoadedPatternGroups(groups)`, dynamic `await import(pathToFileURL(fullPath).toString())` scanning of `src/compiler/parser/patterns/*.ts` (skipping files with zero `*_PATTERNS` exports such as `shared.ts`), and `require.main === module` / basename CLI guard per `§2.1`, reporting exact file path, `priorityGroup`, and `priority` for every collision and supporting `--json`.
- [x] Add `"check:patterns": "tsx src/scripts/check_patterns.ts"` to `typescript/package.json`.
- [x] Add unit tests in `check_patterns.test.ts` covering: clean registry (`0` issues), duplicate IDs, `invalid_slot` (constructed bad `PatternSlot`), literal-prefix collision with file/`priorityGroup`/`priority` attribution, valid priority override (`0` issues), and load-time `compilePatternTemplate` throw captured via per-file `try/catch` (using a temp file in `os.tmpdir()`). Verify `pattern_dsl.test.ts` stays green.

### Step 2: Add `--stats`, `--summary`, and `--names <csv>` to `audit:rules`
- **Contracts:** `§2.2`
- **Files:**
  - `typescript/src/scripts/audit_rules_stats.ts` [new]
  - `typescript/src/scripts/audit_rules.ts`
  - `typescript/src/scripts/audit_rules_unparsed.ts`
  - `typescript/src/scripts/audit_rules_corpus.ts`
  - `typescript/src/scripts/audit_rules.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/scripts/audit_rules_stats.ts src/scripts/audit_rules.ts src/scripts/audit_rules_unparsed.ts src/scripts/audit_rules_corpus.ts src/scripts/audit_rules.test.ts; if ($LASTEXITCODE -eq 0) { npx.cmd vitest run src/scripts/audit_rules.test.ts }`
- **Wave / Final Gate:** `npm.cmd --prefix typescript run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [x] Create `typescript/src/scripts/audit_rules_stats.ts` implementing `collectActiveAbilityStats` and `formatActiveAbilityStats` per `§2.2` (reusing `parseAbilityFromUnit`, `parseActiveAbility`, `lowerActiveAbility`).
- [x] Extend `AuditCliArgs` and `parseAuditCliArgs` in `audit_rules.ts` (`L150–340`) with `stats`, `summary`, and `names`, and export `formatCompactAuditSummary` (keep edits minimal inside the `1,497L` file).
- [x] Extend `UnparsedAuditOptions` and `collectUnparsedAbilityUnits` in `audit_rules_unparsed.ts` to filter by `names` (case-insensitive `unit.name`, `unit.unitKey`, or bare key after `:`).
- [x] Wire `--stats`, `--summary`, and `--names` in `audit_rules_corpus.ts` and update its line-3 usage comment.
- [x] Update `parseAuditCliArgs` `toEqual` assertions in `audit_rules.test.ts` (`L147–290`) and add tests for: `--stats`/`--summary`/`--names` parsing & mutual-exclusion rejections, `names` filtering (exact + bare name + case-insensitive), and `collectActiveAbilityStats` classifying mutually exclusive buckets (`complete`, `escapeHatch`, `unsupportedEngineGap`, `unsupportedUnparsedClause`, `otherStatus`), `latexListTokenFailures` (incl. `unparsedClauses: ['']` fallback to `unit.rawText`), and `basePassedFunctionsLikeDeltaFailures`.

### Step 3: Update Rise `rules-compiler` & `project-plan` Skills
- **Contracts:** `§2.1, §2.2`
- **Files:**
  - `.agent/skills/rules-compiler/SKILL.md`
  - `.agent/skills/rules-compiler/MODULE_MAP.md`
  - `.agent/skills/project-plan/SKILL.md`
- **Worker Gate:** `Set-Location typescript; npx.cmd vitest run src/compiler/skill_map.test.ts`
- **Wave / Final Gate:** Verify `SKILL.md` byte size `<= 6,500`
- **Model:** `inherit`

- [x] Update `.agent/skills/rules-compiler/SKILL.md` (keeping UTF-8 size `<= 6,500` B): replace stale `52-file` wording with `MODULE_MAP.md` parity reference (no hardcoded count drift), add a compact **Pattern & Test Cheatsheet** (valid `pattern_dsl.ts` **template syntax**: `{name:int}`, `{name:dice}`, `{name:effect}`, `{name:defense}`, `{name:<enumKey>}`, `{name:a|b|c}`, `{name:...}` final top-level only, `[flag:...]` — noting `keyword`/`rest`/`optional` are internal AST `kind`s, not template keywords; exact test imports `createCursor`, `lex`, `normalizeUnitText`, `activeAbilityRegistry.parse(createCursor(raw))` returning `{ ok: true, value }` vs `parseActiveAbility(text, key)` returning `{ ok: true, ability }`; run `vitest` from `typescript/`, never `npx.cmd --prefix typescript vitest`), and document `npm.cmd run check:patterns` plus `audit:rules` flags `--stats`, `--summary`, and `--names`.
- [x] Add `check_patterns.ts` and `audit_rules_stats.ts` under `### Outside Pure src/compiler/` in `.agent/skills/rules-compiler/MODULE_MAP.md` (leave pure count at `55`).
- [x] Update `.agent/skills/project-plan/SKILL.md`: require `Set-Location typescript;` + `npx.cmd prettier --write <touched-files>` in every Worker Gate; for pattern-stage plans, require a Wave 0 single `audit:rules --unparsed` dump (or exact `--names` list), inlined DSL/test cheatsheet signatures in worker briefs, and exact `MODULE_MAP.md` / `skill_map.test.ts` length delta hints instead of full reads.

### Step 4: Tighten Global `create-project-plan` Skill
- **Contracts:** `None`
- **Files:**
  - `C:\Users\vadsk\.gemini\config\skills\create-project-plan\references\execution-plan-template.md`
  - `C:\Users\vadsk\.gemini\config\skills\create-project-plan\references\review-domain-and-design.md`
  - `C:\Users\vadsk\.gemini\config\skills\create-project-plan\SKILL.md`
- **Worker Gate:** Re-read modified sections for clarity, brevity, and zero contradictions
- **Wave / Final Gate:** None
- **Model:** `inherit`

- [x] In `execution-plan-template.md`: require touched-file formatting (`prettier --write` or repo formatter) explicitly inside the Step-Header `Worker Gate` example; add concise handoff bullets for **exact registry/map line deltas** (don't make workers read full module maps or length tests) and **same-layer sequential brief forwarding** (Coordinator passes Step `N`'s helper additions + line/module counts directly into Step `N+1`'s brief).
- [x] In `review-domain-and-design.md` Lens 2 Check 6: explicitly instruct reviewers to flag plans whose `Worker Gate` omits formatting touched files or omits CWD requirements for path-alias test runners.
- [x] In `create-project-plan/SKILL.md`: add one concise line under Phase 4.5 noting Wave 0 single shared audit/diagnostic dump reuse for multi-step corpus plans so workers don't re-run full audits repeatedly.

### Step 5: Patch Draft Sub-Plans (`5f-e` / `5f-f`), Smoke-Test & Full Verify
- **Contracts:** `§2.1, §2.2`
- **Files:**
  - `.agent/planning/rules_compiler_spells_e.md`
  - `.agent/planning/rules_compiler_spells_f.md`
  - `.agent/planning/rules_compiler_token_efficiency.md`
  - `.agent/planning/rules_compiler_token_efficiency_reference.md`
- **Worker Gate:** `Set-Location typescript;` live smoke tests + full `npm.cmd run verify`
- **Wave / Final Gate:** Full `npm.cmd run verify` (once)
- **Model:** `inherit`

- [x] Update `rules_compiler_spells_e.md` and `rules_compiler_spells_f.md` (preserving existing `Step 1–5` numbering and wave structure):
  - Prepend `Set-Location typescript;` to every Step 1–5 Worker Gate (including `5f-f` Step 4's `audit:rules` gate at `L149` and both plans' Step 5 gates) and add `npx.cmd prettier --write <touched-files>` (plus `npm.cmd run check:patterns` on pattern steps) to every Step 1–4 Worker Gate.
  - Add brief hygiene rules in `§0`: reuse the existing single dump (`$env:TEMP/rise_5fd_remaining.txt` in `5f-e:9`, `$env:TEMP/rise_5fe_remaining.txt` in `5f-f:9`) via `--names` / `--terms` (no new numbered wave), forward the previous step's `shared.ts` / `MODULE_MAP.md` / `skill_map.test.ts` count delta into the next brief, and inline the DSL/test cheatsheet.
  - Update Step 5 exit checks in both sub-plans to use `npm.cmd run audit:rules -- --stats`.
- [x] Run live CLI smoke tests from `typescript/`:
  - `npm.cmd run check:patterns` (exit `0`)
  - `npm.cmd run audit:rules -- --stats` (exit `0`)
  - `npm.cmd run audit:rules -- --summary` (exit `0`)
  - `npm.cmd run audit:rules -- --corpus spell --unparsed --names "wall of water,mystic barrier" --limit 5` (exit `0`)
- [x] Update `rules_compiler_token_efficiency_reference.md` `Status:` to `Completed (<commit>)`, flip checkboxes via `npm.cmd run plan:check -- --all ../.agent/planning/rules_compiler_token_efficiency.md`, and run full `npm.cmd run verify`.
