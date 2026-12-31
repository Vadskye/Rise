/**
 * Adapter translating pure rules-compiler IR (`src/compiler/lower/ir.ts`) into
 * runtime build/combat modifiers and specs (`CreaturePassiveMod`, `SnapshotPassiveMod`,
 * and `CombatActionSpec`). Also gathers active `IntermediateUnit[]` inputs for a
 * `CharacterBuildSpec` from canonical archetype, feat, maneuver, and spell registries.
 *
 * Known `.tex`-vs-legacy-code drifts resolved here:
 * - Mage Armor (`wizard.ts:614-621`): legacy code grants +2 Armor / +2 durability.
 *   Rules text gives +1 Armor / +1 durability plus an optional buckler (+1 Armor / 0 durability)
 *   when a hand is free (`weapons.length === 0`).
 * - Armor Expertise (`fighter.ts:573-582`): legacy code hardcodes Light (+10 speed).
 *   Adapter evaluates body armor `usageClass` from `src/equipment/armor.ts` across all 3 tiers.
 * - Savage Precision (`barbarian.ts:631-639`): legacy code omits +1 Brawn; compiler IR emits both
 *   +1 Brawn and +1 brawling accuracy directly from rules text.
 * - Battle-Scarred (`barbarian.ts:527-541`): legacy code omits the Con >= 4 +2 durability rider;
 *   adapter evaluates `minConstitution` post-attribute-recalc.
 * - Ghostblade:1:0: optional `min(Dex, Wil)` HP attribute override applied as a post-recalc
 *   `hit_points_max` delta without mutating `durability`, preventing negative penalties on low Wil.
 */

import type {
  ActiveAbilityDurationType,
  ActiveAbilityRank,
  ActiveAbilityUsageTime,
} from '@src/abilities/active_abilities';
import { allCombatStyles } from '@src/abilities/combat_styles';
import { allMysticSpheres } from '@src/abilities/mystic_spheres';
import type { Creature } from '@src/character_sheet/creature';
import type {
  AttackActionSpec,
  CombatActionSpec,
  CombatHookEntry,
  ConditionalSecondaryDefense,
  HealActionSpec,
  SelfBuffActionSpec,
  WeaponSnapshot,
  ZoneActionSpec,
} from '@src/combat/combat_types';
import type { ConditionalSecondaryDefenseIR, PassiveModPayload } from '@src/compiler/ast';
import type { BuildCompileInput } from '@src/compiler/compile_build';
import { ESCAPE_HATCH_REGISTRY } from '@src/compiler/escape_hatches';
import {
  buildArchetypeUnitKey,
  extractAbilityUnit,
  extractFeatUnits,
} from '@src/compiler/frontends';
import type {
  CompiledActionIR,
  CompiledHookIR,
  IrDurationType,
  IrUsageTime,
} from '@src/compiler/lower/ir';
import { normalizeUnitText } from '@src/compiler/normalize';
import { buildAbilityIndex } from '@src/compiler/resolve_functions_like';
import type { IntermediateUnit } from '@src/compiler/types';
import { DicePool } from '@src/core_mechanics/dice_pool';
import { getArmorBaseDefinition, lookupArmorKindByName } from '@src/equipment/armor';
import { FEATS_DATA } from '@src/generated/feats.generated';
import { ARCHETYPE_REGISTRY } from './archetype_registry';
import type {
  CharacterBuildSpec,
  CreaturePassiveMod,
  SnapshotPassiveMod,
} from './build_spec_types';
import { extractAugmentUnits, extractMaterialEntries } from './material_augment_adapter';
import type { SpeciesDefinition } from './species_registry';

// Mirrors PLURAL_WEAPONS normalization from src/combat/ability_adapter.ts:33-39.
const PLURAL_WEAPONS: Readonly<Record<string, string>> = {
  claws: 'claw',
  smallswords: 'smallsword',
  talons: 'talon',
  darts: 'dart',
  fists: 'fist',
};

const IR_DURATION_TO_ABILITY_DURATION: Readonly<
  Record<IrDurationType, ActiveAbilityDurationType | undefined>
> = {
  instant: undefined,
  sustain_minor: 'Sustain (minor)',
  sustain_standard: 'Sustain (standard)',
  sustain_attunable_minor: 'Sustain (attunable, minor)',
  sustain_attunable_standard: 'Sustain (attunable, standard)',
  attune: 'Attune',
  attune_deep: 'Attune (deep)',
  attune_target: 'Attune (target)',
  attune_deep_target: 'Attune (deep, target)',
};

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

export interface TranslateActionContext {
  readonly magicalPower: number;
  readonly mundanePower: number;
  readonly defaultRank: ActiveAbilityRank;
}

/** Normalizes a weapon name to lowercase singular form matching `ability_adapter.ts`. */
export function normalizeWeaponName(name: string): string {
  const lower = name.trim().toLowerCase();
  return PLURAL_WEAPONS[lower] ?? lower;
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
 * Evaluates `Mage Armor`: when the character has a free hand (`weapons.length === 0` and
 * no equipped shield), adds the optional conjured buckler (+1 Armor Defense, 0 durability)
 * on top of base Mage Armor (+1 Armor Defense, +1 durability), totaling +2 Armor / +1 durability.
 * Fixes legacy `wizard.ts:614-621`'s +2 durability bug.
 */
export function resolveMageArmorDelta(
  spec: CharacterBuildSpec,
  mod: Extract<PassiveModPayload, { kind: 'optional_shield_armor' }>,
  sourceKey: string,
): CreaturePassiveMod[] {
  const hasFreeHand = spec.equipment.weapons.length === 0 && !spec.equipment.shield;
  const armorDefense = mod.armorBonus + (hasFreeHand ? mod.optionalShieldBonus : 0);
  const mods: CreaturePassiveMod[] = [];
  if (armorDefense !== 0) {
    mods.push({ kind: 'derived_stat', stat: 'armor_defense', value: armorDefense, sourceKey });
  }
  if (mod.durabilityBonus !== 0) {
    mods.push({ kind: 'derived_stat', stat: 'durability', value: mod.durabilityBonus, sourceKey });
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
    case 'hp_attr_override':
      // Applied post-recalc via `resolveGhostbladeHpDelta` in `build_loader.ts`.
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
    case 'rank_upgrade':
    case 'embedded_action_ref':
    case 'conditional_area_expand':
    case 'pending_choice':
    case 'non_combat_access':
      break;
  }

  return { creaturePassives, snapshotPassives };
}

function mapUsageTime(usageTime: IrUsageTime): ActiveAbilityUsageTime {
  return usageTime;
}

function mapDurationType(durationType?: IrDurationType): ActiveAbilityDurationType | undefined {
  if (!durationType) {
    return undefined;
  }
  return IR_DURATION_TO_ABILITY_DURATION[durationType];
}

function mapConditionalSecondaryDefense(
  ir?: ConditionalSecondaryDefenseIR,
): ConditionalSecondaryDefense | undefined {
  if (!ir) {
    return undefined;
  }
  return {
    defense: ir.defense,
    ...(ir.extraDamagePowerFactor !== undefined
      ? { extraDamagePowerFactor: ir.extraDamagePowerFactor }
      : {}),
    ...(ir.extraDamagePowerPerDie !== undefined
      ? { extraDamagePowerPerDie: ir.extraDamagePowerPerDie }
      : {}),
    ...(ir.missAccuracyPenalty !== undefined
      ? { missAccuracyPenalty: ir.missAccuracyPenalty }
      : {}),
    ...(ir.missPenaltyDuration !== undefined
      ? { missPenaltyDuration: ir.missPenaltyDuration }
      : {}),
    ...(ir.hitConditionEffect !== undefined ? { hitConditionEffect: ir.hitConditionEffect } : {}),
    ...(ir.triggerOn !== undefined ? { triggerOn: ir.triggerOn } : {}),
  };
}

function translateHookIr(hook: CompiledHookIR, power: number): CombatHookEntry {
  const flatPower = hook.powerMultiplier ? Math.floor(power * hook.powerMultiplier) : 0;
  switch (hook.kind) {
    case 'multihit_crit':
      return { trigger: hook.trigger, effect: { kind: 'repeat_attack' } };
    case 'apply_effect':
      return {
        trigger: hook.trigger,
        effect: {
          kind: 'apply_effect',
          effectId: hook.effectId!,
          duration: 'condition',
        },
      };
    case 'dot': {
      const dice = hook.dice ?? DicePool.flat(flatPower);
      return {
        trigger: hook.trigger,
        effect: {
          kind: 'dot',
          effectId: hook.effectId as 'bleed' | 'burn' | 'corrode' | 'poisoned',
          dice,
          doubleOnCrit: true,
        },
      };
    }
    case 'delayed_damage':
      return {
        trigger: hook.trigger,
        effect: {
          kind: 'delayed_damage',
          turns: hook.delayTurns ?? 1,
          tickOn: hook.tickOn ?? 'source_turn_end',
          ...(hook.dice ? { dice: hook.dice } : {}),
          ...(flatPower > 0 ? { flat: flatPower } : {}),
          sourceBucket: 'misc',
          ...(hook.reactiveAttack ? { reactiveAttack: hook.reactiveAttack } : {}),
        },
      };
    case 'delayed_action_buff':
      return {
        trigger: hook.trigger,
        effect: {
          kind: 'delayed_action_buff',
          triggerOn: hook.triggerOn ?? 'after_stasis',
          ...(hook.extraMinor !== undefined ? { extraMinor: hook.extraMinor } : {}),
          ...(hook.extraStandard !== undefined ? { extraStandard: hook.extraStandard } : {}),
          ...(hook.addSpeedToMovement !== undefined
            ? { addSpeedToMovement: hook.addSpeedToMovement }
            : {}),
          ...(hook.disableMoveActions !== undefined
            ? { disableMoveActions: hook.disableMoveActions }
            : {}),
          ...(hook.zeroMovement !== undefined ? { zeroMovement: hook.zeroMovement } : {}),
        },
      };
    case 'retaliate':
      return {
        trigger: hook.trigger,
        effect: {
          kind: 'retaliate',
          ...(hook.dice ? { damageDice: hook.dice } : {}),
          ...(flatPower > 0 ? { damageFlat: flatPower } : {}),
          ...(hook.isMagical !== undefined ? { isMagical: hook.isMagical } : {}),
          ...(hook.defenses ? { defenses: [...hook.defenses] } : {}),
          ...(hook.halfOnMiss !== undefined ? { halfOnMiss: hook.halfOnMiss } : {}),
          ...(hook.oncePerTurn !== undefined ? { oncePerTurn: hook.oncePerTurn } : {}),
          ...(hook.sourceKey !== undefined ? { sourceKey: hook.sourceKey } : {}),
        },
      };
    case 'arm_negate_magic_attacks':
      return {
        trigger: hook.trigger,
        effect: {
          kind: 'arm_negate_magic_attacks',
          charges: hook.charges ?? 2,
          sourceKey: hook.sourceKey ?? '',
          ...(hook.onHitOnly !== undefined ? { onHitOnly: hook.onHitOnly } : {}),
        },
      };
    case 'arm_auto_protect_unaware':
      return {
        trigger: hook.trigger,
        effect: {
          kind: 'arm_auto_protect_unaware',
          sourceKey: hook.sourceKey ?? '',
          ...(hook.grantBraced !== undefined ? { grantBraced: hook.grantBraced } : {}),
        },
      };
    case 'arm_negate_next_vital_wound':
      return {
        trigger: hook.trigger,
        effect: {
          kind: 'arm_negate_next_vital_wound',
          sourceKey: hook.sourceKey ?? '',
        },
      };
    case 'arm_reroll_on_miss':
      return {
        trigger: hook.trigger,
        effect: {
          kind: 'arm_reroll_on_miss',
          sourceKey: hook.sourceKey ?? '',
          dismissOnHit: hook.dismissOnHit ?? true,
        },
      };
    case 'arm_rewind_action_on_miss':
      return {
        trigger: hook.trigger,
        effect: {
          kind: 'arm_rewind_action_on_miss',
          sourceKey: hook.sourceKey ?? '',
        },
      };
    case 'arm_phoenix_resurrect':
      return {
        trigger: hook.trigger,
        effect: {
          kind: 'arm_phoenix_resurrect',
          sourceKey: hook.sourceKey ?? '',
          staminaCost: hook.staminaCost ?? 3,
        },
      };
    case 'arm_one_shot_enhancement':
      return {
        trigger: hook.trigger,
        effect: {
          kind: 'arm_one_shot_enhancement',
          sourceKey: hook.sourceKey ?? '',
          appliesTo: hook.appliesTo ?? 'any_attack',
          ...(hook.accuracyBonus !== undefined ? { accuracyBonus: hook.accuracyBonus } : {}),
          ...(hook.extraDamageDice !== undefined ? { extraDamageDice: hook.extraDamageDice } : {}),
          ...(hook.addTag !== undefined ? { addTag: hook.addTag } : {}),
          ...(hook.stripTag !== undefined ? { stripTag: hook.stripTag } : {}),
          ...(hook.selfHpLoss !== undefined ? { selfHpLoss: hook.selfHpLoss } : {}),
          ...(hook.selfHpLossHalfMax !== undefined
            ? { selfHpLossHalfMax: hook.selfHpLossHalfMax }
            : {}),
          ...(hook.repeatNextTurn !== undefined ? { repeatNextTurn: hook.repeatNextTurn } : {}),
          ...(hook.expiresEndOfTurn !== undefined
            ? { expiresEndOfTurn: hook.expiresEndOfTurn }
            : {}),
          dismissOnUse: hook.dismissOnUse ?? true,
        },
      };
    case 'arm_illusory_twin':
      return {
        trigger: hook.trigger,
        effect: {
          kind: 'arm_illusory_twin',
          sourceKey: hook.sourceKey ?? '',
        },
      };
    case 'arm_free_sprint':
      return {
        trigger: hook.trigger,
        effect: {
          kind: 'arm_free_sprint',
          sourceKey: hook.sourceKey ?? '',
        },
      };
    case 'arm_auto_sustain':
      return {
        trigger: hook.trigger,
        effect: {
          kind: 'arm_auto_sustain',
          sourceKey: hook.sourceKey ?? '',
        },
      };
    case 'arm_time_lock':
      return {
        trigger: hook.trigger,
        effect: {
          kind: 'arm_time_lock',
          mode: hook.timeLockMode ?? 'health',
          staminaCost: hook.staminaCost ?? 1,
          sourceKey: hook.sourceKey ?? '',
        },
      };
    case 'arm_vital_regen':
      return {
        trigger: hook.trigger,
        effect: {
          kind: 'arm_vital_regen',
          staminaCost: hook.staminaCost ?? 3,
          sourceKey: hook.sourceKey ?? '',
        },
      };
    case 'heal': {
      const totalFlat = (hook.flat ?? 0) + flatPower;
      return {
        trigger: hook.trigger,
        effect: {
          kind: 'heal',
          ...(hook.dice ? { dice: hook.dice } : {}),
          ...(totalFlat > 0 ? { flat: totalFlat } : {}),
          ...(hook.self !== undefined ? { self: hook.self } : {}),
        },
      };
    }
    case 'conditional_cleanse':
      return {
        trigger: hook.trigger,
        effect: {
          kind: 'conditional_cleanse',
          mode: hook.cleanseMode ?? 'roll_d10',
          ...(hook.removeCount !== undefined ? { removeCount: hook.removeCount } : {}),
          ...(hook.tags ? { tags: [...hook.tags] } : {}),
        },
      };
    case 'prevent_next_condition':
      return {
        trigger: hook.trigger,
        effect: {
          kind: 'prevent_next_condition',
          dismissSourceKey: hook.dismissSourceKey ?? '',
        },
      };
    case 'bleed_equal_to_damage':
      return {
        trigger: hook.trigger,
        effect: {
          kind: 'bleed_equal_to_damage',
          duration: hook.duration === 'brief' ? 'fixed' : (hook.duration ?? 'fixed'),
        },
      };
    case 'dispel_effect':
      return {
        trigger: hook.trigger,
        effect: {
          kind: 'dispel_effect',
          dispelMode: hook.dispelMode ?? 'suppress',
          ...(hook.affectsCurses !== undefined ? { affectsCurses: hook.affectsCurses } : {}),
          ...(hook.affectsTargetScope !== undefined
            ? { affectsTargetScope: hook.affectsTargetScope }
            : {}),
        },
      };
    case 'damage_reduction':
      return {
        trigger: hook.trigger,
        effect: {
          kind: 'damage_reduction',
          ...(hook.damageMultiplierTaken !== undefined
            ? { damageMultiplierTaken: hook.damageMultiplierTaken }
            : {}),
          ...(hook.missChanceValue !== undefined ? { missChanceValue: hook.missChanceValue } : {}),
          ...(hook.missChanceScope !== undefined ? { missChanceScope: hook.missChanceScope } : {}),
          ...(hook.missChanceRequiresShadowed !== undefined
            ? { missChanceRequiresShadowed: hook.missChanceRequiresShadowed }
            : {}),
          ...(hook.missChanceBypassedByVisualImmunity !== undefined
            ? { missChanceBypassedByVisualImmunity: hook.missChanceBypassedByVisualImmunity }
            : {}),
          ...(hook.evasionNoMissDamage !== undefined
            ? { evasionNoMissDamage: hook.evasionNoMissDamage }
            : {}),
          ...(hook.grantCover ? { grantCover: true } : {}),
          ...(hook.defenseModifiers && hook.defenseModifiers.length > 0
            ? { defenseModifiers: hook.defenseModifiers }
            : {}),
        },
      };
  }
}

/**
 * Translates a pure `CompiledActionIR` record into a runtime `CombatActionSpec`.
 */
export function translateActionIr(
  ir: CompiledActionIR,
  ctx: TranslateActionContext,
): CombatActionSpec {
  const isMagical =
    ir.kind === 'attack'
      ? ir.isMagical
      : (ir.isMagical ?? (ir.sourceKind === 'spell' || ir.sourceKind === 'cantrip'));
  const power =
    ir.kind === 'attack' && ir.useHigherPower
      ? Math.max(ctx.mundanePower, ctx.magicalPower)
      : isMagical
        ? ctx.magicalPower
        : ctx.mundanePower;
  const usageTime = mapUsageTime(ir.usageTime);
  const durationType = mapDurationType(ir.durationType);

  if (ir.kind === 'self_buff') {
    const hooks = (ir.hooks ?? []).map((h) => translateHookIr(h, power));
    const spec: SelfBuffActionSpec = {
      kind: 'self_buff',
      unitKey: ir.unitKey,
      name: ir.name,
      usageTime,
      cooldown: 0,
      staminaCost: ir.staminaCost ?? 0,
      isMagical,
      tags: [],
      rank: ctx.defaultRank,
      ...(durationType ? { durationType } : {}),
      hooks,
      provenance: 'compiled',
      sourceKind: ir.sourceKind,
      effectsToApply: ir.effects.map((eff) => ({
        effectId: eff.effectId,
        duration: eff.duration,
        ...(eff.targetTag !== undefined ? { targetTag: eff.targetTag } : {}),
        ...(ir.durationRemaining !== undefined ? { durationRemaining: ir.durationRemaining } : {}),
      })),
      ...(ir.speedBonus !== undefined ? { speedBonus: ir.speedBonus } : {}),
      ...(ir.selfDamageFractionMaxHp !== undefined
        ? { selfDamageFractionMaxHp: ir.selfDamageFractionMaxHp }
        : {}),
      ...(ir.requireInjured !== undefined ? { requireInjured: ir.requireInjured } : {}),
      ...(ir.groundedAnchorImmunity ? { groundedAnchorImmunity: true } : {}),
      ...(ir.groundedOptimal ? { groundedOptimal: true } : {}),
      ...(ir.conditionImmunity && ir.conditionImmunity.length > 0
        ? { conditionImmunity: ir.conditionImmunity }
        : {}),
      ...(ir.immunePartiallyUnaware ? { immunePartiallyUnaware: true } : {}),
      ...(ir.autoResistPoison ? { autoResistPoison: true } : {}),
      ...(ir.rangedDefenseBonus !== undefined ? { rangedDefenseBonus: ir.rangedDefenseBonus } : {}),
      ...(ir.magicDefenseBonus !== undefined ? { magicDefenseBonus: ir.magicDefenseBonus } : {}),
      ...(ir.weaponTagGrant && ir.weaponTagGrant.length > 0
        ? { weaponTagGrant: ir.weaponTagGrant }
        : {}),
      ...(ir.spellRangeBonusFt !== undefined ? { spellRangeBonusFt: ir.spellRangeBonusFt } : {}),
      ...(ir.chainRangeBonusFt !== undefined ? { chainRangeBonusFt: ir.chainRangeBonusFt } : {}),
      ...(ir.chainBonus !== undefined ? { chainBonus: ir.chainBonus } : {}),
      ...(ir.dualChoiceBuff ? { dualChoiceBuff: ir.dualChoiceBuff } : {}),
      ...(ir.ignoreVitalWoundEffect ? { ignoreVitalWoundEffect: true } : {}),
      ...(ir.grantedStandardAction ? { grantedStandardAction: true } : {}),
      ...(ir.metallicWeaponAndTarget ? { metallicWeaponAndTarget: true } : {}),
      ...(ir.damageMultiplierTaken !== undefined
        ? { damageMultiplierTaken: ir.damageMultiplierTaken }
        : {}),
      ...(ir.missChanceValue !== undefined ? { missChanceValue: ir.missChanceValue } : {}),
      ...(ir.missChanceScope !== undefined ? { missChanceScope: ir.missChanceScope } : {}),
      ...(ir.missChanceRequiresShadowed !== undefined
        ? { missChanceRequiresShadowed: ir.missChanceRequiresShadowed }
        : {}),
      ...(ir.missChanceBypassedByVisualImmunity !== undefined
        ? { missChanceBypassedByVisualImmunity: ir.missChanceBypassedByVisualImmunity }
        : {}),
      ...(ir.evasionNoMissDamage !== undefined
        ? { evasionNoMissDamage: ir.evasionNoMissDamage }
        : {}),
      ...(ir.grantCover ? { grantCover: true } : {}),
      ...(ir.defenseModifiers && ir.defenseModifiers.length > 0
        ? { defenseModifiers: ir.defenseModifiers }
        : {}),
      ...(ir.movementModes && ir.movementModes.length > 0
        ? { movementModes: ir.movementModes }
        : {}),
      ...(ir.flightUnsteady !== undefined ? { flightUnsteady: ir.flightUnsteady } : {}),
      ...(ir.ignoresDifficultTerrain !== undefined
        ? { ignoresDifficultTerrain: ir.ignoresDifficultTerrain }
        : {}),
      ...(ir.phasing !== undefined ? { phasing: ir.phasing } : {}),
      ...(ir.flickerActive !== undefined ? { flickerActive: ir.flickerActive } : {}),
      ...(ir.teleportDelayAura !== undefined ? { teleportDelayAura: ir.teleportDelayAura } : {}),
      ...(ir.pushDistanceBonusFt !== undefined
        ? { pushDistanceBonusFt: ir.pushDistanceBonusFt }
        : {}),
      ...(ir.gravityAnchorActive !== undefined
        ? { gravityAnchorActive: ir.gravityAnchorActive }
        : {}),
      ...(ir.swimDefenseBonus !== undefined ? { swimDefenseBonus: ir.swimDefenseBonus } : {}),
      ...(ir.grappleEscapeFree !== undefined ? { grappleEscapeFree: ir.grappleEscapeFree } : {}),
      ...(ir.sizeDelta !== undefined ? { sizeDelta: ir.sizeDelta } : {}),
      ...(ir.naturalWeaponOverlay !== undefined
        ? { naturalWeaponOverlay: ir.naturalWeaponOverlay }
        : {}),
    };
    return spec;
  }

  if (ir.kind === 'heal') {
    const hooks = (ir.hooks ?? []).map((h) => translateHookIr(h, power));
    const flatPower = ir.powerMultiplier ? Math.floor(power * ir.powerMultiplier) : 0;
    const totalFlat = (ir.flat ?? 0) + flatPower;
    const spec: HealActionSpec = {
      kind: 'heal',
      unitKey: ir.unitKey,
      name: ir.name,
      usageTime,
      cooldown: 0,
      staminaCost: ir.staminaCost ?? 0,
      isMagical,
      tags: [],
      rank: ctx.defaultRank,
      ...(durationType ? { durationType } : {}),
      hooks,
      provenance: 'compiled',
      sourceKind: ir.sourceKind,
      ...(ir.dice ? { dice: ir.dice } : {}),
      ...(totalFlat > 0 ? { flat: totalFlat } : {}),
      // HealActionSpec supports 'self' | 'ally' until Stage 5h widens it.
      targetScope: ir.targetScope === 'self' ? 'self' : 'ally',
    };
    return spec;
  }

  if (ir.kind === 'zone') {
    const z = ir.zone;
    const hp =
      z.fixedHp ??
      (z.hpPowerMultiplier !== undefined ? Math.floor(power * z.hpPowerMultiplier) : undefined);
    const dotFlat =
      z.dotPowerMultiplier !== undefined ? Math.floor(power * z.dotPowerMultiplier) : undefined;
    const spec: ZoneActionSpec = {
      kind: 'zone',
      unitKey: ir.unitKey,
      name: ir.name,
      usageTime,
      cooldown: 0,
      staminaCost: 0,
      isMagical,
      tags: [],
      rank: ctx.defaultRank,
      ...(durationType ? { durationType } : {}),
      hooks: [],
      provenance: 'compiled',
      sourceKind: ir.sourceKind,
      zone: {
        name: z.name,
        kind: z.kind,
        targetScope: z.targetScope,
        sustainedOrAttuned: z.sustainedOrAttuned,
        ...(hp !== undefined ? { hp, maxHp: hp } : {}),
        ...(z.durationRemaining !== undefined ? { durationRemaining: z.durationRemaining } : {}),
        ...(z.dotDice ? { dotDice: z.dotDice } : {}),
        ...(dotFlat !== undefined ? { dotFlat } : {}),
        ...(z.effectsToApply ? { effectsToApply: z.effectsToApply } : {}),
        ...(z.grantCoverToTeam !== undefined ? { grantCoverToTeam: z.grantCoverToTeam } : {}),
        ...(z.grantConcealmentToTeam !== undefined
          ? { grantConcealmentToTeam: z.grantConcealmentToTeam }
          : {}),
        ...(z.rangedStrikePenalty !== undefined
          ? { rangedStrikePenalty: z.rangedStrikePenalty }
          : {}),
        ...(z.fireDestroys !== undefined ? { fireDestroys: z.fireDestroys } : {}),
        ...(z.growsOverTime !== undefined ? { growsOverTime: z.growsOverTime } : {}),
        ...(z.blocksMagicAbilities !== undefined
          ? { blocksMagicAbilities: z.blocksMagicAbilities }
          : {}),
        ...(z.selfDamagePerTurn !== undefined ? { selfDamagePerTurn: z.selfDamagePerTurn } : {}),
        ...(z.detonationAttack ? { detonationAttack: z.detonationAttack } : {}),
        ...(z.requiresShadowed !== undefined ? { requiresShadowed: z.requiresShadowed } : {}),
        ...(z.injuredOnly !== undefined ? { injuredOnly: z.injuredOnly } : {}),
        ...(z.oncePerTurnPerTarget !== undefined
          ? { oncePerTurnPerTarget: z.oncePerTurnPerTarget }
          : {}),
        ...(z.defenses ? { defenses: z.defenses } : {}),
        ...(z.halfOnMiss !== undefined ? { halfOnMiss: z.halfOnMiss } : {}),
        ...(z.isMagical !== undefined ? { isMagical: z.isMagical } : {}),
        ...(z.accuracyBonus !== undefined ? { accuracyBonus: z.accuracyBonus } : {}),
        hooks: [],
      },
    };
    return spec;
  }

  const hooks = ir.hooks.map((h) => translateHookIr(h, power));
  const opts = ir.options;
  const conditionalExtra = mapConditionalSecondaryDefense(opts.conditionalExtra);
  const attackSpec: AttackActionSpec = {
    kind: 'attack',
    unitKey: ir.unitKey,
    name: ir.name,
    usageTime,
    cooldown: ir.cooldown ?? 0,
    staminaCost: opts.staminaCost ?? 0,
    isMagical: ir.isMagical,
    tags: [],
    rank: Math.min(7, Math.max(0, ir.rank)) as ActiveAbilityRank,
    ...(durationType ? { durationType } : {}),
    hooks,
    provenance: 'compiled',
    sourceKind: ir.sourceKind,
    isBrawling: false,
    isStrike: Boolean(opts.isStrike),
    ...(opts.isStrike ? { weaponBinding: 'auto' as const } : {}),
    ...(opts.isStrike && opts.isMelee ? { requireMelee: true } : {}),
    ...(opts.isStrike && opts.isShield ? { requireShield: true } : {}),
    isRanged: ir.range !== undefined && ir.range !== 'adjacent',
    isProjectile: false,
    ...(ir.useHigherPower ? { useHigherPower: true } : {}),
    defenses: [...ir.defenses],
    areaRank: ir.areaSize ? 1 : null,
    ...(ir.areaShape ? { areaShape: ir.areaShape } : {}),
    ...(ir.areaSize ? { areaSize: ir.areaSize } : {}),
    weaponAccuracy: 0,
    scalingAccuracyBonus: 0,
    accuracyModifier: opts.accuracyModifier ?? 0,
    critAccuracyBonus: opts.critAccuracyBonus ?? 0,
    damageDice: ir.damageDice ?? DicePool.empty(),
    weaponMultiplier: opts.weaponMultiplier ?? 1,
    globalMultiplier: opts.globalMultiplier ?? 1,
    powerMultiplier: ir.powerMultiplier,
    extraDamageDice: opts.extraDamage?.dice ?? DicePool.empty(),
    extraDamageFlat: 0,
    isIndirectDamage: false,
    isSubdual: false,
    halfOnMiss: Boolean(opts.halfOnMiss),
    impactMissThreshold: 0,
    sweepingCount: 0,
    debuffsToApply: [],
    ...(opts.reroll ? { rerollMode: opts.reroll.mode } : {}),
    ...(opts.reroll?.staminaCost !== undefined
      ? { rerollStaminaCost: opts.reroll.staminaCost }
      : {}),
    ...(opts.reroll?.accuracyBonus !== undefined
      ? { rerollAccuracyBonus: opts.reroll.accuracyBonus }
      : {}),
    ...(opts.cannotDesperateExertion ? { cannotDesperateExertion: true } : {}),
    ...(ir.cannotDualStrike ? { cannotDualStrike: true } : {}),
    ...(opts.cannotCrit ? { cannotCrit: true } : {}),
    ...(opts.cannotExplode ? { cannotExplode: true } : {}),
    ...(opts.strikeCount !== undefined ? { strikeCount: opts.strikeCount } : {}),
    ...(opts.isDualStrike ? { isDualStrike: true } : {}),
    ...(opts.extraDamage?.requires && opts.extraDamage.requires !== 'always'
      ? { extraDamageRequires: opts.extraDamage.requires }
      : {}),
    ...(opts.extraDamage?.powerFactor !== undefined
      ? { extraDamagePowerFactor: opts.extraDamage.powerFactor }
      : {}),
    ...(opts.extraDamage?.powerPerDie !== undefined
      ? { extraDamagePowerPerDie: opts.extraDamage.powerPerDie }
      : {}),
    ...(opts.conditionalMultiplier !== undefined
      ? { conditionalMultiplier: opts.conditionalMultiplier }
      : {}),
    ...(opts.extraDamage?.doubleIfFullyUnaware ? { doubleExtraIfFullyUnaware: true } : {}),
    ...(opts.extraDamage?.noIfCritImmune ? { noExtraIfCritImmune: true } : {}),
    ...(conditionalExtra ? { conditionalExtra } : {}),
  };
  return attackSpec;
}

/**
 * Expands a `CompiledActionIR` into one `CombatActionSpec` per selectable variant
 * when `options.variantChoices` is present; otherwise returns `[translateActionIr(ir, ctx)]`.
 */
export function expandActionIrVariants(
  ir: CompiledActionIR,
  ctx: TranslateActionContext,
): CombatActionSpec[] {
  if (ir.kind === 'self_buff' && ir.naturalWeaponOverlay) {
    const buff = translateActionIr(ir, ctx) as SelfBuffActionSpec;
    const nw = ir.naturalWeaponOverlay;
    const grantedAttack: AttackActionSpec = {
      kind: 'attack',
      unitKey: `${ir.unitKey}:natural_weapon`,
      name: nw.name,
      usageTime: 'standard',
      cooldown: 0,
      staminaCost: 0,
      isMagical: false,
      tags: [],
      rank: ctx.defaultRank,
      hooks: [],
      provenance: 'compiled',
      sourceKind: ir.sourceKind,
      isBrawling: false,
      isStrike: true,
      isRanged: false,
      isProjectile: false,
      defenses: [nw.defenseOverride ?? 'armor_defense'],
      areaRank: null,
      weaponAccuracy: 0,
      scalingAccuracyBonus: 0,
      accuracyModifier: 0,
      critAccuracyBonus: 0,
      damageDice: nw.damageDice,
      weaponMultiplier: 1,
      globalMultiplier: 1,
      powerMultiplier: nw.powerMultiplier,
      extraDamageDice: DicePool.empty(),
      extraDamageFlat: 0,
      isIndirectDamage: false,
      isSubdual: false,
      halfOnMiss: false,
      impactMissThreshold: nw.isImpact ? 5 : 0,
      sweepingCount: nw.sweepingCount ?? 0,
      debuffsToApply: [],
    };
    return [buff, grantedAttack];
  }
  if (
    ir.kind !== 'attack' ||
    !ir.options.variantChoices ||
    ir.options.variantChoices.length === 0
  ) {
    return [translateActionIr(ir, ctx)];
  }
  const base = translateActionIr(ir, ctx) as AttackActionSpec;
  return ir.options.variantChoices.map((variant) => ({
    ...base,
    name: `${ir.name} (${variant.label})`,
    tags: [...base.tags],
    defenses: [...base.defenses],
    hooks: [...base.hooks],
    debuffsToApply: [...base.debuffsToApply],
    ...(variant.addTag === 'keen' ? { critAccuracyBonus: base.critAccuracyBonus + 2 } : {}),
    ...(variant.addTag === 'impact' ? { impactMissThreshold: 5 as const } : {}),
    ...(variant.addTag === 'subdual' ? { isSubdual: true } : {}),
    ...(variant.addTag === 'sweeping' && !base.isRanged
      ? { sweepingCount: Math.max(base.sweepingCount, 1) }
      : {}),
    ...(variant.accuracyModifierDelta !== undefined
      ? { accuracyModifier: base.accuracyModifier + variant.accuracyModifierDelta }
      : {}),
    ...(variant.weaponMultiplierOverride !== undefined
      ? { weaponMultiplier: variant.weaponMultiplierOverride }
      : {}),
    ...(variant.extraDamageDice !== undefined ? { extraDamageDice: variant.extraDamageDice } : {}),
    ...(variant.extraDamagePowerFactor !== undefined
      ? { extraDamagePowerFactor: variant.extraDamagePowerFactor }
      : {}),
    ...(variant.extraDamagePowerPerDie !== undefined
      ? { extraDamagePowerPerDie: variant.extraDamagePowerPerDie }
      : {}),
  }));
}

function mergeAttackActionSpec(
  existing: AttackActionSpec,
  compiled: AttackActionSpec,
): AttackActionSpec {
  // Preserve resolved snapshot damageDice (weapon dice for strikes and DR/power-scaled
  // spell dice) rather than overwriting with unscaled compiled base dice.
  const hasExistingDice =
    existing.damageDice.dice.length > 0 || existing.damageDice.flatModifier !== 0;
  const hasCompiledDice =
    compiled.damageDice.dice.length > 0 || compiled.damageDice.flatModifier !== 0;
  const keepExistingDice = hasExistingDice || !hasCompiledDice;
  const keepExistingPowerMultiplier = existing.isStrike && existing.powerMultiplier > 0;
  const hasCompiledExtraDice =
    compiled.extraDamageDice.dice.length > 0 || compiled.extraDamageDice.flatModifier !== 0;
  return {
    ...existing,
    ...(compiled.unitKey
      ? { unitKey: compiled.unitKey }
      : existing.unitKey
        ? { unitKey: existing.unitKey }
        : {}),
    ...(compiled.provenance ? { provenance: compiled.provenance } : {}),
    ...(compiled.rank !== undefined ? { rank: compiled.rank } : {}),
    name: compiled.name,
    defenses: compiled.defenses,
    usageTime: compiled.usageTime,
    durationType: compiled.durationType ?? existing.durationType,
    useHigherPower: compiled.useHigherPower ?? existing.useHigherPower,
    halfOnMiss: compiled.halfOnMiss || existing.halfOnMiss,
    critAccuracyBonus: Math.max(existing.critAccuracyBonus, compiled.critAccuracyBonus),
    impactMissThreshold: Math.max(existing.impactMissThreshold, compiled.impactMissThreshold) as
      | 0
      | 5
      | 8,
    isSubdual: compiled.isSubdual || existing.isSubdual,
    weaponMultiplier: compiled.weaponMultiplier,
    globalMultiplier: compiled.globalMultiplier,
    ...(!keepExistingPowerMultiplier && compiled.powerMultiplier > 0
      ? { powerMultiplier: compiled.powerMultiplier }
      : {}),
    hooks: compiled.hooks.length > 0 ? compiled.hooks : existing.hooks,
    ...(keepExistingDice ? {} : { damageDice: compiled.damageDice }),
    ...(hasCompiledExtraDice ? { extraDamageDice: compiled.extraDamageDice } : {}),
    ...(compiled.extraDamageFlat !== 0 ? { extraDamageFlat: compiled.extraDamageFlat } : {}),
    ...(compiled.rerollMode ? { rerollMode: compiled.rerollMode } : {}),
    ...(compiled.rerollStaminaCost !== undefined
      ? { rerollStaminaCost: compiled.rerollStaminaCost }
      : {}),
    ...(compiled.rerollAccuracyBonus !== undefined
      ? { rerollAccuracyBonus: compiled.rerollAccuracyBonus }
      : {}),
    ...(compiled.cannotDesperateExertion ? { cannotDesperateExertion: true } : {}),
    ...(compiled.cannotDualStrike ? { cannotDualStrike: true } : {}),
    ...(compiled.cannotExplode ? { cannotExplode: true } : {}),
    ...(compiled.cooldown > 0 ? { cooldown: compiled.cooldown } : {}),
    ...(compiled.weaponIndex !== undefined ? { weaponIndex: compiled.weaponIndex } : {}),
    ...(compiled.sweepingCount > 0 && !existing.isRanged
      ? { sweepingCount: Math.max(existing.sweepingCount, compiled.sweepingCount) }
      : {}),
    ...(compiled.areaShape ? { areaShape: compiled.areaShape } : {}),
    ...(compiled.areaSize ? { areaSize: compiled.areaSize } : {}),
    ...(compiled.cannotCrit ? { cannotCrit: true } : {}),
    ...(compiled.strikeCount !== undefined ? { strikeCount: compiled.strikeCount } : {}),
    ...(compiled.isDualStrike ? { isDualStrike: true } : {}),
    ...(compiled.extraDamageRequires ? { extraDamageRequires: compiled.extraDamageRequires } : {}),
    ...(compiled.extraDamagePowerFactor !== undefined
      ? { extraDamagePowerFactor: compiled.extraDamagePowerFactor }
      : {}),
    ...(compiled.extraDamagePowerPerDie !== undefined
      ? { extraDamagePowerPerDie: compiled.extraDamagePowerPerDie }
      : {}),
    ...(compiled.conditionalMultiplier !== undefined
      ? { conditionalMultiplier: compiled.conditionalMultiplier }
      : {}),
    ...(compiled.doubleExtraIfFullyUnaware ? { doubleExtraIfFullyUnaware: true } : {}),
    ...(compiled.noExtraIfCritImmune ? { noExtraIfCritImmune: true } : {}),
    ...(compiled.conditionalExtra ? { conditionalExtra: compiled.conditionalExtra } : {}),
  };
}

/**
 * Merges compiled `CombatActionSpec[]` onto snapshot actions, replacing matching
 * entries by lowercase name (preserving existing strike/area metadata where applicable)
 * and appending new actions such as `SelfBuffActionSpec` buffs or feat abilities.
 * When compiled variants like `Parent (Variant)` are emitted, any unexpanded legacy
 * parent named `Parent` is replaced by the variants and removed.
 */
export function mergeCompiledActions(
  snapshotActions: readonly CombatActionSpec[],
  compiledActions: readonly CombatActionSpec[],
): CombatActionSpec[] {
  const merged = [...snapshotActions];
  const indexByName = new Map<string, number>();
  for (let i = 0; i < merged.length; i++) {
    indexByName.set(merged[i].name.trim().toLowerCase(), i);
  }

  const compiledExactKeys = new Set(compiledActions.map((a) => a.name.trim().toLowerCase()));
  const variantParentsToRemove = new Set<string>();

  for (const compiled of compiledActions) {
    const key = compiled.name.trim().toLowerCase();
    const existingIdx = indexByName.get(key);
    if (existingIdx === undefined) {
      const parentMatch = /^(.+) \([^()]+\)$/.exec(compiled.name.trim());
      const parentKey = parentMatch ? parentMatch[1].trim().toLowerCase() : undefined;
      if (parentKey && !compiledExactKeys.has(parentKey)) {
        const parentIdx = indexByName.get(parentKey);
        if (parentIdx !== undefined) {
          variantParentsToRemove.add(parentKey);
          const parentExisting = merged[parentIdx];
          if (parentExisting.kind === 'attack' && compiled.kind === 'attack') {
            indexByName.set(key, merged.length);
            merged.push(mergeAttackActionSpec(parentExisting, compiled));
            continue;
          }
        }
      }
      indexByName.set(key, merged.length);
      merged.push(compiled);
      continue;
    }

    const existing = merged[existingIdx];
    if (existing.kind === 'attack' && compiled.kind === 'attack') {
      merged[existingIdx] = mergeAttackActionSpec(existing, compiled);
    } else {
      merged[existingIdx] = compiled;
    }
  }

  if (variantParentsToRemove.size === 0) {
    return merged;
  }
  return merged.filter((action) => !variantParentsToRemove.has(action.name.trim().toLowerCase()));
}

/**
 * Extracts active-at-build-rank/level archetype, feat, and active-ability units
 * for a validated `CharacterBuildSpec`, ready to pass into `compileBuildUnits`.
 */
export function extractBuildCompileInput(spec: CharacterBuildSpec): BuildCompileInput {
  const archetypeUnits: IntermediateUnit[] = [];
  for (const choice of spec.archetypes) {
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

  const featNames = new Set(spec.feats.map((f) => f.name));
  const featUnits = extractFeatUnits(FEATS_DATA.filter((f) => featNames.has(f.name))).filter(
    (u) => (u.level ?? 1) <= spec.identity.level,
  );

  const abilityIndex = buildAbilityIndex({
    combatStyles: allCombatStyles,
    mysticSpheres: allMysticSpheres,
  });

  const actionUnits: IntermediateUnit[] = [];
  for (const maneuverName of spec.abilities.maneuvers) {
    const key = `maneuver:${maneuverName.trim().toLowerCase()}`;
    const entry = abilityIndex.byKey.get(key);
    if (entry && entry.kind === 'maneuver') {
      actionUnits.push(extractAbilityUnit('maneuver', entry.ability, abilityIndex).unit);
    }
  }
  for (const spellName of spec.abilities.spells) {
    const lower = spellName.trim().toLowerCase();
    const spellEntry = abilityIndex.byKey.get(`spell:${lower}`);
    if (spellEntry && spellEntry.kind === 'spell') {
      actionUnits.push(extractAbilityUnit('spell', spellEntry.ability, abilityIndex).unit);
      continue;
    }
    const cantripEntry = abilityIndex.byKey.get(`cantrip:${lower}`);
    if (cantripEntry && cantripEntry.kind === 'cantrip') {
      actionUnits.push(extractAbilityUnit('cantrip', cantripEntry.ability, abilityIndex).unit);
    }
  }

  const materialEntries = extractMaterialEntries(spec);
  const augmentUnits = extractAugmentUnits(spec);

  return {
    archetypeUnits,
    featUnits,
    actionUnits,
    ...(materialEntries.length > 0 ? { materialEntries } : {}),
    ...(augmentUnits.length > 0 ? { augmentUnits } : {}),
    buildLevel: spec.identity.level,
    escapeHatches: ESCAPE_HATCH_REGISTRY,
  };
}
