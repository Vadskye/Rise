# Stage 5g-2a: Caster/Hybrid Archetypes (`30`) & `\parhead` Sub-Choices (`8`)

> **Type:** Grounded sub-plan (Part 2a of Stage `5g`) of [rules_compiler_plan.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_plan.md).
> **Companion Reference:** [rules_compiler_archetypes_feats_reference.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_archetypes_feats_reference.md) _(shared ledger for `5g-1`/`5g-2a`/`5g-2b`/`5g-3`; omit from execution worker prompts by default)_.

---

## §0 Baseline, Session Protocol & Execution Plan

- **Verified `HEAD` (Rise):** `a7fa48dbc` (`minimize module map`). Working tree: clean prior to adding draft `5g-2a/2b/3` plans and updating `reference.md`.
- **Verified baseline gate (`npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` in `typescript/`):**
  - `eol`: PASS (`518` LF files) | `feats-lock`: PASS (`89`/`428`/`32`, `sha256=f68c42d9a830`) | `typecheck`: PASS (`0` errors) | `lint`: PASS (`0` errors, `0` warnings).
- **Live `5g-2a` baseline (`a7fa48dbc`):**
  - `30` caster/hybrid archetypes across `6` files (`cleric.ts`, `druid.ts`, `paladin.ts`, `sorcerer.ts`, `votive.ts`, `wizard.ts`) = **`197`** `RankAbility` rows (`79` ok, **`118`** fail). `6` are already in `STAGE_5C_ARCHETYPES`: `ArcaneScholar`, `ClericDivineMagic`, `DivineSpellMastery`, `DomainInfluence`, `SchoolSpecialist`, `WizardArcaneMagic`.
  - **`8`** combat-relevant `\parhead` sub-choice headers (`owner: '5g'` in `combat_relevance_overrides.ts`): `4` `ArcaneScholar`, `3` `CovenantKeeper`, `1` `Alchemist`.
  - **`31`** embedded ability instances: **`28`** new slugs (explicitly deferred post-`5f-b` per user decision) + **`3`** already-handled `5c` instances (`contingency` at `wizard.ts:251–277`, `mage_armor` at `wizard.ts:165–182` and `sorcerer.ts:35–52`).
  - Unmapped macros & table envs in `5g-2a`: `\trefnp`, `\columncaption` (`UNWRAP_FORMATTING_MACROS`), `\lcol`, `\columnwidth`, `\textwidth` (`NOOP_FORMATTING_MACROS`), plus `\begin{columntable}...\end{columntable}` / `\begin{dtabularx}...\end{dtabularx}` (`DraconicMagic:1:Draconic Bloodline:0`, `WildMagic:1:Wildspell:0`).
  - Pure compiler modules under `src/compiler/`: **`52`** (`skill_map.test.ts` checks `MODULE_MAP.md`).
- **Session & stop-and-flag rules:**
  - Never read/rewrite `creature.ts` or `sheet_worker.ts` whole; use `rg -n` + bounded slices.
  - Keep all `src/compiler/` modules strictly pure and acyclic (`typescript/eslint.config.mjs:75–148`).
  - Do **not** split `passive_stat_rules.ts` (`579L`) or `passive_feat_rules.ts` (`613L`) — append declarative rule tables directly in place.
  - Do **not** edit `src/classes/archetypes/*.ts`, `martial_parity.test.ts`, `martial_parity_drift.ts`, `augment_lower.ts`, or `src/combat/`.
  - Do **not** delete `*Modifiers()`, `parse_attack_effect.ts`, or `parse_archetype_active_ability.ts` (Stage `5h`).
  - Update `Rise/.agent/skills/rules-compiler/MODULE_MAP.md` and `src/compiler/skill_map.test.ts` (`52 → 53`) in the exact step adding `archetype_subchoice_lower.ts`.
  - Toggle checkboxes via `npm.cmd run plan:check`; omit `*_reference.md` from execution worker prompts; workers return `<= 15` lines and never start Step `N+1`.
  - Stop and flag if `HEAD`, a `§2` contract, or a baseline count diverges unexpectedly.

### Execution Plan (`Coordinator` vs. `Worker`)

- **Mode:** Sequential **`subagent`** (`Model: inherit`) across Steps 1–4 (shared `passive_stat_rules.ts` and `archetype_passive_lower.ts` prevent safe parallel writes). Step 5 runs directly in the **`coordinator`** (tiny ratchet edit + the **single** full `npm.cmd run verify` run — avoids a 5th subagent cold start).

| Wave | Step | Title | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 1 | Macros, `5g-2a` Deferred Embedded Slugs & `archetype_subchoice_lower.ts` (`52 → 53`) | `subagent` | — | — | `inherit` | targeted + `typecheck,lint,eol` |
| 2 | 2 | Caster/Hybrid Rules Batch A (`cleric`, `paladin`, `votive`: `92` rows) | `subagent` | Wave 1 | — | `inherit` | targeted + `typecheck,lint` |
| 3 | 3 | Caster/Hybrid Rules Batch B (`druid`, `sorcerer`, `wizard`: `105` rows) | `subagent` | Wave 2 | — | `inherit` | targeted + `typecheck,lint` |
| 4 | 4 | Rank `1–7` Dual-Staging-`Creature` Caster Parity Suite (`30 × 7 = 210`) | `subagent` | Wave 3 | — | `inherit` | targeted + `typecheck,lint` |
| 5 | 5 | Ratchet Update & `5g-2a` Exit Gate | `coordinator` | Wave 4 | — | — | full `npm.cmd run verify` (once) |

---

## §1 Goal, Non-Goals & High-Level Design

### Goal

Compile all **`197`** `RankAbility` rows across the **`30` caster/hybrid archetypes** (`0` `UNPARSED_CLAUSE`), add dedicated pure module **`archetype_subchoice_lower.ts`** (`compileArchetypeSubChoice()`) covering all **`8`** `5g`-owned `\parhead` sub-choice headers, defer all **`28`** new embedded ability instances cleanly until post-`5f-b` (keeping `contingency` and `mage_armor` ×2 on `5c` paths), and verify static stat parity across **`30 × 7 = 210`** dual-staging-`Creature` comparisons against `*Modifiers()` with an explicit `.tex`-wins drift allowlist.

### Measurable Acceptance Criteria

1. `normalize.ts` handles the `5` unmapped table/layout macros (`\lcol`, `\columncaption`, `\columnwidth`, `\trefnp`, `\textwidth`), and `embedded_action_lower.ts` explicitly defers all **`28`** new `5g-2a` embedded slugs as `unsupported_engine_gap` (`UNPARSED_CLAUSE`, note citing post-`5f-b` deferral) without affecting `5c` (`contingency`, `mage_armor` ×2) or `5g-1` (`52` slugs).
2. `src/compiler/lower/archetype_subchoice_lower.ts` (`52 → 53` pure modules, synced in `MODULE_MAP.md` and `skill_map.test.ts`) compiles all **`8/8`** `5g`-owned `\parhead` sub-choice headers strictly `complete` via `compileArchetypeSubChoice()`.
3. All **`197/197`** `RankAbility` rows across `STAGE_5G2A_ARCHETYPES` (`30` archetypes) compile with `0` `UNPARSED_CLAUSE` (`passive_stat_rules.ts` extended via declarative rule tables; no new files beyond `archetype_subchoice_lower.ts`).
4. `src/builds/caster_parity.test.ts` runs **`30 × 7 = 210`** dual-staging-`Creature` comparisons (plus explicit `initiative` checks outside `diffCreatures()`), matching `caster_parity_drift.ts` with `0` unlisted diffs and `0` stale rows.
5. `corpus.test.ts` pins `MIN_CASTER_ARCHETYPE_ROWS = 197`, `MIN_ARCHETYPE_SUBCHOICES = 8`, and raises `MIN_COMPILED` to the live verified count; **one** full `npm.cmd run verify` passes.

### Non-Goals

- Compiling the **`28`** new `5g-2a` embedded ability blocks (deferred to a single post-`5f-b` pass).
- `5g-2b` (`37` feats), `5g-3` (`10` uncommon species), `5f-b` (spells), or `5h` (unifying `STAGE_*` sets, wiring `compileArchetypeSubChoice()` into `build_loader.ts`, retiring `*Modifiers()`).
- Modifying `augment_lower.ts`, `martial_parity.test.ts`, `martial_parity_drift.ts`, `src/combat/`, or `src/classes/archetypes/*.ts`.

### Design Rationale ("Why")

- **Separate `archetype_subchoice_lower.ts` (`compileArchetypeSubChoice()`):** Keeps `augment_lower.ts` strictly for the `51` rank-scaling augments and avoids the misleading "non-augment" label.
- **Explicit single-source deferred embedded list:** Export `STAGE_5G2A_DEFERRED_SLUGS` once from `embedded_action_lower.ts` and import it in `archetype_passive_lower.ts` (zero slug duplication, preserves acyclic DAG). Guarantees surrounding passive prose on all `197` rows compiles strictly without dropping embedded block identities or duplicating `5f-b` spell/sustain/attune work.
- **Appending declarative tables to `passive_stat_rules.ts`:** Per user choice, minimizes module-map churn (only `52 → 53`). Mitigate growth (~579L → ~850–1,000L) by preferring reusable `parseStatBonuses` regexes over one-off table rows and grouping `ARCHETYPE_PASSIVE_TABLE` additions by archetype file with section comments.
- **Separate `caster_parity.test.ts`:** Preserves `5g-1`'s `175` martial parity checks untouched. (Note: extracting the shared dual-staging parity harness can wait for `5g-3`/`5h` so `martial_parity.test.ts` stays frozen here.)

### Risks & Mitigations

- **`mage_armor` in non-`5c` caster archetypes:** `archetype_passive_lower.ts:237–253` requires an `optional_shield_armor` payload whenever `slug === 'mage_armor'`. Only `sorcerer.ts:35–52` (`SorcererArcaneMagic`) is new in `5g-2a` (`wizard.ts:165–182` is already `5c`; legacy `sorcerer.ts:468–475` shares `wizard.ts:612–621`'s `+2` durability bug — `.tex` says `+1`). Verify `sorcerer` emits `optional_shield_armor` in Step 3.
- **Global `ARCHETYPE_PASSIVE_TABLE` key collisions & shadowing:** `ARCHETYPE_PASSIVE_TABLE` is keyed solely by `name.trim().toLowerCase()` (no `archetypeId` namespace), and `passive_parser.ts` runs `detectChoiceContainer` / `detectNonCombatAccess` *before* `classifyArchetypePassive`. Check for lowercase name collisions before adding entries and verify no classifier shadows them.
- **Table/choice prose (`Draconic Bloodline`, `Wildspell`, `Domain`, `Totem`/`Aspect`):** Use `pending_choice` / `non_combat_access` markers cleanly rather than inventing arbitrary default choices; log any `*Modifiers()` hardcode diffs in `caster_parity_drift.ts` as `.tex`-wins.
- **No `5f-b` dependency:** `embedded_action_lower.ts` emits explicit `embedded_action_ref` stubs — zero coupling to unfinished spell patterns. (Note: `passive_parser.ts` already emits `pending_choice` `embedded_ability:${slug}` for non-`mage_armor` blocks, matching `5g-1`; do not add a third marker.)

---

## §2 Concrete Contracts

### §2.1 Deferred Embedded Slugs & `STAGE_5G2A_ARCHETYPES` (`embedded_action_lower.ts`, `archetype_passive_lower.ts`)

```ts
// src/compiler/lower/embedded_action_lower.ts
// Single source of truth for deferred 5g-2a embedded slugs (temporary until post-5f-b pass).
export const STAGE_5G2A_DEFERRED_SLUGS: ReadonlySet<string> = new Set([
  'exchange_soul_fragment', 'exchange_vitality', 'miracle',
  'elemental_infusion', 'elemental_control', 'divine_aid', 'vital_restoration', 'revivify',
  'denounce_the_heathens',
  'form_of_the_bear', 'form_of_the_bull', 'form_of_the_constrictor', 'form_of_the_fish',
  'form_of_the_hawk', 'form_of_the_hound', 'form_of_the_monkey', 'form_of_the_rat',
  'form_of_the_viper', 'form_of_the_wolf', 'myriad_form', 'photosynthesis', 'plantspeaker',
  'shift_body', 'shifting_claw',
  'lay_on_hands', 'smite', 'detect_anathema', 'pass_judgment',
]);
// In routeEmbeddedAbility, BEFORE calling parseActiveAbility/lowerActiveAbility:
// if (STAGE_5G2A_DEFERRED_SLUGS.has(slug)) {
//   return { status: 'unsupported_engine_gap', slug, reasonCode: 'UNPARSED_CLAUSE',
//     reason: 'Deferred until Stage 5f-b completes (spell/sustain/attune embedded pass).' };
// }
```

```ts
// src/compiler/lower/archetype_passive_lower.ts
import {
  routeEmbeddedAbility,
  STAGE_5G2A_DEFERRED_SLUGS,
} from '@src/compiler/lower/embedded_action_lower';

// Temporary until Stage 5h unifies 5c + 5g sets.
export const STAGE_5G2A_ARCHETYPES: readonly string[] = [
  // cleric.ts (5)
  'ClericDivineMagic', 'DivineSpellMastery', 'DomainInfluence', 'Healer', 'Preacher',
  // druid.ts (5)
  'Elementalist', 'NatureMagic', 'NatureSpellMastery', 'Oakheart', 'Shifter',
  // paladin.ts (5)
  'DevotedParagon', 'DivineSpellExpertise', 'PaladinDivineMagic', 'StalwartGuardian', 'ZealousWarrior',
  // sorcerer.ts (5)
  'ArcaneSpellIntuition', 'DraconicMagic', 'InnateArcanist', 'SorcererArcaneMagic', 'WildMagic',
  // votive.ts (5)
  'CovenantKeeper', 'PactMagic', 'PactSpellMastery', 'PactboundWarrior', 'Soulforged',
  // wizard.ts (5)
  'Alchemist', 'ArcaneScholar', 'ArcaneSpellMastery', 'SchoolSpecialist', 'WizardArcaneMagic',
];
// Update lowerArchetypePassive guard to accept ARCHETYPE_EMBEDDED_ABILITIES,
// STAGE_5G1_EMBEDDED_ABILITIES, or STAGE_5G2A_DEFERRED_SLUGS (no duplicate slug set).
```

### §2.2 Archetype `\parhead` Sub-Choice Lowerer (`src/compiler/lower/archetype_subchoice_lower.ts`)

```ts
// Layer 3 pure module (zero imports from src/combat/, src/builds/, classes/archetypes, Node I/O).
import type { PassiveModPayload } from '@src/compiler/ast';
import type { CompileResult, IntermediateUnit } from '@src/compiler/types';

export type ArchetypeSubChoiceKind =
  | 'stat_bonus_choice'        // Arcane Tattoo (+3 chosen defense)
  | 'sphere_access_grant'      // Expanded Sphere Access
  | 'sphere_specialization'    // Sphere Specialization (+1 accuracy, trade sphere)
  | 'permanent_attune_spell'   // Soulwoven Spell
  | 'covenant_upgrade'         // Covenant of Bloodforging / Bloodsharing / Soulcursing
  | 'crafting_combat_modifier'; // Explosive Construction (+2 accuracy, backlash on 1-2)

export interface CompiledArchetypeSubChoiceIR {
  readonly unitKey: string;
  readonly archetypeId: string;
  readonly title: string;
  readonly kind: ArchetypeSubChoiceKind;
  readonly mods: readonly PassiveModPayload[];
  readonly note?: string;
}

export function compileArchetypeSubChoice(
  unit: IntermediateUnit,
): CompileResult<CompiledArchetypeSubChoiceIR>;
```

- `unit.corpus` must equal `'augment'` and `unit.unitKey` must match `augment:<ArchetypeId>:<Title>`.
- **Implementation:** Static `Readonly<Record<string, SubChoiceSpec>>` keyed by exact `unitKey` (zero regex/prose parsing for 8 finite headers). Extract inputs in tests/corpus ratchet via `splitParheadSections()` + `buildAugmentUnitKey()` (`frontends.ts:366–383`), **not** `extractArchetypeFeatureUnits()` (`AUGMENT_TITLE_PATTERN` omits 7/8 headers). Note `corpus.test.ts:57` already tracks `NON_AUGMENT_SPELL_HEADERS = new Set(['Soulwoven Spell'])` — keep that intact.
- Throws `StrictCompileError` via `assertStrictCompileResult` on any unrecognized `unitKey` or wrong `corpus`.

| `unitKey` | `kind` | Exact `mods` (strictly matching `ast.ts` `PassiveModPayload`) | `IR.note` |
| --- | --- | --- | --- |
| `augment:ArcaneScholar:Soulwoven Spell` | `'permanent_attune_spell'` | `[{ kind: 'pending_choice', owner: '5g', choiceKind: 'soulwoven_spell' }]` | `'Permanent rank 1 non-deep Attune spell.'` |
| `augment:ArcaneScholar:Arcane Tattoo` | `'stat_bonus_choice'` | `[{ kind: 'pending_choice', owner: '5g', choiceKind: 'arcane_tattoo' }]` | `'+3 Brawn, Fortitude, Reflex, or Mental defense.'` |
| `augment:ArcaneScholar:Expanded Sphere Access` | `'sphere_access_grant'` | `[{ kind: 'non_combat_access', note: 'Access to an additional mystic sphere.' }]` | — |
| `augment:ArcaneScholar:Sphere Specialization` | `'sphere_specialization'` | `[{ kind: 'pending_choice', owner: '5g', choiceKind: 'sphere_specialization' }]` | `'+1 accuracy with chosen sphere; lose another sphere.'` |
| `augment:CovenantKeeper:Covenant of Bloodforging` | `'covenant_upgrade'` | `[{ kind: 'derived_stat', stat: 'armor_defense', value: 3 }, { kind: 'derived_stat', stat: 'durability', value: 5 }]` | `'Verbatim rank 7 prose (note: rank 1 medium armor already grants +4/+5 at votive.ts:137-139).'` |
| `augment:CovenantKeeper:Covenant of Bloodsharing` | `'covenant_upgrade'` | `[{ kind: 'pending_choice', owner: '5g', choiceKind: 'covenant_bloodsharing' }]` | `'Healing increases to 3d8 + 1d8 per 2 power.'` |
| `augment:CovenantKeeper:Covenant of Soulcursing` | `'covenant_upgrade'` | `[{ kind: 'pending_choice', owner: '5g', choiceKind: 'covenant_soulcursing' }]` | `'Converts conditions into Curse effects ignoring Curse cap.'` |
| `augment:Alchemist:Explosive Construction` | `'crafting_combat_modifier'` | `[{ kind: 'pending_choice', owner: '5g', choiceKind: 'explosive_construction' }]` | `'+2 accuracy with damaging alchemical items; backlash on roll of 1 or 2.'` |

_(Locked to `pending_choice` with required `owner: '5g'` and no `note` field inside `mods` — zero `ast.ts` widening.)_

---

## §3 Ordered Steps

### Step 1: Macros, Deferred Embedded Slugs & `archetype_subchoice_lower.ts` (`52 → 53`)

- **Contracts:** `§2.1`, `§2.2`
- **Files:** `src/compiler/normalize.ts`, `src/compiler/lower/embedded_action_lower.ts`, `src/compiler/lower/archetype_passive_lower.ts`, `src/compiler/lower/archetype_subchoice_lower.ts` (new), `src/compiler/lower/archetype_subchoice_lower.test.ts` (new), `Rise/.agent/skills/rules-compiler/MODULE_MAP.md`, `src/compiler/skill_map.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/normalize.test.ts src/compiler/lower/archetype_subchoice_lower.test.ts src/compiler/lower/archetype_passive_lower.test.ts src/compiler/lower/embedded_action_lower.test.ts src/compiler/skill_map.test.ts` + `npm.cmd run verify -- --gates typecheck,lint,eol`
- **Model:** `inherit`

- [x] Update `src/compiler/normalize.ts`: strip `\begin{columntable}...\end{columntable}` + `\begin{dtabularx}...\end{dtabularx}` table blocks in `normalizeUnitText` right after `stripLatexComments` (before `expandMacros`), add `\trefnp` and `\columncaption` to `UNWRAP_FORMATTING_MACROS` (`L167`), and add `\textwidth`, `\columnwidth`, `\lcol` to `NOOP_FORMATTING_MACROS` (`L191`) for defensive coverage outside tables. Verify in `normalize.test.ts` that neither `\begin` nor raw `&` table cells leak in `Draconic Bloodline`, `Wildspell`, or `Draconic Ancestry:1:0`.
- [x] Export `STAGE_5G2A_DEFERRED_SLUGS` (`28` slugs) from `embedded_action_lower.ts` and handle it in `routeEmbeddedAbility` before `parseActiveAbility`/`lowerActiveAbility` (returning `unsupported_engine_gap` / `UNPARSED_CLAUSE` with explicit post-`5f-b` deferral message). Add assertions in `embedded_action_lower.test.ts` that `STAGE_5G2A_DEFERRED_SLUGS.size === 28` with zero overlap against `ARCHETYPE_EMBEDDED_ABILITIES` or `STAGE_5G1_EMBEDDED_ABILITIES`.
- [x] Add `STAGE_5G2A_ARCHETYPES` (`30`) to `archetype_passive_lower.ts` and import `STAGE_5G2A_DEFERRED_SLUGS` directly from `embedded_action_lower.ts` in `lowerArchetypePassive`'s guard (keeping `ARCHETYPE_EMBEDDED_ABILITIES` and `STAGE_5G1_EMBEDDED_ABILITIES` intact; zero slug duplication).
- [x] Create `src/compiler/lower/archetype_subchoice_lower.ts` implementing static-map `compileArchetypeSubChoice()` for all `8` `5g`-owned `\parhead` headers (`§2.2`, keeping `owner: '5g'` on `pending_choice` and explanatory prose in `CompiledArchetypeSubChoiceIR.note`). Add a brief inline comment on `Covenant of Bloodforging` noting rank 7 prose says `+3/+5` verbatim while rank 1 medium armor grants `+4/+5` (`votive.ts:137–139`).
- [x] Add `src/compiler/lower/archetype_subchoice_lower.test.ts` extracting all `8` real `\parhead` sections from `src/classes/archetypes/{wizard,votive}.ts` via `splitParheadSections()` + `buildAugmentUnitKey()` (not `extractArchetypeFeatureUnits()`; note `\nonsectionlabel` + `"Choose a a"` typo at `wizard.ts:240`), asserting strict `complete` plus negative tests for wrong corpus and unknown title.
- [x] Register `lower/archetype_subchoice_lower.ts` in `Rise/.agent/skills/rules-compiler/MODULE_MAP.md` and bump `src/compiler/skill_map.test.ts` expected file count from `52 → 53`.

### Step 2: Caster/Hybrid Rules Batch A (`cleric`, `paladin`, `votive` — `92` Rows)

- **Contracts:** `§2.1`
- **Files:** `src/compiler/parser/passive_stat_rules.ts`, `src/compiler/ast.ts` (only if a new real-corpus `ScopedModifierTarget` or `RollRuleKind` is required), `src/compiler/lower/archetype_passive_lower.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/lower/archetype_passive_lower.test.ts src/compiler/corpus.test.ts` + `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [x] List the `59` failing rows for `cleric.ts` (`19`), `paladin.ts` (`19`), and `votive.ts` (`21`) via a scratch `.ts` script run from `typescript/` (`npx.cmd tsx --tsconfig tsconfig.json <scratch-path>`) calling `runRulesAudit({ corpus: 'archetype' })` + `compileArchetypePassive(unit)` filtered to those `15` archetypes. _(Do **not** use `audit:rules -- --corpus archetype --unparsed`: `audit_rules_unparsed.ts` ignores non-active-ability corpora and returns `0/0`.)_
- [x] Extend `passive_stat_rules.ts` with no speculative optionals (every rule matches `>= 1` real row): prefer reusable `parseStatBonuses` regexes over one-off table entries, group any `ARCHETYPE_PASSIVE_TABLE` additions under `cleric` / `paladin` / `votive` section comments, and check for lowercase feature-name collisions or shadowing by `detectChoiceContainer` / `detectNonCombatAccess`.
- [x] Verify all **`92/92`** rows across the `15` archetypes in `cleric.ts`, `paladin.ts`, and `votive.ts` compile `complete` (`0` `UNPARSED_CLAUSE`), with embedded blocks emitting `embedded_action_ref` (deferred post-`5f-b`) and keeping surrounding passive prose intact.
- [x] Add focused unit tests in `archetype_passive_lower.test.ts` covering representative `cleric`, `paladin`, and `votive` clauses (incl. `Sacrificial Covenant` and deferred embedded ref). Include a concise list of newly added reusable `parseStatBonuses` regexes in the `<= 15`-line worker summary for Step 3.

### Step 3: Caster/Hybrid Rules Batch B (`druid`, `sorcerer`, `wizard` — `105` Rows)

- **Contracts:** `§2.1`
- **Files:** `src/compiler/parser/passive_stat_rules.ts`, `src/compiler/ast.ts` (only if required by a real corpus unit), `src/compiler/lower/archetype_passive_lower.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/lower/archetype_passive_lower.test.ts src/compiler/corpus.test.ts` + `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [x] List the `59` failing rows for `druid.ts` (`26`), `sorcerer.ts` (`19`), and `wizard.ts` (`14`) via the same scratch `.ts` pattern (`runRulesAudit({ corpus: 'archetype' })` + `compileArchetypePassive(unit)` via `npx.cmd tsx --tsconfig tsconfig.json <scratch-path>` from `typescript/`; do **not** use `audit:rules -- --corpus archetype --unparsed`).
- [x] Extend `passive_stat_rules.ts` (reusing Step 2's regexes where matched; grouping new `ARCHETYPE_PASSIVE_TABLE` entries under `druid` / `sorcerer` / `wizard` comments and checking for lowercase name collisions / classifier shadowing) covering `Shifter`/`Elementalist`/`Oakheart`, `DraconicMagic`/`WildMagic`/`InnateArcanist`, `Alchemist`/`ArcaneScholar` (`Contingency+`/`++`), `SchoolSpecialist`, and `sorcerer.ts:35–52` `Mage Armor` (`optional_shield_armor`, `+1` durability per `.tex`).
- [x] Verify all **`197/197`** rows across all `30` `STAGE_5G2A_ARCHETYPES` compile `complete` (`0` `UNPARSED_CLAUSE`), and `0` regressions on `STAGE_5G1_ARCHETYPES` (`172/172`) or `STAGE_5C_ARCHETYPES`.
- [x] Add focused unit tests in `archetype_passive_lower.test.ts` for `Contingency+`/`++`, `Draconic Bloodline`, `Wildspell`, `sorcerer` `Mage Armor` (`+1` durability), and `druid` deferred `form_of_*` embedded refs.

### Step 4: Rank `1–7` Dual-Staging-`Creature` Caster Parity Suite (`30 × 7 = 210`)

- **Contracts:** `§2.1`
- **Files:** `src/builds/caster_parity_drift.ts` (new), `src/builds/caster_parity.test.ts` (new), `src/builds/compiler_adapter.ts` (only if a new `ast.ts` stat/modifier payload needs `translatePassiveMod` wiring)
- **Worker Gate:** `npx.cmd vitest run src/builds/caster_parity.test.ts src/builds/martial_parity.test.ts src/builds/starter_builds.test.ts` + `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [x] Mirror `martial_parity.test.ts` to instantiate two isolated staging `Creature`s per `(archetype, rank)` across all `30` `STAGE_5G2A_ARCHETYPES` × ranks `1–7` (`210` checks) using class-appropriate baselines (`cleric`, `druid`, `paladin`, `sorcerer`, `votive`, `wizard`).
- [x] Run `diffCreatures()` plus explicit `compiled.initiative` vs. `legacy.initiative` comparison on all `210` pairs.
- [x] Classify every discrepancy in `src/builds/caster_parity_drift.ts` as `.tex`-wins legacy bug/approximation/hardcoded-choice (never weaken a compiler rule to match buggy legacy `*Modifiers()`).
- [x] Assert `0` unlisted diffs, `0` stale drift rows, and `0` regressions in `martial_parity.test.ts` and `starter_builds.test.ts`.

### Step 5: Ratchet Update & `5g-2a` Exit Gate

- **Contracts:** `§1`
- **Files:** `src/compiler/corpus.test.ts`, `.agent/planning/rules_compiler_archetypes_feats_reference.md`, `.agent/planning/rules_compiler_archetypes_feats_2a.md`
- **Wave / Final Gate:** Full `npm.cmd run verify` (single run)
- **Mode:** `coordinator` (avoid a 5th subagent cold start for ~4 edits + final gate)

- [x] Add `MIN_CASTER_ARCHETYPE_ROWS = 197` and `MIN_ARCHETYPE_SUBCHOICES = 8` checks to `src/compiler/corpus.test.ts` (asserting every `STAGE_5G2A_ARCHETYPES` row and all `8` `5g`-owned `\parhead` sub-choice headers compile strictly `complete`).
- [x] Raise `MIN_COMPILED` in `src/compiler/corpus.test.ts` to the exact live compiled unit count after adding `5g-2a` (do not guess overlap with `5c` starter builds).
- [x] Run full `npm.cmd run verify` once from `typescript/` (must pass all default gates including `eol`, `feats-lock`, `typecheck`, `lint`, `prettier-check`, `test`, `validate:stamina`, `validate:monsters`).
- [x] Update `rules_compiler_archetypes_feats_reference.md` status for `5g-2a` (`Completed (<commit>)`) and mark all checkboxes done via `npm.cmd run plan:check`.
