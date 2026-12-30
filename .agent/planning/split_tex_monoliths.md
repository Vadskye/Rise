# Split Monolithic Codex `.tex` Chapters into Subfolders

> Companion evidence & grounding ledger: [`split_tex_monoliths_reference.md`](split_tex_monoliths_reference.md) _(do not pass to execution workers unless debugging a contract)_.

## §0 Baseline, Session Protocol & Execution Plan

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

| Wave | Step(s)                | Mode       | Depends On | Disjoint?       | Model     | Gate                                                                     |
| ---- | ---------------------- | ---------- | ---------- | --------------- | --------- | ------------------------------------------------------------------------ |
| 1    | Steps 1, 2, 3, 4, 5, 6 | `parallel` | —          | Yes (0 overlap) | `flash`   | workers: `lint:latex` on own chapter + subfiles                          |
| 2    | Step 7                 | `inline`   | Wave 1     | —               | `inherit` | `lint:latex` on touched `html_book/` wrappers                            |
| 2    | Step 8                 | `inline`   | Step 7     | —               | `inherit` | `extract:*`, 0-diff `*.generated.ts`, targeted vitest + `typecheck`      |
| 3    | Step 9                 | `inline`   | Step 8     | —               | `inherit` | `git status` + `git diff --stat` + manual `cccompile`/`omnicompile` note |

---

## §1 Goal, Non-Goals & High-Level Design

**Goal:** Split the 6 handwritten `comprehensive_codex/*.tex` monoliths that are `>= 700` lines (`Feats.tex`, `Combat.tex`, `Equipment.tex`, `Skills.tex`, `UncommonSpecies.tex`, `OptionalRules.tex`) into subfolder subfiles matching the exact pattern of `comprehensive_codex/Characters.tex` and `comprehensive_codex/Adventuring.tex`, plus matching `html_book/<Chapter>.tex` wrappers.

**Acceptance Criteria:**

1. All 6 `comprehensive_codex/<Chapter>.tex` files become thin `\chapter{...}` + `\input{<subfolder>/<subfile>.tex}` manifests (`<= 45` lines each).
2. All 6 `html_book/<Chapter>.tex` wrappers exist with `% Keep in sync with comprehensive_codex/<Chapter>.tex` and `../comprehensive_codex/<subfolder>/<subfile>.tex` paths, and `html_book/Omnibook.tex` + `html_book/rise.tex` point to `\input{<Chapter>}`.
3. Concatenating each chapter's intro + subfiles preserves every rule block verbatim (zero dropped/duplicated entries; `Equipment`, `Combat`, `UncommonSpecies`, and `OptionalRules` stay in exact `HEAD` order, while `Skills` and `Feats` are reordered by parent attribute and feat category with new `\section` / `\subsection` group headings).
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
    path.join(REPO_ROOT, "comprehensive_codex", "feats", "general_feats.tex"),
    path.join(REPO_ROOT, "comprehensive_codex", "feats", "casting_feats.tex"),
    path.join(
      REPO_ROOT,
      "comprehensive_codex",
      "feats",
      "sphere_focus_feats.tex",
    ),
    path.join(REPO_ROOT, "comprehensive_codex", "feats", "combat_feats.tex"),
    path.join(REPO_ROOT, "comprehensive_codex", "feats", "skill_feats.tex"),
  ],
  generatedTsPath: path.join(TS_ROOT, "src", "generated", "feats.generated.ts"),
  lockJsonPath: path.join(TS_ROOT, "src", "generated", "feats.lock.json"),
};

export function readFeatsSource(paths: ExtractPaths): string {
  return paths.featsTexPaths
    .map((filePath) => normalizeLineEndings(fs.readFileSync(filePath, "utf8")))
    .join("\n");
}
```

Update `parseFeatsTex` to sort parsed feats deterministically by ASCII `name` (`a.name < b.name ? -1 : a.name > b.name ? 1 : 0`) so reordering `Feats.tex` by category keeps `feats.generated.ts` byte-identical to `HEAD`. Update `checkFeatsLock` and `writeExtractedFeats` to call `readFeatsSource(paths)` instead of `fs.readFileSync(paths.featsTexPath, 'utf8')`. Update `extract_feats.test.ts` lines 247, 267, 294 to use `featsTexPaths: [...]` and `readFeatsSource(DEFAULT_PATHS)`.

### §2.3 `typescript/src/scripts/extract_materials.ts` Contract

Keep `ExtractMaterialsPaths` unchanged; update `DEFAULT_MATERIALS_PATHS`:

```ts
export const DEFAULT_MATERIALS_PATHS: ExtractMaterialsPaths = {
  equipmentTexPath: path.join(
    REPO_ROOT,
    "comprehensive_codex",
    "equipment",
    "weapon_special_materials.tex",
  ),
  featsTexPath: path.join(
    REPO_ROOT,
    "comprehensive_codex",
    "feats",
    "general_feats.tex",
  ),
  generatedTsPath: path.join(
    TS_ROOT,
    "src",
    "generated",
    "materials.generated.ts",
  ),
  lockJsonPath: path.join(TS_ROOT, "src", "generated", "materials.lock.json"),
};
```

In `parseMaterialsTex(equipmentContent: string)`, handle the standalone subfile (no trailing `\sectiongraphic*{Armor}`):

```ts
const startIdx = stripped.indexOf(startMarker);
if (startIdx < 0) {
  throw new Error(
    "Could not locate Weapon Special Materials section in Equipment.tex.",
  );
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

- [x] Keep L1–4 in `comprehensive_codex/Equipment.tex` and add `\input{equipment/...}` for the 7 subfiles in order:
  - `wealth_and_item_ranks.tex`: L5–113 (`\section{Wealth and Item Ranks}` through end of Typical Wealth Acquisition)
  - `using_items.tex`: L114–224 (`\section{Using Items}` through end of Removing Magic Items)
  - `weapons.tex`: L225–698 (`\sectiongraphic*{Weapons}` through end of Individual Weapon Descriptions)
  - `weapon_special_materials.tex`: L699–817 (`\subsection{Weapon Special Materials}` through `\newpage` before Armor)
  - `armor.tex`: L818–1078 (`\sectiongraphic*{Armor}` through end of Individual Armor Descriptions)
  - `tools_and_consumables.tex`: L1079–1125 (`\section{Tools, Goods, and Mounts}` + `\section{Consumables}`)
  - `magic_items.tex`: L1126–1230 (`\section{Magic Weapons}` through end of file, incl. Magic Armor, Magic Apparel, Magic Implements)
- [x] Create `html_book/Equipment.tex` per `§2.1`.
- [x] Run Worker Gate.

### Step 2: Split `Combat.tex` into `combat/`

- **Contracts:** `§2.1`
- **Files:**
  - `comprehensive_codex/Combat.tex` (1,344 lines → thin manifest)
  - `comprehensive_codex/combat/{making_attacks,calculating_damage,taking_damage,combat_time,movement,strikes,universal_combat_abilities,vision_and_light,obstacles_and_cover,awareness_and_surprise,special_combat_rules,using_abilities,ability_durations}.tex` [new]
  - `html_book/Combat.tex` [new]
- **Worker Gate:** `Set-Location typescript; npm.cmd run lint:latex -- ../comprehensive_codex/Combat.tex ../comprehensive_codex/combat/ ../html_book/Combat.tex`
- **Wave / Final Gate:** Covered in Wave 2 (Step 7)
- **Model:** `flash`

- [x] Keep L1–2 (`\chapter{Combat}\label{Combat}` + blank) in `comprehensive_codex/Combat.tex` and add `\input{combat/...}` for the 13 subfiles in order:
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
- [x] Create `html_book/Combat.tex` per `§2.1`.
- [x] Run Worker Gate.

### Step 3: Reorder & Split `Skills.tex` by Parent Attribute into `skills/`

- **Contracts:** `§2.1`
- **Files:**
  - `comprehensive_codex/Skills.tex` (1,177 lines → thin manifest)
  - `comprehensive_codex/skills/{skill_overview,strength_skills,dexterity_skills,constitution_skills,intelligence_skills,perception_skills,other_skills}.tex` [new]
  - `html_book/Skills.tex` [new]
- **Worker Gate:** `Set-Location typescript; npm.cmd run lint:latex -- ../comprehensive_codex/Skills.tex ../comprehensive_codex/skills/ ../html_book/Skills.tex`
- **Wave / Final Gate:** Covered in Wave 2 (Step 7)
- **Model:** `flash`

- [x] Keep L1–5 in `comprehensive_codex/Skills.tex` and add `\input{skills/...}` for the 7 subfiles in attribute order (add a `\section{...}` heading at the top of each category file; keep skills alphabetical inside each group and preserve every `\skill{...}` body verbatim):
  - `skill_overview.tex`: L6–71 (`\section{Skill Overview}` through end of Improvising)
  - `strength_skills.tex`: `\section{Strength-Based Skills}` + `Athletics` (L72–139), `Might` (L698–719)
  - `dexterity_skills.tex`: `\section{Dexterity-Based Skills}` + `Flexibility` (L577–605), `Poise` (L864–965), `Sleight of Hand` (L996–1030), `Stealth` (L1049–1099)
  - `constitution_skills.tex`: `\section{Constitution-Based Skills}` + `Endurance` (L515–576)
  - `intelligence_skills.tex`: `\section{Intelligence-Based Skills}` + `Analysis` (L140–168), `Craft` (L216–315), `Devices` (L425–473), `Disguise` (L474–514), `Knowledge` (L628–668), `Medicine` (L669–697)
  - `perception_skills.tex`: `\section{Perception-Based Skills}` + `Awareness` (L169–215), `Creature Handling` (L316–395), `Deception` (L396–424), `Persuasion` (L779–863), `Social Insight` (L1031–1048), `Survival` (L1100–1177)
  - `other_skills.tex`: `\section{Other Skills}` + `Intimidate` (L606–627), `Perform` (L720–778), `Profession` (L966–995) — all three have parent attribute `Varies`
- [x] Verify all 22 `\skill{` entries appear exactly once across `skills/*.tex`.
- [x] Create `html_book/Skills.tex` per `§2.1`.
- [x] Run Worker Gate.

### Step 4: Reorder & Split `Feats.tex` by Category into `feats/`

- **Contracts:** `§2.1`
- **Files:**
  - `comprehensive_codex/Feats.tex` (2,535 lines → thin manifest)
  - `comprehensive_codex/feats/{gaining_feats,feat_mechanics,general_feats,casting_feats,sphere_focus_feats,combat_feats,skill_feats,other_feat_rules}.tex` [new]
  - `html_book/Feats.tex` [new]
- **Worker Gate:** `Set-Location typescript; npm.cmd run lint:latex -- ../comprehensive_codex/Feats.tex ../comprehensive_codex/feats/ ../html_book/Feats.tex`
- **Wave / Final Gate:** Covered in Wave 2 (Steps 7–8)
- **Model:** `flash`

- [x] Keep L1–6 in `comprehensive_codex/Feats.tex` and add `\input{feats/...}` for the 8 subfiles in category order (place `\section{Feat Descriptions}` in `comprehensive_codex/Feats.tex` and `html_book/Feats.tex` between `feat_mechanics.tex` and `general_feats.tex`, and start each category file with `\subsection{...}` so the book itself is grouped by category):
  - `gaining_feats.tex`: L7–71 (`\section{Gaining Feats}`)
  - `feat_mechanics.tex`: L72–213 (`\section{Feat Mechanics}` incl. `longtable` index)
  - `general_feats.tex`: `\subsection{General Feats}` + all 17 `General`/`General, Magical` feats + 3 `Ancestry`/`Ancestry, Magical` feats (**20 active**, **includes `Draconic Ancestry` & `Dragon Types` table**) + 2 commented (`Fatesealed`, `Herbalist`)
  - `casting_feats.tex`: `\subsection{Casting Feats}` + all 7 non-Sphere-Focus `Casting, Magical` feats + 2 `Magical, Spell` feats (**9 active**: `Blood Magic`, `Boongiver`, `Mental Magic`, `Mystic Archer`, `Mystic Synthesist`, `Prepared Spellcasting`, `Spellsword`, `Twinhand Spellcaster`, `Wardweaver`)
  - `sphere_focus_feats.tex`: all 21 `Sphere Focus:*` (`Casting, Magical`) feats (L1770–2268), continuing `\subsection{Casting Feats}` without adding a competing heading
  - `combat_feats.tex`: `\subsection{Combat Feats}` + all 19 `Combat`/`Combat, Magical` feats
  - `skill_feats.tex`: `\subsection{Skill Feats}` + all 20 `Skill` feats
  - `other_feat_rules.tex`: L2532–2535 (`\section{Other Feat Rules}`)
- [x] Keep feats alphabetical within each category file and preserve every `\begin{(magical)?feat}...\end{(magical)?feat}` block verbatim.
- [x] Verify active feat count across the 5 description files sums to exactly **89** (`20 + 9 + 21 + 19 + 20`).
- [x] Create `html_book/Feats.tex` per `§2.1`.
- [x] Run Worker Gate.

### Step 5: Split `UncommonSpecies.tex` into `uncommon_species/`

- **Contracts:** `§2.1`
- **Files:**
  - `comprehensive_codex/UncommonSpecies.tex` (804 lines → thin manifest)
  - `comprehensive_codex/uncommon_species/{species_a_d,species_dr_h,species_i_s,species_t_v}.tex` [new]
  - `html_book/UncommonSpecies.tex` [new]
- **Worker Gate:** `Set-Location typescript; npm.cmd run lint:latex -- ../comprehensive_codex/UncommonSpecies.tex ../comprehensive_codex/uncommon_species/ ../html_book/UncommonSpecies.tex`
- **Wave / Final Gate:** Covered in Wave 2 (Step 7)
- **Model:** `flash`

- [x] Keep L1–2 (`\chapter{Uncommon Species}\label{Uncommon Species}` + blank) in `comprehensive_codex/UncommonSpecies.tex` and add `\input{uncommon_species/...}` for the 4 subfiles in order:
  - `species_a_d.tex`: L3–232 (`Animal Hybrid`, `Automaton`, `Awakened Animal`, `Catfolk`, `Changeling`, `Chimera`, `Dragon`)
  - `species_dr_h.tex`: L233–373 (`Drow`, `Dryaidi`, `Eladrin`, `Harpy`)
  - `species_i_s.tex`: L374–683 (`Incarnation`, `Kit`, `Naiadi`, `Oozeborn`, `Sapling`, `Tiefling`)
  - `species_t_v.tex`: L684–804 (`Troll`, `Vampire`)
- [x] Create `html_book/UncommonSpecies.tex` per `§2.1`.
- [x] Run Worker Gate.

### Step 6: Split `OptionalRules.tex` into `optional_rules/`

- **Contracts:** `§2.1`
- **Files:**
  - `comprehensive_codex/OptionalRules.tex` (718 lines → thin manifest)
  - `comprehensive_codex/optional_rules/{attributes,epic_fates,classes,alternate_play_styles}.tex` [new]
  - `html_book/OptionalRules.tex` [new]
- **Worker Gate:** `Set-Location typescript; npm.cmd run lint:latex -- ../comprehensive_codex/OptionalRules.tex ../comprehensive_codex/optional_rules/ ../html_book/OptionalRules.tex`
- **Wave / Final Gate:** Covered in Wave 2 (Step 7)
- **Model:** `flash`

- [x] Keep L1–6 in `comprehensive_codex/OptionalRules.tex` and add `\input{optional_rules/...}` for the 4 subfiles in order:
  - `attributes.tex`: L7–64 (`\section{Attributes}`)
  - `epic_fates.tex`: L65–473 (`\section{Epic Fates}`)
  - `classes.tex`: L474–527 (`\section{Classes}`)
  - `alternate_play_styles.tex`: L528–718 (`\section{Alternate Play Styles}`)
- [x] Create `html_book/OptionalRules.tex` per `§2.1`.
- [x] Run Worker Gate.

### Step 7: Wire `html_book/` Entrypoints to New Wrappers

- **Contracts:** `§2.1`
- **Files:**
  - `html_book/Omnibook.tex`
  - `html_book/rise.tex`
- **Worker Gate:** `Set-Location typescript; npm.cmd run lint:latex -- ../html_book/Omnibook.tex ../html_book/rise.tex`
- **Wave / Final Gate:** None (proceed to Step 8)
- **Model:** `inherit`

- [x] In both `html_book/Omnibook.tex` and `html_book/rise.tex`, replace `\input{../comprehensive_codex/<Chapter>}` with `\input{<Chapter>}` for all 6 chapters: `Combat`, `Skills`, `Equipment`, `Feats`, `OptionalRules`, `UncommonSpecies`.
- [x] Confirm negative `rg` gate returns 0 matches:
      `rg -n '\.\./comprehensive_codex/(Combat|Skills|Equipment|Feats|OptionalRules|UncommonSpecies)\}' html_book/Omnibook.tex html_book/rise.tex`
- [x] Run Worker Gate.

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

- [x] Update `extract_feats.ts` per `§2.2` (`featsTexPaths`, `readFeatsSource`, `checkFeatsLock`, `writeExtractedFeats`).
- [x] Update `extract_feats.test.ts` (temp fixture `featsTexPaths` + corpus gate `readFeatsSource(DEFAULT_PATHS)`).
- [x] Update `extract_materials.ts` per `§2.3` (`DEFAULT_MATERIALS_PATHS` + `armorIdx` fallback in `parseMaterialsTex`).
- [x] Re-run `npm.cmd run extract:feats` and `npm.cmd run extract:materials` to update `feats.lock.json` and `materials.lock.json`.
- [x] Run Worker Gate and confirm `feats.generated.ts` and `materials.generated.ts` are byte-identical to `HEAD`.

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

- [x] Update `.agent/rules/{feats,equipment,combat,combat-math,spells}.md` and `.agent/skills/{project-plan,test-design}/SKILL.md` so path pointers reference the new subfile directories (e.g., `comprehensive_codex/feats/`, `comprehensive_codex/equipment/weapons.tex`, `comprehensive_codex/combat/calculating_damage.tex`).
- [x] Update `split_tex_monoliths_reference.md` `Status:` line to `Completed (<commit>)` and mark remaining checkboxes with `plan:check`.
- [x] Report to user that LaTeX compilers are not on Windows PowerShell `PATH` and list `bin/cccompile` / `bin/omnicompile` as the final visual/compile smoke check.
