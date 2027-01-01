import type {
  ActiveAbilityDurationType,
  ActiveAbilityRank,
  ActiveAbilityUsageTime,
} from '@src/abilities/active_abilities';
import type {
  AttackActionSpec,
  CombatActionSpec,
  CombatHookEntry,
  ConditionalSecondaryDefense,
  HealActionSpec,
  SelfBuffActionSpec,
  ZoneActionSpec,
} from '@src/combat/combat_types';
import type { ConditionalSecondaryDefenseIR } from '@src/compiler/ast';
import type {
  CompiledActionIR,
  CompiledHookIR,
  IrDurationType,
  IrUsageTime,
} from '@src/compiler/lower/ir';
import { computeAreaRank } from '@src/core_mechanics/area_rank';
import { DicePool } from '@src/core_mechanics/dice_pool';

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

export interface TranslateActionContext {
  readonly magicalPower: number;
  readonly mundanePower: number;
  readonly defaultRank: ActiveAbilityRank;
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
      ...(ir.setsQuarry !== undefined ? { setsQuarry: ir.setsQuarry } : {}),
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
      // Targets existing HealActionSpec.removeVitalWounds field.
      ...(ir.removeVitalWounds !== undefined ? { removeVitalWounds: ir.removeVitalWounds } : {}),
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
  const randomTargetRider = ir.spatialRiders?.find((r) => r.kind === 'random_target');
  const ignoreSweeping = Boolean(opts.ignoreSweeping || randomTargetRider);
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
    ...(ir.hybridPowerStrengthFactor !== undefined
      ? { hybridPowerStrengthFactor: ir.hybridPowerStrengthFactor }
      : {}),
    defenses: [...ir.defenses],
    areaRank: ir.areaSize
      ? computeAreaRank({
          shape: ir.areaShape ?? 'radius',
          size: ir.areaSize,
          range: ir.areaRange ?? 'self',
          enemiesOnly: Boolean(ir.areaEnemiesOnly),
        })
      : null,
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
    ...(ignoreSweeping ? { ignoreSweeping: true } : {}),
    ...(randomTargetRider ? { randomTargetCount: randomTargetRider.candidateCount } : {}),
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
