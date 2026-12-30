# Reference Ledger: Split Monolithic Codex `.tex` Chapters

- **Status:** Completed (uncommitted; ready for `bin/cccompile` / `bin/omnicompile`)
- **Plan Date:** 2026-12-29
- **Baseline `HEAD`:** `Rise` `ee1b793318632445e5b2392450671710366ac9a9` (`build architecture cleanup`); dirty files: `typescript/data/builds/custom/loonette.json`, `typescript/data/builds/custom/sevrin.json`, `typescript/src/scripts/run_benchmark_combats.ts`; pre-existing verify failures: `eol` (`typescript/src/combat/random_seed.ts`), `lint` (4 errors across `combat_scenario.ts:237`, `random_seed.ts:2`, `run_benchmark_combats.ts:6`, `simulate_fight.ts:162`).
- **Summary:** Splits the 6 handwritten `comprehensive_codex/*.tex` monoliths `>= 700` lines into subfolder subfiles matching the existing `Characters.tex` and `Adventuring.tex` split pattern, adds matching `html_book/` wrappers, and points `extract_feats.ts` / `extract_materials.ts` directly at the extracted subfiles. Retain permanently even if the paired plan is later deleted.

---

## 1. Canonical Domain / Spec Citations

| Topic / Rule | Canonical Source (`file:line`) | Current Code (`file:line`) | Status |
| --- | --- | --- | --- |
| Prior split convention (Adventuring) | `comprehensive_codex/Adventuring.tex:1-13` (commit `b18b424d`) | `html_book/Adventuring.tex:1-14` | Match — thin `\input` wrapper with `% Keep in sync with comprehensive_codex/...` |
| Prior split convention (Characters) | `comprehensive_codex/Characters.tex:1-26` (commit `2f8e6054`) | `html_book/Characters.tex:1-27` | Match — same pattern; 9 subfiles in `comprehensive_codex/characters/` |
| Codex build entry | `comprehensive_codex/ComprehensiveCodex.tex:31-66` | `bin/cccompile:1-4` | Match — `\include{<Chapter>}` resolves `\input{<subfolder>/...}` relative to `comprehensive_codex/` |
| HTML / Omnibook build entry | `html_book/Omnibook.tex:25-75`, `html_book/rise.tex:20-69` | `bin/omnicompile:1-8`, `bin/rhtml:1-13` | Requires `html_book/<Chapter>.tex` wrappers because LaTeX resolves `\input` relative to root doc dir |

## 2. Grounded Codebase Snapshot (`HEAD`)

| File | Lines / Bytes | Key Symbols / Verified Facts |
| --- | ---: | --- |
| `comprehensive_codex/Feats.tex` | 2,535 lines / 175,401 B | 4 `\section`s; 89 active `\begin{(magical)?feat}` envs (`13 General`, `4 General, Magical`, `2 Ancestry`, `1 Ancestry, Magical`, `28 Casting, Magical` incl. 21 `Sphere Focus:*`, `2 Magical, Spell`, `18 Combat`, `1 Combat, Magical`, `20 Skill`) + 2 commented (`Fatesealed` L856, `Herbalist` L1025); `Dragon Types` table at L670 inside `Draconic Ancestry` (L661–725) |
| `comprehensive_codex/Combat.tex` | 1,344 lines / 99,193 B | 13 `\section`s + 4 `\sectiongraphic*` headers (`Making Attacks` L3, `Vital Wounds` L141, `Basic Movement` L286, `Vision and Light` L821) |
| `comprehensive_codex/Equipment.tex` | 1,230 lines / 109,568 B | 7 `\section`s + 3 `\sectiongraphic*` headers (`Weapons` L225, `Armor` L818, `Magic Implements` L1202); `Weapon Special Materials` at L699–817 |
| `comprehensive_codex/Skills.tex` | 1,177 lines / 99,883 B | `\section{Skill Overview}` (L6–71) + 22 `\skill{...}` blocks (L72–1177) |
| `comprehensive_codex/UncommonSpecies.tex` | 804 lines / 59,205 B | 17 `\section` species + 2 `\sectiongraphic*` species (`Oozeborn` L473, `Tiefling` L556) |
| `comprehensive_codex/OptionalRules.tex` | 718 lines / 58,911 B | 4 `\section`s: `Attributes` (L7), `Epic Fates` (L65), `Classes` (L474), `Alternate Play Styles` (L528) |
| `typescript/src/scripts/extract_feats.ts` | 839 lines | `DEFAULT_PATHS.featsTexPath` at L63; `parseFeatsTex` skips `longtable` & non-feat text; `feats-lock` PASS (89 feats, 428 features, 32 embedded abilities) |
| `typescript/src/scripts/extract_materials.ts` | 806 lines | `DEFAULT_MATERIALS_PATHS` at L66–71; `parseMaterialsTex` L270–280 requires `\lcaption{Weapon Special Materials}` and `\sectiongraphic*{Armor}` end marker; `parseDragonTypesTex` L434–445 requires `\columncaption{Dragon Types}` |
| `typescript/src/scripts/verify.ts` | 1,288 lines | Both `feats-lock` and `materials-lock` are in `DEFAULT_GATES` (L34–44) |
| `comprehensive_codex/{Glossary,HowToPlay,Reference}.tex` | 25–26 B | Symlinks/pointers to `../core_book/*.tex` — out of scope |

### Pre-Tested Negative `rg` Gate

- `rg -n '\.\./comprehensive_codex/(Combat|Skills|Equipment|Feats|OptionalRules|UncommonSpecies)\}' html_book/Omnibook.tex html_book/rise.tex` — matches 12 lines on `HEAD` (6 in each file; `\}` excludes `CombatStyles`); must match 0 lines after wiring wrappers.

## 3. Enforcement-Tier Decisions

| Concern / Invariant | Chosen Tier | Why This Tier |
| --- | --- | --- |
| Feat corpus extraction & lock drift | `verify` (`feats-lock`) | Existing SHA-256 lockfile gate runs in `DEFAULT_GATES` and catches dropped/corrupted feats |
| Materials & Dragon Types lock drift | `verify` (`materials-lock`) | Existing SHA-256 lockfile gate runs in `DEFAULT_GATES` and catches missing tables or prose |
| LaTeX macro/syntax regressions | `Script` (`npm.cmd run lint:latex`) | Checks `\%`, `&`, raw `+N`/`-N`, and macro wraps without requiring `latexrun` on Windows |
| Path references in `.agent/rules/` | `Rule` (manual sync at exit) | Non-executable prose pointers for agents navigating rules |

## 4. Replacement Equivalence Matrix

| Old (`X`) | New (`Y`) | Behavioral Diff / Edge Cases | Golden Snapshot / Parity Gate |
| --- | --- | --- | --- |
| Monolithic `comprehensive_codex/{Equipment,Combat,Skills,Feats,UncommonSpecies,OptionalRules}.tex` | Thin `\input` manifests + subfolder subfiles + `html_book/` wrappers | Identical LaTeX output when compiled; `\input` relative to `comprehensive_codex/` (Codex) or `html_book/` (Omnibook/HTML) | Exact content check + `lint:latex` + user `cccompile`/`omnicompile` run |
| `extract_feats.ts` reading single `Feats.tex` | `extract_feats.ts` reading 5 ordered category files (`general_feats.tex`, `casting_feats.tex`, `sphere_focus_feats.tex`, `combat_feats.tex`, `skill_feats.tex`) | `feats.lock.json` SHA-256 updates once (reordered + header/non-feat sections excluded from hash) | `git diff --exit-code -- typescript/src/generated/feats.generated.ts` (note: check order/set parity if `feats.generated.ts` preserves source order!) |
| `extract_materials.ts` reading monolithic `Equipment.tex` & `Feats.tex` | Reading `equipment/weapon_special_materials.tex` & `feats/general_feats.tex` | `materials.lock.json` SHA-256 updates once; `parseMaterialsTex` falls back to EOF when `\sectiongraphic*{Armor}` is absent | `git diff --exit-code -- typescript/src/generated/materials.generated.ts` (0 diff) |

## 5. Helper-Body & Cross-Ref Spot-Checks

- `parseMaterialsTex` (`typescript/src/scripts/extract_materials.ts:273-279`): Hardcodes `endMarker = '\\sectiongraphic*{Armor}'` and throws if `endIdx < 0`. When reading standalone `weapon_special_materials.tex`, `\sectiongraphic*{Armor}` is absent, so `endIdx` must fall back to `stripped.length`.
- `extract_feats.test.ts` (`L247, L267, L294`): Hardcodes `featsTexPath` in temp fixture and reads `DEFAULT_PATHS.featsTexPath` directly in the corpus gate.
- `extract_materials.test.ts` (`L180-181`): Copies `DEFAULT_MATERIALS_PATHS.equipmentTexPath` and `featsTexPath` to temp dir — works automatically once defaults point to the subfiles.
- `audit_rules.ts:1201`: Stores `sourcePath: 'comprehensive_codex/Equipment.tex'` as a metadata label on `MaterialRowInput` (does not read the file directly). Leave untouched or update separately if desired.
- `.agent/rules/` & `.agent/skills/` refs: `feats.md:10`, `equipment.md:8`, `combat.md:7,11`, `combat-math.md:131`, `spells.md:10`, `project-plan/SKILL.md:13`, `test-design/SKILL.md:20`.

## 6. Prior-Art / Cross-Repo Pitfalls

- **Commits `2f8e6054` (Characters) & `b18b424d` (Adventuring):** Both left `comprehensive_codex/<Chapter>.tex` with relative `\input{<subfolder>/...}` paths and required duplicate `html_book/<Chapter>.tex` wrappers because `Omnibook.tex` / `rise.tex` live in `html_book/`.
- **`\sectiongraphic*` headers:** `Combat.tex`, `Equipment.tex`, and `UncommonSpecies.tex` mix `\section{...}` and `\sectiongraphic*{...}` for top-level sections. Splitting solely on `\section{` would mis-group `Weapons`, `Armor`, `Magic Implements`, `Making Attacks`, `Vital Wounds`, `Basic Movement`, `Vision and Light`, `Oozeborn`, and `Tiefling`.

## 7. Key Trade-Offs, Rejected Alternatives & Multi-Part Headroom

- **Scope (`comprehensive_codex/` ≥700 lines only):** Selected all 6 Codex monoliths over including `core_book/` (keeps scope focused on the primary rulebook) or only `≥1,000`-line files (leaves `UncommonSpecies.tex` 804L and `OptionalRules.tex` 718L monolithic).
- **Direct subfile paths in extractors:** Chosen over a shared `\input{...}` resolver helper per user decision — simpler code, zero resolver complexity, and directly scopes SHA-256 locks to the extracted tables/feats (so unrelated edits to `Equipment.tex` intro or `Feats.tex` `longtable` index won't churn material/feat locks).
- **`html_book/` wrappers:** Chosen over the LaTeX `import` package (`\subimport`) to stay 100% consistent with `Characters.tex` / `Adventuring.tex` and avoid adding a new LaTeX dependency.
- **Post-plan file size headroom:** Every new subfile is 4–629 lines (max: `feats/descriptions_e_m.tex` at 629 lines), well within agent single-read limits.
