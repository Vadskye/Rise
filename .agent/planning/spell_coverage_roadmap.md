# Spell Coverage Roadmap (Parts 1–3)

> **Master Overview:** Staged multi-session roadmap closing **all 333 currently non-complete combat spells** (`331` `unsupported_engine_gap` + `2` `unsupported` `UNPARSED_CLAUSE`) plus graduating the sole remaining escape hatch (`spell:delayed fireball`), as reported by `npm.cmd run audit:rules -- --coverage` on `HEAD` `255ceb546a1bcb0515f7a0f25eedb05928d4713d`.

---

## Locked Scope & Design Decisions

1. **Spells only (cantrips excluded):** Targets all `331` gap spells, `2` unparsed spells, and `1` escape hatch (`spell:delayed fireball`). The `6` gap cantrips (`aquatic freedom`, `bramblepatch`, `crystal growth`, `feather fall`, `instant reversal -- attack`, `natural weapon`) stay out of scope.
2. **Staged 3-part decomposition:** Each part ships as its own grounded sub-plan (`<slug>.md` + `<slug>_reference.md`) with monotonic corpus ratchets and zero broken intermediate states.
3. **Audit-first reclassification (Part 1):** Audit `MISSING_HOOK_MODIFIER_RULE` (79) and `NON_COMBAT_CLAUSE` (37) against real spell text before adding hooks: lower already-supported combat spells, reclassify verified non-combat utility spells to `excluded_non_combat` via `COMBAT_RELEVANCE_OVERRIDES`, and add reusable hooks only for genuine combat mechanics.
4. **Non-grid spatial abstraction (Part 3):** Model zones, barriers, movement modes, and anchors via abstract non-grid combat hooks (per-turn hazard ticks, `flying`/`phasing`/`grounded` flags, anchor immunities) plus typed `spatialExclusion` metadata for pure map-geometry clauses. No 2D battlemap grid.
5. **Lightweight summons & polymorph (Part 3):** Verified **0 of 11** `MISSING_HOOK_SUMMON` spells create a separate combatant with HP. Both `SUMMON` (11) and `POLYMORPH` (25) lower to lightweight owner-attached effects in `FightState` (temporary natural-weapon/stat overlays, granted actions, consumable/hazard tokens) without minion AI actors.
6. **Graduate `spell:delayed fireball` (Part 2):** Ignore the Cold-destruction bead clause; treat it as a standard `delayed_damage` spell and remove it from `ESCAPE_HATCH_REGISTRY` alongside the `11` `MISSING_HOOK_DELAYED_DMG` spells (bringing total `hatch` count to `0`).

---

## Part Breakdown (Exact Sums = `331` Gap + `2` Unparsed + `1` Hatch)

| Part | Status | Sub-Plan | Buckets Included | Gap | Unparsed | Hatch | Total Items | Primary Engine / Compiler Output |
| :--- | :--- | :--- | :--- | ---: | ---: | ---: | ---: | :--- |
| **Part 1** | Completed | [spell_coverage_part1.md](spell_coverage_part1.md) ([ref](spell_coverage_part1_reference.md)) | `UNPARSED_CLAUSE` (2), `DISPEL_SUPPRESS` (3), `DAMAGE_REDUCTION` (17), `NON_COMBAT_CLAUSE` (37), `MODIFIER_RULE` (79) — 18 re-tagged to Parts 2–3, 30 reclassified `excluded_non_combat`, 94 compiled (`complete` 582 → **676**) | 136 → **0** | 2 → **0** | 0 | **138** | Triage/reclassification, unparsed fixes, dispel/suppress hook, DR/miss-chance/evasion/cover hooks, passive defense/accuracy/range/condition-immunity/granted-action/dual-choice hooks |
| **Part 2** | Completed | [spell_coverage_part2.md](spell_coverage_part2.md) ([ref](spell_coverage_part2_reference.md)) | `RETALIATION` (26), `DELAYED_DMG` (16) + `delayed fireball` hatch (1), `ILLUSION_SOCIAL` (4) — 2 re-tagged to Part 3, 1 reclassified `excluded_non_combat`, 43 compiled (`complete` 676 → **719**) | 46 → **0** | 0 | 1 → **0** | **47** | Triggered retaliation/reroll hooks (`onDamageTaken`, `onInjury`, `onAttackRoll`), full `delayed_damage` / `next_turn_repeat` lowering, `ESCAPE_HATCH_REGISTRY` graduation to `0`, mirror-image/illusion-copy & social-defense hooks |
| **Part 3** | Completed | [spell_coverage_part3.md](spell_coverage_part3.md) ([ref](spell_coverage_part3_reference.md)) | `ZONE_BARRIER` (77), `MOVEMENT_MODE` (38), `POLYMORPH` (25), `SUMMON` (16), `RESOURCE_ECONOMY` (9) — 18 reclassified `excluded_non_combat`, 147 compiled (`complete` 719 → **866**) | 165 → **0** | 0 | 0 | **165** | Zone/wall/barrier/undergrowth hazard & cover hooks (`zones.ts`), `flying`/`phasing`/`grounded` flags, natural-weapon/form overlays, owner-attached hazard/potion/gear tokens, stamina/vital-resource hooks |
| **TOTAL** | — | — | **13 blocker buckets + 1 escape hatch** | **0 remaining** | **0** | **0** | **334** | **866** complete + **91** excluded = **957 / 957** spells resolved (`100.0%` combat); `unsup=0`; `gap=0`; `hatch=0` |

### Dependency Graph

```mermaid
flowchart LR
  Base["Baseline HEAD: 582/915 complete, 2 unsup, 331 gap, 1 hatch"] --> P1["Part 1: Triage, Unparsed, Dispel, DR, Modifier Rules (138)"]
  P1 --> P2["Part 2: Retaliation, Delayed + Delayed Fireball, Illusion (41)"]
  P2 --> P3["Part 3: Zones, Movement, Polymorph, Summons, Resources (155)"]
  P3 --> Exit["Target: 0 unsup, 0 gap, 0 hatch (cantrips unchanged)"]
```

### Cross-Part Invariants

- **Purity boundary:** `src/compiler/` stays pure (no `src/combat/` imports, no closures in `CompiledActionIR` or `FightState`). Any spell-specific non-parametric logic routes through `src/combat/ability_behaviors.ts` keyed by `unitKey`.
- **No dead escape hatches:** Do not add new entries to `ESCAPE_HATCH_REGISTRY`. Part 2 empties it and adds a negative check.
- **No silent regressions:** Each part ratchets `corpus.test.ts` downward monotonically on remaining `spell` gaps and never decreases `archetype` (456/456), `augment` (59/59), `maneuver` (302/302), or `material` (15/15).
- **Parent roadmap sync:** When Part 3 completes, update [combat_simulator_roadmap.md](combat_simulator_roadmap.md) if any spell-coverage notes reference remaining `5f` tail gaps.
- **Cantrip baseline untouched:** `cantrip` remains `5/11` combat complete (`6` gap, `10` excluded) unless a separate cantrip plan is requested.
