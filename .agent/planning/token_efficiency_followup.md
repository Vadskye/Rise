# Token Efficiency Follow-Up Plan (`Rise` + `antigravity-tools`)

Grounded companion ledger (permanent ADR/evidence): [token_efficiency_followup_reference.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/token_efficiency_followup_reference.md)

## §0 Baseline, Session Protocol & Execution Plan

- **Baseline `HEAD`:**
  - `Rise`: `430fbda75` (**dirty in-flight `5f-b` work:** 17 modified, 10 untracked files — including `.agent/skills/rules-compiler/SKILL.md` and `typescript/src/compiler/skill_map.test.ts`, which currently expect `52` pure non-test `.ts` files). Baseline gate `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint`: PASS (`eol` 514 LF, `feats-lock` 89/428/32, `typecheck` 0 errors, `lint` 0 errors/0 warnings).
  - `antigravity-tools`: `0e2c0d6` (clean). Baseline gate `npm.cmd test`: PASS (`175/175`).
- **In-flight safety note:** Execute **Step 2** only when no concurrent worker is editing `rules-compiler/SKILL.md` or `skill_map.test.ts` (otherwise re-read the live module table count immediately before moving it to `MODULE_MAP.md`).
- **Stop-and-flag rules:** Stop and report if `HEAD` changes unexpectedly on touched files, a `§2` contract conflicts with live types, `audit_rules.test.ts` reveals a conflicting existing assertion, or `SKILL.md` exceeds `6,500` bytes after splitting.
- **Worker context & token-hygiene handoff rules:**
  - **Omit `*_reference.md` by default:** Do not attach `token_efficiency_followup_reference.md` to execution worker prompts; pass it only to Phase 5 reviewers or when debugging a contract.
  - **Pre-digested briefs & no redundant re-reads:** Supply each worker only its step checklist, the listed `§2` contract section(s), and exact file paths/line ranges; instruct workers **not** to re-read this entire plan file or `rules-compiler/SKILL.md` unless a needed symbol is missing.
  - **Edit before gates & parallel reads:** Batch independent reads/edits; finish all edits in a step before running read-only gates.
  - **No echoed checklists:** Flip checkboxes with `npm.cmd --prefix typescript run plan:check -- --section "<heading>" ../.agent/planning/token_efficiency_followup.md` (never pass `--all` and `--section` together).
  - **Windows / `tsx` discipline:** Run `audit:rules` and `vitest` from `typescript/` (or `--prefix typescript`); never pass unescaped `|` through `npm.cmd` shims; always pass `--silent` when piping `npm.cmd run ... -- --json` (or use `--out`).

### Execution Plan (`Coordinator` vs. `Worker`)

Follow the **Mode** column strictly when invoked with `"Implement token_efficiency_followup.md"`:

- **`parallel`:** This session is the **Coordinator** — dispatch Step 1 and Step 2 via `invoke_subagent` in parallel with only each step's checklist, listed `§2` contract section(s), and Worker Gate. Wait for the wave, run the Wave Gate, then proceed to Wave 2. Workers return `<= 15` lines and never start another step.
- **`inline`:** Execute directly in this session; run the listed gate before closing.

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1, Step 2 | `parallel` | — | Yes (0 overlap) | `inherit` | workers: targeted tests; parent: `eol,feats-lock,typecheck,lint` |
| 2 | Step 3 | `inline` | Wave 1 | — | `inherit` | global rule sync + full `Rise` `verify` + `antigravity-tools` `npm.cmd test` + `plan:check` |

## §1 Goal, Non-Goals & High-Level Design

### Measurable Acceptance Criteria

1. `audit:rules` supports **3** new CLI flags (`--terms <a,b,c>`, `--cluster`, `--out <path>`) with validation tests and zero breaking changes to existing `--unparsed`, `--filter`, `--limit`, `--cluster-unparsed`, `--min-count`, or `--json` callers.
2. `rules-compiler/SKILL.md` drops from `20,808` bytes (`110` lines) to `<= 6,500` bytes by moving `### Module Map` verbatim to `rules-compiler/MODULE_MAP.md`; `skill_map.test.ts` enforces 1:1 parity against `MODULE_MAP.md`, presence of the `MODULE_MAP.md` link in `SKILL.md`, and the `6,500`-byte ceiling on `SKILL.md`.
3. `antigravity-tools/rules/token-hygiene.md` (synced to `~/.gemini/GEMINI.md` via `configure-global-rules.cjs`), `Rise/.agent/rules/system_prompt.md`, and `Rise/.agent/skills/project-plan/SKILL.md` codify the 4 missing workflow guardrails identified in sessions `006ce36b` and `a7e7ced4`.
4. Both repositories pass full verification: `Rise` `npm.cmd run verify` (all default gates) and `antigravity-tools` `npm.cmd test` (`>= 175` passing).

### Non-Goals

- **No new blocking pre-tool hooks** in `antigravity-tools/src/command-guards.ts` (user decision: rules/skills + targeted CLI fixes only).
- **No edits to compiler parser/lowerer logic** (`typescript/src/compiler/parser/*`, `lower/*`, `corpus.test.ts`) or in-flight `rules_compiler_spells_b.md` / `rules_compiler_spells_c.md` plans.
- **No edits to `audit_rules.ts` clustering internals** beyond reusing `clusterUnparsedClauses` from `audit_rules_unparsed.ts` and adding CLI arg parsing.

### Why & Risks

- **Why:** Sessions `006ce36b` (`10.89M` raw tokens) and `a7e7ced4` (`5.24M` raw tokens) wasted ~4.9M est. re-read tokens on repeated full reads of `SKILL.md` (`~20 KB`) and plan files, hit preventable CLI failures (`npm` banner breaking `JSON.parse`, `cmd.exe` mangling `|` in `--filter`, `@src/*` failing in scratch `.ts` scripts, `plan:check --all --section`), and created 5 ad-hoc scratch scripts plus 6 inline PowerShell JSON filters to cluster unparsed clauses.
- **Risks & Rollback:** All changes are additive CLI flags, documentation splits, and rule text edits (fully reversible via `git checkout`). The only coordination risk is `5f-b`'s uncommitted edits to `SKILL.md` and `skill_map.test.ts`; Step 2 preserves the live module table verbatim (all current rows) without rewriting descriptions.

## §2 Concrete Contracts

### §2.1 `audit:rules` CLI & Unparsed Extensions (`Rise/typescript/src/scripts/`)

1. **`AuditCliArgs` in `audit_rules.ts`:**
   ```ts
   export interface AuditCliArgs {
     readonly clusterUnparsed: boolean;
     readonly minCount: number;
     readonly json: boolean;
     readonly unparsed: boolean;
     readonly filter?: string;
     readonly terms?: readonly string[];
     readonly cluster: boolean;
     readonly limit: number;
     readonly out?: string;
     readonly corpus?: CorpusKind;
     readonly build?: string;
     readonly unit?: string;
   }
   ```
   - `--terms <csv>`: missing/empty/`--`-prefixed value throws `Missing value for --terms.`. Split on `,`, trim, lowercase, drop empty entries; throw `Invalid --terms value: "<raw>". Expected at least one non-empty term.` if empty.
   - `--cluster`: boolean flag (default `false`).
   - `--out <path>`: missing/empty/`--`-prefixed value throws `Missing value for --out.`. Allowed in all modes (default, `--json`, `--unparsed`, `--unparsed --json`, `--cluster-unparsed`).
   - Cross-flag validation:
     - `!unparsed && (filter !== undefined || terms !== undefined || limitSet || cluster)` throws `--filter, --terms, --limit, and --cluster require --unparsed.`.
     - `filter !== undefined && terms !== undefined` throws `--filter and --terms are mutually exclusive.`.
   - `parseAuditCliArgs` omits `terms`, `filter`, `out`, `corpus`, `build`, `unit` keys when `undefined` (matching existing object-spread style).

2. **`audit_rules_unparsed.ts` (acyclic import of `clusterUnparsedClauses` + `type ClauseCluster` from `@src/scripts/audit_rules`):**
   ```ts
   export interface UnparsedAuditOptions {
     readonly filter?: string;
     readonly terms?: readonly string[];
     readonly cluster?: boolean;
     readonly minCount?: number;
     readonly limit?: number;
   }

   export interface UnparsedAuditSummary {
     readonly totalChecked: number;
     readonly totalParsed: number;
     readonly totalFailed: number;
     readonly matchingFailed: number;
     readonly shown: number;
     readonly truncated: number;
     readonly entries: readonly UnparsedUnitEntry[];
     readonly clusters?: readonly ClauseCluster[];
   }
   ```
   - If both `filter !== undefined` and `terms !== undefined`, throw `--filter and --terms are mutually exclusive.`.
   - `terms` matching: normalize each term (`trim().toLowerCase()`), reject empty normalized list; a failed unit matches if **at least one** term is a substring of `entry.unitKey.toLowerCase()`, `entry.message.toLowerCase()`, or any `clause.toLowerCase()` in `entry.unparsedClauses`.
   - When `options?.cluster === true`: collect `{ unitKey: entry.unitKey, text }` from **all** `matched` entries (before `--limit` slicing; using non-empty `entry.unparsedClauses` entries, or `entry.message` if none), pass to `clusterUnparsedClauses(clauses, options.minCount ?? 2)`, and include `clusters` on the returned object. Omit `clusters` when `!options?.cluster` (preserves existing `toEqual` test expectations).
   - `formatUnparsedAuditReport(summary)`: when `summary.clusters !== undefined`, append a blank line, `Clusters (minCount/shown: ${summary.clusters.length} total):` header, and up to `25` rows formatted `  ${c.count}x ${c.pattern} (e.g. ${c.exampleUnitKeys.join(', ')})`. (Note: exact header wording `Clusters (total=${summary.clusters.length}):`.)

3. **`audit_rules_corpus.ts`:**
   - Pass `terms`, `cluster`, and `minCount` into `collectUnparsedAbilityUnits`.
   - Format output string identically to existing branches (`JSON.stringify(..., null, 2)` for `--json`, formatted report otherwise).
   - When `args.out !== undefined`: resolve `path.resolve(args.out)`, call `fs.mkdirSync(path.dirname(outPath), { recursive: true })`, write LF-only UTF-8 (`output.replace(/\r\n/g, '\n').trimEnd() + '\n'`), and print `Wrote ${args.out} (${Buffer.byteLength(content, 'utf8')} bytes)` to stdout (zero npm banner inside the file). Exit code still reflects `report.hasFailures`.

### §2.2 `rules-compiler` Skill Split & Parity Test (`Rise/`)

- Create `.agent/skills/rules-compiler/MODULE_MAP.md` containing the verbatim `### Module Map (...)` section and `### Outside Pure src/compiler/` section moved from `SKILL.md` (with a 1-line title header `# Rules Compiler Module Map`).
- Keep `SKILL.md` (`<= 6,500` bytes, LF endings) containing: frontmatter, 1-paragraph overview, `## Purity Boundary & Acyclic DAG` summary paragraph + bold link to `[MODULE_MAP.md](MODULE_MAP.md)` (instructing workers to read it **only** when locating/adding/moving a module), `## Conventions & Gates`, and `## Audit & Verification Commands` updated with `--terms`, `--cluster`, `--out`, `--silent` (for piped JSON), and the `plan:check` mutually-exclusive note (`--all` **or** `--section`).
- Update `typescript/src/compiler/skill_map.test.ts`:
  - Read module table from `../../../.agent/skills/rules-compiler/MODULE_MAP.md` (keep live `expect(actualFiles).toHaveLength(...)` matching the live file count at execution time — `52` at baseline `HEAD`).
  - Add assertion that `SKILL.md` contains `MODULE_MAP.md` and `Buffer.byteLength(skillContent, 'utf8') <= 6500`.

### §2.3 Rule & Skill Guidance Updates

- `antigravity-tools/rules/token-hygiene.md` (add 2 concise bullets or fold cleanly into existing bullets without bloating baseline tax by > ~120 words):
  1. **Self-Contained Subagent Briefs**: When delegating a single step from a plan file, inline the step spec, exact file paths, and key helper/type names in the spawn brief and explicitly tell the worker **not** to re-read the full plan file or large reference docs/skills unless a needed symbol is missing.
  2. **Scratch `@src/*` Imports, Clean JSON & `cmd.exe` Pipes**: Scratch `.ts` files outside `typescript/` importing `@src/*` require `npx.cmd tsx --tsconfig tsconfig.json <path>` run from `typescript/`; always pass `--silent` when piping `npm.cmd run ... -- --json` (or use `--out <path>`); never pass unescaped `|` alternations through `npm.cmd`/`npx.cmd` shims on Windows (use comma-separated flags like `--terms` or single-quoted direct invocations).
- `Rise/.agent/rules/system_prompt.md`:
  - Add one bullet for `audit:rules` noting `--corpus <kind> --unparsed [--terms a,b,c] [--cluster] [--out <path>]` and `--silent` when piping `--json`.
  - Clarify on the `plan:check` bullet that `--all` and `--section` are mutually exclusive.
  - Note `npx.cmd tsx --tsconfig tsconfig.json <path>` for scratch `.ts` scripts importing `@src/*`.
- `Rise/.agent/skills/project-plan/SKILL.md`:
  - Add concise override item `8. **Worker Briefs & Compiler Module Map**`: inline step checklist + relevant helper signatures into subagent prompts and tell workers not to re-read the full plan file or `rules-compiler/MODULE_MAP.md` unless locating/adding/moving a module.

## §3 Ordered Steps

### Step 1: Add `--terms`, `--cluster`, and `--out` to `audit:rules`
- **Contracts:** `§2.1`
- **Files:**
  - `typescript/src/scripts/audit_rules.ts`
  - `typescript/src/scripts/audit_rules_unparsed.ts`
  - `typescript/src/scripts/audit_rules_corpus.ts`
  - `typescript/src/scripts/audit_rules.test.ts`
- **Worker Gate:** `Push-Location typescript; npx.cmd vitest run src/scripts/audit_rules.test.ts; npx.cmd prettier --write src/scripts/audit_rules.ts src/scripts/audit_rules_unparsed.ts src/scripts/audit_rules_corpus.ts src/scripts/audit_rules.test.ts`
- **Wave / Final Gate:** Wave 1 gate (`eol,feats-lock,typecheck,lint`)
- **Model:** `inherit`

- [ ] Extend `AuditCliArgs` and `parseAuditCliArgs` in `audit_rules.ts` with `--terms`, `--cluster`, and `--out` per `§2.1.1` (leaving lines outside `L145–305` untouched).
- [ ] Extend `audit_rules_unparsed.ts` with `terms` matching, `cluster` grouping (reusing `clusterUnparsedClauses`), optional `clusters` field, and `formatUnparsedAuditReport` cluster rendering per `§2.1.2`.
- [ ] Update `audit_rules_corpus.ts` to pass `terms`, `cluster`, and `minCount` and support `--out <path>` LF-only UTF-8 file writing (creating parent dirs, zero npm banner inside file) per `§2.1.3`.
- [ ] Update the existing `--filter and --limit require --unparsed` assertion in `audit_rules.test.ts` (`L217–223`) and add tests covering: valid/invalid `--terms`, `--cluster`, `--out`, `--filter` + `--terms` mutual exclusion, empty/blank/whitespace `--terms` rejection, clustering across matched units **before** `--limit` truncation, omitting `clusters` when `cluster` is false/unset, and `formatUnparsedAuditReport` cluster lines.
- [ ] Smoke-test once from `typescript/`: `npm.cmd run audit:rules -- --corpus spell --unparsed --terms wall,barrier --cluster --out "$env:TEMP/rise_audit_smoke.json" --json` and verify the written file starts with `{` (no `>` npm banner) and parses via `ConvertFrom-Json`.

### Step 2: Split `rules-compiler/SKILL.md` into `MODULE_MAP.md`
- **Contracts:** `§2.2`
- **Files:**
  - `.agent/skills/rules-compiler/MODULE_MAP.md` [new]
  - `.agent/skills/rules-compiler/SKILL.md`
  - `typescript/src/compiler/skill_map.test.ts`
- **Worker Gate:** `Push-Location typescript; npx.cmd vitest run src/compiler/skill_map.test.ts; npx.cmd prettier --check src/compiler/skill_map.test.ts`
- **Wave / Final Gate:** Wave 1 gate (`eol,feats-lock,typecheck,lint`)
- **Model:** `inherit`

- [ ] Read the **live** `### Module Map` and `### Outside Pure src/compiler/` sections of `.agent/skills/rules-compiler/SKILL.md` and move them verbatim into `.agent/skills/rules-compiler/MODULE_MAP.md` (LF endings, `# Rules Compiler Module Map` header).
- [ ] Trim `.agent/skills/rules-compiler/SKILL.md` to `<= 6,500` bytes (LF endings): keep purity boundary summary, conventions, and gates; replace the moved table with a bold link to `MODULE_MAP.md` instructing workers to read it only when locating/adding/moving a module; update CLI examples with `--terms`, `--cluster`, `--out`, `--silent`, and `plan:check` (`--all` **or** `--section`).
- [ ] Update `typescript/src/compiler/skill_map.test.ts` to validate `MODULE_MAP.md` 1:1 parity against `src/compiler/` (preserving live file count assertion), verify `SKILL.md` references `MODULE_MAP.md`, and assert `SKILL.md` is `<= 6,500` bytes.
- [ ] Confirm negative check: `SKILL.md` no longer contains `### Module Map` (0 matches).

### Step 3: Update Rules, Sync Global Config & Run Final Gate
- **Contracts:** `§2.3`
- **Files:**
  - `c:\Users\vadsk\github\antigravity-tools\rules\token-hygiene.md`
  - `.agent/rules/system_prompt.md`
  - `.agent/skills/project-plan/SKILL.md`
  - `.agent/planning/token_efficiency_followup_reference.md` (status line only)
- **Worker Gate:** `inline` (combined with Final Gate)
- **Wave / Final Gate:** `node scripts/configure-global-rules.cjs` + `antigravity-tools` `npm.cmd test` + `Rise` `npm.cmd run verify` + `plan:check`
- **Model:** `inherit`

- [ ] Apply the exact edits from `§2.3` to `antigravity-tools/rules/token-hygiene.md`, `Rise/.agent/rules/system_prompt.md`, and `Rise/.agent/skills/project-plan/SKILL.md` (LF endings).
- [ ] Run `Push-Location c:\Users\vadsk\github\antigravity-tools; node scripts/configure-global-rules.cjs; npm.cmd test` (syncing `~/.gemini/GEMINI.md` and confirming all tests pass). *(Note: if the sandbox blocks writing `~/.gemini/GEMINI.md`, re-run `node scripts/configure-global-rules.cjs` outside the sandbox by itself.)*
- [ ] Run `Push-Location typescript; npm.cmd run verify` and confirm all default gates pass (`eol,feats-lock,typecheck,lint,prettier-check,test,validate:stamina,validate:monsters`).
- [ ] Flip all checkboxes via `npm.cmd --prefix typescript run plan:check -- --all ../.agent/planning/token_efficiency_followup.md` and update `Status:` in `token_efficiency_followup_reference.md` to `Completed (<commit>)`.
