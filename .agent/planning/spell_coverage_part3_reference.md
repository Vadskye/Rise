# Spell Coverage Part 3 — Reference Ledger

- **Status:** Completed
- **Plan Date:** 2026-12-30
- **Baseline `HEAD`:** `25e65e27c0c2edc9c9164167d54b9bf642eb0e05` (4 unrelated pre-existing modified files: `.agent/planning/stock_builds_all_classes.md`, `.agent/planning/stock_builds_all_classes_reference.md`, `typescript/src/scripts/balance_diagnostics.ts`, `typescript/src/scripts/balance_diagnostics.test.ts`).
- **Baseline Verification (`typescript/`):** `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` → **PASS** (`eol` 582 LF, `feats-lock` 89 feats / 428 features / 32 embedded, `sha256=4e5e899e7f5c`, `typecheck` 0 errors, `lint` 0 errors / 0 warnings).
- **Summary:** Permanent ADR and exhaustive 165-spell ground-truth inventory for closing all remaining Part 3 combat spell gaps (`MISSING_HOOK_ZONE_BARRIER`: 77, `MISSING_HOOK_MOVEMENT_MODE`: 38, `MISSING_HOOK_POLYMORPH`: 25, `MISSING_HOOK_SUMMON`: 16, `MISSING_HOOK_RESOURCE_ECONOMY`: 9), moving `spell` coverage from `719/884` (`81.3%` combat, `gap=165`, `excl=73`, `hatch=0`) to `866/866` (`100.0%` combat, `gap=0`, `excl=91`, `hatch=0`). Retain permanently even if the paired plan is deleted.

---

## 1. Canonical Domain / Spec Citations

| Topic / Rule | Canonical Source (`file:line` or doc) | Current Code (`file:line`) | Status |
| :--- | :--- | :--- | :--- |
| Non-grid spatial abstraction & no minion AI actors | `spell_coverage_roadmap.md` locked decisions #4 & #5 | `typescript/src/compiler/ast.ts:36-44` (`SpatialExclusionKind`) | Match — pure geometry emits typed `spatialExclusions`; zero 2D grid or minion actors |
| `cover` (`+2` Armor/Brawn) & `concealment` (`20%` targeted miss chance) | `core_book/Glossary.tex:180-181,195` | `typescript/src/combat/combat_context.ts:333-349` | Partial — effect flags exist; active `ActiveZone` cover/concealment scan missing |
| `difficult terrain` (+5 ft), `burrow`, `climb`, `swim`, `undergrowth` | `core_book/Glossary.tex:125,167,243,353,414,751`, `comprehensive_codex/combat/movement.tex:78-163` | No runtime movement-mode flags on `CombatantRuntimeState` | Missing — added as pure non-grid flags/modifiers in Part 3 |
| `massive wall of stone` raw LaTeX prose | Generated corpus text (`rawText`) | Raw text copy-pastes `"shimmering magical field that does not block sight"` | Source prose bug — model as solid stone wall (`hpPowerMultiplier: 5`, no see-through) |
| `mass stonefist` raw LaTeX prose | Generated corpus text (`rawText`) | Missing `"Except that: affects up to five allies"` line | Source prose omission — model with `targetScope: 'self_and_allies'` |
| `blade barrier` / `enervating wall` / `wall of fire` / `wall of water` typos | Generated corpus text (`rawText`) | `"through the the wall"`, `"twice times your power"` | Minor source typos; zero mechanical impact |
| `divine might` vs `enlarge` Brawn bonus | Generated corpus text (`rawText`) | `divine might` / `greater divine might` omit Brawn defense bonus (grant Str weight limit + Reflex penalty + `-10` speed only) | Intentional canon rule — omit Brawn bonus for `divine might` pair |
| `acid rain` / `massive acid rain` 50 ft open space | Generated corpus text (`rawText`) | Non-grid ceiling precondition | Intentional simplification — emit `spatialExclusions: ['vertical_height']` |

---

## 2. Grounded Codebase Snapshot (`HEAD`)

### Coverage Baseline (`audit:rules -- --coverage`)

| Corpus | Total | Combat | Complete | Partial | Unsup | Gap | Excluded | Escape Hatch |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `archetype` | 456 | 456 | 456 | 0 | 0 | 0 | 0 | 0 |
| `augment` | 70 | 59 | 59 | 0 | 0 | 0 | 11 | 0 |
| `feat_feature` | 428 | 337 | 312 | 0 | 25 | 0 | 91 | 0 |
| `maneuver` | 302 | 302 | 302 | 0 | 0 | 0 | 0 | 0 |
| `cantrip` | 21 | 11 | 6 | 0 | 0 | 5 | 10 | 0 |
| `spell` | 957 | 884 | 719 | 0 | 0 | 165 | 73 | 0 |
| `ritual` | 169 | 0 | 0 | 0 | 0 | 0 | 169 | 0 |
| `material` | 15 | 15 | 15 | 0 | 0 | 0 | 0 | 0 |
| **TOTAL** | **2418** | **2064** | **1869** | **0** | **25** | **170** | **354** | **0** |

*(Note: Live `HEAD` `cantrip` is `6/11` combat complete, `5` gap, `10` excluded — one cantrip improved since the original roadmap snapshot.)*

### Exact Symmetric Set Diff (Roadmap vs. Live `HEAD`)

| Reason Code | Roadmap Count | Live `HEAD` Count | Excluded | Misrouted Attack | Primary Part 3 Bucket | Delta |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| `MISSING_HOOK_ZONE_BARRIER` | 77 | 77 | 6 | 9 | 62 | 0 |
| `MISSING_HOOK_MOVEMENT_MODE` | 38 | 38 | 4 | 0 | 34 | 0 |
| `MISSING_HOOK_POLYMORPH` | 25 | 25 | 0 | 0 | 25 | 0 |
| `MISSING_HOOK_SUMMON` | 16 | 16 | 5 | 0 | 11 | 0 |
| `MISSING_HOOK_RESOURCE_ECONOMY` | 9 | 9 | 3 | 0 | 6 | 0 |
| **TOTAL** | **165** | **165** | **18** | **9** | **138** | **0** |

Verified by script (`union size = 165`, `unknown keys = []`, `overlap = 0`).

### Exhaustive 165-Spell Inventory

- **Excluded Non-Combat (`18` via `COMBAT_RELEVANCE_OVERRIDES`):**
  - From `ZONE_BARRIER` (`6`): `spell:flourishing grass`, `spell:intense flourishing grass`, `spell:massive flourishing grass`, `spell:mystic bridge`, `spell:plant growth`, `spell:suppress light`
  - From `MOVEMENT_MODE` (`4`): `spell:instant retrieval`, `spell:meld into stone`, `spell:skate`, `spell:skyskate`
  - From `RESOURCE_ECONOMY` (`3`): `spell:floating armament`, `spell:heavy floating armament`, `spell:instant arrow`
  - From `SUMMON` (`5`): `spell:earthcraft`, `spell:forge`, `spell:instant magic weapon`, `spell:instant weapon`, `spell:mystic forge`
- **`ZONE_BARRIER` Misrouted Attacks (`9`):**
  - `source_turn_start` delayed reactive AoE (`6`): `spell:acid rain`, `spell:massive acid rain`, `spell:circle of death`, `spell:mighty circle of death`, `spell:erupting spikefruit`, `spell:massive erupting spikefruit`
  - Instant attacks (`3`): `spell:blight`, `spell:mighty blight`, `spell:pillars of light`
- **`ZONE_BARRIER` Zones/Barriers/Walls (`62`):**
  - Hazard/damage/debuff (`26`): `spell:acid pool`, `spell:mighty acid pool`, `spell:caltrops`, `spell:mighty caltrops`, `spell:dimensional lock`, `spell:dust storm`, `spell:field of visions`, `spell:geyser`, `spell:mighty geyser`, `spell:gravity well`, `spell:growing astral rupture`, `spell:intense wind tunnel`, `spell:wind tunnel`, `spell:kaleidoscopic pattern`, `spell:mighty powderkeg`, `spell:powderkeg`, `spell:mighty volcano`, `spell:volcano`, `spell:my growing shadow hungers`, `spell:persistent astral rupture`, `spell:radiant aura`, `spell:raging river`, `spell:repulsion field`, `spell:slowtime field`, `spell:the mighty shadows bite and claw`, `spell:the shadows bite and claw`
  - Concealment/fog/web (`6`): `spell:fog cloud`, `spell:persistent fog cloud`, `spell:solid fog cloud`, `spell:the shadows dance around me`, `spell:web`, `spell:massive web`
  - Damaging barriers/walls (`10`): `spell:blade barrier`, `spell:blade perimeter`, `spell:mighty blade barrier`, `spell:enervating wall`, `spell:massive enervating wall`, `spell:wall of fire`, `spell:mighty wall of fire`, `spell:wall of thorns`, `spell:massive wall of thorns`, `spell:protective cage`
  - Blocking/cover/vision/HP walls (`20`): `spell:desperate shieldwall`, `spell:greater desperate shieldwall`, `spell:earthen fortification`, `spell:ice globe`, `spell:invulnerable barrier`, `spell:massive mystic barrier`, `spell:mystic barrier`, `spell:massive wall of force`, `spell:sturdy wall of force`, `spell:wall of force`, `spell:massive wall of light`, `spell:wall of light`, `spell:wall of darkness`, `spell:massive wall of stone`, `spell:wall of stone`, `spell:massive wall of water`, `spell:wall of water`, `spell:wall of ice`, `spell:wall of magic impedance`, `spell:wall of wind`
- **`MOVEMENT_MODE` Remaining (`34`):**
  - Dash/teleport attacks (`8`): `spell:distant lightbeam dash`, `spell:lightbeam dash`, `spell:distant thunderdash`, `spell:thunderdash`, `spell:shadowstep flurry`, `spell:shadowstep slice`, `spell:mighty surfing slam`, `spell:surfing slam`
  - Flight/swim/climb/burrow (`12`): `spell:agile flight`, `spell:flight`, `spell:levitate`, `spell:rapid flight`, `spell:wings of the phoenix`, `spell:aquatic agility`, `spell:aqueous form`, `spell:earthglide`, `spell:rapid earthglide`, `spell:solid earthglide`, `spell:malleable body`, `spell:mistform`
  - Phasing/terrain/gravity/jump (`9`): `spell:air walk`, `spell:dimension walk`, `spell:fluid motion`, `spell:greater phasestep`, `spell:phasestep`, `spell:misty step`, `spell:personal gravitation`, `spell:distant personal gravitation`, `spell:updraft`
  - Flicker/teleport-control (`5`): `spell:astral instability`, `spell:astral refuge`, `spell:delay teleportation`, `spell:tactical translocation`, `spell:time lock -- location`
- **`POLYMORPH` (`25`):**
  - Misrouted attacks (`5`): `spell:acid breath`, `spell:massive acid breath`, `spell:extended claw`, `spell:flesh-rending claw`, `spell:twisting claw`
  - Size modifiers (`8`): `spell:divine might`, `spell:greater divine might`, `spell:enlarge`, `spell:greater enlarge`, `spell:mass enlarge`, `spell:shrink`, `spell:greater shrink`, `spell:mass shrink`
  - Natural weapon overlays (`9`): `spell:aqueous tentacle`, `spell:mass aqueous tentacle`, `spell:mighty aqueous tentacle`, `spell:stonefist`, `spell:mass stonefist`, `spell:mighty stonefist`, `spell:vine tentacle`, `spell:mighty vine tentacle`, `spell:octopus tentacles`
  - Form overlays (`3`): `spell:form of the snake`, `spell:form of the wolf`, `spell:shadowform`
- **`SUMMON` Remaining (`11`):**
  - Floating attack summons (`5`): `spell:ball lightning`, `spell:mighty ball lightning`, `spell:daggerswarm`, `spell:bladeswarm`, `spell:charged dash`
  - Concoctions (`4`): `spell:bracing concoction`, `spell:concoction of power`, `spell:maximal concoction`, `spell:priming concoction`
  - Gear overlays (`2`): `spell:icecraft`, `spell:instant shield`
- **`RESOURCE_ECONOMY` Remaining (`6`):**
  - `spell:fire seeds`, `spell:mighty fire seeds`, `spell:poison carrier`, `spell:time lock -- health`, `spell:time lock -- mind`, `spell:vital regeneration`

### File LOC Baseline (`HEAD`)

| File | Lines | Bytes | Role / Edit Risk |
| :--- | ---: | ---: | :--- |
| `typescript/src/combat/combat_turn.ts` | 2394 | 84005 | Turn loop, zone ticking (`L2239-2290`), barrier absorb (`L1543`), zone spawn (`L428,L806`) — keep edits minimal |
| `typescript/src/compiler/parser/functions_like_delta.ts` | 1203 | 40638 | `parseAbilityFromUnit` wires `applyPart1SpellSpec`/`applyPart2SpellSpec` at L1161, L1195 |
| `typescript/src/builds/compiler_adapter.ts` | 1179 | 45348 | IR → runtime translation (`translateHookIr` L501+, `translateActionIr` L752-946 `if`-chain, `expandActionIrVariants` L941-946) |
| `typescript/src/compiler/lower/action_lower.ts` | 1069 | 38851 | Active-ability lowering (`if (parsed.zoneBarrierSpec)` L795, `MISSING_HOOK_ZONE_BARRIER` L799, domain fallback L922-930) |
| `typescript/src/combat/combat_types.ts` | 823 | 25952 | `CombatantRuntimeState`, `ActiveZone`, `CombatHookEffect`, `ZoneActionSpec` |
| `typescript/src/combat/hook_dispatch.ts` | 569 | 18802 | `spawn_zone` handler at L343-348 |
| `typescript/src/compiler/parser/spell_part2_specs.ts` | 536 | 13956 | Part 2 spec module (untouched by Part 3) |
| `typescript/src/compiler/parser/spell_part1_specs.ts` | 438 | 13762 | Part 1 spec module (untouched by Part 3) |
| `typescript/src/compiler/lower/ir.ts` | 424 | 17060 | Pure `CompiledActionIR` / `CompiledHookIR` |
| `typescript/src/combat/zones.ts` | 198 | — | `spawnZone`, `resolveZoneTargets`, `absorbDamageWithBarriers`, `tickZones`, `clearSourceZones` |
| `typescript/src/compiler/data/combat_relevance_overrides.ts` | 380 | — | `COMBAT_RELEVANCE_OVERRIDES` (add 18 exclusions) |

### Existing Test Assertions Impacted

- `typescript/src/compiler/skill_map.test.ts:46` → `expect(actualFiles).toHaveLength(62)` (bump to `63` when adding `spell_part3_specs.ts`).
- `typescript/src/compiler/lower/action_lower.test.ts:662-685` → asserts `spell:icecraft` (`MISSING_HOOK_SUMMON`) and `spell:time lock -- location` (`MISSING_HOOK_MOVEMENT_MODE`).
- `typescript/src/compiler/lower/action_lower.test.ts:793,826` → asserts `compiled.actionFallbacks?.map((f) => f.unitKey)).toEqual(['spell:icecraft'])`.
- `typescript/src/compiler/corpus.test.ts:53,66` → `MIN_COMPILED = 1740`, `MAX_SPELL_GAP = 165` (ratchet `MAX_SPELL_GAP = 0`).
- `typescript/src/compiler/parser/spell_summons_niche.test.ts:22-50` → calls `parseActiveAbility` directly (bypasses `applyPart3SpellSpec`), so synthetic domain-routing tests remain green untouched.

---

## 3. Enforcement-Tier Decisions

| Concern / Invariant | Chosen Tier | Why This Tier |
| :--- | :--- | :--- |
| Purity boundary (`src/compiler/` imports no `src/combat/`, no `JSON.stringify`/`Math.random`) | `ESLint` | Enforced automatically by `typescript/eslint.config.mjs` |
| `MODULE_MAP.md` 1:1 parity when adding `spell_part3_specs.ts` | `Script/verify` (`skill_map.test.ts`) | Fails immediately if table or count `63` drifts |
| `0` remaining combat spell gaps & `0` escape hatches | `Script/verify` (`corpus.test.ts`) | Monotonic ratchet prevents regressions |
| Non-grid geometry exclusions (`vertical_height`, `movement_path`, `companion_entity`) | `Rule` / IR data | Explicit typed `spatialExclusions` instead of silent drops |

---

## 4. Replacement Equivalence Matrix

`N/A — no existing mechanism replaced; all Part 3 extensions are additive over existing ActiveZone, CombatantRuntimeState, and CompiledActionIR unions.`

---

## 5. Helper-Body & Cross-Ref Spot-Checks

- `zones.ts:95-146` (`absorbDamageWithBarriers`): already overflows across multiple barriers owned by `defenderTeamName` and removes depleted (`hp <= 0`) barriers from `state.zones`.
- `zones.ts:153-177` (`tickZones`): decrements `durationRemaining` **only** for `zone.sourceId === activeCombatantId`, returning `{ activeZones, expiredZones }`. Extending it with `selfDamagePerTurn` preserves ownership scoping.
- `zones.ts:184-198` (`clearSourceZones`): removes only `sustainedOrAttuned === true` zones on death; fixed-duration zones persist.
- `combat_turn.ts:805-806`: `else if (action.kind === 'zone') spawnZone(state, attackerSnapshot, action.zone);` — runtime zone spawning is already implemented, needing only `if (ir.kind === 'zone')` in `compiler_adapter.ts` (`translateActionIr` L752-946).
- `effects.ts:376`: `targetEffects.grantCover` is literal `true`; `combat_context.ts` zone `grantCoverToTeam` must guard against stacking with it.
- `embedded_action_lower.ts:568`: `applyMacroIsMagical` only handles `self_buff || heal` (no impact while embedded abilities emit zero `zone` actions).
- `combat_turn.ts:2239-2290`: already calls `tickZones`, `resolveZoneTargets`, applies `dotDice`/`dotFlat`, records `zone:${zone.name}` DPR, and applies `effectsToApply`.
- `functions_like_delta.ts:1161,1195`: both direct and `functions-like` delta paths wrap the parsed ability in `applyPart2SpellSpec(applyPart1SpellSpec(...))`, so wrapping with `applyPart3SpellSpec(...)` handles `mighty`/`massive`/`mass`/`greater` variants consistently.
- `action_lower.ts:87`: `getSpatialExclusions` reads `MANEUVER_SPATIAL_EXCLUSIONS` / `SPELL_SPATIAL_EXCLUSIONS`; reuse existing `SpatialExclusionKind` values from `ast.ts:36-44`.

---

## 6. Prior-Art / Cross-Repo Pitfalls

- `spell_part1_specs.ts` / `spell_part2_specs.ts`: declarative per-unit spec tables keep `action_lower.ts` and `patterns/` lean and avoid fragile runtime regexes for bespoke spells; Part 3 follows the exact same pattern.
- `spell_summons_niche.test.ts` relies on `parseActiveAbility` still tagging `unmodeledDomain` for synthetic tests — keep those pattern rules intact and transform only via `applyPart3SpellSpec` in `functions_like_delta.ts`.

---

## 7. Key Trade-Offs, Rejected Alternatives & Multi-Part Headroom

- **Decisions (confirmed via design quiz):**
  - Reclassify `18` pure non-combat/out-of-combat utility/terrain/gear-creation spells to `excluded_non_combat` rather than creating zero-value combat stubs.
  - Extend existing `ActiveZone`/`zones.ts` minimally (cover/concealment, `rangedStrikePenalty`, `fireDestroys`, `selfDamagePerTurn`/`detonationAttack`, `growsOverTime`) and add `CompiledActionIR` `kind: 'zone'` rather than rewriting a separate hazard engine.
  - Use lightweight owner-attached overlays + granted `AttackActionSpec`/`SelfBuffActionSpec` for polymorph, swarms, powderkegs, concoctions, and resource hooks rather than introducing minion AI actors.
- **Multi-Part LOC Headroom & Cross-Doc Sync:**
  - `combat_turn.ts`: `2394` → `~2445` LOC (keep edits strictly delegated to `zones.ts` / `hook_dispatch.ts`).
  - `action_lower.ts`: `1069` → `~1115` LOC.
  - `compiler_adapter.ts`: `1179` → `~1245` LOC.
  - `spell_part3_specs.ts`: `0` → `~850-1000` LOC (consider splitting `spell_part3_zones.ts` only if it exceeds ~1,100 lines during execution).
  - Parent roadmap sync: update `spell_coverage_roadmap.md` Part 3 status → Completed and check `combat_simulator_roadmap.md` for stale `5f` tail-gap notes upon Part 3 exit.
