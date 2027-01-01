/**
 * Translates pure rules-compiler passive IR (`PassiveModPayload`) into runtime
 * build modifiers (`CreaturePassiveMod`, `SnapshotPassiveMod`), and provides shared
 * archetype-unit extraction and pre/post-recalc passive collection helpers.
 *
 * Known `.tex`-vs-legacy-code drifts resolved here:
 * - Mage Armor (`wizard.ts:614-621`): legacy code grants +2 Armor / +2 durability.
 *   Rules text gives +1 Armor / +1 durability plus an optional buckler (+1 Armor / 0 durability)
 *   when a hand is free (`weapons.length === 0`).
 * - Armor Expertise (`fighter.ts:573-582`): legacy code hardcodes Light (+10 speed).
 *   Evaluates body armor `usageClass` from `src/equipment/armor.ts` across all 3 tiers.
 * - Savage Precision (`barbarian.ts:631-639`): legacy code omits +1 Brawn; compiler IR emits both
 *   +1 Brawn and +1 brawling accuracy directly from rules text.
 * - Battle-Scarred (`barbarian.ts:527-541`): legacy code omits the Con >= 4 +2 durability rider;
 *   evaluates `minConstitution` post-attribute-recalc.
 * - Ghostblade:1:0: optional `min(Dex, Wil)` HP attribute override applied as a post-recalc
 *   `hit_points_max` delta without mutating `durability`, preventing negative penalties on low Wil.
 */

import type { Creature } from '@src/character_sheet/creature';
import type { WeaponSnapshot } from '@src/combat/combat_types';
import type { PassiveModPayload } from '@src/compiler/ast';
import { buildArchetypeUnitKey } from '@src/compiler/frontends';
import type { CompiledBuildIR } from '@src/compiler/lower/ir';
import { normalizeUnitText } from '@src/compiler/normalize';
import type { IntermediateUnit } from '@src/compiler/types';
import { toSingularWeaponName } from '@src/core_mechanics/weapon_names';
import {
  getArmorBaseDefinition,
  lookupArmorKindByName,
  NON_TABLE_BODY_ARMORS,
} from '@src/equipment/armor';
import { ARCHETYPE_REGISTRY } from './archetype_registry';
import type {
  BuildArchetypeChoice,
  CharacterBuildSpec,
  CreaturePassiveMod,
  SnapshotPassiveMod,
} from './build_spec_types';
import type { SpeciesDefinition } from './species_registry';

export interface TranslatedPassiveMods {
  readonly creaturePassives: CreaturePassiveMod[];
  readonly snapshotPassives: SnapshotPassiveMod[];
}

export interface TranslatePassiveContext {
  readonly sourceKey: string;
  readonly spec: CharacterBuildSpec;
  /** Snapshot weapons (needed for subChoice indexing and existing Sweeping tag inspection). */
  readonly weapons?: readonly WeaponSnapshot[];
  /** Post-recalculation Dexterity for conditional armor defense calculations. */
  readonly dexterity?: number;
  /** Post-recalculation Constitution for conditional `minConstitution` riders. */
  readonly constitution?: number;
  /** Singularized lowercase weapon name from `feat.subChoice` (e.g. `Weapon Focus`). */
  readonly subChoice?: string;
}

/** Normalizes a weapon name to lowercase singular form matching `ability_adapter.ts`. */
export function normalizeWeaponName(name: string): string {
  return toSingularWeaponName(name);
}

/**
 * Extracts active-at-build-rank archetype `IntermediateUnit[]` from a build or stock
 * character archetype list.
 */
export function extractActiveArchetypeUnits(
  archetypes: readonly BuildArchetypeChoice[],
): IntermediateUnit[] {
  const archetypeUnits: IntermediateUnit[] = [];
  for (const choice of archetypes) {
    if (choice.archetype === 'Blank' || choice.rank < 1) {
      continue;
    }
    const entry = ARCHETYPE_REGISTRY[choice.archetype];
    for (const ability of entry.getRankAbilities().filter((a) => a.rank <= choice.rank)) {
      archetypeUnits.push({
        corpus: 'archetype',
        unitKey: buildArchetypeUnitKey(choice.archetype, ability.rank, ability.name, 0),
        name: ability.name,
        rank: choice.rank,
        rawText: ability.description,
        normalizedText: normalizeUnitText(ability.description),
      });
    }
  }
  return archetypeUnits;
}

/**
 * Evaluates `Armor Expertise` across Light/unarmored, Medium, and Heavy armor classes
 * using `src/equipment/armor.ts` (replacing legacy `fighter.ts:573-582`'s Light hardcode).
 * Medium armor raises the Dexterity cap to `mod.mediumMaxDex` (+2 Armor Defense for
 * `outlier_dual_strike_stacker` at Dex 5 in `leather lamellar`); a heavy shield still halves Dex.
 */
export function resolveArmorExpertiseDelta(
  spec: CharacterBuildSpec,
  dex: number,
  mod: Extract<PassiveModPayload, { kind: 'armor_class_conditional' }>,
  sourceKey: string,
): CreaturePassiveMod[] {
  const bodyKind = lookupArmorKindByName(spec.equipment.bodyArmor);
  const bodyUsage = (bodyKind ? getArmorBaseDefinition(bodyKind).usageClass : undefined) ?? 'light';
  const shieldKind = lookupArmorKindByName(spec.equipment.shield);
  const shieldUsage = shieldKind ? getArmorBaseDefinition(shieldKind).usageClass : undefined;

  if (bodyUsage === 'heavy') {
    return [
      { kind: 'derived_stat', stat: 'armor_defense', value: mod.heavyDefenseBonus, sourceKey },
      { kind: 'derived_stat', stat: 'brawn', value: mod.heavyDefenseBonus, sourceKey },
      { kind: 'derived_stat', stat: 'fortitude', value: mod.heavyDefenseBonus, sourceKey },
    ];
  }

  if (bodyUsage === 'medium') {
    // A heavy shield still halves Dexterity even when wearing medium body armor.
    if (shieldUsage === 'heavy') {
      return [];
    }
    const delta = Math.max(0, Math.min(dex, mod.mediumMaxDex) - Math.floor(dex / 2));
    return delta > 0
      ? [{ kind: 'derived_stat', stat: 'armor_defense', value: delta, sourceKey }]
      : [];
  }

  return [{ kind: 'derived_stat', stat: 'speed', value: mod.lightSpeed, sourceKey }];
}

/**
 * Evaluates `Mage Armor` / `Ki Barrier` separately for body armor vs. buckler:
 * - Body armor (`armorBonus`, `durabilityBonus`): granted only when no table body armor is worn.
 * - Optional magical buckler (`optionalShieldBonus`): granted whenever no physical shield is equipped.
 * Intentional simplification vs. `.tex` "free hand" wording so weaponless/natural-weapon builds compose cleanly.
 */
export function resolveMageArmorDelta(
  spec: CharacterBuildSpec,
  mod: Extract<PassiveModPayload, { kind: 'optional_shield_armor' }>,
  sourceKey: string,
): CreaturePassiveMod[] {
  const bodyArmorLower = spec.equipment.bodyArmor?.trim().toLowerCase();
  const hasTableBodyArmor =
    Boolean(bodyArmorLower) &&
    !(NON_TABLE_BODY_ARMORS as readonly string[]).includes(bodyArmorLower!);
  const hasPhysicalShield = Boolean(spec.equipment.shield);

  const armorDefense =
    (hasTableBodyArmor ? 0 : mod.armorBonus) + (hasPhysicalShield ? 0 : mod.optionalShieldBonus);
  const durabilityBonus = hasTableBodyArmor ? 0 : mod.durabilityBonus;

  const mods: CreaturePassiveMod[] = [];
  if (armorDefense !== 0) {
    mods.push({ kind: 'derived_stat', stat: 'armor_defense', value: armorDefense, sourceKey });
  }
  if (durabilityBonus !== 0) {
    mods.push({ kind: 'derived_stat', stat: 'durability', value: durabilityBonus, sourceKey });
  }
  return mods;
}

/**
 * Evaluates `Ghostblade:1:0` post-attribute-recalculation (after `Assassin's Grace` and
 * level scaling). Returns the optional `hit_points_max` delta `(max(con, min(dex, wil)) - con) * rank`
 * without mutating `durability`.
 */
export function resolveGhostbladeHpDelta(creature: Creature): number {
  const con = creature.constitution;
  const dex = creature.dexterity;
  const wil = creature.willpower;
  const rank = creature.calculateRank();
  const effectiveAttr = Math.max(con, Math.min(dex, wil));
  return (effectiveAttr - con) * rank;
}

/**
 * Evaluates `Ascetic:1:3` (`Sanctified Garb`) post-attribute-recalculation using
 * barding-adjusted `max()` semantics between worn body armor and Sanctified Garb:
 * - Base garb defense scales at L12 (`3`, otherwise `2`); barding species (`usesBarding`)
 *   subtract `1` from any positive worn armor defense and from garb defense before `max()`,
 *   ensuring zero double-penalty when ordinary body armor is also equipped.
 * - Garb durability is `1 + attunementCount * (level >= 18 ? 3 : 2)` for active
 *   `'sanctified garb'` attunements, placed inside `max(equippedArmorDur, garbDur)`.
 * Returns net `armor_defense` and `durability` deltas against the equipped body armor
 * (`creature.body_armor_defense ?? 0` / `creature.body_armor_durability ?? 0`).
 */
export function resolveSanctifiedGarbDelta(
  spec: CharacterBuildSpec,
  speciesDef: SpeciesDefinition | undefined,
  creature: Creature,
  level: number,
  sourceKey: string,
): CreaturePassiveMod[] {
  const equippedArmorDef = creature.body_armor_defense ?? 0;
  const equippedArmorDur = creature.body_armor_durability ?? 0;
  const effectiveEquippedDef = Math.max(
    0,
    equippedArmorDef - (speciesDef?.usesBarding && equippedArmorDef > 0 ? 1 : 0),
  );
  const attunementCount = (spec.equipment.attunements ?? []).filter(
    (entry) => entry.active === true && entry.name.trim().toLowerCase() === 'sanctified garb',
  ).length;
  const garbRawDef = level >= 12 ? 3 : 2;
  const effectiveGarbDef = Math.max(0, garbRawDef - (speciesDef?.usesBarding ? 1 : 0));
  const garbDur = 1 + attunementCount * (level >= 18 ? 3 : 2);
  const targetDef = Math.max(effectiveEquippedDef, effectiveGarbDef);
  const targetDur = Math.max(equippedArmorDur, garbDur);

  const mods: CreaturePassiveMod[] = [];
  if (targetDef - equippedArmorDef !== 0) {
    mods.push({
      kind: 'derived_stat',
      stat: 'armor_defense',
      value: targetDef - equippedArmorDef,
      sourceKey,
    });
  }
  if (targetDur - equippedArmorDur !== 0) {
    mods.push({
      kind: 'derived_stat',
      stat: 'durability',
      value: targetDur - equippedArmorDur,
      sourceKey,
    });
  }
  return mods;
}

function findMatchingWeaponIndices(
  weapons: readonly WeaponSnapshot[],
  subChoice: string | undefined,
): number[] {
  if (!subChoice) {
    return [];
  }
  const target = normalizeWeaponName(subChoice);
  const indices: number[] = [];
  for (let i = 0; i < weapons.length; i++) {
    if (normalizeWeaponName(weapons[i].name) === target) {
      indices.push(i);
    }
  }
  return indices;
}

function getWeaponExistingSweepingCount(weapon: WeaponSnapshot): number {
  let total = 0;
  for (const tag of weapon.rawTags) {
    if (typeof tag === 'object' && tag.kind === 'Sweeping') {
      total += tag.count;
    }
  }
  return total;
}

function buildConditionalWeaponTagMods(
  mod: Extract<PassiveModPayload, { kind: 'conditional_weapon_tag' }>,
  weapons: readonly WeaponSnapshot[],
): SnapshotPassiveMod[] {
  const out: SnapshotPassiveMod[] = [];
  const tagNameMatch = mod.addTag.trim().match(/^([a-zA-Z]+)(?:\s*\((\d+)\))?$/);
  const tagBase = tagNameMatch ? tagNameMatch[1] : mod.addTag.trim();
  const isSweeping = tagBase.toLowerCase() === 'sweeping';

  for (let i = 0; i < weapons.length; i++) {
    const weapon = weapons[i];
    // Heavy weapons are assumed held in two hands (matches `getWeaponPowerMultiplier`).
    if (mod.grip === 'two_handed' && !weapon.isHeavy) {
      continue;
    }

    if (isSweeping) {
      const existing = getWeaponExistingSweepingCount(weapon);
      if (existing > 0) {
        // Dynamically apply parsed `upgradeIncrement` (Feats.tex:965 parses `upgradeIncrement: 2`).
        // Emit BOTH `removeTag: 'Sweeping'` and `addTag: 'Sweeping (M)'` so `static_passives.ts:220-222`
        // replaces the existing tag instead of summing two Sweeping entries.
        out.push({
          kind: 'weapon_tag',
          weaponIndex: i,
          removeTag: 'Sweeping',
          addTag: `Sweeping (${existing + mod.upgradeIncrement})`,
        });
      } else {
        out.push({
          kind: 'weapon_tag',
          weaponIndex: i,
          addTag: mod.addTag,
        });
      }
      continue;
    }

    out.push({ kind: 'weapon_tag', weaponIndex: i, addTag: mod.addTag });
  }
  return out;
}

/**
 * Translates a single pure `PassiveModPayload` into runtime `CreaturePassiveMod` and
 * `SnapshotPassiveMod` entries. Conditional post-recalc payloads (`minConstitution`,
 * `armor_class_conditional`, `optional_shield_armor`) respect the provided attributes.
 */
export function translatePassiveMod(
  mod: PassiveModPayload,
  ctx: TranslatePassiveContext,
): TranslatedPassiveMods {
  const creaturePassives: CreaturePassiveMod[] = [];
  const snapshotPassives: SnapshotPassiveMod[] = [];

  switch (mod.kind) {
    case 'attribute':
      creaturePassives.push({
        kind: 'attribute',
        attribute: mod.attribute,
        value: mod.value,
        sourceKey: ctx.sourceKey,
      });
      break;
    case 'derived_stat':
      // Battle-Scarred (barbarian.ts:527-541) omits its Con >= 4 +2 durability rider;
      // defer `minConstitution` entries until post-attribute recalculation.
      if (mod.minConstitution !== undefined) {
        if (ctx.constitution !== undefined && ctx.constitution >= mod.minConstitution) {
          creaturePassives.push({
            kind: 'derived_stat',
            stat: mod.stat,
            value: mod.value,
            sourceKey: ctx.sourceKey,
          });
        }
      } else {
        creaturePassives.push({
          kind: 'derived_stat',
          stat: mod.stat,
          value: mod.value,
          sourceKey: ctx.sourceKey,
        });
      }
      break;
    case 'tag_defense':
      creaturePassives.push({
        kind: 'tag_defense',
        mode: mod.mode,
        tag: mod.tag,
      });
      break;
    case 'armor_class_conditional':
      if (ctx.dexterity !== undefined) {
        creaturePassives.push(
          ...resolveArmorExpertiseDelta(ctx.spec, ctx.dexterity, mod, ctx.sourceKey),
        );
      }
      break;
    case 'optional_shield_armor':
      creaturePassives.push(...resolveMageArmorDelta(ctx.spec, mod, ctx.sourceKey));
      break;
    case 'crit_accuracy':
      if (mod.requiresSubChoice) {
        for (const weaponIndex of findMatchingWeaponIndices(ctx.weapons ?? [], ctx.subChoice)) {
          snapshotPassives.push({
            kind: 'crit_accuracy',
            weaponIndex,
            bonus: mod.bonus,
            sourceKey: ctx.sourceKey,
          });
        }
      } else {
        snapshotPassives.push({
          kind: 'crit_accuracy',
          bonus: mod.bonus,
          sourceKey: ctx.sourceKey,
        });
      }
      break;
    case 'weapon_dice_increment':
      if (mod.requiresSubChoice) {
        for (const weaponIndex of findMatchingWeaponIndices(ctx.weapons ?? [], ctx.subChoice)) {
          snapshotPassives.push({
            kind: 'weapon_dice_increment',
            weaponIndex,
            bonus: mod.bonus,
            sourceKey: ctx.sourceKey,
          });
        }
      } else {
        snapshotPassives.push({
          kind: 'weapon_dice_increment',
          bonus: mod.bonus,
          sourceKey: ctx.sourceKey,
        });
      }
      break;
    case 'strike_accuracy':
      if (mod.requiresSubChoice) {
        for (const weaponIndex of findMatchingWeaponIndices(ctx.weapons ?? [], ctx.subChoice)) {
          snapshotPassives.push({
            kind: 'strike_accuracy',
            weaponIndex,
            bonus: mod.bonus,
            sourceKey: ctx.sourceKey,
          });
        }
      } else {
        snapshotPassives.push({
          kind: 'strike_accuracy',
          bonus: mod.bonus,
          sourceKey: ctx.sourceKey,
        });
      }
      break;
    case 'conditional_weapon_tag':
      if (ctx.weapons) {
        snapshotPassives.push(...buildConditionalWeaponTagMods(mod, ctx.weapons));
      }
      break;
    case 'weapon_override': {
      const targetIndices = findMatchingWeaponIndices(ctx.weapons ?? [], mod.weaponName);
      for (const weaponIndex of targetIndices) {
        if (mod.accuracy !== undefined || mod.damageDice !== undefined) {
          snapshotPassives.push({
            kind: 'weapon_override',
            weaponIndex,
            ...(mod.accuracy !== undefined ? { accuracy: mod.accuracy } : {}),
            ...(mod.damageDice !== undefined ? { damageDice: mod.damageDice } : {}),
            sourceKey: ctx.sourceKey,
          });
        }
        if (mod.addTag !== undefined) {
          snapshotPassives.push({
            kind: 'weapon_tag',
            weaponIndex,
            addTag: mod.addTag,
          });
        }
      }
      break;
    }
    case 'hp_attr_override':
      // Applied post-recalc via `resolveGhostbladeHpDelta` in `collectPostRecalcCompiledPassives`.
      break;
    case 'scoped_modifier':
      if (mod.target === 'all_defenses') {
        for (const stat of ['armor_defense', 'brawn', 'fortitude', 'reflex', 'mental'] as const) {
          creaturePassives.push({
            kind: 'derived_stat',
            stat,
            value: mod.value,
            sourceKey: ctx.sourceKey,
          });
        }
      }
      // Other scoped_modifier targets are runtime-only until combat hook evaluation.
      break;
    case 'roll_rule':
      if (mod.rule === 'power_attr_override' && mod.note === 'strike_as_magical') {
        snapshotPassives.push({
          kind: 'strike_higher_power',
          sourceKey: ctx.sourceKey,
        });
      }
      break;
    case 'rank_upgrade':
    case 'embedded_action_ref':
    case 'conditional_area_expand':
    case 'pending_choice':
    case 'non_combat_access':
      break;
  }

  return { creaturePassives, snapshotPassives };
}

/** Collects compiled passive modifiers that apply before attribute recalculation. */
export function collectPreRecalcCompiledPassives(
  spec: CharacterBuildSpec,
  compiled: CompiledBuildIR,
): CreaturePassiveMod[] {
  const mods: CreaturePassiveMod[] = [];
  for (const passive of compiled.passives) {
    for (const mod of passive.mods) {
      if (mod.kind === 'armor_class_conditional' || mod.kind === 'optional_shield_armor') {
        continue;
      }
      if (mod.kind === 'derived_stat' && mod.minConstitution !== undefined) {
        continue;
      }
      mods.push(...translatePassiveMod(mod, { sourceKey: passive.unitKey, spec }).creaturePassives);
    }
  }
  return mods;
}

/**
 * Collects compiled passive modifiers that depend on post-recalculation attributes
 * (including `Ascetic:1:3` / `Sanctified Garb` when present).
 */
export function collectPostRecalcCompiledPassives(
  spec: CharacterBuildSpec,
  speciesDef: SpeciesDefinition | undefined,
  creature: Creature,
  compiled: CompiledBuildIR,
): CreaturePassiveMod[] {
  const mods: CreaturePassiveMod[] = [];
  for (const passive of compiled.passives) {
    if (passive.unitKey === 'feat_feature:Ascetic:1:3') {
      mods.push(
        ...resolveSanctifiedGarbDelta(
          spec,
          speciesDef,
          creature,
          spec.identity.level,
          passive.unitKey,
        ),
      );
    }
    for (const mod of passive.mods) {
      if (mod.kind === 'armor_class_conditional') {
        mods.push(...resolveArmorExpertiseDelta(spec, creature.dexterity, mod, passive.unitKey));
      } else if (mod.kind === 'optional_shield_armor') {
        mods.push(...resolveMageArmorDelta(spec, mod, passive.unitKey));
      } else if (mod.kind === 'derived_stat' && mod.minConstitution !== undefined) {
        if (creature.constitution >= mod.minConstitution) {
          mods.push({
            kind: 'derived_stat',
            stat: mod.stat,
            value: mod.value,
            sourceKey: passive.unitKey,
          });
        }
      } else if (mod.kind === 'hp_attr_override' && mod.rule === 'lower_dex_wil') {
        const hpDelta = resolveGhostbladeHpDelta(creature);
        if (hpDelta !== 0) {
          mods.push({
            kind: 'derived_stat',
            stat: 'hit_points_max',
            value: hpDelta,
            sourceKey: passive.unitKey,
          });
        }
      }
    }
  }
  return mods;
}
