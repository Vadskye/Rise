# Reference Ledger: Stage 5g (Archetypes, Non-Augment `\parhead` Sub-Choices & Feats)

- **Status:** Completed (Stage `5g-1` martial-first slice Done; `5g-2`/`5g-3` deferred)
- **Plan Date:** 2026-12-27
- **Baseline `HEAD`:** `Rise` `15dbfe4ae` (`finish maneuver implementation`); clean working tree; `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` PASS (`eol` `478` LF files, `feats-lock` `89`/`428`/`32` `sha256=f68c42d9a830`, `typecheck` `0` errors, `lint` `0` errors / `0` warnings).
- **Summary:** Permanently retained ground-truth ledger for Stage `5g` of the Rise rules-text compiler. Stage `5f` (spells & cantrips) is intentionally skipped while `5g-1` validates end-to-end parsing, rank `1–7` parity, and combat simulation across the 5 core martial classes (`25` archetypes / `172` rows) and `40` martial/non-magical combat-relevant feats (`168` `5g` rows).

---

## 1. Canonical Domain / Spec Citations

| Topic / Rule | Canonical Source | Current Code | Status |
| --- | --- | --- | --- |
| `Battle-Scarred` Con `4/7` `+2` durability | `barbarian.ts` `RankAbility` prose | `barbarian.ts:527–541` omits Con `4/7` rider | **Bug in legacy `*Modifiers()`** (`.tex` wins) |
| `Savage Precision` `+1` Brawn defense | `barbarian.ts` `RankAbility` prose | `barbarian.ts:631–639` omits `+1` Brawn | **Bug in legacy `*Modifiers()`** (`.tex` wins) |
| `Armor Expertise` Light/Medium/Heavy tiers | `fighter.ts` `RankAbility` prose | `fighter.ts:573–582` hardcodes Light (`+10` speed) | **Intentional simplification in legacy** (`.tex` wins) |
| `Battlerager` Rage / size Large assumptions | `barbarian.ts` `RankAbility` prose | `barbarian.ts:627` assumes Rage active & size Large | **Legacy approximation** (`.tex` wins) |
| Arbitrary choice hardcodes (`Totemist`, `Sentinel`, `Tactician`, `PerfectedForm`, `JackOfAllTrades`) | Archetype prose | Legacy `*Modifiers()` picks Bear / Fortitude / Defense / Strength / Dex+Int | **Legacy approximation** (`pending_choice` in compiler) |
| `Creature.initiative` | `comprehensive_codex/Combat.tex` | `creature.ts:106,1257` (absent from `CombatantSnapshot`) | **Match** — wire on `CreaturePassiveMod` only |

---

## 2. Grounded Codebase Snapshot (`HEAD` `15dbfe4ae`)

| File | Lines | Key Symbols / Verified Facts |
| --- | ---: | --- |
| `typescript/src/compiler/parser/passive_parser.ts` | 850 | Only 3 importers (`archetype_passive_lower.ts`, `archetype_passive_lower.test.ts`, `feat_passive_lower.ts`). Must split before expanding. |
| `typescript/src/compiler/normalize.ts` | 490 | Missing `\itemhead` (`10×` in `5g-1`) and `\level` (`4×` in `5g-1`). |
| `typescript/src/compiler/ast.ts` | 324 | `CompilerDerivedStatKey` has 18 keys (missing `'initiative'`); `PassiveModPayload` has 13 variants. |
| `typescript/src/compiler/lower/archetype_passive_lower.ts` | 202 | `STAGE_5C_ARCHETYPES` (`15`), `ARCHETYPE_EMBEDDED_ABILITIES` (`9` unique slugs / `10` instances). |
| `typescript/src/compiler/lower/feat_passive_lower.ts` | 261 | `STAGE_5C_FEATS` (`8`, `23` lvl `<= 11` rows), `EXCLUDED_FEAT_FEATURE_KEYS` (`Toughness:6:1` only); `resolveEmbeddedActionUnit` reads only `embeddedAbilities[0]`. |
| `typescript/src/builds/compiler_adapter.ts` | 787 | `translatePassiveMod` treats `conditional_area_expand`, `pending_choice`, `non_combat_access` as no-ops. |
| `typescript/src/builds/build_loader.ts` | 388 | Calls `creature.resetActiveAbilities()` at `L265` on both paths, isolating static modifier parity from `addManeuver`/`addSpell` grants. |
| `typescript/src/builds/build_parity.ts` | 426 | Exports `diffCreatures` and `diffCompiledVsLegacyBuild` (`DERIVED_STAT_READERS` has 18 keys, no `initiative`). |
| `typescript/src/builds/build_validator.ts` | 664 | `COMPILED_FEATS` (`L69–78`) hardcoded to `8` Stage `5c` feats; emits `UNCOMPILED_FEAT` at `L351–358`. |
| `typescript/src/builds/static_passives.ts` | 382 | `DERIVED_STAT_TO_SHEET_STAT` (`L15–34`) has 18 keys (missing `initiative`). |
| `typescript/src/compiler/corpus.test.ts` | 280 | `MIN_COMPILED = 450`, `MIN_MANEUVERS_PARSED = 302`, `MIN_MANEUVERS_COMPLETE = 301`, `MAX_MANEUVERS_ENGINE_GAP = 1`, `MAX_ESCAPE_HATCHES = 2`. |
| `typescript/src/compiler/skill_map.test.ts` | 44 | Enforces exact `36` non-test `.ts` files under `src/compiler/` against `rules-compiler/SKILL.md`. |

### Corpus Partitions (`5g-1` vs. Deferred `5g-2`/`5g-3`)

| Corpus | Total (`audit:rules`) | `5g-1` Scope | Deferred (`5g-2`/`5g-3`) |
| --- | --- | --- | --- |
| Archetypes (`RankAbility`) | `65` / `459` rows (`102` embedded) | **`25` / `172` rows** (`72` ok, `100` fail; `52` new + `7` `5c` embedded) | `30` spellcaster/hybrid (`197` rows) + `10` uncommon species (`90` rows) |
| Non-augment `\parhead` headers | `8` (`5g`-owned) | `0` (all 8 belong to `ArcaneScholar`, `CovenantKeeper`, `Alchemist`) | `8` (`Soulwoven Spell`, `Arcane Tattoo`, `Expanded Sphere Access`, `Sphere Specialization`, `Covenant of Bloodforging/Bloodsharing/Soulcursing`, `Explosive Construction`) |
| Feats (`5g` features) | `77` feats / `337` `5g` rows (`91` excl.) | **`40` feats / `168` `5g` rows** (`33` ok, `135` fail; `34` excl.; `12` new + `1` `5c` embedded) | `37` feats / `169` `5g` rows (`Casting, Magical`, `Magical, Spell`, `General, Magical`, `Ancestry*`) |
| `COMPILED_FEATS` | `89` total feats | **`8 → 43`** (`5` overlap `5c`; `35` new) | Remaining `46` feats (`12` excluded-only + `34` deferred magical/ancestry) |

### Full `5g-1` Embedded Ability Inventory (`64` New Blocks)

- **Archetypes (`52` new):** `barbarian.ts` (`3`: `Rage`, `Aggravated Violence`, `Feral Frenzy`); `fighter.ts` (`13`: `Cleansing Discipline`, `Sentinel's Challenge`, `Dogpile`, `Duck and Cover`, `Follow My Lead`, `Group Up`, `Hold The Line`, `Keep Moving`, `Lead From the Front`, `Rush`, `Stand Your Ground`, `Coordinated Charge`, `Shifting Stance`); `monk.ts` (`18`: `Death From Above`, `Abandon the Fragile Self`, `Burst of Blinding Speed`, `Calm the Inner Tempest`, `Extend the Flow of Ki`, `Flash Step`, `Flurry of a Thousand Cuts`, `Hear the Rustling Wings`, `Kindle the Living Flame`, `Leap of the Heavens`, `Rest Atop the Precipice`, `Scale the Highest Tower`, `Shelter from Falling Rain`, `Step Between the Mystic Worlds`, `Thread the Eye of the Storm`, `Surpass the Mortal Limits`, `Invested Blow`, `Perfect Blow`); `ranger.ts` (`15`: `Animal Companion`, `Tag-Team Takedown`, `Banestrike`, `Quarry`, `Anchoring`, `Bring Down`, `Coordinated Stealth`, `Decoy`, `Distraction`, `Swarm Hunter`, `Titanslayer`, `Vigilant`, `Wolfpack`, `No Escape`, `Ambush`); `rogue.ts` (`3`: `Assassination`, `Fool Them Once`, `What's That Over There`).
- **Feats (`12` new):** `Duelist` (`Deliver the Duel`), `Heavenly Warrior` (`Call to Heaven`, `Heavenly Descent`), `Juggernaut` (`Trample`), `Leadership` (`Battle Command`), `Martial Training` (`Versatile Blow`), `Medicine Specialization` (`Healing Touch`), `Null` (`Shred Magic`), `Regenerator` (`Regenerative Recovery`), `Shieldbearer` (`Shield Slam`), `Sniper` (`Aim`), `Whirlwind Warrior` (`Cyclone`).

### Special `feat_feature` Edge Cases Observed on `HEAD`

- **Orphan `\plus` features (`2`):** `Martial Training:12:0` (`Equipment Training\plus` → base is `Equipment Expertise`), `Swiftrunner:18:1` (`Rapid Movement\plus\plus` → base is `Rapid Movement`).
- **Repeated same-name feature in `5g-1`:** `Ascetic` has `Sanctified Garb\plus` at both lvl `12` and lvl `18`.
- **Deferred repeated name (`5g-2`):** `Spellwarped` has `Spell Rank` at lvls `3, 6, 9, 12, 15, 18, 21`.

---

## 3. Enforcement-Tier Decisions

| Concern / Invariant | Chosen Tier | Why This Tier |
| --- | --- | --- |
| `src/compiler/` purity & `JSON.stringify` ban | `ESLint/verify` (`eslint.config.mjs:75–148`) | Blocks Node/combat/builds leaks automatically |
| Pure module map 1:1 with `SKILL.md` | `Script/verify` (`skill_map.test.ts`) | Fails CI immediately on undocumented files (`36 → 40 → 41`) |
| `172` martial archetype + `168` feat rows parse/lower | `Script/verify` (`corpus.test.ts`) | Monotonic ratchet prevents silent coverage regression |
| `.tex`-wins legacy drift allowlist | `Script/verify` (`martial_parity.test.ts`) | Fails on unlisted diffs and stale drift rows |
| `COMPILED_FEATS` warning suppression | `Script/verify` (`build_validator.test.ts`) | Verified fixture swap `'Arbalist'` → `'Blood Magic'` |

---

## 4. Replacement Equivalence Matrix

`N/A — no legacy runtime code deleted in 5g-1.` (`*Modifiers()`, `parse_attack_effect.ts`, and `parse_archetype_active_ability.ts` remain as read-only oracle until Stage `5h`.)

---

## 5. Helper-Body & Cross-Ref Spot-Checks

- `build_loader.ts:265`: calls `creature.resetActiveAbilities()` immediately after `applyModifiers()` on both legacy and compiled paths — therefore `addManeuver()` (`primalWarrior`, `martialMastery`, `esotericWarrior`, `wildernessWarrior`, `combatTrickster`, `pactboundWarrior`) and `addSpell()` grants are not active during `diffCreatures()`; `stock_characters/*.ts` active-ability grant parity belongs to `5h`.
- `build_validator.test.ts:212–225,227–241,280–290`: hardcodes `'Arbalist'` and `COMPILED_FEATS.size === 8`; `'Blood Magic'` (`Casting, Magical`, prerequisites: `Access to a \glossterm{mystic sphere}, Constitution 2, \trait{blooded}.`) is the verified uncompiled replacement fixture.
- `archetype_passive_lower.test.ts:124` & `feat_passive_lower.test.ts:148`: assert exact equality on `ARCHETYPE_EMBEDDED_ABILITIES` (`9` `5c` slugs) and `EXCLUDED_FEAT_FEATURE_KEYS` (`Toughness:6:1`) — `5g-1` adds separate `STAGE_5G1_EMBEDDED_ABILITIES` and `EXCLUDED_STAGE_5G1_FEAT_KEYS` sets.
- `passive_parser.ts:43`: `EMBEDDED_BLOCK_RE` matches only `(magical)?(active|attune)ability`, missing `triggeredability`, `magicaltriggeredability`, `sustainability`, and `magicalsustainability` blocks present in `5g-1` (`normalize.ts:199–204` defines all 10 environments).
- `ir.ts:81,108,128`, `action_lower.ts:44–52`, `action_support_lower.ts:199–203`, `combat_types.ts:378–385`, `compiler_adapter.ts:523–591`: currently reject `sourceKind: 'archetype'` on all 3 variants and `'feat_feature'` on `self_buff`/`heal`, and `compiler_adapter.ts:529,543,573` default non-`'maneuver'` actions to `magicalPower`. (Verified zero exhaustive switches on `BaseActionSpec['sourceKind']`.)
- `compile_build.ts:62–93`: currently pushes only `CompiledPassiveIR` for archetypes and a single discriminated output for feats; `CompiledFeatureBundle` lets both emit surrounding passive prose **and** compiled embedded actions into `CompiledBuildIR.actions[]`.
- `types.ts:23–32`: `CompileReasonCode` currently has no `'PENDING_CHOICE'` code (verified zero exhaustive switches across the repo).
- `starter_builds.test.ts:30`: allows `'UNCOMPILED_FEAT'` in `ALLOWED_OUTLIER_WARNING_CODES` (keep intact until `5g-2`/`5g-3`).
- `combat_scenario.ts:199`: `CombatScenario.simulate(iterations, verbose, options?: { seed?: number })` runs isolated fight-local state with deterministic RNG.
- `creature.ts:106,1257`: `initiative` exists on `Creature`, not `CombatantSnapshot` (`combat_types.ts`).

---

## 6. Prior-Art / Cross-Repo Pitfalls

- **`5e-a` `passive_parser.ts` / `clause_patterns.ts` lesson:** Splitting monolithic parsers (`850L` → thin orchestrator + `passive_embedded.ts`, `passive_stat_rules.ts`, `passive_feat_rules.ts`, and shared `passive_classifiers.ts`) *before* adding broad corpus rules keeps every module readable, unlocks parallel `4a`/`4b` rule tracks, and avoids merge/context blowups.
- **`5d` `skill_map.test.ts` lockstep rule:** Update `SKILL.md` and `skill_map.test.ts` in the exact step adding a new `.ts` file under `src/compiler/` (`36 → 40 → 41`).
- **Rule-of-Two / real-corpus-only grammar:** Every new `PassiveModPayload` variant matches `>= 1` real `5g-1` unit; do not add speculative spellcaster variants ahead of `5g-2`.

---

## 7. Key Trade-Offs, Rejected Alternatives & Multi-Part Headroom

- **Martial-first `5g-1` over full `65`-archetype dump:** Aligns with user's explicit decision to skip `5f` and validate martial parsing + combat simulation before investing in spells and caster archetypes.
- **Route (not force-compile) unsupported embedded blocks:** `64` new embedded blocks include companion AI and formation abilities outside the current combat engine; explicit `unsupported_engine_gap` / `pending_choice` prevents silent drops and scope explosion.
- **Multi-Part LOC Headroom & Cross-Doc Sync:**
  - `passive_parser.ts`: `850L` → ~`160L` (plus 3 focused helpers ~`130–260L` each), leaving headroom for `5g-2`/`5g-3`.
  - `compiler_adapter.ts`: `787L` → ~`812L` (minimal `switch` extension only; parity drift and sim tests live in separate files).
  - `rules_compiler_plan.md`: §0 tracker synced at `5g-1` exit (noting `5f` skipped and `5g-2`/`5g-3` remaining).
