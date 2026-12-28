# Reference Ledger: Token Efficiency Follow-Up (`Rise` + `antigravity-tools`)

- **Status:** Draft
- **Plan Date:** 2026-12-27
- **Baseline `HEAD`:**
  - `Rise`: `430fbda75` — dirty in-flight `5f-b` changes: 17 modified (`rules_compiler_spells_b.md`, `rules-compiler/SKILL.md`, `skill_map.test.ts`, `corpus.test.ts`, `combat_relevance_overrides.ts`, `action_lower.test.ts`, `action_lower.ts`, `ir.ts`, `normalize.ts`, `ability_clause_folder.ts`, `ability_parser.ts`, `ability_parser_types.ts`, `clause_patterns.ts`, `maneuver_brawling_followups.ts`, `maneuver_modifiers.ts`, `shared.ts`, `types.ts`) and 10 untracked (`spell_hazards_poisons.{ts,test.ts}`, `spell_movement_polymorph.{ts,test.ts}`, `spell_summons_niche.{ts,test.ts}`, `spell_support_sustain.{ts,test.ts}`, `spell_zones_barriers.{ts,test.ts}`). `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint`: PASS (`eol` 514 LF, `feats-lock` 89/428/32 sha256=`f68c42d9a830`, `typecheck` 0 errors, `lint` 0 errors/0 warnings).
  - `antigravity-tools`: `0e2c0d6` (clean). `npm.cmd test`: PASS (`175/175`, 40 suites, 1.86s).
- **Summary:** Addresses token waste and preventable CLI failures observed in Antigravity sessions `006ce36b` (`rules_compiler_spells_a.md`, `10.89M` raw tokens / `3.81M` weighted cost) and `a7e7ced4` (`rules_compiler_spells_b.md`, `5.24M` raw tokens / `1.95M` weighted cost) via three targeted interventions: deterministic `--terms`, `--cluster`, and `--out` flags on `Rise`'s `audit:rules` CLI; extracting the 52-row module map out of `rules-compiler/SKILL.md` (`20.8 KB` → `<= 6.5 KB`); and adding concise handoff/Windows CLI guardrails to global + `Rise` rules/skills. Retain permanently even if the paired plan is later deleted.

---

## 1. Evidence Baseline (Session Analysis via `analyze:session`)

| Metric | `006ce36b` (`5f-a`) | `a7e7ced4` (`5f-b`) | Key Waste Driver |
| --- | ---: | ---: | --- |
| Raw Tokens / Weighted Cost (`1:0.25:4`) | 10,889,839 / 3,812,586 | 5,238,334 / 1,954,332 | 6 and 5 sequential workers |
| Est. Re-read Tokens (shared) | 4.24M (3.44M) | 1.95M (1.46M) | Full reads of plan file (`21.6 KB`/`15 KB`) + `SKILL.md` (`~20 KB`) by 5–7 agents each |
| Failed Commands | 18 | 5 | `npm` banner breaking JSON, `cmd.exe` pipe escaping, `@src/*` in scratch `.ts`, `plan:check --all --section`, wrong CWD |
| Scratch Scripts Written | 2 (`6.9 KB`) | 3 (`4.9 KB`) | Ad-hoc clustering/filtering of `audit:rules` unparsed JSON |

Specific root-cause incidents verified via `analyze:session --steps`:
- `006ce36b` parent #16: `plan:check --all --section "Step 1"` failed (mutually exclusive flags).
- `006ce36b` Step 3 #32: `scratch/inspect_except_that.ts` failed (`Cannot find module '@src/abilities/combat_styles'`).
- `006ce36b` Step 4 #19: `npm.cmd run audit:rules` from `Rise/` failed (`ENOENT: Rise\package.json`).
- `006ce36b` Step 5 #16: unescaped `|` in `--filter` failed via `cmd.exe` shim (`'electromancy' is not recognized`).
- `006ce36b` Step 6 #14: `npx.cmd tsx` from `Rise/` blocked by existing `TSX_WRONG_CWD` hook.
- `a7e7ced4` Lowering Gap #14: `npm.cmd run audit:rules -- --json` without `--silent` crashed `JSON.parse` on `> rise@1.0.0 audit:rules`.
- `a7e7ced4` Zone Barrier: 6 separate PowerShell `Get-Content ... | ConvertFrom-Json` invocations to filter/cluster `rise_5fa_remaining.json`.

## 2. Grounded Codebase Snapshot (`HEAD`)

| File | Lines / Bytes | Key Symbols / Verified Behavior |
| --- | ---: | --- |
| `Rise/.agent/skills/rules-compiler/SKILL.md` | 110 / 20,808 B | Holds 52-row `### Module Map` table + `### Outside Pure src/compiler/` + conventions + CLI recipes. |
| `Rise/typescript/src/compiler/skill_map.test.ts` | 44 lines | Reads `SKILL.md` (`L6`), regex-matches `### Module Map` (`L22`), asserts `actualFiles` length `52` (`L41`) and 1:1 parity. |
| `Rise/typescript/src/scripts/audit_rules.ts` | 1,462 lines | Exports `AuditCliArgs` (`L150`), `parseAuditCliArgs` (`L209`, rejects `--filter`/`--limit` without `--unparsed` at `L290`), `clusterUnparsedClauses` (`L913`, returns `{ pattern, count, exampleUnitKeys }[]`). Does **not** import `audit_rules_unparsed.ts`. |
| `Rise/typescript/src/scripts/audit_rules_unparsed.ts` | 135 lines | Imports `type { ClassifiedUnit }` from `audit_rules.ts`; exports `collectUnparsedAbilityUnits`, `formatUnparsedAuditReport`, `UnparsedAuditSummary`. |
| `Rise/typescript/src/scripts/audit_rules_corpus.ts` | 47 lines | Thin CLI entrypoint calling `parseAuditCliArgs`, `runRulesAudit`, `collectUnparsedAbilityUnits`, `formatUnparsedAuditReport`, `formatAuditReport`. |
| `Rise/typescript/src/scripts/audit_rules.test.ts` | 414 lines | `L217–223` asserts `/--filter and --limit require --unparsed/`; `L343–396` asserts exact `toEqual` shape of `UnparsedAuditSummary` (without `clusters`). |
| `Rise/typescript/src/scripts/update_plan_checkbox.ts` | 195 lines | Explicitly throws `'Flags --all and --section are mutually exclusive.'` at `L27`. |
| `Rise/.agent/rules/system_prompt.md` | 28 lines | Lists canonical commands; lacks `audit:rules` summary, `plan:check` exclusivity note, and scratch `--tsconfig` note. |
| `Rise/.agent/skills/project-plan/SKILL.md` | 16 lines | Rise-specific plan overrides (items 1–7); lacks worker-brief / `MODULE_MAP.md` rule. |
| `antigravity-tools/rules/token-hygiene.md` | 11 lines | Composed with `system-prompt.md` into `~/.gemini/GEMINI.md` by `scripts/configure-global-rules.cjs` (`DEFAULT_GEMINI_RULE_FILES`). |
| `antigravity-tools/src/command-guards.ts` | 632 lines | Already implements `WINDOWS_BARE_NPM`, `WINDOWS_UNIX_UTILITY`, `RG_QUOTING_PS51`, `PS51_DOUBLE_QUOTE_BACKTICK`, `PS51_MULTILINE_INLINE_EVAL`, `WINDOWS_CMD_SHIM_ESCAPED_QUOTE`, `RG_MISSING_PATH`, `TSX_WRONG_CWD`. |

## 3. Enforcement-Tier Decisions

| Concern / Invariant | Chosen Tier | Why This Tier |
| --- | --- | --- |
| Clean JSON without npm banner, pipe-safe `--terms`, filtered `--cluster` | `Script` (`audit:rules`) | Eliminates scratch scripts, inline PowerShell JSON parsing, and `cmd.exe` pipe bugs deterministically. |
| `SKILL.md` staying compact (`<= 6,500` B) + `MODULE_MAP.md` 1:1 parity | `Test / verify` (`skill_map.test.ts`) | Mechanically prevents the 52-row table from creeping back into every worker's context. |
| Self-contained briefs, scratch `--tsconfig`, `--silent` JSON piping | `Rule` + `Skill` (`token-hygiene.md`, `system_prompt.md`, `project-plan/SKILL.md`) | User explicitly chose no new blocking pre-tool hooks for these conventions. |

## 4. Replacement Equivalence Matrix

- **Module map location:** `SKILL.md ### Module Map` → `MODULE_MAP.md ### Module Map` (verbatim move; `skill_map.test.ts` updated in the same step so parity never lapses).
- **Existing `audit:rules` flags:** All existing flags remain behaviorally identical; `UnparsedAuditSummary.clusters` is omitted when `!options?.cluster`, keeping existing `toEqual` tests green. Only the error message wording for missing `--unparsed` expands from `--filter and --limit require --unparsed.` to `--filter, --terms, --limit, and --cluster require --unparsed.`.

## 5. Helper-Body & Cross-Ref Spot-Checks

- **`audit_rules.ts` circularity check:** `rg -n "audit_rules_unparsed|audit_rules_corpus" typescript/src/` returned only `audit_rules_corpus.ts` and `audit_rules.test.ts`. Importing `clusterUnparsedClauses` from `@src/scripts/audit_rules` into `audit_rules_unparsed.ts` stays strictly acyclic.
- **`configure-global-rules.cjs`:** Writes composed `system-prompt.md` + `token-hygiene.md` into `~/.gemini/GEMINI.md` and syncs frontmatter-bearing modular rules (`ui-design.md`) to `~/.gemini/config/rules/`. Tested by `test/configure-global-rules.test.ts`.
- **Plan cross-refs:** Earlier compiler plans (`rules_compiler_spells_b.md`, `rules_compiler_spells_c.md`, etc.) mention `rules-compiler/SKILL.md`; they are historical/in-flight and left untouched — the bold link at the top of `SKILL.md` redirects readers to `MODULE_MAP.md`.

## 6. Prior-Art / Cross-Repo Pitfalls

- **Existing `token_efficiency_improvements.md` in `antigravity-tools/.agent/planning/`:** Avoided duplicating existing `command-guards.ts` hooks (`TSX_WRONG_CWD`, `PS51_MULTILINE_INLINE_EVAL`, etc.) by reading `command-guards.ts` on `HEAD`.
- **Windows sandbox note for `~/.gemini/GEMINI.md`:** `configure-global-rules.cjs` writes outside both repos; run it outside the sandbox by itself if sandboxed execution denies access to `~/.gemini/`.

## 7. Key Trade-Offs & Rejected Alternatives

- **No new blocking hooks in `command-guards.ts`:** Selected rules/skills + CLI fixes over blocking `plan:check --all --section` or missing `--silent` in the hook, keeping the hook surface minimal per user preference.
- **`--terms` mutually exclusive with `--filter`:** Rejects combining both flags so filtering semantics stay unambiguous rather than debating AND vs. OR precedence.
- **No dedicated subagent for tiny doc updates:** Step 3 runs `inline` in Wave 2 alongside the final verification gate to avoid paying ~18.5K cold-start baseline tax for 3 small rule/doc edits.
- **LOC Headroom:** `audit_rules.ts` (`1,462` lines) grows by only ~30 lines of CLI arg parsing; clustering and term-matching logic live cleanly in `audit_rules_unparsed.ts` (`135` → `~200` lines).
