# Split Monolithic Codex `.tex` Chapters into Subfolders

> Companion evidence & grounding ledger: [`split_tex_monoliths_reference.md`](split_tex_monoliths_reference.md) *(do not pass to execution workers unless debugging a contract)*.

## §0 Baseline, Session Protocol & Execution Plan

- **Baseline `HEAD`:** `ee1b793318632445e5b2392450671710366ac9a9` (`build architecture cleanup`).
- **Pre-existing dirty files (leave untouched):**
  - `typescript/data/builds/custom/loonette.json`
  - `typescript/data/builds/custom/sevrin.json`
  - `typescript/src/scripts/run_benchmark_combats.ts`
- **Baseline verification (`Set-Location typescript; npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint`):**
  - `feats-lock`: PASS (`89 feats, 428 features, 32 embedded abilities, sha256=f68c42d9a830`)
  - `typecheck`: PASS (`0 errors` across `tsconfig.json` & `tsconfig.test.json`)
  - `eol`: FAIL (pre-existing CRLF in `typescript/src/combat/random_seed.ts`)
  - `lint`: FAIL (pre-existing 4 errors in `combat_scenario.ts:237`, `random_seed.ts:2`, `run_benchmark_combats.ts:6`, `simulate_fight.ts:162`)
- **LaTeX toolchain note:** `latexrun`, `pdflatex`, `xelatex`, and `make4ht` are not on `PATH` in Windows PowerShell; run PDF/HTML compilation in the user's fish/WSL environment (`bin/cccompile`, `bin/omnicompile`) during exit verification.
- **Worker Handoff & Token-Hygiene Rules:**
  - Omit `split_tex_monoliths_reference.md` from execution worker prompts by default.
  - Inline only the assigned step checklist, `§2` contract rules, and Worker Gate in each worker prompt; tell workers not to re-read the whole plan file or unrelated skills.
  - Preserve every line verbatim (including comments and blank lines inside sections); never reword or rewrap `.tex` prose during a split.
  - Finish all file writes before running the step's Worker Gate.
  - Toggle checkboxes with `Set-Location typescript; npm.cmd run plan:check -- ../.agent/planning/split_tex_monoliths.md "<substring>"`.
  - Stop and flag if a line boundary does not match `HEAD`, or if `feats.generated.ts` / `materials.generated.ts` shows any diff after re-extracting.

### Execution Plan (`Coordinator` vs. `Worker`)

Follow the **Mode** column strictly when invoked with `"Implement split_tex_monoliths.md"`:

- **`inline`:** Execute directly in this session; run the listed gate before advancing.
- **`parallel`:** This session is the **Coordinator** — dispatch each step via `invoke_subagent` with only its checklist, `§2` rules, and Worker Gate. Wait for all 6 workers, then run Wave 1's shared follow-up in Wave 2. Workers return `<= 15` lines and never start another step.

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Steps 1, 2, 3, 4, 5, 6 | `parallel` | — | Yes (0 overlap) | `flash` | workers: `lint:latex` on own chapter + subfiles |
| 2 | Step 7 | `inline` | Wave 1 | — | `inherit` | `lint:latex` on touched `html_book/` wrappers |
| 2 | Step 8 | `inline` | Step 7 | — | `inherit` | `extract:*`, 0-diff `*.generated.ts`, targeted vitest + `typecheck` |
| 3 | Step 9 | `inline` | Step 8 | — | `inherit` | `git status` + `git diff --stat` + manual `cccompile`/`omnicompile` note |

---

## §1 Goal, Non-Goals & High-Level Design

**Goal:** Split the 6 handwritten `comprehensive_codex/*.tex` monoliths that are `>= 700` lines (`Feats.tex`, `Combat.tex`, `Equipment.tex`, `Skills.tex`, `UncommonSpecies.tex`, `OptionalRules.tex`) into subfolder subfiles matching the exact pattern of `comprehensive_codex/Characters.tex` and `comprehensive_codex/Adventuring.tex`, plus matching `html_book/<Chapter>.tex` wrappers.

**Acceptance Criteria:**
1. All 6 `comprehensive_codex/<Chapter>.tex` files become thin `\chapter{...}` + `\input{<subfolder>/<subfile>.tex}` manifests (`<= 45` lines each).
2. All 6 `html_book/<Chapter>.tex` wrappers exist with `% Keep in sync with comprehensive_codex/<Chapter>.tex` and `../comprehensive_codex/<subfolder>/<subfile>.tex` paths, and `html_book/Omnibook.tex` + `html_book/rise.tex` point to `\input{<Chapter>}`.
3. Concatenating each chapter's intro + subfiles (in `\input` order) is **content-identical** to pre-split `HEAD` (zero dropped/duplicated lines, zero prose edits).
4. `extract_feats.ts` and `extract_materials.ts` point directly at the extracted subfiles; `feats.lock.json` and `materials.lock.json` are regenerated and pass `feats-lock` / `materials-lock`; `feats.generated.ts` and `materials.generated.ts` have **0 bytes diff** vs. `HEAD`.
5. `lint:latex` introduces 0 new errors across all created/edited `.tex` files.

**Non-Goals:**
- Do **not** split `core_book/*.tex` files (`Glossary.tex`, `ShipCombat.tex`, `Reference.tex`, `TheUniverse.tex`, etc.) or `comprehensive_codex/generated/*.tex`.
- Do **not** switch to the LaTeX `import` package (`\subimport`); keep the established `html_book/` wrapper convention.
- Do **not** fix pre-existing CRLF/ESLint issues in `typescript/src/combat/` or `typescript/src/scripts/run_benchmark_combats.ts`.
- Do **not** alter wording, macros, or formatting inside moved `.tex` sections.

**Why:** All 6 monoliths exceed 700 lines (up to 2,535 lines for `Feats.tex`), forcing agents to read large unrelated chapters. Matching the July 2026 `Characters.tex` / `Adventuring.tex` split gives agents targeted 50–630 line files with zero new LaTeX package dependencies.

**Half-migrated safety & reversibility:** Between Wave 1 and Step 7, `comprehensive_codex/<Chapter>.tex` uses `\input{<subfolder>/...}`, so `html_book/Omnibook.tex` and `html_book/rise.tex` will not compile until Step 7 switches them to `\input{<Chapter>}`. Similarly, `feats-lock` and `materials-lock` will report missing markers/checksum mismatches between Wave 1 and Step 8. Everything is pure git-tracked text; rollback is a single `git checkout` / revert.

---

## §2 Concrete Contracts

### §2.1 Subfile & Wrapper Layout Convention
Mirror `comprehensive_codex/Characters.tex` + `html_book/Characters.tex`:
- **Codex chapter manifest (`comprehensive_codex/<Chapter>.tex`):** Keep `\chapter{...}\label{...}` and any chapter-intro lines before the first section, followed by blank-line-separated `\input{<subfolder>/<name>.tex}` lines.
- **HTML/Omnibook wrapper (`html_book/<Chapter>.tex`):** Exact copy of the Codex manifest with line 1 `% Keep in sync with comprehensive_codex/<Chapter>.tex` and every `\input{<subfolder>/...}` prefixed with `../comprehensive_codex/`.
- **Subfile rules:** Lowercase `snake_case.tex`, LF line endings, no extra `\chapter` or `\input` directives inside subfiles, preserve exact indentation and trailing comments verbatim.
- **Forbidden edits in Wave 1:** Do **not** edit `html_book/Omnibook.tex`, `html_book/rise.tex`, or any file under `typescript/` or `.agent/`.

### §2.2 `typescript/src/scripts/extract_feats.ts` Contract
Replace single-file `featsTexPath` with an ordered subfile list:
```ts
export interface ExtractPaths {
  featsTexPaths: readonly string[];
  generatedTsPath: string;
  lockJsonPath: string;
}

export const DEFAULT_PATHS: ExtractPaths = {
  featsTexPaths: [
    path.join(REPO_ROOT, 'comprehensive_codex', 'feats', 'descriptions_a_d.tex'),
    path.join(REPO_ROOT, 'comprehensive_codex', 'feats', 'descriptions_e_m.tex'),
    path.join(REPO_ROOT, 'comprehensive_codex', 'feats', 'descriptions_n_s.tex'),
    path.join(REPO_ROOT, 'comprehensive_codex', 'feats', 'descriptions_sphere_focus.tex'),
    path.join(REPO_ROOT, 'comprehensive_codex', 'feats', 'descriptions_st_w.tex'),
  ],
  generatedTsPath: path.join(TS_ROOT, 'src', 'generated', 'feats.generated.ts'),
  lockJsonPath: path.join(TS_ROOT, 'src', 'generated', 'feats.lock.json'),
};

export function readFeatsSource(paths: ExtractPaths): string {
  return paths.featsTexPaths
    .map((filePath) => normalizeLineEndings(fs.readFileSync(filePath, 'utf8')))
    .join('\n');
}
```
Update `checkFeatsLock` and `writeExtractedFeats` to call `readFeatsSource(paths)` instead of `fs.readFileSync(paths.featsTexPath, 'utf8')`. Update `extract_feats.test.ts` lines 247, 267, 294 to use `featsTexPaths: [...]` and `readFeatsSource(DEFAULT_PATHS)`.

### §2.3 `typescript/src/scripts/extract_materials.ts` Contract
Keep `ExtractMaterialsPaths` unchanged; update `DEFAULT_MATERIALS_PATHS`:
```ts
export const DEFAULT_MATERIALS_PATHS: ExtractMaterialsPaths = {
  equipmentTexPath: path.join(REPO_ROOT, 'comprehensive_codex', 'equipment', 'weapon_special_materials.tex'),
  featsTexPath: path.join(REPO_ROOT, 'comprehensive_codex', 'feats', 'descriptions_a_d.tex'),
  generatedTsPath: path.join(TS_ROOT, 'src', 'generated', 'materials.generated.ts'),
  lockJsonPath: path.join(TS_ROOT, 'src', 'generated', 'materials.lock.json'),
};
```
In `parseMaterialsTex(equipmentContent: string)`, handle the standalone subfile (no trailing `\sectiongraphic*{Armor}`):
```ts
const startIdx = stripped.indexOf(startMarker);
if (startIdx < 0) {
  throw new Error('Could not locate Weapon Special Materials section in Equipment.tex.');
}
const armorIdx = stripped.indexOf(endMarker, startIdx);
const endIdx = armorIdx >= 0 ? armorIdx : stripped.length;
```

---

## §3 Ordered Steps

### Step 1: Split `Equipment.tex` into `equipment/`
- **Contracts:** `§2.1`
- **Files:**
  - `comprehensive_codex/Equipment.tex` (1,230 lines → thin manifest)
  - `comprehensive_codex/equipment/{wealth_and_item_ranks,using_items,weapons,weapon_special_materials,armor,tools_and_consumables,magic_items}.tex` [new]
  - `html_book/Equipment.tex` [new]
- **Worker Gate:** `Set-Location typescript; npm.cmd run lint:latex -- ../comprehensive_codex/Equipment.tex ../comprehensive_codex/equipment/ ../html_book/Equipment.tex`
- **Wave / Final Gate:** Covered in Wave 2 (Steps 7–8)
- **Model:** `flash`

- [ ] Keep L1–4 in `comprehensive_codex/Equipment.tex` and add `\input{equipment/...}` for the 7 subfiles in order:
  - `wealth_and_item_ranks.tex`: L5–113 (`\section{Wealth and Item Ranks}` through end of Typical Wealth Acquisition)
  - `using_items.tex`: L114–224 (`\section{Using Items}` through end of Removing Magic Items)
  - `weapons.tex`: L225–698 (`\sectiongraphic*{Weapons}` through end of Individual Weapon Descriptions)
  - `weapon_special_materials.tex`: L699–817 (`\subsection{Weapon Special Materials}` through `\newpage` before Armor)
  - `armor.tex`: L818–1078 (`\sectiongraphic*{Armor}` through end of Individual Armor Descriptions)
  - `tools_and_consumables.tex`: L1079–1125 (`\section{Tools, Goods, and Mounts}` + `\section{Consumables}`)
  - `magic_items.tex`: L1126–1230 (`\section{Magic Weapons}` through end of file, incl. Magic Armor, Magic Apparel, Magic Implements)
- [ ] Create `html_book/Equipment.tex` per `§2.1`.
- [ ] Run Worker Gate.

### Step 2: Split `Combat.tex` into `combat/`
- **Contracts:** `§2.1`
- **Files:**
  - `comprehensive_codex/Combat.tex` (1,344 lines → thin manifest)
  - `comprehensive_codex/combat/{making_attacks,calculating_damage,taking_damage,combat_time,movement,strikes,universal_combat_abilities,vision_and_light,obstacles_and_cover,awareness_and_surprise,special_combat_rules,using_abilities,ability_durations}.tex` [new]
  - `html_book/Combat.tex` [new]
- **Worker Gate:** `Set-Location typescript; npm.cmd run lint:latex -- ../comprehensive_codex/Combat.tex ../comprehensive_codex/combat/ ../html_book/Combat.tex`
- **Wave / Final Gate:** Covered in Wave 2 (Step 7)
- **Model:** `flash`

- [ ] Keep L1–2 (`\chapter{Combat}\label{Combat}` + blank) in `comprehensive_codex/Combat.tex` and add `\input{combat/...}` for the 13 subfiles in order:
  - `making_attacks.tex`: L3–43 (`\sectiongraphic*{Making Attacks}`)
  - `calculating_damage.tex`: L44–110 (`\section{Calculating Damage}`)
  - `taking_damage.tex`: L111–181 (`\section{Taking Damage}` incl. `\sectiongraphic*{Vital Wounds}`)
  - `combat_time.tex`: L182–285 (`\section{Combat Time}` through commented Group Size Limits)
  - `movement.tex`: L286–568 (`\sectiongraphic*{Basic Movement}`, `Advanced Movement`, `Aerial Movement`)
  - `strikes.tex`: L569–664 (`\section{Strikes}`)
  - `universal_combat_abilities.tex`: L665–820 (`\section{Universal Combat Abilities}` through end of Grappling)
  - `vision_and_light.tex`: L821–862 (`\sectiongraphic*{Vision and Light}` incl. Concealment)
  - `obstacles_and_cover.tex`: L863–939 (`\section{Obstacles and Cover}`)
  - `awareness_and_surprise.tex`: L940–963 (`\section{Awareness and Surprise}`)
  - `special_combat_rules.tex`: L964–1035 (`\section{Special Combat Rules}`)
  - `using_abilities.tex`: L1036–1264 (`\section{Using Abilities}`)
  - `ability_durations.tex`: L1265–1344 (`\section{Ability Durations}` + `\section{Simultaneous Duplicate Effects}`)
- [ ] Create `html_book/Combat.tex` per `§2.1`.
- [ ] Run Worker Gate.

### Step 3: Split `Skills.tex` into `skills/`
- **Contracts:** `§2.1`
- **Files:**
  - `comprehensive_codex/Skills.tex` (1,177 lines → thin manifest)
  - `comprehensive_codex/skills/{skill_overview,skills_a_c,skills_d_i,skills_k_p,skills_s}.tex` [new]
  - `html_book/Skills.tex` [new]
- **Worker Gate:** `Set-Location typescript; npm.cmd run lint:latex -- ../comprehensive_codex/Skills.tex ../comprehensive_codex/skills/ ../html_book/Skills.tex`
- **Wave / Final Gate:** Covered in Wave 2 (Step 7)
- **Model:** `flash`

- [ ] Keep L1–5 in `comprehensive_codex/Skills.tex` and add `\input{skills/...}` for the 5 subfiles in order (grouped by `\skill{...}` boundaries):
  - `skill_overview.tex`: L6–71 (`\section{Skill Overview}` through end of Improvising)
  - `skills_a_c.tex`: L72–395 (`Athletics`, `Analysis`, `Awareness`, `Craft`, `Creature Handling`)
  - `skills_d_i.tex`: L396–627 (`Deception`, `Devices`, `Disguise`, `Endurance`, `Flexibility`, `Intimidate`)
  - `skills_k_p.tex`: L628–995 (`Knowledge`, `Medicine`, `Might`, `Perform`, `Persuasion`, `Poise`, `Profession`)
  - `skills_s.tex`: L996–1177 (`Sleight of Hand`, `Social Insight`, `Stealth`, `Survival`)
- [ ] Create `html_book/Skills.tex` per `§2.1`.
- [ ] Run Worker Gate.

### Step 4: Split `Feats.tex` into `feats/`
- **Contracts:** `§2.1`
- **Files:**
  - `comprehensive_codex/Feats.tex` (2,535 lines → thin manifest)
  - `comprehensive_codex/feats/{gaining_feats,feat_mechanics,descriptions_a_d,descriptions_e_m,descriptions_n_s,descriptions_sphere_focus,descriptions_st_w,other_feat_rules}.tex` [new]
  - `html_book/Feats.tex` [new]
- **Worker Gate:** `Set-Location typescript; npm.cmd run lint:latex -- ../comprehensive_codex/Feats.tex ../comprehensive_codex/feats/ ../html_book/Feats.tex`
- **Wave / Final Gate:** Covered in Wave 2 (Steps 7–8)
- **Model:** `flash`

- [ ] Keep L1–6 in `comprehensive_codex/Feats.tex` and add `\input{feats/...}` for the 8 subfiles in order:
  - `gaining_feats.tex`: L7–71 (`\section{Gaining Feats}`)
  - `feat_mechanics.tex`: L72–213 (`\section{Feat Mechanics}` incl. `longtable` index)
  - `descriptions_a_d.tex`: L214–753 (`\section{Feat Descriptions}` + `Arbalist`..`Duelist`, **contains `Draconic Ancestry` & `Dragon Types` table**)
  - `descriptions_e_m.tex`: L754–1382 (`Endurance Specialization`..`Mystic Synthesist`, incl. commented `Fatesealed` & `Herbalist`)
  - `descriptions_n_s.tex`: L1383–1769 (`Null`..`Spellwarped`)
  - `descriptions_sphere_focus.tex`: L1770–2268 (all 21 `Sphere Focus:*` feats)
  - `descriptions_st_w.tex`: L2269–2531 (`Stealth Specialization`..`Whirlwind Warrior`)
  - `other_feat_rules.tex`: L2532–2535 (`\section{Other Feat Rules}`)
- [ ] Create `html_book/Feats.tex` per `§2.1`.
- [ ] Run Worker Gate.

### Step 5: Split `UncommonSpecies.tex` into `uncommon_species/`
- **Contracts:** `§2.1`
- **Files:**
  - `comprehensive_codex/UncommonSpecies.tex` (804 lines → thin manifest)
  - `comprehensive_codex/uncommon_species/{species_a_d,species_dr_h,species_i_s,species_t_v}.tex` [new]
  - `html_book/UncommonSpecies.tex` [new]
- **Worker Gate:** `Set-Location typescript; npm.cmd run lint:latex -- ../comprehensive_codex/UncommonSpecies.tex ../comprehensive_codex/uncommon_species/ ../html_book/UncommonSpecies.tex`
- **Wave / Final Gate:** Covered in Wave 2 (Step 7)
- **Model:** `flash`

- [ ] Keep L1–2 (`\chapter{Uncommon Species}\label{Uncommon Species}` + blank) in `comprehensive_codex/UncommonSpecies.tex` and add `\input{uncommon_species/...}` for the 4 subfiles in order:
  - `species_a_d.tex`: L3–232 (`Animal Hybrid`, `Automaton`, `Awakened Animal`, `Catfolk`, `Changeling`, `Chimera`, `Dragon`)
  - `species_dr_h.tex`: L233–373 (`Drow`, `Dryaidi`, `Eladrin`, `Harpy`)
  - `species_i_s.tex`: L374–683 (`Incarnation`, `Kit`, `Naiadi`, `Oozeborn`, `Sapling`, `Tiefling`)
  - `species_t_v.tex`: L684–804 (`Troll`, `Vampire`)
- [ ] Create `html_book/UncommonSpecies.tex` per `§2.1`.
- [ ] Run Worker Gate.

### Step 6: Split `OptionalRules.tex` into `optional_rules/`
- **Contracts:** `§2.1`
- **Files:**
  - `comprehensive_codex/OptionalRules.tex` (718 lines → thin manifest)
  - `comprehensive_codex/optional_rules/{attributes,epic_fates,classes,alternate_play_styles}.tex` [new]
  - `html_book/OptionalRules.tex` [new]
- **Worker Gate:** `Set-Location typescript; npm.cmd run lint:latex -- ../comprehensive_codex/OptionalRules.tex ../comprehensive_codex/optional_rules/ ../html_book/OptionalRules.tex`
- **Wave / Final Gate:** Covered in Wave 2 (Step 7)
- **Model:** `flash`

- [ ] Keep L1–6 in `comprehensive_codex/OptionalRules.tex` and add `\input{optional_rules/...}` for the 4 subfiles in order:
  - `attributes.tex`: L7–64 (`\section{Attributes}`)
  - `epic_fates.tex`: L65–473 (`\section{Epic Fates}`)
  - `classes.tex`: L474–527 (`\section{Classes}`)
  - `alternate_play_styles.tex`: L528–718 (`\section{Alternate Play Styles}`)
- [ ] Create `html_book/OptionalRules.tex` per `§2.1`.
- [ ] Run Worker Gate.

### Step 7: Wire `html_book/` Entrypoints to New Wrappers
- **Contracts:** `§2.1`
- **Files:**
  - `html_book/Omnibook.tex`
  - `html_book/rise.tex`
- **Worker Gate:** `Set-Location typescript; npm.cmd run lint:latex -- ../html_book/Omnibook.tex ../html_book/rise.tex`
- **Wave / Final Gate:** None (proceed to Step 8)
- **Model:** `inherit`

- [ ] In both `html_book/Omnibook.tex` and `html_book/rise.tex`, replace `\input{../comprehensive_codex/<Chapter>}` with `\input{<Chapter>}` for all 6 chapters: `Combat`, `Skills`, `Equipment`, `Feats`, `OptionalRules`, `UncommonSpecies`.
- [ ] Confirm negative `rg` gate returns 0 matches:
  `rg -n '\.\./comprehensive_codex/(Combat|Skills|Equipment|Feats|OptionalRules|UncommonSpecies)\}' html_book/Omnibook.tex html_book/rise.tex`
- [ ] Run Worker Gate.

### Step 8: Update Extractors, Regenerate Lockfiles & Verify Zero Drift
- **Contracts:** `§2.2, §2.3`
- **Files:**
  - `typescript/src/scripts/extract_feats.ts`
  - `typescript/src/scripts/extract_feats.test.ts`
  - `typescript/src/scripts/extract_materials.ts`
  - `typescript/src/generated/feats.lock.json` [regenerated]
  - `typescript/src/generated/materials.lock.json` [regenerated]
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/scripts/extract_feats.ts src/scripts/extract_feats.test.ts src/scripts/extract_materials.ts; npm.cmd run extract:feats; npm.cmd run extract:materials; git diff --exit-code -- src/generated/feats.generated.ts src/generated/materials.generated.ts; npx.cmd vitest run src/scripts/extract_feats.test.ts src/scripts/extract_materials.test.ts src/scripts/verify.test.ts; npm.cmd run verify -- --gates feats-lock,materials-lock,typecheck`
- **Wave / Final Gate:** Confirm `feats.generated.ts` and `materials.generated.ts` have 0 diff vs. `HEAD`, and all 3 targeted test files + `feats-lock` + `materials-lock` + `typecheck` pass.
- **Model:** `inherit`

- [ ] Update `extract_feats.ts` per `§2.2` (`featsTexPaths`, `readFeatsSource`, `checkFeatsLock`, `writeExtractedFeats`).
- [ ] Update `extract_feats.test.ts` (temp fixture `featsTexPaths` + corpus gate `readFeatsSource(DEFAULT_PATHS)`).
- [ ] Update `extract_materials.ts` per `§2.3` (`DEFAULT_MATERIALS_PATHS` + `armorIdx` fallback in `parseMaterialsTex`).
- [ ] Re-run `npm.cmd run extract:feats` and `npm.cmd run extract:materials` to update `feats.lock.json` and `materials.lock.json`.
- [ ] Run Worker Gate and confirm `feats.generated.ts` and `materials.generated.ts` are byte-identical to `HEAD`.

### Step 9: Sync Agent Rule Pointers & Close Plan
- **Contracts:** None
- **Files:**
  - `.agent/rules/feats.md`
  - `.agent/rules/equipment.md`
  - `.agent/rules/combat.md`
  - `.agent/rules/combat-math.md`
  - `.agent/rules/spells.md`
  - `.agent/skills/project-plan/SKILL.md`
  - `.agent/skills/test-design/SKILL.md`
  - `.agent/planning/split_tex_monoliths_reference.md` (`Status: Completed`)
- **Worker Gate:** `git status --short; git diff --stat`
- **Wave / Final Gate:** Prompt user to run `bin/cccompile` and `bin/omnicompile` in fish/WSL to confirm full PDF + HTML compilation.
- **Model:** `inherit`

- [ ] Update `.agent/rules/{feats,equipment,combat,combat-math,spells}.md` and `.agent/skills/{project-plan,test-design}/SKILL.md` so path pointers reference the new subfile directories (e.g., `comprehensive_codex/feats/`, `comprehensive_codex/equipment/weapons.tex`, `comprehensive_codex/combat/calculating_damage.tex`).
- [ ] Update `split_tex_monoliths_reference.md` `Status:` line to `Completed (<commit>)` and mark remaining checkboxes with `plan:check`.
- [ ] Report to user that LaTeX compilers are not on Windows PowerShell `PATH` and list `bin/cccompile` / `bin/omnicompile` as the final visual/compile smoke check.
