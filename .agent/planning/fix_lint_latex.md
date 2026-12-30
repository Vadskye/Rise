# Plan: Fix `npm run lint:latex` Issues

## 0. Baseline, Session Protocol & Execution Plan

- **Companion Reference:** [fix_lint_latex_reference.md](file:///c:/kevin/github/Rise/.agent/planning/fix_lint_latex_reference.md) *(do not attach to execution worker prompts unless debugging a contract failure).*
- **Baseline `HEAD`:** `64ca82b523689ed381011111b1c99545214ff24b` (clean working tree).
- **Baseline Gates (verified):**
  - `Set-Location typescript; npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` → all PASS (`eol` 553 files LF, `feats-lock` OK, `typecheck` 0 errors, `lint` 0 errors/0 warnings).
  - `Set-Location typescript; npm.cmd run lint:latex -- --summary` → **133 issues across 34 files** (92 `.tex` files scanned in `comprehensive_codex/` and `core_book/`): `duplicate-glossterm: 117`, `duplicate-ability: 8`, `raw-modifier-sign: 6`, `buff-as-glossterm: 2`.
  - Extra out-of-default-scan issue: `lib/buffs_and_debuffs.tex:16` has raw `-2 accuracy` (in scope). `lib/commands.tex:86-87` (`unescaped-ampersand` inside `\newcommand` table-row macros) is out of scope.
- **Stop-and-Flag Rules:** Stop and report (do not guess) if `HEAD` differs from expected line context, if Step 1 does not reduce default `lint:latex` to exactly **62 issues across 26 files**, or if an unwrap creates ambiguous grammar/capitalization.
- **Checkbox Tracking:** Use `npm.cmd run plan:check -- [--section <heading>] .agent/planning/fix_lint_latex.md <match>` (from `typescript/`) instead of echoing multi-line checklists.
- **Worker Handoff Rules:**
  - Omit `fix_lint_latex_reference.md` from execution worker prompts.
  - Inline each worker's exact checklist, file list, line targets, and Worker Gate into the prompt; ban re-reading the full plan file or unrelated skills (`rules-compiler`, `test-design`, `writing-tests`) — Steps 2–3 are pure `.tex` edits.
  - Batch reads/edits per step before running the Worker Gate; return `<= 15` lines and never start the next wave.

### Execution Plan (`Coordinator` vs. `Worker`)

Follow the **Mode** column strictly when invoked with `"Implement .agent/planning/fix_lint_latex.md"`:

- **`inline`:** Execute directly in this session; run the listed gate before advancing.
- **`parallel`:** This session is the **Coordinator** — dispatch each step via `invoke_subagent` with only its checklist and Worker Gate, wait for the wave, run the Wave Gate, then start the next wave.

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1 | `inline` | — | — | `inherit` | `lint_latex.test.ts` + `typecheck` + `lint:latex -- --summary` (expect 62 issues / 26 files) |
| 2 | Steps 2, 3 | `parallel` | Wave 1 | Yes (0 overlap across 27 `.tex` files) | `inherit` | workers: `lint:latex` on own files (expect 0 issues); parent: full `lint:latex` (0 issues / 92 files) |
| 3 | Step 4 | `inline` | Wave 2 | — | `inherit` | `verify.test.ts` + full `npm.cmd run verify` (now includes `lint:latex`) |
| 4 | Step 5 | `inline` | Wave 3 | — | `inherit` | `lint:latex` + `lint:latex -- ../lib/buffs_and_debuffs.tex` + `git diff --stat` + `plan:check` + reference status update |

---

## 1. Goal, Non-Goals & High-Level Design

### Goal & Measurable Acceptance Criteria

1. Refine `typescript/src/scripts/lint_latex.ts` so:
   - block-level duplicate-wrap tracking resets on all structural headings, list entries (`\item`, `\itemhead`, `\magicalitemhead`), entry-definition macros (`\*def` from `lib/links.tex`), and table rows (`\\` inside `TABLE_ENVS`);
   - comment-only lines (`% ...`) do **not** silently reset duplicate-wrap tracking (only genuinely blank lines reset);
   - `unescaped-percent` scans comment-stripped text so inline `% 50%` comments do not false-positive;
   - `raw-modifier-sign` matches all occurrences on a line globally.
2. Add unit tests in `typescript/src/scripts/lint_latex.test.ts` covering block resets, comment non-reset, table-row reset, inline-comment `%` handling, global `raw-modifier-sign` matching, and `buff-as-glossterm`.
3. Fix all **62** remaining `lint:latex` issues across **26** files in `comprehensive_codex/` and `core_book/`, plus **1** real raw modifier in `lib/buffs_and_debuffs.tex:16` (**63** total `.tex` fixes across **27** files):
   - `duplicate-glossterm`: 48
   - `raw-modifier-sign`: 7 (6 originally reported + `+2 bonus` on `comprehensive_codex/feats/combat_feats.tex:87`) + 1 in `lib/buffs_and_debuffs.tex:16`
   - `duplicate-ability`: 5
   - `buff-as-glossterm`: 2
4. Promote `lint:latex` into `DEFAULT_GATES` in `typescript/src/scripts/verify.ts` (and update `verify.test.ts` description and `.agent/rules/system_prompt.md`) once all 92 files pass with 0 issues.
5. Exit state: `npm.cmd run lint:latex` reports **0 issues across 92 `.tex` files**, `npm.cmd run lint:latex -- ../lib/buffs_and_debuffs.tex` reports **0 issues**, and `npm.cmd run verify` (with `lint:latex` in `DEFAULT_GATES`) passes.

### Non-Goals

- Do **not** add a new rule flagging `\textit{...}` for known ability names (deferred to a follow-up).
- Do **not** fix `lib/commands.tex:86-87` (`unescaped-ampersand` inside `\newcommand` table-row macros) or scan `html_book/` / `lib/` by default.
- Do **not** refactor prose, line-break style, or `\textit{...}` ability references outside the flagged lines.
- Do **not** change `core_book/Glossary.tex:879` `\glossdef{vital roll}` self-reference beyond unwrapping the duplicate `\glossterm{vital wound}` and L880 `\glossterm{vital roll}`.

### Design & Risk Notes

- **Why fix `lint_latex.ts` first:** 73 of the 125 baseline duplicate-wrap flags are false positives across `\parhead`, `\item`, `\itemhead`, `\weapontagdef`, table rows, and structural entry macros with no blank line between them; stripping first-instance wraps inside separate weapon, weapon-tag, poison, table-row, or metamagic entries harms rulebook readability. Conversely, comment-line resets hid a real duplicate in `comprehensive_codex/adventuring/common_magical_effects.tex:22`, and single-`.exec()` `rawModRe` hid `+2 bonus` on `combat_feats.tex:87`.
- **Reversibility & Risk:** Low risk, fully reversible via git. Preserve existing capitalization whenever unwrapping a duplicate `\glossterm{...}` or `\ability{...}`.
- **Line-number stability:** Step 2–3 edits remove macro wrappers only (0 lines added or removed), so line numbers remain stable within each file during editing.
- **Note on `\resistant`:** Verified across `core_book/` and `comprehensive_codex/` (e.g., `Reference.tex:355`, `combat_feats.tex:159`, `breaking_objects.tex:14`, `sphere_focus_feats.tex:163`) that Rise uses `\resistant` for attack/tag resistance as well as the buff, so replacing `\glossterm{resistant}` with `\resistant` at `epic_fates.tex:368` is correct.

---

## 2. Concrete Contracts

### 2.1 `typescript/src/scripts/lint_latex.ts`

Export the pure helpers so `lint_latex.test.ts` imports them directly, and guard `main()` matching `typescript/src/scripts/verify.ts:1280-1288`:

```ts
export interface LatexIssue {
  file: string;
  line: number;
  rule: string;
  message: string;
  snippet: string;
}

export function loadBuffMacroNames(): Set<string>;
export function stripLatexComments(line: string): string;
export function lintTexFile(filePath: string, buffMacros: Set<string>): LatexIssue[];
```

CLI guard at end of `lint_latex.ts`:

```ts
const invokedBase =
  typeof process !== 'undefined' && process.argv[1] ? path.basename(process.argv[1]) : '';
if (require.main === module || invokedBase === 'lint_latex.ts' || invokedBase === 'lint_latex.js') {
  main();
}
```

### 2.2 Block-Reset, Comment, Table-Row, Percent & Global Raw-Modifier Rules

1. **Derive `blockTokenRe` from `BLOCK_RESET_CMDS`:** Define `BLOCK_RESET_CMDS` as a constant array/set of regex-ready command tokens (avoiding drift with a separate hardcoded alternation) alongside `BLOCK_RESET_ENVS`:
   ```ts
   const BLOCK_RESET_CMDS = [
     'parhead\\*?',
     'subparhead',
     'subcf',
     'subsk',
     'par(?![a-zA-Z])',
     'itemhead\\*?',
     'magicalitemhead\\*?',
     'item(?![a-zA-Z])',
     'chapter\\*?',
     'section\\*?',
     'subsection\\*?',
     'subsubsection\\*?',
     'buffdef',
     'debuffdef',
     'glossdef',
     'glosssynonym',
     'weapontagdef',
     'abilitytagdef',
     'traitdef',
     'sensedef',
     'spheredef',
     'archetypedef',
     'creaturetypedef',
     'creaturesubtypedef',
     'creatureorigindef',
     'ff',
     'magicalff',
     'epicfate',
     'magicalepicfate',
     'skill',
     'cf',
     'magicalcf',
   ] as const;

   const BLOCK_TOKEN_RE_SOURCE =
     `\\\\(begin|end)\\{([^}]+)\\}` +
     `|\\\\(${BLOCK_RESET_CMDS.join('|')})(?:\\{|\\[|\\s|$)` +
     `|\\\\glossterm\\{([^}]+)\\}` +
     `|\\\\ability\\{([^}]+)\\}`;
   ```
   Instantiate `new RegExp(BLOCK_TOKEN_RE_SOURCE, 'g')` per file (or reset `lastIndex = 0` per line). On each match:
   - `m[1]` (`\begin`/`\end`): call `resetBlock()` if `BLOCK_RESET_ENVS.has(m[2])`.
   - `m[3]`: call `resetBlock()` (command alternation is exact).
   - `m[4]` (`\glossterm{...}`): run both `buff-as-glossterm` and `duplicate-glossterm` checks.
   - `m[5]` (`\ability{...}`): run `duplicate-ability` check.
   Keep existing `envStack` / `inTable` / `unescaped-ampersand` logic intact before the `blockTokenRe` pass, and do **not** call `resetBlock()` inside the `envStack` loop.
2. **Comment-line non-reset:** Compute `const line = stripLatexComments(rawLine);` before checking blank lines:
   - `if (!rawLine.trim()) { resetBlock(); continue; }` (only genuinely blank lines reset blocks)
   - `if (!line.trim()) { continue; }` (comment-only lines are skipped without resetting)
3. **`unescaped-percent` on comment-stripped text:** Run `/(?<!\\)\b\d+%/.exec(line)` against `line` (after `stripLatexComments(rawLine)`), so inline `% 50%` comments do not trigger false positives.
4. **Table-row reset:** After the `blockTokenRe` loop finishes a line, reset if inside `TABLE_ENVS` and the stripped line ends a table row:
   ```ts
   if (
     inTable &&
     /\\\\(?:\s*\[[^\]]*\])?(?:\s*\\(?:hline|toprule|midrule|bottomrule|tableheaderrule))?\s*$/.test(
       line.trim(),
     )
   ) {
     resetBlock();
   }
   ```
5. **Global raw-modifier scan:** Add the `g` flag to `rawModRe` and loop with `while ((rawModMatch = rawModRe.exec(line)) !== null)` so every raw `+N`/`-N` modifier on a line is emitted.

### 2.3 Promote `lint:latex` to `DEFAULT_GATES` (`verify.ts`)

- In `typescript/src/scripts/verify.ts`:
  - Add `'lint:latex'` to `DEFAULT_GATES` (lines 34–44; keep `'materials-lock'` and all existing gates intact).
  - Update help line 228 from `Opt-in gates:  lint:latex, negative-grep (via --negative-grep)` to `Opt-in gates:  negative-grep (via --negative-grep)`.
- In `typescript/src/scripts/verify.test.ts:43`: update description from `accepts opt-in lint:latex` to `accepts lint:latex`.
- In `.agent/rules/system_prompt.md:11`: move `lint:latex` from `opt-in:` into `default gates:`.

---

## 3. Ordered Steps

### Step 1: Refine `lint_latex.ts` and Add Unit Tests
- **Contracts:** `§2.1, §2.2`
- **Files:**
  - `typescript/src/scripts/lint_latex.ts`
  - `typescript/src/scripts/lint_latex.test.ts` [new]
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/scripts/lint_latex.ts src/scripts/lint_latex.test.ts; npx.cmd vitest run src/scripts/lint_latex.test.ts; npm.cmd run typecheck; npm.cmd run lint:latex -- --summary`
- **Wave / Final Gate:** Confirm `lint:latex -- --summary` outputs exactly `62` issues across `26` files (`duplicate-glossterm: 48`, `raw-modifier-sign: 7`, `duplicate-ability: 5`, `buff-as-glossterm: 2`) and `lint:latex -- ../lib/buffs_and_debuffs.tex` reports `1` issue.
- **Model:** `inherit`

Checklist:
- [x] Export `LatexIssue`, `loadBuffMacroNames`, `stripLatexComments`, and `lintTexFile`, and guard `main()` per `§2.1`.
- [x] Define `BLOCK_RESET_CMDS` and build `blockTokenRe` from it per `§2.2` (keep `envStack` / `inTable` / `unescaped-ampersand` intact before it; do not call `resetBlock()` inside the `envStack` loop).
- [x] Fix comment-only line non-reset, run `unescaped-percent` on stripped `line`, add table-row `\\` reset after `blockTokenRe` inside `TABLE_ENVS`, and add `g` flag + `while` loop to `rawModRe` per `§2.2`.
- [x] Create `typescript/src/scripts/lint_latex.test.ts` using temp directories cleaned up in `afterEach` covering:
  - `\parhead`, `\par`, `\item`, `\itemhead`, `\magicalitemhead`, `\subcf`, `\subparhead`, `\chapter`, `\section*`, `\ff`, `\magicalcf`, `\buffdef`, `\weapontagdef`, `\abilitytagdef`, and `\begin{activeability}` all reset `duplicate-glossterm` / `duplicate-ability` tracking (including mid-line reset before a second `\glossterm`).
  - True duplicates within the same `\parhead` / `\item` / paragraph (and same line) still fail.
  - Comment-only lines (`% TODO ...`) do **not** reset duplicate tracking, while genuinely blank lines **do**.
  - Table row endings (`\\`, `\\ \tableheaderrule`, `\\[2pt]`) inside `dtabularx` reset tracking for the next row without affecting duplicates on the same row.
  - `unescaped-percent` flags bare `50%` in text but ignores `foo % 50%` in inline comments.
  - Multiple raw modifiers on one line (`-2 penalty ... +2 bonus`) emit two `raw-modifier-sign` issues.
  - `\glossterm{resistant}` emits `buff-as-glossterm` with `\resistant` suggestion.
- [x] Run Worker Gate and verify exact summary counts (**62 issues across 26 files**, plus **1 issue** in `lib/buffs_and_debuffs.tex`).

---

### Step 2: Fix `core_book/`, `lib/`, and Core `comprehensive_codex/` (13 files, 31 fixes)
- **Contracts:** None
- **Files:**
  - `lib/buffs_and_debuffs.tex` (1)
  - `core_book/Glossary.tex` (3)
  - `core_book/HowToPlay.tex` (2)
  - `core_book/Reference.tex` (9)
  - `comprehensive_codex/MysticSpheres.tex` (2)
  - `comprehensive_codex/UncommonSpecies.tex` (2)
  - `comprehensive_codex/adventuring/breaking_objects.tex` (1)
  - `comprehensive_codex/adventuring/common_magical_effects.tex` (1)
  - `comprehensive_codex/characters/calculation_guidelines.tex` (2)
  - `comprehensive_codex/characters/combat_statistics.tex` (3)
  - `comprehensive_codex/characters/personal_appearance.tex` (1)
  - `comprehensive_codex/optional_rules/alternate_play_styles.tex` (2)
  - `comprehensive_codex/optional_rules/epic_fates.tex` (2)
- **Worker Gate:** `Set-Location typescript; npm.cmd run lint:latex -- ../lib/buffs_and_debuffs.tex ../core_book/Glossary.tex ../core_book/HowToPlay.tex ../core_book/Reference.tex ../comprehensive_codex/MysticSpheres.tex ../comprehensive_codex/UncommonSpecies.tex ../comprehensive_codex/adventuring/breaking_objects.tex ../comprehensive_codex/adventuring/common_magical_effects.tex ../comprehensive_codex/characters/calculation_guidelines.tex ../comprehensive_codex/characters/combat_statistics.tex ../comprehensive_codex/characters/personal_appearance.tex ../comprehensive_codex/optional_rules/alternate_play_styles.tex ../comprehensive_codex/optional_rules/epic_fates.tex`
- **Wave / Final Gate:** Wave 2 parent gate (full `npm.cmd run lint:latex` → 0 issues across 92 files)
- **Model:** `inherit`

Checklist (preserve capitalization when unwrapping):
- [x] `lib/buffs_and_debuffs.tex`: L16 replace `-2 accuracy` with `\minus2 accuracy`.
- [x] `core_book/Glossary.tex`: L436 unwrap duplicate `\glossterm{close range}`; L879 unwrap 2nd `\glossterm{vital wound}`; L880 unwrap duplicate `\glossterm{vital roll}`.
- [x] `core_book/HowToPlay.tex`: L65 and L66 unwrap duplicate `\glossterm{difficulty value}`.
- [x] `core_book/Reference.tex`: L126 unwrap duplicate `\glossterm{line of effect}`; L150, L158, L184 replace `+5` with `\plus5`; L250 unwrap duplicate `\glossterm{push}`; L251 unwrap duplicate `\ability{shove}`; L330 replace `\glossterm{unconscious}` with `\unconscious`; L380 unwrap duplicate `\glossterm{bright illumination}`; L456 unwrap duplicate `\glossterm{fly speed}`.
- [x] `comprehensive_codex/MysticSpheres.tex`: L18 unwrap duplicate `\glossterm{verbal components}`; L19 unwrap duplicate `\glossterm{somatic components}`.
- [x] `comprehensive_codex/UncommonSpecies.tex`: L535 unwrap duplicate `\glossterm{grounded}`; L549 unwrap duplicate `\glossterm{speed}`.
- [x] `comprehensive_codex/adventuring/breaking_objects.tex`: L96 unwrap duplicate `\glossterm{attended}`.
- [x] `comprehensive_codex/adventuring/common_magical_effects.tex`: L22 unwrap duplicate `\glossterm{maximum stamina}` (first L18, previously hidden by `% TODO` comment on L21).
- [x] `comprehensive_codex/characters/calculation_guidelines.tex`: L57 unwrap duplicate `\ability{draconic power}` and `\ability{elemental infusion}`.
- [x] `comprehensive_codex/characters/combat_statistics.tex`: L76 unwrap duplicate `\glossterm{power}`, `\glossterm{magical power}`, and `\glossterm{mundane power}`.
- [x] `comprehensive_codex/characters/personal_appearance.tex`: L42 unwrap duplicate `\glossterm{checks}`.
- [x] `comprehensive_codex/optional_rules/alternate_play_styles.tex`: L10 unwrap duplicate `\glossterm{enemy}`; L154 replace `+2` with `\plus2`.
- [x] `comprehensive_codex/optional_rules/epic_fates.tex`: L43 unwrap duplicate `\glossterm{line of effect}`; L368 replace `\glossterm{resistant}` with `\resistant`.

---

### Step 3: Fix `combat/`, `equipment/`, `feats/`, and `skills/` (14 files, 32 fixes)
- **Contracts:** None
- **Files:**
  - `comprehensive_codex/combat/ability_durations.tex` (1)
  - `comprehensive_codex/combat/movement.tex` (2)
  - `comprehensive_codex/combat/taking_damage.tex` (1)
  - `comprehensive_codex/combat/universal_combat_abilities.tex` (2)
  - `comprehensive_codex/combat/using_abilities.tex` (4)
  - `comprehensive_codex/equipment/weapons.tex` (2)
  - `comprehensive_codex/feats/casting_feats.tex` (3)
  - `comprehensive_codex/feats/combat_feats.tex` (6)
  - `comprehensive_codex/feats/general_feats.tex` (2)
  - `comprehensive_codex/skills/constitution_skills.tex` (2)
  - `comprehensive_codex/skills/dexterity_skills.tex` (2)
  - `comprehensive_codex/skills/intelligence_skills.tex` (3)
  - `comprehensive_codex/skills/other_skills.tex` (1)
  - `comprehensive_codex/skills/perception_skills.tex` (1)
- **Worker Gate:** `Set-Location typescript; npm.cmd run lint:latex -- ../comprehensive_codex/combat/ability_durations.tex ../comprehensive_codex/combat/movement.tex ../comprehensive_codex/combat/taking_damage.tex ../comprehensive_codex/combat/universal_combat_abilities.tex ../comprehensive_codex/combat/using_abilities.tex ../comprehensive_codex/equipment/weapons.tex ../comprehensive_codex/feats/casting_feats.tex ../comprehensive_codex/feats/combat_feats.tex ../comprehensive_codex/feats/general_feats.tex ../comprehensive_codex/skills/constitution_skills.tex ../comprehensive_codex/skills/dexterity_skills.tex ../comprehensive_codex/skills/intelligence_skills.tex ../comprehensive_codex/skills/other_skills.tex ../comprehensive_codex/skills/perception_skills.tex`
- **Wave / Final Gate:** Wave 2 parent gate (full `npm.cmd run lint:latex` → 0 issues across 92 files)
- **Model:** `inherit`

Checklist (preserve capitalization when unwrapping):
- [x] `comprehensive_codex/combat/ability_durations.tex`: L80 replace `+6` with `\plus6`.
- [x] `comprehensive_codex/combat/movement.tex`: L122 unwrap duplicate `\glossterm{climb speed}`; L137 unwrap duplicate `\glossterm{swim speed}`.
- [x] `comprehensive_codex/combat/taking_damage.tex`: L34 unwrap duplicate `\glossterm{vital wound}`.
- [x] `comprehensive_codex/combat/universal_combat_abilities.tex`: L139 unwrap duplicate `\glossterm{push}`; L140 unwrap duplicate `\ability{shove}`.
- [x] `comprehensive_codex/combat/using_abilities.tex`: L12 unwrap duplicate `\glossterm{mundane power}`; L50 unwrap duplicate `\ability{grapple}`; L103 unwrap duplicate `\glossterm{line of effect}` and `\glossterm{line of sight}`.
- [x] `comprehensive_codex/equipment/weapons.tex`: L399 unwrap duplicate `\glossterm{difficulty value}`; L431 unwrap 2nd `\glossterm{difficulty value}`. *(L93, L135, L147×2 are properly reset by `\weapontagdef`.)*
- [x] `comprehensive_codex/feats/casting_feats.tex`: L195 unwrap duplicate `\glossterm{weapon damage}`; L196 unwrap duplicate `\glossterm{mundane power}`; L214 unwrap duplicate `\glossterm{somatic components}`.
- [x] `comprehensive_codex/feats/combat_feats.tex`: L87 replace `-2` with `\minus2` and `+2` with `\plus2`; L95 unwrap duplicate `\glossterm{extra damage}`; L152 and L153 unwrap duplicate `\glossterm{power}`; L449 unwrap duplicate `\glossterm{mundane}`.
- [x] `comprehensive_codex/feats/general_feats.tex`: L548 unwrap duplicate `\glossterm{mystic sphere}`; L603 unwrap duplicate `\glossterm{telepathy}`.
- [x] `comprehensive_codex/skills/constitution_skills.tex`: L32 and L42 unwrap duplicate `\glossterm{extended check}`.
- [x] `comprehensive_codex/skills/dexterity_skills.tex`: L87 unwrap duplicate `\glossterm{difficulty value}`; L217 unwrap duplicate `\glossterm{strike}`.
- [x] `comprehensive_codex/skills/intelligence_skills.tex`: L68 unwrap duplicate `\glossterm{difficulty value}`; L248 unwrap duplicate `\glossterm{difficulty value}`; L280 unwrap duplicate `\glossterm{vital roll}`. *(L152 is properly reset by table row `\\`.)*
- [x] `comprehensive_codex/skills/other_skills.tex`: L105 unwrap duplicate `\glossterm{difficulty value}`.
- [x] `comprehensive_codex/skills/perception_skills.tex`: L81 unwrap 2nd `\glossterm{difficulty value}`.

---

### Step 4: Promote `lint:latex` to `DEFAULT_GATES` in `verify.ts`
- **Contracts:** `§2.3`
- **Files:**
  - `typescript/src/scripts/verify.ts`
  - `typescript/src/scripts/verify.test.ts`
  - `.agent/rules/system_prompt.md`
- **Worker Gate:** `Set-Location typescript; npm.cmd run verify`
- **Wave / Final Gate:** Confirm `verify` runs `lint:latex` by default and all default gates pass.
- **Model:** `inherit`

Checklist:
- [x] Add `'lint:latex'` to `DEFAULT_GATES` in `typescript/src/scripts/verify.ts` (lines 34–44) and update help line 228 (`Opt-in gates:  negative-grep (via --negative-grep)`).
- [x] Update test description in `typescript/src/scripts/verify.test.ts:43` (`accepts opt-in lint:latex` → `accepts lint:latex`).
- [x] Move `lint:latex` from `opt-in:` into `default gates:` in `.agent/rules/system_prompt.md:11`.
- [x] Run full `npm.cmd run verify` and confirm `lint:latex` executes by default and passes.

---

### Step 5: Final Verification & Plan Closeout
- **Contracts:** None
- **Files:**
  - `.agent/planning/fix_lint_latex_reference.md`
- **Worker Gate:** `Set-Location typescript; npm.cmd run lint:latex; npm.cmd run lint:latex -- ../lib/buffs_and_debuffs.tex; npm.cmd run verify`
- **Wave / Final Gate:** None (final step)
- **Model:** `inherit`

Checklist:
- [x] Confirm `npm.cmd run lint:latex` reports **0 issues across 92 `.tex` files**.
- [x] Confirm `npm.cmd run lint:latex -- ../lib/buffs_and_debuffs.tex` reports **0 issues**.
- [x] Review `git diff --stat` to confirm only the planned files changed (2 TS files in Step 1 + 27 `.tex` files in Steps 2–3 + 3 files in Step 4 + planning files).
- [x] Flip remaining checkboxes via `npm.cmd run plan:check` and update `Status:` in `fix_lint_latex_reference.md` to `Completed (<commit>)`.
