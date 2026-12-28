/**
 * Adapter translating pure rules-compiler IR (`src/compiler/lower/ir.ts`) into
 * runtime build/combat modifiers and specs (`CreaturePassiveMod`, `SnapshotPassiveMod`,
 * and `CombatActionSpec`). Also gathers active `IntermediateUnit[]` inputs for a
 * `CharacterBuildSpec` from canonical archetype, feat, maneuver, and spell registries.
 *
 * Known `.tex`-vs-legacy-code drifts resolved here when `useCompiler: true`:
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
import { getArmorBaseDefinition, type ArmorKind, type ArmorUsageClass } from '@src/equipment/armor';
import { FEATS_DATA } from '@src/generated/feats.generated';
import { ARCHETYPE_REGISTRY } from './archetype_registry';
import type {
  CharacterBuildSpec,
  CreaturePassiveMod,
  SnapshotPassiveMod,
} from './build_spec_types';
import { extractAugmentUnits, extractMaterialEntries } from './material_augment_adapter';

// Mirrors PLURAL_WEAPONS normalization from src/combat/ability_adapter.ts:33-39.
const PLURAL_WEAPONS: Readonly<Record<string, string>> = {
  claws: 'claw',
  smallswords: 'smallsword',
  talons: 'talon',
  darts: 'dart',
  fists: 'fist',
};

const BODY_ARMOR_TO_KIND: Readonly<Record<string, ArmorKind>> = {
  'buff leather': 'BuffLeather',
  'mail shirt': 'MailShirt',
  rawhide: 'Rawhide',
  'leather lamellar': 'LeatherLamellar',
  scale: 'Scale',
  brigandine: 'Brigandine',
  breastplate: 'Breastplate',
  'half plate': 'HalfPlate',
  'full plate': 'FullPlate',
};

const SHIELD_TO_KIND: Readonly<Record<string, ArmorKind>> = {
  buckler: 'Buckler',
  'standard shield': 'StandardShield',
  'tower shield': 'TowerShield',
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

function getArmorUsageClass(
  name: string | undefined,
  map: Readonly<Record<string, ArmorKind>>,
): ArmorUsageClass | undefined {
  if (!name) {
    return undefined;
  }
  const kind = map[name.trim().toLowerCase()];
  return kind ? getArmorBaseDefinition(kind).usageClass : undefined;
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
  const bodyUsage = getArmorUsageClass(spec.equipment.bodyArmor, BODY_ARMOR_TO_KIND) ?? 'light';
  const shieldUsage = getArmorUsageClass(spec.equipment.shield, SHIELD_TO_KIND);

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
          tickOn: 'source_turn_end',
          ...(hook.dice ? { dice: hook.dice } : {}),
          ...(flatPower > 0 ? { flat: flatPower } : {}),
          sourceBucket: 'misc',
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
      name: ir.name,
      usageTime,
      cooldown: 0,
      staminaCost: ir.staminaCost ?? 0,
      isMagical,
      tags: [],
      rank: ctx.defaultRank,
      ...(durationType ? { durationType } : {}),
      hooks,
      sourceKind: ir.sourceKind,
      effectsToApply: ir.effects.map((eff) => ({
        effectId: eff.effectId,
        duration: eff.duration,
        ...(ir.durationRemaining !== undefined ? { durationRemaining: ir.durationRemaining } : {}),
      })),
      ...(ir.speedBonus !== undefined ? { speedBonus: ir.speedBonus } : {}),
      ...(ir.selfDamageFractionMaxHp !== undefined
        ? { selfDamageFractionMaxHp: ir.selfDamageFractionMaxHp }
        : {}),
      ...(ir.requireInjured !== undefined ? { requireInjured: ir.requireInjured } : {}),
    };
    return spec;
  }

  if (ir.kind === 'heal') {
    const hooks = (ir.hooks ?? []).map((h) => translateHookIr(h, power));
    const flatPower = ir.powerMultiplier ? Math.floor(power * ir.powerMultiplier) : 0;
    const totalFlat = (ir.flat ?? 0) + flatPower;
    const spec: HealActionSpec = {
      kind: 'heal',
      name: ir.name,
      usageTime,
      cooldown: 0,
      staminaCost: ir.staminaCost ?? 0,
      isMagical,
      tags: [],
      rank: ctx.defaultRank,
      ...(durationType ? { durationType } : {}),
      hooks,
      sourceKind: ir.sourceKind,
      ...(ir.dice ? { dice: ir.dice } : {}),
      ...(totalFlat > 0 ? { flat: totalFlat } : {}),
      // HealActionSpec supports 'self' | 'ally' until Stage 5h widens it.
      targetScope: ir.targetScope === 'self' ? 'self' : 'ally',
    };
    return spec;
  }

  const hooks = ir.hooks.map((h) => translateHookIr(h, power));
  const opts = ir.options;
  const conditionalExtra = mapConditionalSecondaryDefense(opts.conditionalExtra);
  const attackSpec: AttackActionSpec = {
    kind: 'attack',
    name: ir.name,
    usageTime,
    cooldown: ir.cooldown ?? 0,
    staminaCost: opts.staminaCost ?? 0,
    isMagical: ir.isMagical,
    tags: [],
    rank: Math.min(7, Math.max(0, ir.rank)) as ActiveAbilityRank,
    ...(durationType ? { durationType } : {}),
    hooks,
    sourceKind: ir.sourceKind,
    isBrawling: false,
    isStrike: Boolean(opts.isStrike),
    isRanged: ir.range !== undefined && ir.range !== 'adjacent',
    isProjectile: false,
    ...(ir.useHigherPower ? { useHigherPower: true } : {}),
    defenses: [...ir.defenses],
    areaRank: ir.areaSize ? 1 : null,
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
    ...(opts.strikeCount !== undefined ? { strikeCount: opts.strikeCount } : {}),
    ...(opts.isDualStrike ? { isDualStrike: true } : {}),
    ...(opts.extraDamage?.requires ? { extraDamageRequires: opts.extraDamage.requires } : {}),
    ...(opts.extraDamage?.doubleIfFullyUnaware ? { doubleExtraIfFullyUnaware: true } : {}),
    ...(opts.extraDamage?.noIfCritImmune ? { noExtraIfCritImmune: true } : {}),
    ...(conditionalExtra ? { conditionalExtra } : {}),
  };
  return attackSpec;
}

/**
 * Merges compiled `CombatActionSpec[]` onto snapshot actions, replacing matching
 * entries by lowercase name (preserving existing strike/area metadata where applicable)
 * and appending new actions such as `SelfBuffActionSpec` buffs or feat abilities.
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

  for (const compiled of compiledActions) {
    const key = compiled.name.trim().toLowerCase();
    const existingIdx = indexByName.get(key);
    if (existingIdx === undefined) {
      indexByName.set(key, merged.length);
      merged.push(compiled);
      continue;
    }

    const existing = merged[existingIdx];
    if (existing.kind === 'attack' && compiled.kind === 'attack') {
      // Preserve resolved snapshot damageDice (weapon dice for strikes and DR/power-scaled
      // spell dice) rather than overwriting with unscaled compiled base dice.
      const hasExistingDice =
        existing.damageDice.dice.length > 0 || existing.damageDice.flatModifier !== 0;
      const hasCompiledDice =
        compiled.damageDice.dice.length > 0 || compiled.damageDice.flatModifier !== 0;
      const keepExistingDice = hasExistingDice || !hasCompiledDice;
      merged[existingIdx] = {
        ...existing,
        defenses: compiled.defenses,
        usageTime: compiled.usageTime,
        durationType: compiled.durationType ?? existing.durationType,
        useHigherPower: compiled.useHigherPower ?? existing.useHigherPower,
        halfOnMiss: compiled.halfOnMiss || existing.halfOnMiss,
        critAccuracyBonus: Math.max(existing.critAccuracyBonus, compiled.critAccuracyBonus),
        weaponMultiplier: compiled.weaponMultiplier,
        globalMultiplier: compiled.globalMultiplier,
        hooks: compiled.hooks.length > 0 ? compiled.hooks : existing.hooks,
        ...(keepExistingDice ? {} : { damageDice: compiled.damageDice }),
        ...(compiled.rerollMode ? { rerollMode: compiled.rerollMode } : {}),
        ...(compiled.rerollStaminaCost !== undefined
          ? { rerollStaminaCost: compiled.rerollStaminaCost }
          : {}),
        ...(compiled.rerollAccuracyBonus !== undefined
          ? { rerollAccuracyBonus: compiled.rerollAccuracyBonus }
          : {}),
        ...(compiled.cannotDesperateExertion ? { cannotDesperateExertion: true } : {}),
        ...(compiled.cannotDualStrike ? { cannotDualStrike: true } : {}),
        ...(compiled.cooldown > 0 ? { cooldown: compiled.cooldown } : {}),
        ...(compiled.weaponIndex !== undefined ? { weaponIndex: compiled.weaponIndex } : {}),
        ...(compiled.cannotCrit ? { cannotCrit: true } : {}),
        ...(compiled.strikeCount !== undefined ? { strikeCount: compiled.strikeCount } : {}),
        ...(compiled.isDualStrike ? { isDualStrike: true } : {}),
        ...(compiled.extraDamageRequires
          ? { extraDamageRequires: compiled.extraDamageRequires }
          : {}),
        ...(compiled.doubleExtraIfFullyUnaware ? { doubleExtraIfFullyUnaware: true } : {}),
        ...(compiled.noExtraIfCritImmune ? { noExtraIfCritImmune: true } : {}),
        ...(compiled.conditionalExtra ? { conditionalExtra: compiled.conditionalExtra } : {}),
      };
    } else {
      merged[existingIdx] = compiled;
    }
  }

  return merged;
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
        rank: ability.rank,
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
