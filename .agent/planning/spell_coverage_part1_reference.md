# Spell Coverage Part 1 — Reference Ledger

- **Status:** Completed (Part 1 executed cleanly; 0 remaining in Part 1 blocker buckets)
- **Baseline `HEAD`:** `255ceb546a1bcb0515f7a0f25eedb05928d4713d` (clean working tree)
- **Baseline Verification (`typescript/`):** `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` → **PASS** (`eol` 573 files LF, `feats-lock` 89 feats / 428 features / 32 embedded, `sha256=4e5e899e7f5c`, `typecheck` 0 errors, `lint` 0 errors / 0 warnings).
- **Locked User Design Decisions:**
  1. **Target cohort:** Spells only (`331` gap + `2` unparsed = `333` spells); skip the `6` gap cantrips.
  2. **Plan structure:** Multi-part staged series — Master Roadmap + executable Part 1 (`138` spells), followed by Part 2 (`40` gap + `1` hatch) and Part 3 (`155` gap).
  3. **Triage & reclassification:** Audit `MISSING_HOOK_MODIFIER_RULE` (79) and `NON_COMBAT_CLAUSE` (37) first: lower already-supported combat spells, reclassify verified non-combat utility spells to `excluded_non_combat`, and add reusable hooks only for genuine combat mechanics.
  4. **Spatial handling:** Abstract non-grid combat hooks (zone hazards, `flying`/`phasing`/`grounded` flags, anchor immunities) plus typed `spatialExclusion` metadata for pure map-geometry clauses.
  5. **Summon & Polymorph (Part 3):** Lightweight owner-attached effects in `FightState` without minion AI actors (**0 of 11** `MISSING_HOOK_SUMMON` spells create a combatant with HP).
  6. **`spell:delayed fireball` (Part 2):** Ignore the Cold-destruction bead effect; treat it as a standard `delayed_damage` spell and graduate it out of `ESCAPE_HATCH_REGISTRY` (bringing `hatch` to `0`).

---

## 1. Corpus Baseline (`audit:rules -- --coverage` on `HEAD`)

| Corpus | Total | Combat | Complete | Partial | Unsup | Gap | Excluded | Escape Hatch |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `archetype` | 456 | 456 | 456 | 0 | 0 | 0 | 0 | 0 |
| `augment` | 70 | 59 | 59 | 0 | 0 | 0 | 11 | 0 |
| `feat_feature` | 428 | 337 | 312 | 0 | 25 | 0 | 91 | 0 |
| `maneuver` | 302 | 302 | 302 | 0 | 0 | 0 | 0 | 0 |
| `cantrip` | 21 | 11 | 5 | 0 | 0 | 6 | 10 | 0 |
| `spell` | 957 | 915 | 582 | 0 | 2 | 331 | 42 | 1 |
| `ritual` | 169 | 0 | 0 | 0 | 0 | 0 | 169 | 0 |
| `material` | 15 | 15 | 15 | 0 | 0 | 0 | 0 | 0 |
| **TOTAL** | **2418** | **2095** | **1731** | **0** | **27** | **337** | **323** | **1** |

### Complete Spell Blocker Breakdown (`331` Gap + `2` Unparsed + `1` Hatch = `334`)

| Reason Code | Count | Target Part | Sub-Groups / Notes |
| :--- | ---: | :--- | :--- |
| `MISSING_HOOK_MODIFIER_RULE` | 79 | Part 1 | Mixed: already-supported buffs/defenses, skill/vision non-combat, granted actions, condition immunities, ranged/magic defense, weapon tags, plus some misrouted retaliation/delayed/stasis spells |
| `NON_COMBAT_CLAUSE` | 37 | Part 1 | Mixed: true non-combat skill/vision/light/rest spells + combat spells (`boon of annihilation`, `boon of invulnerability`, `cleansing water`, `restorative water`, `shrapnel grenade`, `mighty fling object`, `thunderdash`, `lightbeam dash`, `quicksilver infinity`, etc.) |
| `MISSING_HOOK_DAMAGE_REDUCTION` | 17 | Part 1 | Flat Armor/resist/vuln (5), half damage taken (3), miss chance (5), evasion no-miss-damage (2), cover/thorns (2) |
| `MISSING_HOOK_DISPEL_SUPPRESS` | 3 | Part 1 | `dispel magic`, `suppress magic`, `greater suppress magic` |
| `UNPARSED_CLAUSE` | 2 | Part 1 | `amnesiac charm`, `deep earthen anchor` |
| `MISSING_HOOK_RETALIATION` | 23 | Part 2 | Trigger rerolls and reactive retaliation |
| `MISSING_HOOK_DELAYED_DMG` | 11 | Part 2 | `next_turn_repeat` (6), `delayed_form` (5) |
| `ESCAPE_HATCH` (`delayed_damage`) | 1 | Part 2 | `spell:delayed fireball` (Cold-destroy bead ignored; graduate to standard `delayed_damage`) |
| `MISSING_HOOK_ILLUSION_SOCIAL` | 6 | Part 2 | `cryptic spells`, `demotivate`, `greater mirror image`, `mirror image`, `sympathetic link`, `unwavering faith` |
| `MISSING_HOOK_ZONE_BARRIER` | 76 | Part 3 | `zone` (38), `wall` (22), `barrier` (8), `undergrowth` (8) |
| `MISSING_HOOK_MOVEMENT_MODE` | 35 | Part 3 | Flight, aquatic, mistform, misty step, surfing slam, etc. |
| `MISSING_HOOK_POLYMORPH` | 25 | Part 3 | Natural-weapon forms, claws, tentacles, enlarge/shrink, divine might |
| `MISSING_HOOK_SUMMON` | 11 | Part 3 | **0 of 11 spawn an HP combatant:** hazard (2), minor dagger throw (2), drinkable buff potion (4), conjured gear/path duplicate (3) |
| `MISSING_HOOK_RESOURCE_ECONOMY` | 8 | Part 3 | `time lock -- mind`, `time lock -- health`, `floating armament`, `heavy floating armament`, `poison carrier`, `fire seeds`, `mighty fire seeds`, `vital regeneration` |

---

## 2. File LOC Inventory (Verified on `HEAD`)

| File | LOC | Role / Edit Risk |
| :--- | ---: | :--- |
| `typescript/src/combat/combat_turn.ts` | 1883 | Turn resolution, end-of-turn ticks, attack pipeline |
| `typescript/src/combat/action_ai.ts` | 1141 | Per-target EV scoring (`failureChance`/`missChance` at L496) |
| `typescript/src/combat/action_economy.ts` | 988 | Action slots, prone/ranged cover, reactive checks |
| `typescript/src/compiler/lower/action_lower.ts` | 807 | Active-ability lowering; **25 hardcoded `'spell:...'` fallbacks at L644–668** (`cantrip:*` at L641–643 untouched) |
| `typescript/src/combat/effects.ts` | 788 | Active effect modifiers, stacking, conditions |
| `typescript/src/combat/combat_math.ts` | 766 | Damage breakdown, `halfOnMiss`, `missChanceFailed` |
| `typescript/src/compiler/lower/embedded_action_lower.ts` | 755 | Embedded archetype/feat actions (untouched by Part 1) |
| `typescript/src/combat/combat_scenario.ts` | 675 | Scenario runner and stats |
| `typescript/src/combat/ability_behaviors.ts` | 641 | Unified pure behavior/predicate registry |
| `typescript/src/combat/combat_types.ts` | 622 | `CombatantSnapshot`, `CombatantRuntimeState`, `CombatHookEffect`, `FightState` |
| `typescript/src/combat/ability_adapter.ts` | 550 | Legacy adapter |
| `typescript/src/combat/combat_context.ts` | 342 | `deriveAttackContext`, `missChance` (L49, L240, L285) |
| `typescript/src/compiler/lower/ir.ts` | 318 | Pure `CompiledActionIR`, `CompiledHookIR` |
| `typescript/src/compiler/data/combat_relevance_overrides.ts` | 255 | `COMBAT_RELEVANCE_OVERRIDES` (`excluded_non_combat`) |
| `typescript/src/combat/zones.ts` | 198 | Zone spawn/tick/barrier helpers (Part 3 foundation) |
| `typescript/src/compiler/escape_hatches.ts` | 168 | `ESCAPE_HATCH_REGISTRY` (only `spell:delayed fireball`; Part 2 target) |
| `typescript/src/core_mechanics/effect_ids.ts` | 100 | Closed `ENGINE_EFFECT_IDS`, `PENDING_COMBAT_EFFECTS`, `EXCLUDED_NON_COMBAT_EFFECTS` |
| `typescript/src/combat/delayed_effects.ts` | 85 | `queueDelayedDamage`, `tickDelayedEffects` (Part 2 foundation) |

---

## 3. Existing Engine Primitives Reused

- `combat_context.ts:49,240,285`: `missChance` (`0..1` max-wins across `dazzled`, `blinded`, target `invisible`).
- `action_ai.ts:496`: `(1 - ctx.failureChance) * (1 - ctx.missChance)` already models failure/miss EV.
- `core_mechanics/effect_ids.ts`: `braced`, `shielded`, `fortified`, `empowered`, `focused`, `honed`, `maximized`, `primed`, `steeled`, `enraged`, `unaware`, `resistant`, `vulnerable`, `stasis`, `failure chance`.
- `combat/combat_types.ts`: `conditional_cleanse`, `prevent_next_condition`, `retaliate`, `delayed_damage`, `spawn_zone`, `grant_action`, `modify_speed`.
- `compiler/data/combat_relevance_overrides.ts`: `RelevanceOwner = '5c' | '5d' | '5e' | '5f' | '5g' | 'excluded_non_combat'`.

---

## 4. Exhaustive Part 1 Spell Inventory (`138` Spells)

### A. `UNPARSED_CLAUSE` (2)
`spell:amnesiac charm`, `spell:deep earthen anchor`.

### B. `MISSING_HOOK_DISPEL_SUPPRESS` (3)
`spell:dispel magic`, `spell:greater suppress magic`, `spell:suppress magic`.

### C. `MISSING_HOOK_DAMAGE_REDUCTION` (17)
`spell:accelerated evasion`, `spell:barkskin`, `spell:blink`, `spell:blur`, `spell:endure tribulation`, `spell:greater accelerated evasion`, `spell:greater fungal armor`, `spell:kinetic ablation`, `spell:mass vineward`, `spell:meld into shadow`, `spell:protective bubble`, `spell:shadow cloak`, `spell:shadow mantle`, `spell:shared thorns`, `spell:stoneskin`, `spell:sudden jellification`, `spell:waterward`.

### D. `NON_COMBAT_CLAUSE` (37)
`spell:accelerated legerdemain`, `spell:alluring presence`, `spell:beacon of light`, `spell:blessing of recovery`, `spell:boon of annihilation`, `spell:boon of invulnerability`, `spell:camouflage`, `spell:cleansing water`, `spell:conceal`, `spell:darkfriend`, `spell:distant thunderdash`, `spell:divine authority`, `spell:earthcraft`, `spell:earthen fortification`, `spell:enhanced senses`, `spell:friend to animals`, `spell:greater beacon of light`, `spell:instant arrow`, `spell:instant magic weapon`, `spell:instant weapon`, `spell:lifesense`, `spell:lifesight`, `spell:lightbeam dash`, `spell:mighty fling object`, `spell:mighty shrapnel grenade`, `spell:mystic forge`, `spell:ominous presence`, `spell:quicksilver infinity`, `spell:restorative water`, `spell:shadowsight`, `spell:shrapnel grenade`, `spell:slippery escapist`, `spell:survivalist`, `spell:thunderdash`, `spell:tremorsense`, `spell:tremorsight`, `spell:vital intuition`.

### E. `MISSING_HOOK_MODIFIER_RULE` (79)
`spell:acidic blood`, `spell:artisan's touch`, `spell:blessing of divine warning`, `spell:blessing of freedom`, `spell:blessing of physical prowess`, `spell:blessing of proficiency`, `spell:blessing of the purified body`, `spell:blindsense`, `spell:blindsight`, `spell:boon of aggression`, `spell:boon of deadly fortune`, `spell:boon of living steel`, `spell:boon of precision`, `spell:boon of protection`, `spell:boon of tempered steel`, `spell:call lightning`, `spell:color spray`, `spell:distant spells`, `spell:divine mantle`, `spell:divine offering`, `spell:earthen anchor`, `spell:empowered magnetic blade`, `spell:extended sinews`, `spell:extra chain`, `spell:faithful endurance`, `spell:flame blade`, `spell:force extension`, `spell:foresight`, `spell:fungal armor`, `spell:gift of knowledge`, `spell:greater barkskin`, `spell:greater distant spells`, `spell:greater divine mantle`, `spell:greater extended sinews`, `spell:greater foresee safety`, `spell:greater pour time sideways`, `spell:greater precognitive precision`, `spell:greater reveal proficiency`, `spell:greater reveal victory`, `spell:greater shadowguide`, `spell:greater stoneskin`, `spell:greater waterward`, `spell:greater wind screen`, `spell:imbue weapon`, `spell:lifebomb`, `spell:lifegift`, `spell:magnetic blade`, `spell:mass blindsense`, `spell:mass blindsight`, `spell:mass boon of protection`, `spell:mass earthen anchor`, `spell:mass phasing blade`, `spell:massive lifebomb`, `spell:mental reload`, `spell:mighty acidic blood`, `spell:mighty call lightning`, `spell:mighty retributive lifebond`, `spell:minor bodymorph`, `spell:personal aquarium`, `spell:phasing blade`, `spell:phasing spells`, `spell:pour time sideways`, `spell:precognitive precision`, `spell:proprioception`, `spell:resist magic`, `spell:retributive lifebond`, `spell:reveal proficiency`, `spell:reveal victory`, `spell:shadowguide`, `spell:shillelagh`, `spell:short-circuit`, `spell:social intuition`, `spell:sturdy personal aquarium`, `spell:temporal stasis`, `spell:vital endurance`, `spell:wind screen`, `spell:wind shear`, `spell:windblade`, `spell:zephyr shield`.

---

## 5. Part 3 Handoff Note: All 11 `MISSING_HOOK_SUMMON` Spells (Verified 0/11 HP Actors)

| Spell | Category | Behavior Summary |
| :--- | :--- | :--- |
| `ball lightning`, `mighty ball lightning` | Movable hazard (2) | End-of-turn AoE vs. Reflex & Fortitude in ball's space; no HP/AC |
| `bladeswarm`, `daggerswarm` | Granted minor action (2) | Infinite-ammo minor-action dagger throw vs. Armor (`+1` acc) |
| `bracing concoction`, `concoction of power`, `maximal concoction`, `priming concoction` | Consumable buff potion (4) | Creates vial; drinking grants brief buff(s) |
| `forge`, `instant shield` | Conjured gear (2) | Creates weapon/shield/armor overlay |
| `charged dash` | Path duplicate (1) | Sustain-end path attack vs. Reflex + teleport; no HP/AC |

---

## 6. Test Suites Asserting Current Part 1 Spell Gaps

Confirmed via `rg -n` on `HEAD`:
- `typescript/src/compiler/corpus.test.ts:510` — asserts `unparsedSpellKeys.sort()` equals `['spell:amnesiac charm', 'spell:deep earthen anchor']`.
- `typescript/src/compiler/lower/action_lower.test.ts:686-697` — asserts `wind screen`, `greater wind screen`, `endure tribulation`, `sudden jellification`, `kinetic ablation`, `earthen anchor`, `mass earthen anchor`, `extra chain` return `unsupported_engine_gap`.
- `typescript/src/compiler/parser/spell_attack_variants.test.ts:146-162` — asserts weapon-tag grants and keep-highest rerolls route to `modifier_rule`.
- `typescript/src/compiler/parser/spell_summons_niche.test.ts:52-66` — asserts `illusion_or_social` / `non_combat_utility` route to their `reasonCode`s.

---

## 7. Canonical Rules Sources & Related Documents

- `comprehensive_codex/combat/` (incl. `obstacles_and_cover.tex:22-25` for `+2` Armor/Brawn cover & obstacle redirect), `core_book/Glossary.tex`, `core_book/Reference.tex` (miss/failure chance, half damage, `resistant`/`vulnerable`, `unaware`, `slowed`, `Vital Wounds`, `grounded`).
- `typescript/src/scripts/audit_rules.ts`, `audit_rules_coverage.ts`, `audit_rules_stats.ts`.
- Parent plans: [combat_simulator_roadmap.md](combat_simulator_roadmap.md), [ability_inspection_and_engine_gaps_reference.md](ability_inspection_and_engine_gaps_reference.md).
