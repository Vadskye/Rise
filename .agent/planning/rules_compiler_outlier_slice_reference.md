# Reference Ledger: Stage 5c — Outlier-First & Benchmark Vertical Slice

- **Status:** Completed (based on `44b0e539a`)
- **Plan Date:** 2026-12-27
- **Baseline `HEAD`:** `Rise` `44b0e539a` (working tree: clean); `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` passed (`eol`: 428 LF files, `feats-lock`: 89 feats / 428 features / 32 embedded / `sha256=f68c42d9a830`, `typecheck`: 0 errors, `lint`: 0 errors / 0 warnings).
- **Summary:** Standalone evidence ledger grounding Stage `5c` of the Rise rules-text compiler against the 8 starter benchmark builds in `typescript/data/builds/`. Captures verified unit counts, legacy `*Modifiers()` `.tex`-vs-code drift bugs, pure-module ESLint boundaries, replacement equivalence, and user-confirmed design decisions. Retain permanently even if the paired plan is later deleted.

---

## 1. Canonical Domain / Spec Citations & Verified Legacy Drift

All 5 discrepancies below were found by reading the 15 legacy `*Modifiers()` implementations on `HEAD` `44b0e539a` alongside their `RankAbility` prose, `Feats.tex`, `sheet_worker.ts`, and `src/equipment/armor.ts:105-220`:

| Archetype / Rule | Canonical Source / Prose | Legacy `*Modifiers()` (`file:line`) | Status & Impact on 8 Starter Builds |
| --- | --- | --- | --- |
| `EquipmentTraining:1:Armor Expertise` | Light/unarmored: `+10` speed; Medium: full Dex up to `+4` (`min(dex, 4) - floor(dex/2)` vs `sheet_worker.ts:1162`); Heavy: `+1` Armor/Brawn/Fort | `fighter.ts:573-582` hardcodes `Armor Expertise (Light)` (`+10` speed) | **Bug (legacy shortcut):** `stock_fighter_11` wears `breastplate` (**heavy**, `armor.ts:205-214`); `outlier_dual_strike_stacker` wears `leather lamellar` (**medium**, `armor.ts:157-166`, `Dex 5` → **`+2` Armor Defense**). `.tex` wins. |
| `OutlandSavage:1:Savage Precision` | `+1` Brawn defense AND `+1` brawling accuracy | `barbarian.ts:631-639` applies only `+1` `brawling_accuracy` | **Bug (omission):** `outlier_stamina_burst` is missing `+1` Brawn in legacy output. `.tex` wins. |
| `BattleforgedResilience:2:Battle-Scarred` | `+4` durability, `+4` injury point, `+2` additional durability if `Con >= 4` | `barbarian.ts:527-541` omits the `Con >= 4` `+2` durability clause | **Bug (omission):** `outlier_stamina_burst` has Con `3 + 2 + 1 = 6 >= 4` (`sheet_worker.ts:1304`). `.tex` wins. |
| `SchoolSpecialist:1:School Specialization` | Player chooses 1 of 6 schools; Illusion grants `+1` acc and `+1` mag power (`+2` if `Per >= 4`) | `wizard.ts:662-672` assumes Illusion (`+1` acc) and omits mag power | **Intentional shortcut (drift):** Neither `stock_wizard_11` nor `outlier_buff_stacking_caster` specifies a school (note `outlier_buff_stacking_caster` takes `Sphere Focus: Pyromancy`, Evocation, `wizard.ts:467`). Compiler emits `pending_choice` (`5g`). |
| `WizardArcaneMagic:1:Mage Armor` | Body armor: `+1` Armor, `+1` durability; optional buckler shield: `+1` Armor, **`0` durability** | `wizard.ts:614-621` hardcodes `+2` Armor, **`+2` durability** | **Bug (durability overcount):** `'mage armor'` is not in `bodyArmorToKind()` (`creature.ts:254-267`), so `stock_wizard_11` relies on `wizard.ts:614-621`. With free hand (`weapons: []`), compiled `Mage Armor` applies **`+2` Armor, `+1` durability**. |
| `Assassin:1:Sneak Attack` | Embedded `activeability` (`\rank{1..7}`) | `rogue.ts:497` calls `creature.addSneakAttack('smallswords')` | **Dead grant in `build_loader.ts`:** Wiped by `creature.resetActiveAbilities()` (`build_loader.ts:132`). `outlier_crit_explosion_striker` supplies `"Sneak Attack 4"` explicitly. |

---

## 2. Grounded Codebase Snapshot (`HEAD` `44b0e539a`)

| File | Lines | Key Symbols / Verified Behavior |
| --- | ---: | --- |
| `typescript/data/builds/*.json` | 8 files | `stock_fighter_11`, `stock_rogue_11`, `stock_cleric_11`, `stock_wizard_11`, `outlier_crit_explosion_striker`, `outlier_dual_strike_stacker`, `outlier_buff_stacking_caster`, `outlier_stamina_burst`. None specify `specialMaterials`, `augments`, or choice picks (except `Weapon Focus` `subChoice`: `kama`, `smallsword`, `greataxe`). |
| `typescript/src/builds/build_loader.ts` | 201 | `applyModifiers()` → `resetActiveAbilities()` (L132) → `applyArchetypeActiveAbilities()` → `addManeuver`/`addSpell` → `applyStaticPassivesToCreature()` (L156) → `sheet.triggerRecalculation()` (L159) → `buildSnapshotForCreature()` (L175) → `applySnapshotPassives()` (L177) → `diffSheetSnapshot()` (L179). |
| `typescript/src/builds/build_parity.ts` | 68 | `diffSheetSnapshot()` only; no `diffCreatures()` helper yet. |
| `typescript/src/builds/build_validator.ts` | 643 | Unconditionally emits `UNCOMPILED_FEAT` warning at L335-340 for every valid feat. |
| `typescript/src/builds/build_spec_types.ts` | 204 | Defines `CreaturePassiveMod` (L45-68) and `SnapshotPassiveMod` (L70-72, currently only `crit_accuracy` and `weapon_tag`). |
| `typescript/src/builds/static_passives.ts` | 298 | `applyStaticPassivesToCreature()` and `applySnapshotPassives()`. `getSweepingCount` (L220-222) sums duplicate `Sweeping` object tags unless `removeTag: 'Sweeping'` is passed on upgrade. |
| `typescript/src/combat/combat_types.ts` | 500 | `CombatActionSpec` union (`attack \| self_buff \| zone \| heal`); `CombatHookKind` includes `onAttacked` (L263); `SelfBuffActionSpec` (L413-423) lacks `selfDamageFractionMaxHp`, `requireInjured`; `ActiveEffect` (L474-487) lacks `hooks`; `retaliate` supports `isMagical` (L360-366). |
| `typescript/src/combat/combat_turn.ts` | 1334 | `rollD10WithMode` (L102-116; call sites L665, reactive L1034); `self_buff` (L422-444, does not install `action.hooks`); `desperate_exertion` (L615); dispatches `onAttacked` (L855-862) and `onBeingHit` (L865, non-Miss only). |
| `typescript/src/combat/action_ai.ts` | 962 | EV scoring for `CombatActionSpec` and hooks. |
| `typescript/src/combat/ability_adapter.ts` | 533 | Exports `PLURAL_WEAPONS` normalization (L31-37); calls `parseAttackEffect`, dropping non-attack spells (`Fire Shield`, `Arcane Surge`, `Haste`) via `combat_scenario.ts:61-64`. |
| `typescript/src/compiler/` | 13 pure files | `normalize.ts` (488L), `frontends.ts` (443L), `pattern_dsl.ts` (409L), `combinators.ts` (362L), `visitor.ts` (351L, `dispatchWalk` L143), `resolve_functions_like.ts` (268L), `data/combat_relevance_overrides.ts` (248L), `lexer.ts` (216L), `ast.ts` (193L), `constants_match.ts` (178L), `escape_hatches.ts` (155L), `lower.ts` (129L), `types.ts` (78L). |
| `typescript/src/compiler/corpus.test.ts` | 31 | Scaffolding only (`MIN_COMPILED = 0` at L9, `MAX_ESCAPE_HATCHES = 0`). |
| `typescript/src/compiler/skill_map.test.ts` | 44 | Asserts `actualFiles` length `13` (L41) AND 1:1 parity with `SKILL.md` `### Module Map`. |
| `typescript/src/scripts/audit_rules.ts` | 1115 | `runRulesAudit()` (L786), `formatAuditReport()` (L1018). Imports `extractAbilitiesBatch` (L27), not `extractAbilityUnit` (`frontends.ts:88`). |
| `typescript/src/scripts/audit_rules_corpus.ts` | 54 | Only supports `--cluster-unparsed`, `--min-count`, `--json`. |
| `typescript/eslint.config.mjs` | 180 | L75-148 locks `src/compiler/**/*.ts` pure: forbids `combat/`, `builds/`, `classes/archetypes`, `Creature`, `weapons`, `fs`, `path`, `process`, `typescript`, `JSON.stringify`, `Math.random()`. |

### Exact Stage `5c` Starter-Build Corpus Inventory

| Corpus | Distinct Named Entities | Active Rows at Build Rank / Level | Deferred / Excluded |
| --- | ---: | ---: | --- |
| Archetypes | `15` (`ArcaneScholar`, `Assassin`, `BattleforgedResilience`, `ClericDivineMagic`, `CombatDiscipline`, `CombatTrickster`, `DivineSpellMastery`, `DomainInfluence`, `EquipmentTraining`, `JackOfAllTrades`, `MartialMastery`, `OutlandSavage`, `PrimalWarrior`, `SchoolSpecialist`, `WizardArcaneMagic`) | `52` (`rank <= 3` or `4`) | Higher ranks (`5–7`) deferred to `5g`; embedded `\parhead` augments belong to `5d` |
| Feats | `8` (`Ghostblade` L1480 le11=3/gt11=3 incl. `Spectral Slice` L1506-1522; `Greatweapon Warrior` L1549 le11=2/gt11=3; `Mystic Synthesist` L2259 le11=3/gt11=2; `Prepared Spellcasting` L2590 le11=3/gt11=3; `Sphere Focus: Pyromancy` L3707 le11=3/gt11=4; `Toughness` L4375 le11=3/gt11=2; `Twin-Weapon Fighting` L4519 le11=3/gt11=2; `Weapon Focus` L4631 le11=3/gt11=2) | `23` (`level <= 11`): `22` combat-relevant + `1` excluded (`Toughness:6:1` `Sleepless`, L4396-4402) | `21` level `12`/`18` features deferred to `5g` (sum `44`) |
| Maneuvers | `17` unique (`Heartpiercer`, `Desperate Pierce`, `Desperate Double Flurry` shared by 2 builds each) | `17` | `0` |
| Spells | `9` unique (`Armor Bolt Rank 4`, `Fortitude Bolt Rank 4`, `Reflex Cone Rank 4` shared by Cleric/Wizard 11) | `9` | `0` |
| **Total** | **`49` named entities** | **`100` combat-relevant + `1` excluded (`101`)** | — |

---

## 3. Enforcement-Tier Decisions

| Concern / Invariant | Chosen Tier | Why This Tier |
| --- | --- | --- |
| `src/compiler/` cannot import `src/combat/` or `src/builds/` | `ESLint / verify` | Enforced at `typescript/eslint.config.mjs:75-148`; bridged via `src/builds/compiler_adapter.ts` |
| Exhaustive AST traversal (`getAstChildren`, `mapAst`, `dispatchWalk`) | `Type / verify` | `assertNever(node)` in `visitor.ts` fails `typecheck` if any union variant is missed |
| `SKILL.md` module map matches `src/compiler/` 1:1 | `Script / verify` | `skill_map.test.ts` updated `13` → `17` → `19` → `21` |
| Escape hatches stay Rule-of-Two clean & non-`graduationReady` | `Script / verify` | `corpus.test.ts` locks `MIN_COMPILED = 100`, `MAX_ESCAPE_HATCHES = 2` with real `parseOnly()` shadow checks |
| Uncompiled feats still warn (`Arbalist`) | `Script / verify` | `build_validator.test.ts:212,221,273` plus compiled-feat suppression test |
| No legacy deletion before parity | `Script / verify` | `useCompiler` defaults `false`; dual isolated staging-`Creature` diff + action-level assertions |

---

## 4. Replacement Equivalence Matrix

| Old (`X`) | New (`Y`) | Behavioral Diff / Edge Cases | Golden Snapshot / Parity Gate |
| --- | --- | --- | --- |
| `build_loader.ts` hardcoded `*Modifiers()` only | Opt-in `useCompiler?: boolean` (default `false`) | Identical when `false`. When `true`, `.tex`-accurate passives fix the 5 legacy drift items (incl. `Mage Armor` `+2/+1` instead of `+2/+2`) and effect-only spells (`Fire Shield`, `Arcane Surge`, `Haste`) are no longer dropped | `starter_builds.test.ts` dual isolated staging-`Creature` diff + action-level parity |
| Global `UNCOMPILED_FEAT` warning in `build_validator.ts:335-340` | Per-feat suppression via `COMPILED_FEATS` (8 names) | Uncompiled feats (`Arbalist`) still emit `UNCOMPILED_FEAT`; `FEAT_PREREQUISITE_UNPARSED` remains unchanged | `build_validator.test.ts` |
| `corpus.test.ts` stub shadow check (`MIN_COMPILED = 0`) | Real `parseOnly()` shadow check (`MIN_COMPILED = 100`, `MAX_ESCAPE_HATCHES = 2`) | Hard-fails CI on regression or unexpected `graduationReady` | `corpus.test.ts` |

---

## 5. Helper-Body & Cross-Ref Spot-Checks

- `comprehensive_codex/Combat.tex:118` & `core_book/Glossary.tex:389`: `injured` is `hp <= injuryPoint` (inclusive `<=`).
- `typescript/src/abilities/mystic_spheres/pyromancy.ts:937-951` (`Fire Shield`): triggers on `onAttacked` (not `onBeingHit`), grants `empowered`, reactive attack vs Armor and Reflex (`isMagical: true`).
- `typescript/src/abilities/combat_styles/rip_and_tear.ts:316-322` (`Blood Trance`): `"may choose to lose a quarter of your maximum hit points. Then, if you are injured, you become briefly primed and empowered."`
- `typescript/src/abilities/combat_styles/perfect_precision.ts:51-58` (`Desperate Pierce`): `"spend one stamina to reroll the attack roll with a +4 accuracy bonus"` (no `"keep higher"` clause).
- `typescript/src/abilities/combat_styles/brute_force.ts:129-137` (`Steady Slam`): `cannotCrit` must zero `critCount`.
- `typescript/src/abilities/combat_styles/dirty_fighting.ts:470-478` (`Fake Out`): `-2` accuracy miss penalty is target-scoped.
- `comprehensive_codex/Feats.tex:2487-2494` (`Weapon Focus`): applies only to the focused weapon; both `outlier_dual_strike_stacker` (`smallsword` + `morningstar`) and `outlier_crit_explosion_striker` (`kama` + `battleaxe`) equip a second non-focused weapon.
- `comprehensive_codex/Feats.tex:931` (`Ghostblade:1:0` `Ghost Shroud`) + `sheet_worker.ts:1786-1870`: `hit_points_maximum = 10 + durability * rank`; `outlier_crit_explosion_striker` has `Dex=6, Wil=0, Con=2` (`Wil 0` below prereq `Wil 2`).
- `typescript/src/builds/build_validator.test.ts:212,221,273`: assert `UNCOMPILED_FEAT` for `Arbalist`.
- `typescript/src/builds/starter_builds.test.ts:24`: `ALLOWED_OUTLIER_WARNING_CODES = { 'UNCOMPILED_FEAT', 'FEAT_PREREQUISITE_UNPARSED' }`.
- Escape hatches verified distinct (0 Rule-of-Two candidates): `spell:delayed fireball` (`delayed_damage`: Cold-destroys-bead + coordinate-anchored AoE) and `maneuver:two-weapon rend` (`bespoke_syntax`: bleed equals exact damage dealt).

---

## 6. Prior-Art / Cross-Repo Pitfalls

- `boardgame` card-compiler lessons via `rules_compiler_plan.md`: separate `parseOnly` from lowering, keep `src/compiler/` strictly acyclic with zero `JSON.stringify` lookahead, enforce `unitKey`-namespaced escape hatches with Rule-of-Two checks, and lock monotonic ceilings in `corpus.test.ts`.
- Pre-check caught ESLint's ban on `@src/combat/` and `@src/builds/` inside `src/compiler/`: pure IR (`src/compiler/lower/ir.ts`) keeps `src/compiler/` pure while `src/builds/compiler_adapter.ts` bridges runtime types.

---

## 7. Key Trade-Offs, Rejected Alternatives & Multi-Part Headroom

- **User-confirmed decisions (2026-12-27 quizzes):**
  1. Active-at-build-rank/level only (`52` archetype rows, `23` level `<= 11` feat rows); unchosen choice containers typed `pending_choice` (`5d`/`5g`).
  2. Leave all 8 starter build JSONs untouched in `5c` (materials/augments exercised in `5d` for `6a`).
  3. Promote reusable mechanics to `src/combat/`; put only 2 genuine 1-of-1 riders (`delayed fireball` Cold-destroy/coordinate anchor, `two-weapon rend` bleed=damage) in `ESCAPE_HATCH_REGISTRY`.
  4. Wire opt-in `useCompiler?: boolean` (default `false`) in `build_loader.ts` + dual isolated staging-`Creature` parity oracle + action-level checks.
  5. Introduce `src/compiler/parser/` and `src/compiler/lower/` subdirectories in `5c` (`SKILL.md` + `skill_map.test.ts`: `13` → `21` modules, splitting archetype and feat passive lowerers for readability); keep `normalize.ts` (488L) untouched.
  6. `Ghostblade:1:0`: opt-in `max(Con, min(Dex, Wil))` post-recalc `hit_points_max` delta without mutating `durability` (zero `-8` HP drop on `Wil 0`).
  7. `Desperate Pierce`: allow spending stamina into negative values when `simHints.staminaPolicy === 'burnNegative'`, keeping the reroll result as written.
  8. `Mage Armor`: apply free-hand buckler when `weapons: []` as **`+2` Armor Defense, `+1` durability** (buckler adds `+1` Armor, `0` durability — fixing legacy `wizard.ts:614-621`'s `+2` durability bug).
- **Multi-Part LOC Headroom & Parent Sync:**
  - `combat_types.ts`: 500L → ~545L.
  - `combat_turn.ts`: 1334L → ~1385L (small extracted helper keeps `executeAttack` readable).
  - `action_ai.ts`: 962L → ~985L.
  - `audit_rules.ts`: 1115L → ~1165L.
  - `src/compiler/`: expands from 13 flat files to 21 files split across root + `parser/` + `lower/` + `data/`, leaving room for `5d`–`5g`.
  - Parent sync: update Stage `5c` row in `Rise/.agent/planning/rules_compiler_plan.md` at Step 7.
