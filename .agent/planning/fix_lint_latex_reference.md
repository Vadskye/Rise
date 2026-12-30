# Reference Ledger: Fix `npm run lint:latex` Issues

- **Status:** Completed (working tree on `64ca82b523689ed381011111b1c99545214ff24b`)
- **Plan Date:** 2026-12-30
- **Baseline `HEAD`:** `Rise` `64ca82b523689ed381011111b1c99545214ff24b` (clean working tree)
- **Summary:** Fixes all genuine issues reported by `npm run lint:latex` (plus `lib/buffs_and_debuffs.tex:16`), refines `typescript/src/scripts/lint_latex.ts` (structural entry/`*def`/`\itemhead`/table-row resets, comment-only non-reset, inline-comment `%` stripping, global `rawModRe`) backed by `lint_latex.test.ts`, and promotes `lint:latex` into `DEFAULT_GATES` in `verify.ts`. Retain permanently even if the paired plan is later deleted.

---

## 1. Grounded File / LOC Baseline

| File | Size / Lines | Verified Role / Notes |
| --- | ---: | --- |
| `typescript/src/scripts/lint_latex.ts` | 322 lines | Lints `.tex` files for `unescaped-percent`, `unescaped-ampersand`, `raw-modifier-sign`, `buff-as-glossterm`, `duplicate-glossterm`, `duplicate-ability`; currently calls `main()` unconditionally, resets on comment-only lines, scans raw line for `%`, and resets only on blank lines + `BLOCK_RESET_ENVS` |
| `typescript/src/scripts/verify.ts` | 1,288 lines | `lint:latex` is currently an opt-in gate (lines 18, 31, 228, 1143–1166, 1209); `DEFAULT_GATES` at lines 34–44; CLI guard pattern at lines 1280–1288 |
| `typescript/src/scripts/verify.test.ts` | 472 lines | Line 43 test description currently calls `lint:latex` "opt-in"; update wording when promoting to `DEFAULT_GATES` |
| `.agent/rules/system_prompt.md` | — | Line 11 currently lists `lint:latex` under `opt-in:`; move to `default gates:` when promoting |
| `lib/buffs_and_debuffs.tex` | 44 lines | Defines buff/debuff macros; L16 has raw `-2 accuracy` (`\frightened`) |
| `lib/commands.tex` | 504 lines | Defines `\plus` (`\texttt{+}`), `\minus` (`\texttt{-{}}`) at L17–18; defines `\parhead`, `\subparhead`, `\subcf`, `\subsk`, `\itemhead`, `\magicalitemhead`, `\ff`, `\magicalff`, `\epicfate`, `\magicalepicfate`, `\skill`, `\cf`, `\magicalcf`; L86–87 trigger `unescaped-ampersand` inside `\newcommand` table-row macros (out of scope) |
| `lib/links.tex` | 245 lines | Defines entry macros `\archetypedef`, `\traitdef`, `\sensedef`, `\creatureorigindef`, `\creaturetypedef`, `\creaturesubtypedef`, `\glossdef`, `\glosssynonym`, `\spheredef`, `\debuffdef`, `\buffdef`, `\abilitytagdef`, `\weapontagdef` |
| `comprehensive_codex/` + `core_book/` | 92 `.tex` files | Baseline `lint:latex`: 133 issues across 34 files (`duplicate-glossterm: 117`, `duplicate-ability: 8`, `raw-modifier-sign: 6`, `buff-as-glossterm: 2`) |
| Post-reset `.tex` corpus | 26 files (+1 in `lib/`) | 62 issues after refined block/table-row resets, comment non-reset, and global `rawModRe` (`duplicate-glossterm: 48`, `raw-modifier-sign: 7`, `duplicate-ability: 5`, `buff-as-glossterm: 2`), plus `lib/buffs_and_debuffs.tex:16` = 63 fixes across 27 files |

### Baseline Issue Decomposition (`HEAD`, verified via dry-run)

- **1** duplicate-wrap flag resolved by left-to-right `\begin`/`\end` token ordering (`125 → 124`).
- **2** duplicate-wrap flags resolved by initial structural command resets (`\par`, `\section*`, `\ff`, `\cf`, `\buffdef`, `\glossdef`, etc.): `weapons.tex:435` (`minor action`, `free hand`) (`124 → 122`).
- **40** duplicate-wrap flags resolved by resetting on `\parhead` / `\parhead*` (`122 → 82`).
- **19** duplicate-wrap flags resolved by resetting on `\item` (`82 → 63`).
- **4** duplicate-wrap flags resolved by adding `\weapontagdef` (and remaining `*def` macros from `lib/links.tex`): `weapons.tex:93,135,147 (×2)` (`63 → 59`).
- **3** duplicate-wrap flags resolved by adding `\itemhead` / `\magicalitemhead` (145 + 12 uses in books): `using_items.tex:14,15` and `poison.tex:96` (`59 → 56`).
- **4** duplicate-wrap flags resolved by resetting on table row breaks (`\\` inside `TABLE_ENVS`): `weapon_special_materials.tex:26,43,46` and `intelligence_skills.tex:152` (`56 → 52`). *(Note: 4 additional rows in `weapon_special_materials.tex` had previously been hidden only by `%` comment lines resetting blocks.)*
- **1** genuine duplicate newly surfaced by stopping comment-only lines from resetting blocks: `comprehensive_codex/adventuring/common_magical_effects.tex:22` (`\glossterm{maximum stamina}`, first L18, separated by `% TODO:` on L21) (`52 → 53`).
- **53** genuine within-block duplicates remain (`48` `duplicate-glossterm` + `5` `duplicate-ability`). Sum check: `125 - 1 - 2 - 40 - 19 - 4 - 3 - 4 + 1 = 53`.
- **1** previously hidden `raw-modifier-sign` surfaced by global matching: `comprehensive_codex/feats/combat_feats.tex:87` (`+2 bonus` on the same line as `-2 penalty`), bringing raw modifiers in default scan dirs from **6 → 7**.
- **2** `buff-as-glossterm` flags: `comprehensive_codex/optional_rules/epic_fates.tex:368` (`\glossterm{resistant}` — verified consistent with Rise's `\resistant` usage across `Reference.tex:355`, `combat_feats.tex:159`, `breaking_objects.tex:14`, `sphere_focus_feats.tex:163`) and `core_book/Reference.tex:330` (`\glossterm{unconscious}`).

### Baseline Gate Snapshot

- `Set-Location typescript; npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint`: PASS (`eol` 553 files LF, `feats-lock` OK, `typecheck` 0 errors, `lint` 0 errors/0 warnings).
- `Set-Location typescript; npx.cmd tsx src/scripts/lint_latex.ts --summary ../html_book ../lib`: 3 issues (`lib/buffs_and_debuffs.tex:16` raw `-2`, `lib/commands.tex:86-87` ampersands in `\newcommand`).

## 2. Caller & Test Impact

- Runtime callers of `lint_latex.ts`: `typescript/package.json:57` (`lint:latex`), `typescript/src/scripts/verify.ts:1143` (promoted from opt-in to `DEFAULT_GATES` in Step 4), `.agent/rules/latex.md:8`, `.agent/rules/system_prompt.md:11`.
- Existing tests: `typescript/src/scripts/verify.test.ts:43` (update description wording from "opt-in lint:latex").
- New tests: `typescript/src/scripts/lint_latex.test.ts` (unit-tests exported `lintTexFile` directly against temp files).

## 3. Key Decisions & Inapplicable Sections

- **Reset on all structural commands, `*def` macros, `\item`/`\itemhead`, and table rows (`\\` inside `TABLE_ENVS`):** Matches `.agent/rules/latex.md` ("first instance per paragraph or ability block") and avoids stripping helpful first-instance wraps in independent `\parhead`, `\weapontagdef`, `\itemhead`, `\item`, and table-row entries. Build `blockTokenRe` from `BLOCK_RESET_CMDS` to prevent drift.
- **Stop resetting on comment-only lines & strip comments before `unescaped-percent`:** Comments inside a paragraph or table (like `common_magical_effects.tex:21` and `weapon_special_materials.tex`) must not split a block or trigger false-positive `%` hits.
- **Fix `rawModRe` global matching & add `lint_latex.test.ts`:** Closes the silent same-line miss on `combat_feats.tex:87` and locks reset/comment/table-row semantics against regression.
- **Promote `lint:latex` to `DEFAULT_GATES` in `verify.ts`:** User confirmed promoting once the 92 default-scanned files reach 0 issues so regressions cannot creep back in.
- **Defer `\textit{...}` ability-reference lint rule:** User confirmed keeping this plan scoped to the existing 6 rules + bug fixes.
- **Include `lib/buffs_and_debuffs.tex:16`, exclude `lib/commands.tex:86-87`:** One-line real `\minus2` fix in `lib/` is trivial; `lib/commands.tex:86-87` are intentional `&` column separators inside `\newcommand` table-row macros.
- **Canonical rule check:** `\plus` (`\texttt{+}`) and `\minus` (`\texttt{-{}}`) are confirmed defined in `lib/commands.tex:17-18`, so `\plus2`, `\plus5`, `\plus6`, and `\minus2` are valid LaTeX.
- **Inapplicable sections:** `Equivalence Matrix / Prior-Art`: `N/A — no replacement of an existing subsystem or cross-repo migration`.
