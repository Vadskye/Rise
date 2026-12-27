# Stage 5g-1: Martial Archetypes & Combat/Non-Magical Feats

> **Type:** Grounded sub-plan (Part 1 of Stage `5g`, martial-first validation slice) of [rules_compiler_plan.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_plan.md). Stage `5f` (broad spells & cantrips) is intentionally skipped until martial parsing and combat simulation are validated end-to-end.
> **Companion Reference:** [rules_compiler_archetypes_feats_reference.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_archetypes_feats_reference.md) _(permanently retained shared ledger for `5g-1` and deferred `5g-2`/`5g-3`; omit from execution worker prompts by default)_.

---

## §0 Baseline, Session Protocol & Execution Plan

- **Verified `HEAD` (Rise):** `15dbfe4ae` (`finish maneuver implementation`). Working tree: clean.
- **Verified baseline gate:** `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` (in `typescript/`):
  - `eol`: PASS (`478` checked files use LF)
  - `feats-lock`: PASS (`89` feats, `428` features, `32` embedded abilities, `sha256=f68c42d9a830`)
  - `typecheck`: PASS (`0` errors on `tsconfig.json` & `tsconfig.test.json`)
  - `lint`: PASS (`0` errors, `0` warnings)
- **Live `5g-1` corpus baseline (`audit:rules` + scratch diagnostic on `HEAD`):**
  - `25` martial archetypes (`5` classes × `5`: Barbarian, Fighter, Monk, Ranger, Rogue) = **`172`** `RankAbility` rows (`72` parse, **`100`** fail); `9` archetypes already in `STAGE_5C_ARCHETYPES` (up to rank 4), `16` new; **`52`** new embedded ability blocks (+ `7` existing `5c` blocks = `59` total in these 5 files).
  - `40` target feats (`18` `Combat`, `1` `Combat, Magical`, `12` non-magical `General`, `9` non-magical `Skill`) = **`168`** `5g`-owned feature rows (`33` parse, **`135`** fail) + `34` `excluded_non_combat` rows; `5` already in `STAGE_5C_FEATS` (`lvl <= 11`), `35` new; **`12`** new embedded ability blocks (+ `1` existing `Ghostblade:6:0` = `13`).
  - Unmapped macros present in `5g-1` only: `\itemhead` (`10×`), `\level` (`4×`). (Spell/dragon macros `\lcol`, `\columncaption`, `\columnwidth`, `\trefnp`, `\textwidth`, `\damagerankundefined` do **not** appear in `5g-1`.)
  - Existing pure module count under `src/compiler/`: **`36`** (`skill_map.test.ts`).
- **Session & stop-and-flag rules:**
  - Never read or rewrite `creature.ts` or `sheet_worker.ts` whole; use `rg -n` + bounded line slices.
  - Keep all `src/compiler/` modules strictly pure and acyclic (ESLint `typescript/eslint.config.mjs:75–148`).
  - Do **not** edit `typescript/src/classes/archetypes/*.ts` or `typescript/src/generated/feats.generated.ts` (handle `\itemhead`, `\level`, orphan `\plus` links, and legacy `*Modifiers()` drift inside compiler/adapter/drift tables).
  - Do **not** delete `*Modifiers()`, `parse_attack_effect.ts`, or `parse_archetype_active_ability.ts` (deferred to Stage `5h`).
  - Update `Rise/.agent/skills/rules-compiler/SKILL.md` and `src/compiler/skill_map.test.ts` in the same step whenever adding a file under `src/compiler/` (`36 → 40 → 41`).
  - Prefer declarative pattern/lookup tables over growing sequential `if`/regex chains in `passive_stat_rules.ts` and `passive_feat_rules.ts` (target `<= ~400L` per parser module; split by clause family if a file approaches `~450L`).
  - Toggle checkboxes with `npm.cmd run plan:check`; omit `*_reference.md` from execution worker prompts; batch parallel reads/edits before running gates; workers return `<= 15` lines and never start Step `N+1`.
  - Stop and flag if `HEAD`, a `§2` contract, or a pre-tested baseline diverges unexpectedly.

### Execution Plan (`Coordinator` vs. `Worker`)

- **Mode:** Sequential **`subagent`** for Waves 1–3 and 5–6; **parallel disjoint `subagent`** pair for Wave 4 (`4a` Archetypes + `4b` Feats) (`Model: inherit`). Coordinator runs post-wave static gates and Step 6 owns the **single** full `npm.cmd run verify` run.

| Wave | Step | Title | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 1 | Contracts, `sourceKind` Widening, Adapter & Bundle Output | `subagent` | — | — | `inherit` | targeted + `typecheck,lint,eol` |
| 2 | 2 | `passive_parser.ts` Split (`36 → 40`) & Clustered `5g-1` Dump | `subagent` | Wave 1 | — | `inherit` | targeted + `typecheck,lint,eol` |
| 3 | 3 | Embedded Action Router (`40 → 41`) & `64`-Block Triage | `subagent` | Wave 2 | — | `inherit` | targeted + `typecheck,lint` |
| 4 | 4a | Martial Archetype Passives (`25` Archetypes / `172` Rows) | `subagent` | Wave 3 | Yes (w/ 4b) | `inherit` | targeted |
| 4 | 4b | Target Feats (`40` Feats / `168` Rows) & `COMPILED_FEATS` | `subagent` | Wave 3 | Yes (w/ 4a) | `inherit` | targeted |
| — | — | Wave 4 coordinator static gate | `coordinator` | Wave 4 | — | — | `typecheck,lint` |
| 5 | 5 | Rank `1–7` Dual-Staging-`Creature` Martial Parity Suite | `subagent` | Wave 4 | — | `inherit` | targeted + `typecheck,lint` |
| 6 | 6 | Seeded Martial Sim Smoke Suite, Ratchet & Exit Gate | `subagent` | Wave 5 | — | `inherit` | full `npm.cmd run verify` (once) |

---

## §1 Goal, Non-Goals & High-Level Design

### Goal

Compile all **25 core martial archetypes** (`172` `RankAbility` rows, ranks `1–7`, `52` new embedded blocks) and all **40 martial/non-magical combat-relevant feats** (`168` `5g` rows, `12` new embedded blocks), verify static stat parity against legacy `*Modifiers()` across ranks `1–7` with an explicit `.tex`-wins drift allowlist, and validate end-to-end **martial combat simulation** across all 5 classes (`Barbarian`, `Fighter`, `Monk`, `Ranger`, `Rogue`) combining `5g-1` + `5e` maneuvers + `5d` materials/augments before tackling Stage `5f` spells.

### Measurable Acceptance Criteria

1. Shared contracts (`normalize.ts`, `types.ts`, `ast.ts`, `ir.ts`, `combat_types.ts`, `build_spec_types.ts`, `static_passives.ts`, `compiler_adapter.ts`, `compile_build.ts`) land in **one pass** in Step 1: `BaseActionSpec.sourceKind` accepts `'archetype' | 'feat_feature'`, `self_buff`/`heal` carry optional `isMagical?: boolean` so martial actions use `mundanePower`, and `compileArchetypePassive` / `compileFeatFeature` return explicit `CompiledFeatureBundle` outputs harvested into `CompiledBuildIR.actions[]`.
2. `src/compiler/parser/passive_parser.ts` shrinks from `850L` to `<= ~200L` by extracting `passive_embedded.ts`, `passive_stat_rules.ts`, `passive_feat_rules.ts`, and shared `passive_classifiers.ts` (`detectChoiceContainer`, `detectNonCombatAccess`), bringing pure modules from `36 → 40`; Step 2 writes one reusable clustered diagnostic dump (`5g-1` failing rows + `64` embedded blocks) to `$env:TEMP/rise_5g1_clusters.json` so Steps 3–4 avoid rediscovery loops.
3. All **`64`** new embedded ability blocks (`52` martial archetype + `12` `5g-1` feat blocks, including `triggeredability`, `magicaltriggeredability`, `sustainability`, and `magicalsustainability`) are explicitly extracted and accounted for by `lower/embedded_action_lower.ts` (`40 → 41` pure modules): compatible combat actions compile to `CompiledActionIR` (`sourceKind: 'archetype' | 'feat_feature'`) and emit into `CompiledFeatureBundle.actions[]` **without** dropping surrounding passive prose; unsupported companion/formation/utility blocks emit `{ kind: 'embedded_action_ref', slug, status, reason }` inside `status: 'complete'` `CompiledPassiveIR` (`0` silent drops, never throwing `StrictCompileError` during `compileBuildUnits`).
4. All **`172/172`** `RankAbility` rows across the `25` martial archetypes parse and lower cleanly with `0` `UNPARSED_CLAUSE` (including rank `5–7` rows of the `9` Stage `5c` martial archetypes), using declarative pattern tables (`<= ~400L` target per parser module).
5. All **`168/168`** `5g`-owned rows across the `40` `5g-1` target feats compile fail-closed with `0` `UNPARSED_CLAUSE` (handling the `2` orphan `\plus` features and `Ascetic`'s repeated `Sanctified Garb\plus`); `COMPILED_FEATS` expands from `8 → 43`, and `build_validator.test.ts` swaps `'Arbalist'` → `'Blood Magic'`.
6. `src/builds/martial_parity.test.ts` executes **`25 × 7 = 175`** dual-staging-`Creature` comparisons against `*Modifiers()` (plus explicit `initiative` parity assertions outside `diffCreatures()`), matching the reviewed `.tex`-wins drift table in `martial_parity_drift.ts` with `0` unlisted diffs and `0` stale entries.
7. `src/builds/martial_sim_smoke.test.ts` runs seeded `createScenario(...).simulate(...)` fights across all `5` martial classes (`useCompiler: true`) with finite positive DPR, exact additive `DprAttribution`, deterministic seed replay, and `< 5s` per test; `corpus.test.ts` ratchets `MIN_COMPILED` upward and pins `MIN_MARTIAL_ARCHETYPE_ROWS = 172` and `MIN_MARTIAL_FEAT_ROWS = 168`; `skill_map.test.ts` matches **`41`** pure modules (`36 → 40 → 41`); **one** full `npm.cmd run verify` passes.

### Non-Goals

- Spellcaster/hybrid archetypes (`Cleric`, `Druid`, `Paladin`, `Sorcerer`, `Votive`, `Wizard` — `24` remaining of `30` total; `6` already in `5c`; `197` total rows across those 6 classes), the `8` caster non-augment `\parhead` headers (`ArcaneScholar`, `CovenantKeeper`, `Alchemist`), `10` uncommon species (`90` rows), and `Casting`/`Spell`/magical `General`/`Ancestry` feats (`37` remaining `5g` feats) — deferred to follow-up `5g-2`/`5g-3` plans.
- Stage `5f` spells & cantrips (`978`) and Stage `5h` legacy retirement (`*Modifiers()`, `parse_attack_effect.ts`, `parse_archetype_active_ability.ts`, `stock_characters` active-ability grant parity, unifying temporary `STAGE_5G1_*` sets).
- Implementing new spatial/companion/turn-history runtime mechanics in `src/combat/` (e.g., `Animal Companion` AI, climbing checks, mount defenses).

### Design Rationale ("Why")

- **Single upfront contracts/adapter step:** Touches `compiler_adapter.ts` (`787L`), `ir.ts`, `combat_types.ts`, and `compile_build.ts` **once** instead of reopening them across multiple workers.
- **Explicit `CompiledFeatureBundle`:** Keeps `CompiledPassiveIR` strictly passive while letting both archetype and feat features emit surrounding passive modifiers **and** zero or more compiled embedded `CompiledActionIR` actions into `CompiledBuildIR.actions[]`.
- **Direct `BaseActionSpec.sourceKind` widening + `isMagical` on `self_buff`/`heal`:** Avoids lossy `'maneuver'` aliasing in combat logs/attribution and prevents martial `'archetype'`/`'feat_feature'` buffs/heals from silently computing `magicalPower` instead of `mundanePower`.
- **Shared `passive_classifiers.ts` + pattern tables:** Keeps `detectChoiceContainer`/`detectNonCombatAccess` (which serve both archetypes and feats) out of `passive_feat_rules.ts`, unlocks parallel Wave 4 (`4a` + `4b`), and prevents `passive_stat_rules.ts`/`passive_feat_rules.ts` from regrowing into monoliths.
- **Pre-clustered `$env:TEMP/rise_5g1_clusters.json` dump:** Eliminates rediscovering `100` archetype rows, `135` feat rows, and `64` embedded blocks inside Steps 3–4 worker sessions.
- **Temporary `STAGE_5G1_*` sets (until `5h`):** Preserves exact Stage `5c` test assertions (`archetype_passive_lower.test.ts:124`, `feat_passive_lower.test.ts:148`) without churn. Mark them clearly with `// Temporary until Stage 5h unifies 5c + 5g sets.`.
- **Exact `.tex`-wins drift table:** Legacy `*Modifiers()` hardcodes arbitrary choices (`Totemist` Bear, `Sentinel` Fortitude, `Tactician` Defense, `PerfectedForm` Strength, `JackOfAllTrades` Dex/Int) and assumes `Rage` active (`Battlerager`).
- **`'Blood Magic'` swap in `build_validator.test.ts`:** Verified `Casting, Magical` feat with non-empty `prerequisitesRaw`, keeping `UNCOMPILED_FEAT` + `FEAT_PREREQUISITE_UNPARSED` coverage intact after `Arbalist` compiles.

### Risks & Mitigations

- **`BaseActionSpec.sourceKind` widening:** Verified zero exhaustive switches on `BaseActionSpec['sourceKind']` in `src/combat/` or `src/builds/` — only `combat_types.ts:378–385` and `compiler_adapter.ts:529,543,573,590–591` require edits.
- **Orphan `\plus` & duplicate names in `feats.generated.ts`:** `Martial Training:12:0` (`Equipment Training\plus` → `Equipment Expertise`), `Swiftrunner:18:1` (`Rapid Movement\plus\plus` → `Rapid Movement`), and `Ascetic`'s duplicate `Sanctified Garb\plus` (lvl `12` & `18`) are resolved in `feat_passive_lower.ts` / `passive_feat_rules.ts` without modifying `feats.generated.ts`.
- **Wave 4 disjointness:** `passive_classifiers.ts` and `passive_parser.ts` are **read-only** during Wave 4; any new corpus-specific choice or non-combat classifier belongs in `passive_stat_rules.ts` (`4a`) or `passive_feat_rules.ts` (`4b`).
- **`initiative` exists on `Creature`, not `CombatantSnapshot`:** Verified (`creature.ts:106,1257`); wire `'initiative'` into `CompilerDerivedStatKey`, `CreaturePassiveMod`, and `DERIVED_STAT_TO_SHEET_STAT` only — keep it out of `build_parity.ts`'s `DERIVED_STAT_READERS`, and compare `compiled.initiative` vs. `legacy.initiative` explicitly in `martial_parity.test.ts`.

---

## §2 Concrete Contracts

### §2.1 Passive IR, `CompileReasonCode` & Stat Widening (`types.ts`, `ast.ts`)

```ts
// src/compiler/types.ts — add 'PENDING_CHOICE' (verified: no exhaustive switches in repo).
export type CompileReasonCode = /* existing 8 codes */ | 'PENDING_CHOICE';

// src/compiler/ast.ts — add 'initiative' to CompilerDerivedStatKey (mirrors creature.ts:106,1257).
export type CompilerDerivedStatKey = /* existing 18 keys */ | 'initiative';

// Closed additions to PassiveModPayload (each matched by >= 1 real 5g-1 unit):
export type ScopedModifierTarget =
  | 'all_defenses'
  | 'defenses_vs_magical'
  | 'accuracy_vs_unaware'
  | 'longshot_penalty_reduction'
  | 'mount_defenses';

export type RollRuleKind =
  | 'evasion'
  | 'crit_negation_pct'
  | 'minimum_roll_floor'
  | 'lucky_numbers'
  | 'power_attr_override'
  | 'injury_con_suppression'
  | 'ignore_vital_wounds'
  | 'reload_speed'
  | 'action_economy';

// Added variants inside PassiveModPayload:
// | { readonly kind: 'scoped_modifier'; readonly target: ScopedModifierTarget; readonly value: number; readonly note?: string }
// | { readonly kind: 'roll_rule'; readonly rule: RollRuleKind; readonly value?: number; readonly note?: string }
// | { readonly kind: 'rank_upgrade'; readonly baseName: string; readonly summary: string; readonly stat?: CompilerDerivedStatKey; readonly newValue?: number }
// | { readonly kind: 'embedded_action_ref'; readonly slug: string; readonly status: 'compiled' | 'unsupported_engine_gap' | 'pending_choice'; readonly reason?: string }
```

*(Mirror `'initiative'` on `CreaturePassiveMod['derived_stat']` in `src/builds/build_spec_types.ts` and `DERIVED_STAT_TO_SHEET_STAT` in `src/builds/static_passives.ts`. In `src/builds/compiler_adapter.ts`, lower `scoped_modifier` target `'all_defenses'` directly to the 5 defense `derived_stat` `CreaturePassiveMod` entries (`armor_defense`, `brawn`, `fortitude`, `reflex`, `mental`); keep runtime-only variants explicit with exhaustive `switch`.)*

### §2.2 Feature Bundle, `sourceKind` Widening & `isMagical` (`ir.ts`, `combat_types.ts`, `compile_build.ts`)

```ts
// src/compiler/lower/ir.ts:
// - Widen `sourceKind` with `'archetype'` on attack/self_buff/heal, and `'feat_feature'` on self_buff/heal.
// - Add optional `readonly isMagical?: boolean;` on `self_buff` and `heal` (`attack` already has it).
// - Bundle output so archetype/feat units emit surrounding passive prose AND embedded actions:
export interface CompiledFeatureBundle {
  readonly passive?: CompiledPassiveIR;
  readonly actions: readonly CompiledActionIR[];
}
```

- `src/combat/combat_types.ts:378–385`: widen `BaseActionSpec['sourceKind']` to include `'archetype' | 'feat_feature'`.
- `src/builds/compiler_adapter.ts:523–591`: compute `isMagical = ir.kind === 'attack' ? ir.isMagical : (ir.isMagical ?? (ir.sourceKind === 'spell' || ir.sourceKind === 'cantrip'))`, derive `power` from `isMagical` (preserving `useHigherPower` for attacks), and pass `ir.sourceKind` straight through on all 3 variants.
- `src/compiler/compile_build.ts:62–93`: push `bundle.passive` onto `passives[]` (if present) and append every `action` in `bundle.actions` onto `actions[]` (recording `escapeHatchUnitKeys` for attack escape hatches).

### §2.3 Embedded Action Router (`src/compiler/lower/embedded_action_lower.ts`)

```ts
// Acyclic invariant: `action_lower.ts` and `action_support_lower.ts` never import back from
// `embedded_action_lower.ts`.
export type EmbeddedActionOutcome =
  | { readonly status: 'compiled'; readonly slug: string; readonly ir: CompiledActionIR }
  | {
      readonly status: 'unsupported_engine_gap' | 'pending_choice'; // router-local, not CompileStatus
      readonly slug: string;
      readonly reasonCode: CompileReasonCode; // uses 'PENDING_CHOICE' or 'UNPARSED_CLAUSE' / 'NON_COMBAT_CLAUSE'
      readonly reason: string;
    };

export function routeEmbeddedAbility(
  block: EmbeddedAbilityBlock,
  context: {
    readonly corpus: 'archetype' | 'feat_feature';
    readonly unitKey: string;
    readonly rank?: number;
    readonly level?: number;
    readonly escapeHatches?: EscapeHatchRegistry;
  },
): EmbeddedActionOutcome;
```

*(Compiled outcomes are pushed to `CompiledFeatureBundle.actions[]`; non-compiled outcomes emit `{ kind: 'embedded_action_ref', slug, status, reason }` inside a `status: 'complete'` `CompiledPassiveIR` so `assertStrictCompileResult` / `compileBuildUnits` never throw.)*

### §2.4 Martial Parity Drift Allowlist (`src/builds/martial_parity_drift.ts`)

```ts
export interface ExpectedParityDrift {
  readonly archetype: Exclude<ClassArchetype, 'Blank'>;
  readonly rank: number; // 1..7
  readonly stat: CreatureStatKey | 'initiative';
  readonly expectedLegacy: number;
  readonly expectedCompiled: number;
  readonly reason: string; // Concise .tex-wins explanation
}

export const MARTIAL_PARITY_DRIFT_ALLOWLIST: readonly ExpectedParityDrift[];
```

---

## §3 Ordered Implementation Steps

### Step 1: Contracts, `sourceKind` Widening, Adapter & Bundle Output
- **Contracts:** `§2.1, §2.2`
- **Files:**
  - `typescript/src/compiler/normalize.ts`
  - `typescript/src/compiler/types.ts`
  - `typescript/src/compiler/ast.ts`
  - `typescript/src/compiler/lower/ir.ts`
  - `typescript/src/combat/combat_types.ts`
  - `typescript/src/builds/build_spec_types.ts`
  - `typescript/src/builds/static_passives.ts`
  - `typescript/src/builds/compiler_adapter.ts`
  - `typescript/src/compiler/lower/action_lower.ts`
  - `typescript/src/compiler/lower/action_support_lower.ts`
  - `typescript/src/compiler/lower/archetype_passive_lower.ts`
  - `typescript/src/compiler/lower/feat_passive_lower.ts`
  - `typescript/src/compiler/compile_build.ts`
  - `typescript/src/compiler/lower/archetype_passive_lower.test.ts`
  - `typescript/src/compiler/lower/feat_passive_lower.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/lower/archetype_passive_lower.test.ts src/compiler/lower/feat_passive_lower.test.ts src/builds/static_passives.test.ts src/compiler/lower/action_lower.test.ts` + `npm.cmd run verify -- --gates typecheck,lint,eol`
- **Wave / Final Gate:** None (`compiler_adapter.ts`, `ir.ts`, `combat_types.ts`, and `compile_build.ts` are finished after this step).
- **Model:** `inherit`

Checklist:
- [x] Add `'itemhead'` handling and `\level` macro mapping in `src/compiler/normalize.ts` (minimal edit; do not expand unrelated macros).
- [x] Add `'PENDING_CHOICE'` to `CompileReasonCode` in `src/compiler/types.ts`.
- [x] Add `'initiative'` to `CompilerDerivedStatKey` and the 4 closed `PassiveModPayload` variants (`scoped_modifier`, `roll_rule`, `rank_upgrade`, `embedded_action_ref`) in `src/compiler/ast.ts`.
- [x] Update `src/compiler/lower/ir.ts` (`'archetype'` on all 3 variants, `'feat_feature'` on `self_buff`/`heal`, optional `isMagical?: boolean` on `self_buff`/`heal`, `CompiledFeatureBundle`) and widen `isAttackSourceKind` / `isBuffSourceKind` in `action_lower.ts:44–52` and `isHealSourceKind` in `action_support_lower.ts:199–203`.
- [x] Widen `BaseActionSpec['sourceKind']` in `src/combat/combat_types.ts:378–385` with `'archetype' | 'feat_feature'`.
- [x] Mirror `'initiative'` in `build_spec_types.ts` and `static_passives.ts`; update `compiler_adapter.ts` in **one pass** (`translatePassiveMod` exhaustive `switch` expanding `all_defenses` to the 5 defense `derived_stat` entries; `translateActionIr` passes `ir.sourceKind` straight through and computes `isMagical` / `power` from `ir.isMagical ?? (ir.sourceKind === 'spell' || ir.sourceKind === 'cantrip')`).
- [x] Switch `compileArchetypePassive` and `compileFeatFeature` (`FeatFeatureCompileOutput` → `{ kind: 'bundle'; bundle: CompiledFeatureBundle } | { kind: 'excluded' }`) to emit `CompiledFeatureBundle` (keeping Stage `5c` semantics green), harvest `bundle.passive` + `bundle.actions` in `compile_build.ts`, and update callers in `archetype_passive_lower.test.ts` and `feat_passive_lower.test.ts`.

### Step 2: `passive_parser.ts` Split (`36 → 40`) & Clustered `5g-1` Dump
- **Contracts:** `§2.1`
- **Files:**
  - `typescript/src/compiler/parser/passive_embedded.ts` [new]
  - `typescript/src/compiler/parser/passive_stat_rules.ts` [new]
  - `typescript/src/compiler/parser/passive_feat_rules.ts` [new]
  - `typescript/src/compiler/parser/passive_classifiers.ts` [new]
  - `typescript/src/compiler/parser/passive_parser.ts`
  - `.agent/skills/rules-compiler/SKILL.md`
  - `typescript/src/compiler/skill_map.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/lower/archetype_passive_lower.test.ts src/compiler/lower/feat_passive_lower.test.ts src/compiler/skill_map.test.ts` + `npm.cmd run verify -- --gates typecheck,lint,eol`
- **Wave / Final Gate:** Confirm pure module count is `40`, `passive_parser.ts <= ~200L`, and `$env:TEMP/rise_5g1_clusters.json` exists for Steps 3–4.
- **Model:** `inherit`

Checklist:
- [x] Extract verbatim helpers from `passive_parser.ts` (`850L`) into:
  - `passive_embedded.ts`: `EmbeddedAbilityBlock`, `extractEmbeddedAbilities`, `resolveEmbeddedAbilitySlug`, `toPassiveSlug`, `splitPassiveSentences`, `parseMageArmorBlock`; widen `EMBEDDED_BLOCK_RE` (replacing `passive_parser.ts:43`) to match all ability environments in `normalize.ts:199–204`: `(?:magical)?(?:active|attune|triggered|elite)ability|(?:magical)?sustainability`.
  - `passive_stat_rules.ts`: `parseStatBonuses`, `parseArmorExpertise`, `parseConditionalModifiers` (add an extension hook so Wave 4a can append archetype-only choice/non-combat table entries without editing `passive_classifiers.ts` or `passive_parser.ts`).
  - `passive_feat_rules.ts`: `parseFeatPassiveModifiers` (add an extension hook so Wave 4b can append feat-only choice/non-combat table entries without editing `passive_classifiers.ts` or `passive_parser.ts`).
  - `passive_classifiers.ts`: shared `detectChoiceContainer` and `detectNonCombatAccess` (used by both archetypes and feats).
- [x] Leave `passive_parser.ts` as a thin orchestrator (`<= ~200L`) re-exporting all previously exported symbols so importers stay untouched; invoke corpus-local classifier hooks cleanly before failing closed.
- [x] Update `SKILL.md` module map (`36 → 40`) and `skill_map.test.ts` (`toHaveLength(40)`).
- [x] Run one deterministic scratch script (not committed to repo) saving all failing `5g-1` rows (`100` archetype + `135` feat, clustered by normalized shape) and the `64` new embedded ability blocks (`name`, `macro`, `unitKey`, `rawBody`) to `$env:TEMP/rise_5g1_clusters.json` so Steps 3, 4a, and 4b read directly from that dump instead of rediscovering the corpus.

### Step 3: Embedded Action Router (`40 → 41`) & `64`-Block Triage
- **Contracts:** `§2.2, §2.3`
- **Files:**
  - `typescript/src/compiler/lower/embedded_action_lower.ts` [new]
  - `typescript/src/compiler/lower/archetype_passive_lower.ts`
  - `typescript/src/compiler/lower/feat_passive_lower.ts`
  - `typescript/src/compiler/lower/embedded_action_lower.test.ts` [new]
  - `.agent/skills/rules-compiler/SKILL.md`
  - `typescript/src/compiler/skill_map.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/lower/embedded_action_lower.test.ts src/compiler/lower/archetype_passive_lower.test.ts src/compiler/lower/feat_passive_lower.test.ts src/compiler/skill_map.test.ts` + `npm.cmd run verify -- --gates typecheck,lint`
- **Wave / Final Gate:** Confirm pure module count is `41`, all `64` embedded blocks are explicitly triaged (`0` silent drops), and `compileBuildUnits` emits both surrounding passive prose and compiled embedded actions.
- **Model:** `inherit`

Checklist:
- [x] Read the `64`-block manifest from `$env:TEMP/rise_5g1_clusters.json`.
- [x] Create `src/compiler/lower/embedded_action_lower.ts` implementing `routeEmbeddedAbility()`: delegate engine-supported combat actions to `parseActiveAbility` + `lowerActiveAbility` (setting `isMagical` explicitly from `block.macro.startsWith('magical')` on `self_buff`/`heal`), and classify unmodeled companion/formation/utility blocks as `unsupported_engine_gap` or `pending_choice` with `'PENDING_CHOICE'` / `'NON_COMBAT_CLAUSE'` / `'UNPARSED_CLAUSE'` (e.g., `Animal Companion`, `Tag-Team Takedown`, `Group Up`, `Lead From the Front`, `Scale the Highest Tower`).
- [x] Export a separate `STAGE_5G1_EMBEDDED_ABILITIES` set in `archetype_passive_lower.ts` (`// Temporary until Stage 5h unifies 5c + 5g sets.`) with all `52` new martial archetype embedded slugs (`barbarian.ts` `3`, `fighter.ts` `13`, `monk.ts` `18`, `ranger.ts` `15`, `rogue.ts` `3`) — leaving `ARCHETYPE_EMBEDDED_ABILITIES` at the `9` Stage `5c` slugs — and route embedded blocks into `CompiledFeatureBundle.actions[]` (or `embedded_action_ref` passive entries for non-compiled outcomes).
- [x] Update `compileFeatFeature` / `resolveEmbeddedActionUnit` in `feat_passive_lower.ts` to process **all** embedded blocks in a feature without dropping surrounding passive prose, emitting both `bundle.passive` (with `embedded_action_ref` for non-compiled blocks) and `bundle.actions[]`, covering the `12` new `5g-1` feat embedded blocks (`Duelist`, `Heavenly Warrior` ×2, `Juggernaut`, `Leadership`, `Martial Training`, `Medicine Specialization`, `Null`, `Regenerator`, `Shieldbearer`, `Sniper`, `Whirlwind Warrior`).
- [x] Add `embedded_action_lower.test.ts` verifying all `52 + 12 = 64` new blocks (`0` silent drops, deterministic classification, valid `CompiledActionIR` with accurate `sourceKind` and `isMagical`).
- [x] Update `SKILL.md` module map (`40 → 41`) and `skill_map.test.ts` (`toHaveLength(41)`).

### Step 4a: Martial Archetype Passives (`25` Archetypes / `172` Rows) — *Parallel w/ 4b*
- **Contracts:** `§2.1`
- **Files (disjoint from 4b; do not edit `passive_classifiers.ts` or `passive_parser.ts`):**
  - `typescript/src/compiler/parser/passive_stat_rules.ts`
  - `typescript/src/compiler/lower/archetype_passive_lower.ts`
  - `typescript/src/compiler/lower/archetype_passive_lower.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/lower/archetype_passive_lower.test.ts`
- **Wave / Final Gate:** Coordinator runs batched `npm.cmd run verify -- --gates typecheck,lint` after both `4a` and `4b` finish.
- **Model:** `inherit`

Checklist:
- [x] Read the `100` failing archetype clusters from `$env:TEMP/rise_5g1_clusters.json`.
- [x] Extend `passive_stat_rules.ts` using compact declarative pattern/lookup tables (target `<= ~400L`; split only if needed with `SKILL.md` sync — prefer table entries first) covering `foot`/`feet` speed bonuses (`Outlandish Speed`), `all defenses` (`Bulwark`), conditional attribute bonuses (`Amplified Anger` Willpower 3/6, `Battle-Scarred` Con 4/7), rank-upgrade deltas (`Battle-Scarred+`, `Amplified Anger+`, `Enduring Discipline+`), `\itemhead`-delimited choice lists (`Totemist` `Animal Instincts`/`+`), and archetype-only `pending_choice` / `roll_rule` / `non_combat_access` entries (`Totem Animal`, `Specialized Bulwark`, `Versatile Savagery`, `Limitless Recovery`, `Vital Discipline`, `Unbreakable`, `Insensible Rage`, `Titanic Rage`, `Primal Rush`, `Equipment Efficiency`, `Weapon Precision`, `Armor Expertise+`).
- [x] Export `STAGE_5G1_ARCHETYPES` (`25` archetypes across Barbarian, Fighter, Monk, Ranger, Rogue) in `archetype_passive_lower.ts` without removing `STAGE_5C_ARCHETYPES`.
- [x] Add unit tests in `archetype_passive_lower.test.ts` asserting **`172/172`** `RankAbility` rows across `STAGE_5G1_ARCHETYPES` parse **and** lower cleanly with `0` `UNPARSED_CLAUSE` (with targeted assertions for `Outlandish Speed`, `Bulwark`, `Amplified Anger`, `Battle-Scarred+`, and `Totemist` `\itemhead` parsing).

### Step 4b: Target Feats (`40` Feats / `168` Rows) & `COMPILED_FEATS` — *Parallel w/ 4a*
- **Contracts:** `§2.1`
- **Files (disjoint from 4a; do not edit `passive_classifiers.ts` or `passive_parser.ts`):**
  - `typescript/src/compiler/parser/passive_feat_rules.ts`
  - `typescript/src/compiler/lower/feat_passive_lower.ts`
  - `typescript/src/compiler/lower/feat_passive_lower.test.ts`
  - `typescript/src/builds/build_validator.ts`
  - `typescript/src/builds/build_validator.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/lower/feat_passive_lower.test.ts src/builds/build_validator.test.ts`
- **Wave / Final Gate:** Coordinator runs batched `npm.cmd run verify -- --gates typecheck,lint` after both `4a` and `4b` finish.
- **Model:** `inherit`

Checklist:
- [x] Read the `135` failing feat clusters from `$env:TEMP/rise_5g1_clusters.json`.
- [x] Extend `passive_feat_rules.ts` using compact declarative pattern/lookup tables (target `<= ~400L`) covering all `135` failing `5g`-owned rows across the `40` `5g-1` feats (`18` `Combat`, `1` `Combat, Magical`, `12` non-magical `General`, `9` non-magical `Skill`), including level `>= 12` rows of the `5` overlapping `5c` feats (`Ghostblade`, `Greatweapon Warrior`, `Toughness`, `Twin-Weapon Fighting`, `Weapon Focus`).
- [x] Export `STAGE_5G1_FEATS` (`40` feats) and a separate `EXCLUDED_STAGE_5G1_FEAT_KEYS` set (`// Temporary until Stage 5h unifies 5c + 5g sets.`) in `feat_passive_lower.ts` matching `src/compiler/data/combat_relevance_overrides.ts` / `audit_rules` (all `34` excluded rows within the `40` feats), leaving `STAGE_5C_FEATS` and `EXCLUDED_FEAT_FEATURE_KEYS` untouched.
- [x] Handle the `2` orphan `\plus` links (`Martial Training:12:0` `Equipment Training\plus` → `Equipment Expertise`; `Swiftrunner:18:1` `Rapid Movement\plus\plus` → `Rapid Movement`) and `Ascetic`'s duplicate `Sanctified Garb\plus` (lvl `12` and `18`) cleanly without editing `feats.generated.ts`.
- [x] Expand `COMPILED_FEATS` in `src/builds/build_validator.ts:69–78` from `8 → 43` (adding the `35` newly compiled `5g-1` feats while preserving the `3` `5c` caster feats `Mystic Synthesist`, `Prepared Spellcasting`, `Sphere Focus: Pyromancy`).
- [x] Update `src/builds/build_validator.test.ts` (`L212–225`, `L227–241`, `L280–290`): replace `'Arbalist'` with `'Blood Magic'` (verified `Casting, Magical` with non-empty `prerequisitesRaw`) and assert `COMPILED_FEATS.size === 43`, `has('Arbalist') === true`, and `has('Blood Magic') === false`.
- [x] Add unit tests in `feat_passive_lower.test.ts` asserting `168/168` `5g` rows compile with `0` `UNPARSED_CLAUSE` and `34/34` excluded rows classify `excluded_non_combat`.

### Step 5: Rank `1–7` Dual-Staging-`Creature` Martial Parity Suite
- **Contracts:** `§2.4`
- **Files:**
  - `typescript/src/builds/martial_parity_drift.ts` [new]
  - `typescript/src/builds/martial_parity.test.ts` [new]
- **Worker Gate:** `npx.cmd vitest run src/builds/martial_parity.test.ts` + `npm.cmd run verify -- --gates typecheck,lint`
- **Wave / Final Gate:** None
- **Model:** `inherit`

Checklist:
- [x] Author `src/builds/martial_parity.test.ts` iterating all `25` `STAGE_5G1_ARCHETYPES` × ranks `1..7` (`175` comparisons) by reusing `withBuiltCreature()` (`build_loader.ts:154`, minimal valid `CharacterBuildSpec` factory per archetype/rank, guaranteeing `finally` sheet cleanup and matching `build_loader.ts:249–297` pre-/post-recalc order), calling `diffCreatures()`, and explicitly comparing `compiled.initiative` vs. `legacy.initiative` (since `initiative` is absent from `DERIVED_STAT_READERS`).
- [x] Run the suite once to dump all diffs together, then populate `MARTIAL_PARITY_DRIFT_ALLOWLIST` in `src/builds/martial_parity_drift.ts` with every verified `.tex`-wins discrepancy (including `Battle-Scarred` Con `4/7`, `Savage Precision` `+1` Brawn, `Armor Expertise`, `Battlerager` Rage/size assumptions, `Totemist` Bear hardcode, `Sentinel` Fortitude hardcode, `Tactician` Defense hardcode, `PerfectedForm` Strength hardcode, and `JackOfAllTrades` Dex/Int hardcode).
- [x] Set deterministic baseline attributes/armor matching each class's canonical role (noting that `resetActiveAbilities()` isolates static stat parity; `stock_characters` active-ability grant parity remains Stage `5h`).
- [x] Assert **zero unlisted diffs** and **zero stale allowlist entries** across all `175` comparisons.

### Step 6: Seeded Martial Sim Smoke Suite, Ratchet & Single Exit Gate
- **Contracts:** `§2.1, §2.2, §2.3, §2.4`
- **Files:**
  - `typescript/src/builds/martial_sim_smoke.test.ts` [new]
  - `typescript/src/compiler/corpus.test.ts`
  - `.agent/planning/rules_compiler_plan.md`
  - `.agent/planning/rules_compiler_archetypes_feats_reference.md`
- **Worker Gate:** `npx.cmd vitest run src/builds/martial_sim_smoke.test.ts src/compiler/corpus.test.ts` **plus** the single full `npm.cmd run verify`
- **Wave / Final Gate:** None (do not re-run `npm.cmd run verify` at coordinator level after Step 6 passes cleanly).
- **Model:** `inherit`

Checklist:
- [x] Add `src/builds/martial_sim_smoke.test.ts` constructing authored martial builds for all `5` core martial classes (`Barbarian`, `Fighter`, `Monk`, `Ranger`, `Rogue`) via `loadBuildSpec(..., { useCompiler: true })` combining `5g-1` archetypes (ranks `4–7`), `5g-1` feats (incl. `Arbalist`, `Shieldbearer`, `Duelist`, `Sniper`, `Whirlwind Warrior`, `Toughness`), `5e` maneuvers, and `5d` weapon special materials + augments.
- [x] Run seeded `createScenario(...).simulate(20, false, { seed: 42 })` fights verifying: zero exceptions, finite positive DPR, exact additive `DprAttribution` sum invariance (`materialBonus` / `augmentBonus` non-negative where equipped), identical replay across two runs with the same seed, and `< 5s` wall time per test.
- [x] Update `src/compiler/corpus.test.ts`: add collection/compile loops iterating `STAGE_5G1_ARCHETYPES` (`172` rows) and `STAGE_5G1_FEATS` (`168` `5g` rows), ratchet `MIN_COMPILED` upward to the exact verified `5g-1` compiled total (keeping `MAX_ESCAPE_HATCHES = 2`), and enforce `MIN_MARTIAL_ARCHETYPE_ROWS = 172` and `MIN_MARTIAL_FEAT_ROWS = 168` with `0` `UNPARSED_CLAUSE`.
- [x] Remove `$env:TEMP/rise_5g1_clusters.json`, update `rules_compiler_archetypes_feats_reference.md` `Status` to `Completed`, and update `.agent/planning/rules_compiler_plan.md` §0 tracker noting `5g-1` Done (`5f` intentionally skipped; `5g-2`/`5g-3` pending).
- [x] Run the **single** full `npm.cmd run verify` and confirm PASS across all default gates.
