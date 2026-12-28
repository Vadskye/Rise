# Stage 5f-d: LaTeX List Fix, Lowering Fallthroughs, `functionsLike` Deltas & Attack/Debuff Core (`228` Spells)

> **Type:** Grounded sub-plan (Part 1 of 3) to parse the remaining `618` unparsed Stage `5f` spells of [rules_compiler_plan.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_plan.md). Followed by [rules_compiler_spells_e.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_spells_e.md) and [rules_compiler_spells_f.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_spells_f.md).
> **Companion Reference:** [rules_compiler_spells_rem_reference.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_spells_rem_reference.md) _(permanently retained shared ledger; omit from execution worker prompts by default)_.

---

## §0 Baseline, Session Protocol & Execution Plan

- **Verified `HEAD` (Rise):** `8ba5eda92` (`parse a few more spells`); working tree clean prior to these plan files.
- **Verified baseline gate:** `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` (in `typescript/`) → `eol` PASS (`527` LF), `feats-lock` PASS (`sha256=f68c42d9a830`), `typecheck` PASS (`0` errors), `lint` PASS (`0` errors, `0` warnings).
- **Live `5f` baseline:** `926` combat-relevant (`11` cantrips + `915` spells; `52` excluded); **`308/926` parsed** (`247` complete, `46` `unsupported_engine_gap`, `15` `unsupported:UNPARSED_CLAUSE`, **`618` failing**). Pure compiler modules: **`53`** (`skill_map.test.ts`).
- **Session & stop-and-flag rules:**
  - Never read or rewrite `creature.ts` or `sheet_worker.ts` whole.
  - Keep `src/compiler/` strictly pure and acyclic (`typescript/eslint.config.mjs`). Do **not** edit `src/combat/` or `src/abilities/mystic_spheres/*.ts`.
  - Keep every `parser/patterns/spell_*.ts` file `<= ~750L`; add cohesive new modules rather than bloating `spell_attacks_debuffs.ts` (`700L`), `spell_summons_niche.ts` (`724L`), or `spell_movement_polymorph.ts` (`650L`). Update `.agent/skills/rules-compiler/MODULE_MAP.md` and `src/compiler/skill_map.test.ts` in the same step whenever adding a module (`53 → 54 → 55`).
  - Never add duplicate-category `ESCAPE_HATCH_REGISTRY` entries (`MAX_ESCAPE_HATCHES = 2`).
  - Toggle checkboxes with `npm.cmd run plan:check`. Omit `*_reference.md` from execution worker prompts by default. Run `typecheck` before parallel `vitest` on schema/registry edits.
  - Workers return `<= 15` lines and never start Step `N+1`. Stop and flag if `HEAD`, a `§2` contract, or baseline diverges unexpectedly.

### Execution Plan (`Coordinator` vs. `Worker`)

Follow the **Mode** column strictly when invoked with `"Implement rules_compiler_spells_d.md"`:

- **`inline`:** Execute directly in this session; run the listed gate before advancing.
- **`subagent`:** Dispatch each step via `invoke_subagent` with only its checklist, listed `§2` contract section(s), and Worker Gate. Wait for completion, verify the gate, then start the next wave.

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1 | `subagent` | — | — | `inherit` | targeted + `typecheck,lint` |
| 2 | Step 2 | `subagent` | Wave 1 | — | `inherit` | targeted + `typecheck,lint` |
| 3 | Step 3 | `subagent` | Wave 2 | — | `inherit` | targeted + `typecheck,lint` |
| 4 | Step 4 | `subagent` | Wave 3 | — | `inherit` | targeted + `typecheck,lint` |
| 5 | Step 5 | `inline` | Wave 4 | — | `inherit` | full `npm.cmd run verify` |

---

## §1 Goal, Non-Goals & High-Level Design

### Goal

Fix the root-cause `\begin{...}`/`\end{...}` LaTeX list-environment leak in `normalize.ts` (`15` spells), eliminate all `15` parsed-but-`unsupported:UNPARSED_CLAUSE` lowering fallthroughs in `lower/action_lower.ts`, close all `22` base-passed `functionsLike` delta failures in `parser/functions_like_delta.ts`, and parse the `191` attack/strike/damage/debuff/bullet-tier clauses in the `5f-d` cohort (`228` spells total; `src/compiler/` pure modules `53 → 55`).

### Measurable Acceptance Criteria

1. `normalize.ts` strips `\begin{env}` and `\end{env}` (preserving inner list text) for `itemize`, `mdframeditemize`, and `mdframedraggeditemize` (leaving `raggeditemize` intact for `passive_stat_rules.ts:46`), while `sentence_segmenter.ts` strips `\beginraggeditemize`/`\endraggeditemize` on the active-ability path only; `audit:rules -- --corpus spell --unparsed` reports **`0` `\begin` or `\end` tokens** in any failing spell.
2. All `15` previously parsed-but-`unsupported:UNPARSED_CLAUSE` abilities (`3` cantrips + `12` spells) lower cleanly to `status: 'complete'` or an exact `CompileReasonCode` `unsupported_engine_gap` (`0` generic `unsupported:UNPARSED_CLAUSE` remain among parsed `5f` units).
3. All `22` base-passed `functionsLike` delta-only spells parse cleanly via `applyFunctionsLikeDeltas` (zero regression on the `13` maneuver `functionsLike` entries).
4. `spell_attack_variants.ts` (`53 → 54`) and `spell_debuff_riders.ts` (`54 → 55`) parse the `191` attack/strike/damage/debuff/LaTeX-tier spells with zero `activeAbilityRegistry` collisions and drop `audit:rules -- --corpus spell --unparsed` from `618` failing to **`<= 390` failing** (leaving the `5f-e` + `5f-f` cohorts).
5. `skill_map.test.ts` passes at **`55`** pure modules, `corpus.test.ts` ratchets `MIN_SPELLS_PARSED` and `MIN_COMPILED` upward, and full `npm.cmd run verify` passes.

### Non-Goals

- Zones/walls/barriers/dispel/breath/retaliation/healing (`5f-e`) and movement/time/creation/mental/long-tail (`5f-f`).
- Reclassifying `excluded_non_combat` spells in `combat_relevance_overrides.ts` (`5f-e` Step 4).
- Editing `src/combat/` simulation hooks or deleting legacy parsers (Stage `5h`).

---

## §2 Concrete Contracts

### §2.1 LaTeX List Environment Stripping (`normalize.ts` + `sentence_segmenter.ts`)

```ts
// normalize.ts — strip \begin{<env>} and \end{<env>} tags while KEEPING inner content.
// Intentionally omits `raggeditemize`: passive_stat_rules.ts:46 depends on
// `\beginraggeditemize ... \endraggeditemize` across 13 archetype choice lists.
export const NOOP_LIST_ENVIRONMENTS: ReadonlySet<string> = new Set([
  'itemize',
  'mdframeditemize',
  'mdframedraggeditemize',
]);
```

- Inside `expandMacros` (`normalize.ts:301-389`): when `macroName === 'begin' || macroName === 'end'`, read the balanced braced argument (`readBalancedBracedArg(text, afterStar)` after skipping spaces/tabs/newlines). If `arg` exists and `NOOP_LIST_ENVIRONMENTS.has(arg.content.trim())`, advance past any trailing optional `[...]` argument (LaTeX syntax places `[...]` *after* `{env}`), emit `' '`, and continue. Leave all other `\begin`/`\end` environments (including `raggeditemize`) passed through verbatim.
- Remove the 2 dead concatenated macro strings for `mdframedraggeditemize` (`beginmdframedraggeditemize`, `endmdframedraggeditemize`) from `NOOP_FORMATTING_MACROS` (`normalize.ts:193`), **keeping** `beginraggeditemize` and `endraggeditemize` for `passive_stat_rules.ts:46`.
- In `parser/sentence_segmenter.ts` (active-ability path only; never invoked by `passive_stat_rules.ts`), strip `\beginraggeditemize` and `\endraggeditemize` to `' '` before splitting sentences so `aqueous form`, `malleable body`, `soul of the phoenix`, and `shadowform` segment cleanly.

### §2.2 Closed `CompileReasonCode` Extensions & Exact Lowering Fallthrough Routing

Add `4` targeted closed variants to `CompileReasonCode` (`typescript/src/compiler/types.ts:23-38`) and matching variants to `SpellUnmodeledDomainKind` (`parser/patterns/shared.ts`); type `reasonByDomain` in `action_lower.ts:479-485` with `satisfies Record<SpellUnmodeledDomainKind, CompileReasonCode>`:

```ts
// types.ts — append to CompileReasonCode (existing variants unchanged)
  | 'MISSING_HOOK_DISPEL_SUPPRESS'
  | 'MISSING_HOOK_DAMAGE_REDUCTION'
  | 'MISSING_HOOK_RESOURCE_ECONOMY'
  | 'MISSING_HOOK_MODIFIER_RULE'

// parser/patterns/shared.ts — extend SpellUnmodeledDomainKind
  | 'dispel_suppress'
  | 'damage_reduction'
  | 'resource_economy'
  | 'modifier_rule'
```

Exact deterministic routing for all `15` previously parsed-but-`unsupported:UNPARSED_CLAUSE` units (before `action_lower.ts:493-498`):

| Units | Carrier / Fix | Exact Result |
| --- | --- | --- |
| `cantrip:feather fall`, `cantrip:aquatic freedom` | `unmodeledDomain: 'movement_mode'` | `unsupported_engine_gap` → `MISSING_HOOK_MOVEMENT_MODE` |
| `cantrip:crystal growth` (`cryomancy.ts:31`) | `unmodeledDomain: 'resource_economy'` | `unsupported_engine_gap` → `MISSING_HOOK_RESOURCE_ECONOMY` |
| `spell:wind screen`, `spell:greater wind screen` (`aeromancy.ts:124-136`) | `unmodeledDomain: 'modifier_rule'` | `unsupported_engine_gap` → `MISSING_HOOK_MODIFIER_RULE` |
| `spell:endure tribulation` (`channel_divinity.ts:100`), `spell:sudden jellification` (`polymorph.ts:678`), `spell:kinetic ablation` (`telekinesis.ts:95`) | `unmodeledDomain: 'damage_reduction'` | `unsupported_engine_gap` → `MISSING_HOOK_DAMAGE_REDUCTION` |
| `spell:daunting presence`, `spell:efficient daunting presence`, `spell:enduring fearsome aura`, `spell:intense fearsome aura` (`enchantment.ts:372,391,722,743`) | Scoped non-damage emanation reactive-attack flag/clause from `spell_summons_niche.ts:439` so `ability_clause_folder.ts` sets `acc.hasAttack = true` + `acc.defenses = item.defenses` **without** altering `case 'reactive_attack'` (`:306-307`) for damage-bearing buffs like `Fire Shield` (`ability_parser.test.ts:305-308`) | `lowerAttackAbility` → `status: 'complete'` |
| `spell:earthen anchor`, `spell:mass earthen anchor` (`terramancy.ts:230-248`) | `unmodeledDomain: 'modifier_rule'` | `unsupported_engine_gap` → `MISSING_HOOK_MODIFIER_RULE` |
| `spell:extra chain` (`electromancy.ts:48`, `spell_summons_niche.ts:291`) | `unmodeledDomain: 'modifier_rule'` | `unsupported_engine_gap` → `MISSING_HOOK_MODIFIER_RULE` |

---

## §3 Ordered Steps

### Step 1: Fix List Env Stripping, Add `4` Reason Codes & Close `15` Lowering Fallthroughs
- **Contracts:** `§2.1, §2.2`
- **Files:**
  - `typescript/src/compiler/normalize.ts`
  - `typescript/src/compiler/normalize.test.ts`
  - `typescript/src/compiler/parser/sentence_segmenter.ts`
  - `typescript/src/compiler/types.ts`
  - `typescript/src/compiler/parser/patterns/shared.ts`
  - `typescript/src/compiler/parser/ability_clause_folder.ts`
  - `typescript/src/compiler/parser/patterns/spell_summons_niche.ts`
  - `typescript/src/compiler/lower/action_lower.ts`
  - `typescript/src/compiler/lower/action_lower.test.ts`
  - `typescript/src/compiler/parser/ability_parser.test.ts`
  - `typescript/src/compiler/lower/archetype_passive_lower.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/normalize.test.ts src/compiler/parser/ability_parser.test.ts src/compiler/lower/action_lower.test.ts src/compiler/lower/archetype_passive_lower.test.ts src/scripts/audit_rules.test.ts`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [x] Implement `NOOP_LIST_ENVIRONMENTS` (`itemize`, `mdframeditemize`, `mdframedraggeditemize`) `\begin{...}`/`\end{...}` tag stripping in `normalize.ts` and active-ability-only `raggeditemize` stripping in `sentence_segmenter.ts` per `§2.1` (leaving `passive_stat_rules.ts:46` and `beginraggeditemize`/`endraggeditemize` in `NOOP_FORMATTING_MACROS` intact).
- [x] Add unit tests in `normalize.test.ts` proving all 3 stripped envs drop cleanly (incl. optional `[...]` after `{env}` and `'\n'` before `{`), `raggeditemize` remains intact in `normalize.ts` (and `archetype_passive_lower.test.ts` passes), and unknown `\begin{foo}` still passes through.
- [x] Add the `4` closed `CompileReasonCode` variants (`types.ts`) and `4` `SpellUnmodeledDomainKind` variants (`shared.ts`), add `satisfies Record<SpellUnmodeledDomainKind, CompileReasonCode>` to `reasonByDomain` (`action_lower.ts:479-485`), tag `spell_summons_niche.ts:291` (`extra chain`), add a scoped non-damage emanation flag for `spell_summons_niche.ts:439` in `ability_clause_folder.ts` (preserving `Fire Shield` in `ability_parser.test.ts:305-308`), and route all `15` previously parsed-but-`unsupported:UNPARSED_CLAUSE` units deterministically per `§2.2`.
- [x] Add unit tests in `action_lower.test.ts` covering every row of the `§2.2` table (`0` generic `unsupported:UNPARSED_CLAUSE` remain among parsed `5f` units).

### Step 2: Close All `22` Base-Passed `functionsLike` Delta Failures
- **Contracts:** `None`
- **Files:**
  - `typescript/src/compiler/parser/functions_like_delta.ts`
  - `typescript/src/compiler/parser/functions_like_delta.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/parser/functions_like_delta.test.ts src/compiler/corpus.test.ts`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [x] Run `npm.cmd run audit:rules -- --corpus spell --unparsed --limit 700 --out $env:TEMP/rise_5fd_deltas.txt` and inspect all `22` base-passed deltas (`intense wind tunnel`, `massive wall of water`, `mighty light of divinity`, `mighty frightening condemnation`, `mighty unstable aging`, `mass mind blank`, `amnesiac charm`, `mighty psionic blast`, `blade perimeter`, `mystic bridge`, `massive mystic barrier`, `invulnerable barrier`, `massive wall of light`, `inescapable ignition`, `massive pyrohemia`, `visions of omnipresent doom`, `sturdy wall of force`, `massive wall of force`, `deep earthen anchor`, `massive wall of stone`, `massive wall of thorns`, `mighty lifesteal`).
- [x] Extend `applyFunctionsLikeDeltas` / `tryApplySpellDelta` to split multi-sentence `"In addition, ..."` deltas deterministically and handle: damage-increase + injury-condition riders, push-distance increases (with crit distance), wall area/range/HP/defense/orientation deltas, accuracy/condition overrides, target-scope/mass-area deltas, and healing-increase deltas.
- [x] Add negative/reject tests confirming unknown delta prose still fails closed with `UNPARSED_CLAUSE`, plus positive tests for representative multi-sentence deltas and all `13` maneuver `functionsLike` entries staying intact.

### Step 3: Spell Attack Targeting, Weapon-Strike & Crit/Injury Variants (`53 → 54`)
- **Contracts:** `None`
- **Files:**
  - `typescript/src/compiler/parser/patterns/spell_attack_variants.ts` [new]
  - `typescript/src/compiler/parser/patterns/shared.ts`
  - `typescript/src/compiler/parser/clause_patterns.ts`
  - `typescript/src/compiler/parser/spell_attack_variants.test.ts` [new]
  - `.agent/skills/rules-compiler/MODULE_MAP.md`
  - `typescript/src/compiler/skill_map.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/parser/spell_attack_variants.test.ts src/compiler/skill_map.test.ts`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [x] Inspect remaining `5f-d` attack/strike failures via `npm.cmd run audit:rules -- --corpus spell --unparsed --cluster --min-count 2 --terms "make an attack,strike,critical hit,on injury,accuracy bonus" --limit 80`.
- [x] Create `spell_attack_variants.ts` with declarative patterns covering: size/grounded/target-count attack headers (`against up to N <size> or smaller creatures`, `vs. <def> and <def> against everything in the area that is grounded`), `mundane strike` / `Sweeping (N)` / weapon-tag / reroll / `touch a creature with a free hand` follow-up attacks, `accuracy bonus equal to ...`, and `Critical hit:` / `On injury` / `If the target is injured` riders.
- [x] Register `SPELL_ATTACK_VARIANT_PATTERNS` in `activeAbilityRegistry`, update `MODULE_MAP.md` and `skill_map.test.ts` (`53 → 54`), and verify zero pattern collisions.
- [x] Add unit tests (including negative/reject checks for malformed attack clauses and parameter invariance on `damage` / `area` / `range`).

### Step 4: Spell Debuff Riders, DoTs, Multipliers & LaTeX Tier Lists (`54 → 55`)
- **Contracts:** `None`
- **Files:**
  - `typescript/src/compiler/parser/patterns/spell_debuff_riders.ts` [new]
  - `typescript/src/compiler/parser/patterns/shared.ts`
  - `typescript/src/compiler/parser/clause_patterns.ts`
  - `typescript/src/compiler/parser/spell_debuff_riders.test.ts` [new]
  - `.agent/skills/rules-compiler/MODULE_MAP.md`
  - `typescript/src/compiler/skill_map.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/parser/spell_debuff_riders.test.ts src/compiler/skill_map.test.ts`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [x] Inspect the `15` unstripped-LaTeX spells (`building tempest`, `greater building tempest`, `aqueous form`, `personal aquarium`, `sturdy personal aquarium`, `liquifying grasp`, `liquify`, `rising tide`, `greater rising tide`, `icecraft`, `charge up`, `greater charge up`, `malleable body`, `soul of the phoenix`, `shadowform`) now that Step 1 strips list tags.
- [x] Create `spell_debuff_riders.ts` covering: `Never:` / `Once:` / `2 or more times:` tiered sustain escalation sentences, `"This has the following effects:"` bullet effect blocks, `briefly burns for <dice> ...`, `Double damage, and ...` / `Triple damage, and ...`, and recurring condition-rider sentences (`dazed`, `slowed`, `blinded`, `dazzled`, `deafened`, `panicked`, `frightened`, `goaded`, `honed`, `primed`, `focused`, `shielded`, `braced`, `steeled`, `empowered`, `maximized`, `fortified`).
- [x] Register `SPELL_DEBUFF_RIDER_PATTERNS` in `activeAbilityRegistry`, update `MODULE_MAP.md` and `skill_map.test.ts` (`54 → 55`), and add unit tests covering tiered lists, burn DoTs, and condition riders.

### Step 5: Ratchet Bump, Audit Dump & Full Gate
- **Contracts:** `None`
- **Files:**
  - `typescript/src/compiler/corpus.test.ts`
  - `.agent/planning/rules_compiler_plan.md`
  - `.agent/planning/rules_compiler_spells_rem_reference.md`
  - `.agent/planning/rules_compiler_spells_d.md`
- **Worker Gate:** `npm.cmd run verify`
- **Wave / Final Gate:** Full `npm.cmd run verify` (once)
- **Model:** `inherit`

- [x] Run `npm.cmd run audit:rules -- --corpus spell --unparsed --cluster --min-count 2 --limit 500 --out $env:TEMP/rise_5fd_remaining.txt` and record exact counts (`parsed`, `failed`, `complete`, `unsupported_engine_gap`, `unsupported:UNPARSED_CLAUSE` === `0`).
- [x] Verify **`0` `\begin`/`\end` list tokens** remain in failing spells (after `sentence_segmenter.ts` strips `raggeditemize` for active abilities) and **`0` base-passed `functionsLike` delta failures** remain.
- [x] Raise `MIN_SPELLS_PARSED` and `MIN_COMPILED` in `corpus.test.ts` to exact verified floors (keep `MAX_ESCAPE_HATCHES = 2`), **and lock `unsupported === 0` among parsed `5f` cantrips/spells right here in `corpus.test.ts`**.
- [x] Update `rules_compiler_plan.md` §0 `5f` row counts, update `rules_compiler_spells_rem_reference.md` status note, flip completed checkboxes via `npm.cmd run plan:check`, and run full `npm.cmd run verify`.
