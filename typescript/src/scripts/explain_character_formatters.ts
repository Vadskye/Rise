import { sanitizeRawName } from '@src/builds/build_normalizer';
import type {
  AugmentRuntimeMetadata,
  BuildCombatState,
  BuildDiagnostic,
  CharacterBuildSpec,
  ParityDiffEntry,
  RawModifierRow,
} from '@src/builds/build_spec_types';
import type { Creature } from '@src/character_sheet/creature';
import {
  buildDualStrikeAction,
  resolveMaxTargets,
  scoreActionForTargets,
  type ScoredAttackAction,
} from '@src/combat/action_ai';
import { buildSnapshotForCreature } from '@src/combat/combat_scenario';
import {
  computeTotalAccuracy,
  evaluateUnconditionalExtraDamage,
  floorAwayFromZero,
  getRelevantPower,
} from '@src/combat/combat_math';
import { createSeededRng } from '@src/combat/dice';
import { DicePool } from '@src/core_mechanics/dice_pool';
import type {
  AttackActionSpec,
  CombatantRuntimeState,
  CombatantSnapshot,
  ConditionalSecondaryDefense,
  FightState,
} from '@src/combat/combat_types';
import type { CompiledBuildIR } from '@src/compiler/lower/ir';
import type { RiseDefense } from '@src/core_mechanics/attributes';
import { StockMonsters } from '@src/monsters/stock_monsters';
import { addStockLeaders } from '@src/monsters/stock_monsters/leader';

const ATTRIBUTE_NAMES = [
  'strength',
  'dexterity',
  'constitution',
  'intelligence',
  'perception',
  'willpower',
] as const;

const NON_APPLIED_PASSIVE_KINDS = new Set([
  'pending_choice',
  'non_combat_access',
  'rank_upgrade',
  'embedded_action_ref',
  'roll_rule',
  'conditional_area_expand',
]);

const PARITY_STAT_TO_CREATURE_EXPLANATION: Partial<Record<ParityDiffEntry['stat'], string>> = {
  hit_points_max: 'hit_points',
  injury_point: 'injury_point',
  maximum_stamina: 'maximum_stamina',
  attunement_points: 'attunement_points',
  armor_defense: 'armor_defense',
  brawn: 'brawn',
  fortitude: 'fortitude',
  reflex: 'reflex',
  mental: 'mental',
  accuracy: 'accuracy',
  brawling_accuracy: 'brawling_accuracy',
  accuracy_with_strikes: 'accuracy_with_strikes',
  mundane_power: 'mundane_power',
  magical_power: 'magical_power',
  speed: 'speed',
  vital_rolls: 'vital_rolls',
  weapon_dice_increment: 'weapon_dice_increment',
  durability: 'durability',
};

/**
 * Context for explaining a build-file character.
 * Invariant: `combatant` is the runtime `CombatantSnapshot`; `spec.sheetSnapshot` is parity-only.
 */
export interface BuildExplainContext {
  readonly spec: CharacterBuildSpec;
  readonly diagnostics: readonly BuildDiagnostic[];
  readonly parityDiffs: readonly ParityDiffEntry[];
  readonly combatant?: CombatantSnapshot;
  readonly augmentMetadata?: readonly AugmentRuntimeMetadata[];
  readonly compiled?: CompiledBuildIR;
  readonly combatState?: BuildCombatState;
}

/**
 * Options for rendering a character explanation report.
 * Invariant: `combatant` is the runtime `CombatantSnapshot` for both stock and build characters.
 */
export interface ExplainCharacterOptions {
  readonly label?: string;
  readonly combatant?: CombatantSnapshot;
  readonly buildContext?: BuildExplainContext;
  readonly verbose?: boolean;
  readonly legacyAttacks?: boolean;
}

export function formatSigned(value: number): string {
  return value >= 0 ? `+${value}` : `${value}`;
}

const DEFENSE_ABBR: Readonly<Record<RiseDefense, string>> = {
  armor_defense: 'arm',
  brawn: 'brn',
  fortitude: 'fort',
  reflex: 'ref',
  mental: 'men',
};

function formatConditionalExtraFlag(extra: ConditionalSecondaryDefense): string {
  const trigger = extra.triggerOn === 'injury' ? 'onInjury' : 'onHit';
  const def = DEFENSE_ABBR[extra.defense];
  const parts: string[] = [];
  if (extra.hitConditionEffect) {
    parts.push(`->${extra.hitConditionEffect}`);
  }
  if (extra.extraDamagePowerFactor !== undefined && extra.extraDamagePowerFactor > 0) {
    parts.push(`+${extra.extraDamagePowerFactor}xPwr`);
  }
  if (parts.length === 0) {
    return `${trigger}+${def}`;
  }
  return `${trigger}+${def}${parts.join(',')}`;
}

function formatAttackFlags(action: AttackActionSpec): string[] {
  const flags: string[] = [];
  if (action.critAccuracyBonus !== 0) {
    flags.push(`critAcc=${formatSigned(action.critAccuracyBonus)}`);
  }
  if (action.impactMissThreshold > 0) {
    flags.push(`impact>=${action.impactMissThreshold}`);
  }
  if (action.halfOnMiss) {
    flags.push('halfOnMiss');
  }
  if (action.cannotExplode) {
    flags.push('noExplode');
  }
  if (action.sweepingCount > 0) {
    flags.push(`sweep=${action.sweepingCount}`);
  }
  if (action.isSubdual) {
    flags.push('subdual');
  }
  if (action.extraDamagePowerFactor !== undefined && action.extraDamagePowerFactor > 0) {
    flags.push(`extraPwr=${action.extraDamagePowerFactor}x`);
  }
  if (action.staminaCost > 0) {
    flags.push(`stam=${action.staminaCost}`);
  }
  if (action.cooldown > 0) {
    flags.push(`cd=${action.cooldown}`);
  }
  if (action.areaRank !== null) {
    flags.push(`aoe=${action.areaShape ?? 'area'}`);
  }
  if (action.conditionalExtra) {
    flags.push(formatConditionalExtraFlag(action.conditionalExtra));
  }
  const maxTargets = resolveMaxTargets(action);
  if (maxTargets > 1) {
    flags.push(`targets=${maxTargets}`);
  }
  return flags;
}

function getFeatSubChoice(spec: CharacterBuildSpec, unitKey: string): string | undefined {
  if (!unitKey.startsWith('feat_feature:')) {
    return undefined;
  }
  const rest = unitKey.slice('feat_feature:'.length);
  for (const feat of spec.feats) {
    if (rest.startsWith(`${feat.name}:`)) {
      return feat.subChoice;
    }
  }
  return undefined;
}

function makePreviewRuntimeState(combatant: CombatantSnapshot): CombatantRuntimeState {
  return {
    hp: combatant.maxHp,
    vitalWounds: {
      wounds: [],
      priorNegativeThresholdCount: 0,
      isDying: false,
      isDead: false,
    },
    stamina: { current: combatant.maxStamina, effectiveMax: combatant.maxStamina, penalty: 0 },
    attunements: [],
    sustainedAbilityNames: [],
    cooldowns: {},
    effects: [],
    rangeBand: 'short',
    engagedWithIds: [],
    turnActions: { standard: true, move: true, minor: true, elite: false },
    bonusAttacksRemaining: 0,
    speedDelta: 0,
    defeated: false,
  };
}

function getPreviewLeaderTarget(level: number): CombatantSnapshot | null {
  try {
    const stock = new StockMonsters();
    addStockLeaders(stock);
    const leader = stock.getMonsterReadOnly(`Stock Elite Leader ${level}`);
    return leader ? buildSnapshotForCreature(leader, 'Enemy') : null;
  } catch {
    return null;
  }
}

function resolveAttackPowerSource(
  combatant: CombatantSnapshot,
  action: AttackActionSpec,
): { powerSource: 'mundane' | 'magical' | 'magical+str' | 'magical+half str'; rawPower: number } {
  const rawPower = getRelevantPower(combatant, action);
  if (action.hybridPowerStrengthFactor !== undefined) {
    return {
      powerSource: action.hybridPowerStrengthFactor === 1 ? 'magical+str' : 'magical+half str',
      rawPower,
    };
  }
  if (action.useHigherPower) {
    return {
      powerSource: combatant.magicalPower > combatant.mundanePower ? 'magical' : 'mundane',
      rawPower,
    };
  }
  return {
    powerSource: action.isMagical ? 'magical' : 'mundane',
    rawPower,
  };
}

function computeActionEffectiveAccuracy(
  combatant: CombatantSnapshot,
  action: AttackActionSpec,
): number {
  const baseAccuracy =
    (action.isBrawling ? combatant.brawlingAccuracy : combatant.baseAccuracy) +
    (!action.isMagical && !action.isProjectile ? (combatant.mundaneNonProjectileAccuracy ?? 0) : 0);
  const strikeAccuracyBonus = action.isStrike ? combatant.strikeAccuracyBonus : 0;
  return computeTotalAccuracy({
    baseAccuracy,
    weaponAccuracy: action.weaponAccuracy,
    strikeAccuracyBonus,
    attackModifier: action.accuracyModifier,
    scalingAccuracyBonus: action.scalingAccuracyBonus,
    modifiers: [],
  });
}

function expandDicePool(pool: DicePool, factor = 1): { dice: { size: number }[]; flat: number } {
  const effectiveMult = pool.multiplier * factor;
  const count = Number.isInteger(effectiveMult) && effectiveMult >= 0 ? effectiveMult : 1;
  const dice: { size: number }[] = [];
  for (let i = 0; i < count; i++) {
    dice.push(...pool.dice);
  }
  let flat = pool.flatModifier * effectiveMult;
  if (pool.weak) {
    flat *= 0.5;
  }
  return { dice, flat: Math.floor(flat) };
}

function buildActionDamageFormula(
  combatant: CombatantSnapshot,
  action: AttackActionSpec,
): { basePool: DicePool; conditionalPool?: DicePool; globalMult: number } {
  const { rawPower } = resolveAttackPowerSource(combatant, action);
  const resolvedPower =
    action.powerMultiplier > 0 ? floorAwayFromZero(rawPower * action.powerMultiplier) : 0;
  const uncondExtra = evaluateUnconditionalExtraDamage(rawPower, action);
  const augmentFlat = action.hooks.reduce(
    (sum, h) =>
      h.effect.kind === 'extra_damage' && h.effect.source === 'augment'
        ? sum + (h.effect.flat ?? 0)
        : sum,
    0,
  );
  const hasConditionalExtra = action.extraDamageRequires !== undefined;

  const baseWeapon = expandDicePool(action.damageDice, action.weaponMultiplier);
  const powerExtra = expandDicePool(uncondExtra.extraDice);
  const rawExtra = expandDicePool(action.extraDamageDice);

  const baseDice = [
    ...baseWeapon.dice,
    ...powerExtra.dice,
    ...(hasConditionalExtra ? [] : rawExtra.dice),
  ].sort((a, b) => a.size - b.size);
  const baseFlat =
    baseWeapon.flat +
    resolvedPower +
    uncondExtra.flatBonus +
    augmentFlat +
    (hasConditionalExtra ? 0 : rawExtra.flat + action.extraDamageFlat);

  const condDice = hasConditionalExtra ? [...rawExtra.dice].sort((a, b) => a.size - b.size) : [];
  const condFlat = hasConditionalExtra ? rawExtra.flat + action.extraDamageFlat : 0;
  const hasCond = condDice.length > 0 || condFlat !== 0;

  return {
    basePool: new DicePool(baseDice, baseFlat),
    conditionalPool: hasCond ? new DicePool(condDice, condFlat) : undefined,
    globalMult: action.globalMultiplier,
  };
}

function formatActionDamage(combatant: CombatantSnapshot, action: AttackActionSpec): string {
  const { basePool, conditionalPool, globalMult } = buildActionDamageFormula(combatant, action);
  const applyGlobal = (pool: DicePool): string => {
    if (globalMult === 1) {
      return pool.toString();
    }
    if (Number.isInteger(globalMult) && globalMult >= 1) {
      const scaled = expandDicePool(pool, globalMult);
      return new DicePool(
        scaled.dice.sort((a, b) => a.size - b.size),
        scaled.flat,
      ).toString();
    }
    return `${globalMult}x(${pool.toString()})`;
  };
  const baseStr = applyGlobal(basePool);
  if (!conditionalPool) {
    return baseStr;
  }
  return `${baseStr} (+${applyGlobal(conditionalPool)})`;
}

function computeAverageHitDamage(
  combatant: CombatantSnapshot,
  action: AttackActionSpec,
): { baseHitAvg: number; conditionalAvg: number } {
  const { rawPower } = resolveAttackPowerSource(combatant, action);
  const baseDiceAvg = action.damageDice.averageDamage() * action.weaponMultiplier;
  const resolvedPower =
    action.powerMultiplier > 0 ? floorAwayFromZero(rawPower * action.powerMultiplier) : 0;
  const uncondExtra = evaluateUnconditionalExtraDamage(rawPower, action);
  const uncondExtraAvg = uncondExtra.flatBonus + uncondExtra.extraDice.averageDamage();
  const augmentFlat = action.hooks.reduce(
    (sum, h) =>
      h.effect.kind === 'extra_damage' && h.effect.source === 'augment'
        ? sum + (h.effect.flat ?? 0)
        : sum,
    0,
  );
  const rawExtraAvg = action.extraDamageDice.averageDamage() + action.extraDamageFlat;
  const hasConditionalExtra = action.extraDamageRequires !== undefined;
  const uncondBody =
    baseDiceAvg +
    resolvedPower +
    uncondExtraAvg +
    augmentFlat +
    (hasConditionalExtra ? 0 : rawExtraAvg);
  const condBody = hasConditionalExtra ? rawExtraAvg : 0;
  return {
    baseHitAvg: uncondBody * action.globalMultiplier,
    conditionalAvg: condBody * action.globalMultiplier,
  };
}

function formatDualWeaponLabel(combatant: CombatantSnapshot): string | undefined {
  if (combatant.weapons.length < 2) {
    return undefined;
  }
  const primary = combatant.weapons[0].name;
  const secondary = combatant.weapons[1].name;
  return primary === secondary ? `${primary} x2 (dual)` : `${primary}+${secondary} (dual)`;
}

function formatHitDamageShort(hit: { baseHitAvg: number; conditionalAvg: number }): string {
  const base = Number.isInteger(hit.baseHitAvg)
    ? hit.baseHitAvg.toFixed(0)
    : hit.baseHitAvg.toFixed(1);
  if (hit.conditionalAvg <= 0) {
    return base;
  }
  const cond = Number.isInteger(hit.conditionalAvg)
    ? hit.conditionalAvg.toFixed(0)
    : hit.conditionalAvg.toFixed(1);
  return `${base} (+${cond})`;
}

function scoreAttackActionsAgainstTarget(
  attacker: CombatantSnapshot,
  target: CombatantSnapshot,
): Map<string, ScoredAttackAction> {
  const targetId = target.id === attacker.id ? `${target.id}__twin` : target.id;
  const resolvedTarget: CombatantSnapshot = {
    ...target,
    id: targetId,
    teamName: 'Enemy',
  };
  const state = {
    round: 1,
    turnOrder: [attacker.id, targetId],
    activeTeam: attacker.teamName,
    rng: createSeededRng(42),
    snapshots: {
      [attacker.id]: attacker,
      [targetId]: resolvedTarget,
    },
    combatants: {
      [attacker.id]: makePreviewRuntimeState(attacker),
      [targetId]: makePreviewRuntimeState(resolvedTarget),
    },
    aliveIdsByTeam: {
      [attacker.teamName]: [attacker.id],
      [resolvedTarget.teamName]: [targetId],
    },
    zones: [],
    log: [],
  } as unknown as FightState;

  const scores = new Map<string, ScoredAttackAction>();
  for (const action of attacker.actions) {
    if (action.kind !== 'attack' || action.usageTime === 'elite') {
      continue;
    }
    const scored = scoreActionForTargets(state, attacker.id, action, [targetId]);
    scores.set(action.name, scored);
  }
  return scores;
}

/** Formats build-file identity, archetypes, feats, and equipment lines. */
export function formatBuildMetadataLines(
  spec: CharacterBuildSpec,
  hasShield?: boolean,
): string[] {
  const lines: string[] = [];
  if (spec.identity.species) {
    lines.push(`  Species: ${spec.identity.species}`);
  }
  lines.push(`  Size: ${spec.identity.size}`);

  const activeArchetypes = spec.archetypes.filter((a) => a.archetype !== 'Blank' && a.rank >= 1);
  if (activeArchetypes.length > 0) {
    const formatted = activeArchetypes.map((a) => `${a.archetype} ${a.rank}`).join(', ');
    lines.push(`  Archetypes: ${formatted}`);
  } else {
    lines.push('  Archetypes: (none)');
  }

  if (spec.feats.length > 0) {
    const formatted = spec.feats
      .map((f) => (f.subChoice ? `${f.name} (${f.subChoice})` : f.name))
      .join(', ');
    lines.push(`  Feats: ${formatted}`);
  } else {
    lines.push('  Feats: (none)');
  }

  if (spec.equipment.bodyArmor) {
    lines.push(`  Body Armor: ${spec.equipment.bodyArmor}`);
  }
  if (spec.equipment.shield) {
    const suffix = hasShield === false ? ' (disabled)' : '';
    lines.push(`  Shield: ${spec.equipment.shield}${suffix}`);
  }
  if (spec.equipment.weapons.length > 0) {
    lines.push(`  Weapons: ${spec.equipment.weapons.join(', ')}`);
  }
  return lines;
}

/**
 * Formats non-default, non-weapon actions from a runtime `CombatantSnapshot`
 * along with any matching `AugmentRuntimeMetadata` annotations (including deferred
 * target-gated augments).
 */
export function formatCombatantActions(
  combatant: CombatantSnapshot,
  augmentMetadata?: readonly AugmentRuntimeMetadata[],
): string[] {
  const lines: string[] = [];
  const metadataByTarget = new Map<string, AugmentRuntimeMetadata[]>();
  for (const meta of augmentMetadata ?? []) {
    const key = meta.targetAbility.trim().toLowerCase();
    const list = metadataByTarget.get(key) ?? [];
    list.push(meta);
    metadataByTarget.set(key, list);
  }

  for (const action of combatant.actions) {
    if (
      action.sourceKind === 'default' ||
      action.sourceKind === 'elite_default' ||
      action.sourceKind === 'weapon'
    ) {
      continue;
    }

    if (action.kind !== 'attack') {
      const nonAttackParts: string[] = [action.kind, action.sourceKind];
      if (action.provenance) {
        nonAttackParts.push(action.provenance);
      }
      lines.push(`  - ${action.name} [${nonAttackParts.join(', ')}]`);
      continue;
    }

    const effectiveAccuracy = computeActionEffectiveAccuracy(combatant, action);

    const headerParts: string[] = [action.sourceKind];
    if (action.rank !== undefined) {
      headerParts.push(`rank ${action.rank}`);
    }
    if (action.provenance) {
      headerParts.push(action.provenance);
    }
    const weapon =
      action.weaponIndex !== undefined ? combatant.weapons[action.weaponIndex] : undefined;
    const weaponLabel =
      weapon !== undefined
        ? `, weapon=${weapon.name}[${action.weaponIndex}]`
        : action.weaponIndex !== undefined
          ? `, weaponIndex=${action.weaponIndex}`
          : action.isStrike
            ? ', weapon=UNBOUND'
            : '';

    const accParts = [
      `eff=${formatSigned(effectiveAccuracy)}`,
      ...(action.weaponAccuracy !== 0 ? [`weaponAcc=${formatSigned(action.weaponAccuracy)}`] : []),
      ...(action.accuracyModifier !== 0 ? [`accMod=${formatSigned(action.accuracyModifier)}`] : []),
      ...(action.scalingAccuracyBonus !== 0
        ? [`scalingAcc=${formatSigned(action.scalingAccuracyBonus)}`]
        : []),
    ];

    const dmgParts = [`dice=${action.damageDice.toString()}`];
    if (action.weaponMultiplier !== 1) {
      dmgParts.push(`weaponMult=${action.weaponMultiplier}x`);
    }
    if (action.globalMultiplier !== 1) {
      dmgParts.push(`globalMult=${action.globalMultiplier}x`);
    }
    if (action.powerMultiplier > 0) {
      const { powerSource, rawPower } = resolveAttackPowerSource(combatant, action);
      const resolvedPower = floorAwayFromZero(rawPower * action.powerMultiplier);
      dmgParts.push(
        `power=${action.powerMultiplier}x ${powerSource} (${formatSigned(resolvedPower)})`,
      );
    }
    if (action.extraDamageDice.dice.length > 0 || action.extraDamageDice.flatModifier !== 0) {
      const reqSuffix = action.extraDamageRequires ? ` (if ${action.extraDamageRequires})` : '';
      dmgParts.push(`extraDice=${action.extraDamageDice.toString()}${reqSuffix}`);
    }
    if (action.extraDamageFlat !== 0) {
      dmgParts.push(`extraFlat=${formatSigned(action.extraDamageFlat)}`);
    }

    const augmentHooks = action.hooks.filter(
      (h) => h.effect.kind === 'extra_damage' && h.effect.source === 'augment',
    );
    if (augmentHooks.length > 0) {
      const hookStrs = augmentHooks.map((h) => {
        if (h.effect.kind === 'extra_damage') {
          return `extra_damage(${formatSigned(h.effect.flat ?? 0)})`;
        }
        return h.effect.kind;
      });
      dmgParts.push(`augmentHooks=[${hookStrs.join(', ')}]`);
    }

    const hitAvg = computeAverageHitDamage(combatant, action);
    const condSuffix =
      hitAvg.conditionalAvg > 0 && action.extraDamageRequires
        ? ` (+${hitAvg.conditionalAvg.toFixed(1)} if ${action.extraDamageRequires})`
        : '';
    dmgParts.push(`avgHit=${hitAvg.baseHitAvg.toFixed(1)}${condSuffix}`);

    const dualAction = buildDualStrikeAction(combatant, action);
    let dualSuffix = '';
    if (dualAction) {
      const dualAcc = computeActionEffectiveAccuracy(combatant, dualAction);
      const dualHit = computeAverageHitDamage(combatant, dualAction);
      const dualCond =
        dualHit.conditionalAvg > 0 && dualAction.extraDamageRequires
          ? ` (+${dualHit.conditionalAvg.toFixed(1)} cond)`
          : '';
      dualSuffix = ` dual[acc=${formatSigned(dualAcc)}, dice=${dualAction.damageDice.toString()}, avgHit=${dualHit.baseHitAvg.toFixed(1)}${dualCond}]`;
    }

    const flagParts = formatAttackFlags(action);
    const flagSuffix = flagParts.length > 0 ? ` [${flagParts.join(', ')}]` : '';

    lines.push(
      `  - ${action.name} (${headerParts.join(', ')}${weaponLabel}): acc[${accParts.join(', ')}] dmg[${dmgParts.join(', ')}]${dualSuffix}${flagSuffix}`,
    );

    const metas = metadataByTarget.get(action.name.trim().toLowerCase()) ?? [];
    for (const meta of metas) {
      if (meta.deferred) {
        const details: string[] = [];
        if (meta.conditionKind) {
          details.push(meta.conditionKind);
        }
        if (meta.excessRank !== undefined) {
          details.push(`excessRank=${meta.excessRank}`);
        }
        lines.push(`      augment: ${meta.augment} [deferred: ${details.join(', ')}]`);
      } else {
        const details: string[] = [];
        if (meta.excessRank !== undefined) {
          details.push(`excessRank=${meta.excessRank}`);
        }
        const suffix = details.length > 0 ? ` (${details.join(', ')})` : '';
        lines.push(`      augment: ${meta.augment}${suffix}`);
      }
    }
  }

  if (lines.length === 0) {
    lines.push('  (none)');
  }
  return lines;
}

/**
 * Formats a compact ranked AI scoring preview comparing all non-elite attacks
 * against a same-level Stock Elite Leader and a self-mirror target.
 */
export function formatActionAiPreviewLines(combatant: CombatantSnapshot): string[] {
  const attacks = combatant.actions.filter(
    (a): a is AttackActionSpec => a.kind === 'attack' && a.usageTime !== 'elite',
  );
  if (attacks.length === 0) {
    return [];
  }

  const leaderTarget = getPreviewLeaderTarget(combatant.level);
  const leaderScores = leaderTarget
    ? scoreAttackActionsAgainstTarget(combatant, leaderTarget)
    : undefined;
  const twinScores = scoreAttackActionsAgainstTarget(combatant, combatant);

  const rows = attacks.map((action) => {
    const leaderScored = leaderScores?.get(action.name);
    const twinScored = twinScores.get(action.name);
    const leaderEv = leaderScored?.expectedValue;
    const twinEv = twinScored?.expectedValue ?? -Infinity;
    const primaryScored = leaderScored ?? twinScored;
    const primaryEv = leaderEv ?? twinEv;
    const displayAction = primaryScored?.action ?? action;
    const useDual = Boolean(primaryScored?.useDualStrike);
    const useDe = Boolean(primaryScored?.useDesperateExertion);
    const weapon =
      displayAction.weaponIndex !== undefined
        ? combatant.weapons[displayAction.weaponIndex]
        : undefined;
    const weaponLabel =
      (useDual ? formatDualWeaponLabel(combatant) : undefined) ??
      weapon?.name ??
      (displayAction.isStrike
        ? 'UNBOUND'
        : displayAction.sourceKind === 'default'
          ? 'default'
          : '-');
    const damageLabel = formatActionDamage(combatant, displayAction);
    const effAcc = computeActionEffectiveAccuracy(combatant, displayAction);
    const hitAvgLabel = formatHitDamageShort(computeAverageHitDamage(combatant, displayAction));
    const flags = formatAttackFlags(displayAction);
    if (useDual) {
      flags.unshift('dual');
    }
    if (useDe) {
      flags.unshift('DE');
    }
    return {
      name: action.name,
      leaderEv,
      twinEv,
      primaryEv,
      effAccLabel: formatSigned(effAcc),
      hitAvgLabel,
      weaponLabel,
      damageLabel,
      flagsLabel: flags.join(', '),
    };
  });

  rows.sort((a, b) => b.primaryEv - a.primaryEv);
  const bestName = rows[0]?.name;
  const leaderCol = leaderTarget ? `Leader (AD ${leaderTarget.defenses.armor_defense})` : undefined;
  const twinCol = `Twin (AD ${combatant.defenses.armor_defense})`;
  const formatEv = (val: number | undefined): string =>
    val === undefined || !Number.isFinite(val) ? '  n/a' : val.toFixed(2).padStart(6);

  const out: string[] = ['\n--- Action AI Scoring Preview (Expected Value, 1v1 no allies) ---'];
  const nameWidth = Math.min(32, Math.max(20, ...rows.map((r) => r.name.length)));
  const weaponWidth = Math.min(24, Math.max(8, ...rows.map((r) => r.weaponLabel.length)));
  const damageWidth = Math.min(24, Math.max(8, ...rows.map((r) => r.damageLabel.length)));
  const hitWidth = Math.max(6, ...rows.map((r) => r.hitAvgLabel.length));
  const leaderHeader = leaderCol ? `${leaderCol.padStart(14)}  ` : '';
  out.push(
    `    ${'Action'.padEnd(nameWidth)}  ${leaderHeader}${twinCol.padStart(12)}  ${'Acc'.padStart(4)}  ${'AvgHit'.padStart(hitWidth)}  ${'Weapon'.padEnd(weaponWidth)}  ${'Damage'.padEnd(damageWidth)}  Flags`,
  );
  for (const row of rows) {
    const marker = row.name === bestName ? '*' : ' ';
    const leaderCell = leaderCol ? `${formatEv(row.leaderEv).padStart(14)}  ` : '';
    out.push(
      `  ${marker} ${row.name.slice(0, nameWidth).padEnd(nameWidth)}  ${leaderCell}${formatEv(row.twinEv).padStart(12)}  ${row.effAccLabel.padStart(4)}  ${row.hitAvgLabel.padStart(hitWidth)}  ${row.weaponLabel.slice(0, weaponWidth).padEnd(weaponWidth)}  ${row.damageLabel.slice(0, damageWidth).padEnd(damageWidth)}  ${row.flagsLabel}`,
    );
  }
  return out;
}

/** Formats weapon & strike accuracy summary lines from a runtime `CombatantSnapshot`. */
export function formatCombatantWeaponsLines(combatant: CombatantSnapshot): string[] {
  const lines: string[] = ['\n--- Combatant Weapons & Strikes ---'];
  const mundaneBonus = combatant.mundaneNonProjectileAccuracy ?? 0;
  lines.push(
    `  baseAccuracy=${combatant.baseAccuracy}, brawlingAccuracy=${combatant.brawlingAccuracy}, strikeAccuracyBonus=${combatant.strikeAccuracyBonus}, mundaneNonProjectileAccuracy=${formatSigned(mundaneBonus)}`,
  );
  if (combatant.weapons.length === 0) {
    lines.push('  (none)');
    return lines;
  }
  for (const weapon of combatant.weapons) {
    const effectiveStrike =
      combatant.baseAccuracy + weapon.accuracy + combatant.strikeAccuracyBonus + mundaneBonus;
    lines.push(
      `  - ${weapon.name}: damage=${weapon.damageDice.toString()}, weaponAccuracy=${formatSigned(weapon.accuracy)}, effectiveStrikeAccuracy=${formatSigned(effectiveStrike)}`,
    );
  }
  return lines;
}

/** Formats build diagnostics, collapsing non-error warnings unless `verbose` is true. */
export function formatBuildDiagnosticsLines(
  diagnostics: readonly BuildDiagnostic[],
  hideParityMismatches = false,
  verbose = false,
): string[] {
  const filtered = hideParityMismatches
    ? diagnostics.filter((d) => d.code !== 'PARITY_MISMATCH')
    : diagnostics;
  const hiddenCount = diagnostics.length - filtered.length;
  const suffix = hiddenCount > 0 ? `; ${hiddenCount} parity mismatch(es) shown below` : '';

  const lines: string[] = [`\n--- Build Diagnostics (${filtered.length}${suffix}) ---`];
  if (filtered.length === 0) {
    lines.push('  (none)');
    return lines;
  }

  if (!verbose) {
    const notable = filtered.filter(
      (d) => d.severity === 'error' || d.code === 'UNBOUND_STRIKE_ACTION',
    );
    const suppressedCount = filtered.length - notable.length;
    for (const d of notable) {
      const loc = d.path || '<root>';
      lines.push(`  - ${d.severity.toUpperCase()} [${d.code}] ${loc}: ${d.message}`);
    }
    if (suppressedCount > 0) {
      const counts = new Map<string, number>();
      for (const d of filtered) {
        if (d.severity === 'error' || d.code === 'UNBOUND_STRIKE_ACTION') {
          continue;
        }
        counts.set(d.code, (counts.get(d.code) ?? 0) + 1);
      }
      const summary = [...counts.entries()].map(([code, n]) => `${code}=${n}`).join(', ');
      lines.push(`  (${suppressedCount} warning(s) omitted; use --verbose to list: ${summary})`);
    }
    return lines;
  }

  for (const d of filtered) {
    const loc = d.path || '<root>';
    lines.push(`  - ${d.severity.toUpperCase()} [${d.code}] ${loc}: ${d.message}`);
  }
  return lines;
}

/** Formats parity-only modifier rows from the optional Roll20 `spec.sheetSnapshot`. */
export function formatSheetSnapshotModifiersLines(spec: CharacterBuildSpec): string[] {
  const modifiers = spec.sheetSnapshot?.modifiers;
  if (!modifiers || modifiers.length === 0) {
    return [];
  }

  const active = modifiers.filter((m) => m.isActive);
  const inactive = modifiers.filter((m) => !m.isActive);
  const lines: string[] = [
    `\n--- Sheet Snapshot Modifiers (${active.length} active, ${inactive.length} inactive) ---`,
  ];

  for (const section of ['permanent', 'attuned', 'legacy', 'temporary'] as const) {
    const rows = active.filter((m) => m.section === section);
    if (rows.length === 0) {
      continue;
    }
    // Collapse identical active rows (e.g. repeated attuned `sanctified garb` entries).
    const grouped: Array<{ row: RawModifierRow; count: number }> = [];
    for (const row of rows) {
      const sig = `${row.name}|${row.isDeep ? 'deep' : ''}|${row.stats.map((s) => `${s.statistic}:${s.value}`).join(',')}`;
      const existing = grouped.find(
        (g) =>
          `${g.row.name}|${g.row.isDeep ? 'deep' : ''}|${g.row.stats.map((s) => `${s.statistic}:${s.value}`).join(',')}` ===
          sig,
      );
      if (existing) {
        existing.count += 1;
      } else {
        grouped.push({ row, count: 1 });
      }
    }
    lines.push(`  [${section}] (${rows.length} active):`);
    for (const { row, count } of grouped) {
      const countSuffix = count > 1 ? ` x${count}` : '';
      const deepSuffix = row.isDeep ? ' (deep)' : '';
      const statsStr = row.stats.map((s) => `${s.statistic}: ${formatSigned(s.value)}`).join(', ');
      lines.push(`    - "${row.name}"${countSuffix}${deepSuffix} -> [${statsStr}]`);
    }
  }

  if (inactive.length > 0) {
    lines.push(`  Inactive (${inactive.length}): ${inactive.map((m) => m.name).join(', ')}`);
  }
  return lines;
}

/** Formats parity-only ability rows from the optional Roll20 `spec.sheetSnapshot`. */
export function formatSheetSnapshotAbilitiesLines(spec: CharacterBuildSpec): string[] {
  const rows = spec.sheetSnapshot?.abilityRows;
  if (!rows || rows.length === 0) {
    return [];
  }

  const lines: string[] = [`\n--- Sheet Snapshot Abilities (${rows.length}) ---`];
  for (const row of rows) {
    const cleanName = sanitizeRawName(row.name);
    const parts: string[] = [row.section];
    if (row.attackDefense) {
      parts.push(`vs ${row.attackDefense}`);
    }
    if (row.attackAccuracy) {
      parts.push(`row acc ${formatSigned(row.attackAccuracy)}`);
    }
    if (row.weaponDamageMultiplier && row.weaponDamageMultiplier !== '1') {
      parts.push(`${row.weaponDamageMultiplier}x wpn`);
    }
    if (row.damageMultiplier && row.damageMultiplier !== '1') {
      parts.push(`${row.damageMultiplier}x dmg`);
    }
    if (row.weaponResults && row.weaponResults.length > 0) {
      const wr = row.weaponResults
        .map(
          (w) =>
            `${w.name ?? `slot${w.slot}`}: ${w.totalAccuracy ?? '?'} / ${w.totalDamage ?? '?'}`,
        )
        .join('; ');
      lines.push(`  - ${cleanName} (${parts.join(', ')}) -> ${wr}`);
    } else if (row.calculatedAccuracy) {
      lines.push(`  - ${cleanName} (${parts.join(', ')}) -> acc ${row.calculatedAccuracy}`);
    } else {
      const summary = row.effect ? row.effect.replace(/\s+/g, ' ').trim().slice(0, 90) : '';
      const suffix = summary
        ? ` -> ${summary}${row.effect && row.effect.length > 90 ? '...' : ''}`
        : '';
      lines.push(`  - ${cleanName} (${parts.join(', ')})${suffix}`);
    }
  }
  return lines;
}

/** Formats derived-stat parity diffs comparing the compiled creature to `spec.sheetSnapshot`. */
export function formatParityDiffLines(
  creature: Creature,
  spec: CharacterBuildSpec,
  parityDiffs: readonly ParityDiffEntry[],
): string[] {
  if (!spec.sheetSnapshot?.derivedStats) {
    return [];
  }
  const lines: string[] = [`\n--- Sheet Snapshot Parity Diffs (${parityDiffs.length}) ---`];
  if (parityDiffs.length === 0) {
    lines.push('  (exact match)');
    return lines;
  }
  const calcs = spec.sheetSnapshot.calculations;
  for (const diff of parityDiffs) {
    lines.push(
      `  - ${diff.stat}: compiled=${diff.compiled} vs sheetSnapshot=${diff.snapshot} (delta=${formatSigned(diff.delta)})`,
    );
    const explainKey = PARITY_STAT_TO_CREATURE_EXPLANATION[diff.stat];
    if (explainKey) {
      const compiledExp = creature.explainProperty(
        explainKey as Parameters<Creature['explainProperty']>[0],
      );
      lines.push(`      compiled: ${compiledExp}`);
    }
    const snapExp = calcs?.[diff.stat]?.explanation;
    if (snapExp) {
      lines.push(`      sheetSnapshot: ${snapExp}`);
    }
  }
  return lines;
}

/** Formats a summary of compiled passives, actions, escape hatches, and excluded units. */
export function formatCompilerSummaryLines(ctx: BuildExplainContext, verbose = false): string[] {
  const compiled = ctx.compiled;
  if (!compiled) {
    return [];
  }

  const activePassives: string[] = [];
  const droppedSubChoicePassives: string[] = [];
  const skippedPassives: string[] = [];

  for (const passive of compiled.passives) {
    const subChoice = getFeatSubChoice(ctx.spec, passive.unitKey);
    const activeKinds: string[] = [];
    const droppedKinds: string[] = [];
    const skippedKinds: string[] = [];
    for (const mod of passive.mods) {
      if (NON_APPLIED_PASSIVE_KINDS.has(mod.kind)) {
        skippedKinds.push(mod.kind);
      } else if ('requiresSubChoice' in mod && mod.requiresSubChoice && !subChoice) {
        droppedKinds.push(`${mod.kind} (missing subChoice)`);
      } else {
        activeKinds.push(mod.kind);
      }
    }
    if (activeKinds.length > 0) {
      activePassives.push(`${passive.unitKey}: [${activeKinds.join(', ')}]`);
    }
    if (droppedKinds.length > 0) {
      droppedSubChoicePassives.push(`${passive.unitKey}: [${droppedKinds.join(', ')}]`);
    }
    if (activeKinds.length === 0 && droppedKinds.length === 0 && skippedKinds.length > 0) {
      skippedPassives.push(`${passive.unitKey}: [${skippedKinds.join(', ')}]`);
    }
  }

  const out: string[] = [
    '\n--- Compiler Summary ---',
    `  Passives: ${compiled.passives.length} (${activePassives.length} active, ${droppedSubChoicePassives.length} missing subChoice, ${skippedPassives.length} non-static/pending)`,
    `  Actions: ${compiled.actions.length} | Escape hatches: ${compiled.escapeHatchUnitKeys.length} | Excluded: ${compiled.excludedUnitKeys.length}`,
  ];

  const hasLegacyActions =
    ctx.combatant?.actions.some(
      (a) =>
        a.sourceKind !== 'default' &&
        a.sourceKind !== 'elite_default' &&
        a.sourceKind !== 'weapon' &&
        a.provenance === 'legacy',
    ) ?? false;
  if (compiled.actions.length === 0 && hasLegacyActions) {
    out.push(
      '  Note: No compiled actions emitted; non-static archetype/feat actions used the legacy parser.',
    );
  }

  if (verbose && activePassives.length > 0) {
    out.push('  Active Passives:');
    for (const line of activePassives) {
      out.push(`    - ${line}`);
    }
  }
  if (droppedSubChoicePassives.length > 0) {
    out.push('  Dropped Passives (missing feat subChoice):');
    for (const line of droppedSubChoicePassives) {
      out.push(`    - ${line}`);
    }
  }

  if (verbose && skippedPassives.length > 0) {
    out.push('  Non-static / Pending Passives:');
    for (const line of skippedPassives) {
      out.push(`    - ${line}`);
    }
  }

  if (verbose && compiled.actions.length > 0) {
    out.push('  Compiled Actions:');
    for (const action of compiled.actions) {
      out.push(`    - ${action.name} (${action.unitKey})`);
    }
  }

  if (compiled.escapeHatchUnitKeys.length > 0) {
    out.push('  Escape Hatch Units:');
    for (const key of compiled.escapeHatchUnitKeys) {
      out.push(`    - ${key}`);
    }
  }

  if (compiled.excludedUnitKeys.length > 0) {
    out.push('  Excluded Units:');
    for (const key of compiled.excludedUnitKeys) {
      out.push(`    - ${key}`);
    }
  }
  return out;
}

/** Formats repeating modifier rows registered directly on the character sheet. */
export function formatRepeatingModifierRowsLines(
  creature: Creature,
  compactEmptyRows: boolean,
): string[] {
  const lines: string[] = ['\n--- Repeating Modifier Rows Registered On Sheet ---'];
  const emptySections: string[] = [];
  for (const modType of ['permanent', 'attuned', 'legacy', 'temporary'] as const) {
    const section = `repeating_${modType}modifiers`;
    const rows = creature.getModifierRows(modType);
    if (rows.length === 0) {
      emptySections.push(section);
      continue;
    }
    const emptyNames: string[] = [];
    const activeLines: string[] = [];
    for (const row of rows) {
      const effects = row.effects.map((e) => `${e.statistic}: ${formatSigned(e.value)}`);
      if (effects.length === 0 && compactEmptyRows) {
        emptyNames.push(row.name);
      } else {
        const activeStr = row.isActive !== undefined ? ` (is_active: ${row.isActive})` : '';
        activeLines.push(
          `    - Row ${row.rowId}: "${row.name}"${activeStr} -> [${effects.join(', ')}]`,
        );
      }
    }
    lines.push(`  [${section}] (${rows.length} row(s)):`);
    lines.push(...activeLines);
    if (emptyNames.length > 0) {
      lines.push(
        `    - (${emptyNames.length} empty trait/marker row(s): ${emptyNames.join(', ')})`,
      );
    }
  }
  if (emptySections.length > 0 && compactEmptyRows) {
    lines.push(`  Empty sections: ${emptySections.join(', ')}`);
  }
  return lines;
}

/**
 * Builds the full explanation report lines for either a stock character or a build-file character
 * using the unified `CombatantSnapshot` path.
 */
export function formatCharacterReportLines(
  creature: Creature,
  combatant: CombatantSnapshot,
  options: ExplainCharacterOptions = {},
): string[] {
  const label = options.label ?? (options.buildContext ? 'Build Character' : 'Character');
  const verbose = Boolean(options.verbose);
  const lines: string[] = [
    '='.repeat(80),
    ` ${label}: ${creature.name} (Level ${creature.level} ${creature.base_class})`,
    '='.repeat(80),
    '\n--- Core ---',
  ];

  if (creature.is_monster) {
    lines.push(`  Monster: ${creature.is_monster}`);
  }
  if (creature.elite) {
    lines.push(`  Elite: ${creature.elite}`);
  }
  if (creature.monster_type) {
    lines.push(`  Monster Type: ${creature.monster_type}`);
  }
  if (options.buildContext) {
    lines.push(...formatBuildMetadataLines(options.buildContext.spec, combatant.hasShield));
  }

  lines.push(`\n  Attributes: ${ATTRIBUTE_NAMES.map((attr) => creature[attr] ?? '-').join('/')}`);

  lines.push('\n--- Power ---');
  const magPower = creature.magical_power;
  const magExp = creature.magical_power_explanation || '(none)';
  const magPermMod = Number(creature.magical_power_permanent_modifier || 0);
  const magAttunedMod = Number(creature.magical_power_attuned_modifier || 0);
  const magExtras = [
    ...(magPermMod !== 0 ? [`perm: ${formatSigned(magPermMod)}`] : []),
    ...(magAttunedMod !== 0 ? [`attuned: ${formatSigned(magAttunedMod)}`] : []),
  ];
  lines.push(
    `  Magical Power  : ${magPower} [${magExp}]${magExtras.length > 0 ? ` (${magExtras.join(', ')})` : ''}`,
  );

  const munPower = creature.mundane_power;
  const munExp = creature.mundane_power_explanation || '(none)';
  const munPermMod = Number(creature.mundane_power_permanent_modifier || 0);
  const munAttunedMod = Number(creature.mundane_power_attuned_modifier || 0);
  const munExtras = [
    ...(munPermMod !== 0 ? [`perm: ${formatSigned(munPermMod)}`] : []),
    ...(munAttunedMod !== 0 ? [`attuned: ${formatSigned(munAttunedMod)}`] : []),
  ];
  lines.push(
    `  Mundane Power  : ${munPower} [${munExp}]${munExtras.length > 0 ? ` (${munExtras.join(', ')})` : ''}`,
  );

  lines.push('\n--- Defenses ---');
  lines.push(
    `  Armor Defense  : ${creature.armor_defense} [${creature.armor_defense_explanation}]`,
  );
  lines.push(`  Brawn Defense  : ${creature.brawn} [${creature.brawn_explanation}]`);
  lines.push(`  Fortitude      : ${creature.fortitude} [${creature.fortitude_explanation}]`);
  lines.push(`  Mental Defense : ${creature.mental} [${creature.mental_explanation}]`);
  lines.push(`  Reflex Defense : ${creature.reflex} [${creature.reflex_explanation}]`);

  lines.push('\n--- Durability, HP & Resources ---');
  lines.push(`  Durability     : ${creature.explainProperty('durability')}`);
  lines.push(`  Hit Points     : ${creature.explainProperty('hit_points')}`);
  lines.push(`  Injury Point   : ${creature.explainProperty('injury_point')}`);
  lines.push(`  Max Stamina    : ${creature.explainProperty('maximum_stamina')}`);
  lines.push(`  Attunement Pts : ${creature.explainProperty('attunement_points')}`);
  lines.push(`  Speed          : ${creature.explainProperty('speed')}`);
  if (creature.vital_rolls !== 0) {
    lines.push(`  Vital Rolls    : ${creature.explainProperty('vital_rolls')}`);
  }

  lines.push('\n--- Core Accuracy & Rank ---');
  lines.push(`  Base Accuracy      : ${creature.explainProperty('accuracy')}`);
  lines.push(`  Brawling Accuracy  : ${creature.explainProperty('brawling_accuracy')}`);
  if (creature.accuracy_with_strikes !== 0) {
    lines.push(`  Strike Accuracy    : ${creature.explainProperty('accuracy_with_strikes')}`);
  }
  lines.push(`  Weapon Dice Incr.  : ${creature.explainProperty('weapon_dice_increment')}`);
  lines.push(`  Character Rank     : ${creature.calculateRank()}`);

  lines.push('\n--- Attack Accuracy & Damage ---');
  lines.push(...formatCombatantActions(combatant, options.buildContext?.augmentMetadata));
  lines.push(...formatActionAiPreviewLines(combatant));

  if (options.buildContext && verbose) {
    lines.push(...formatSheetSnapshotAbilitiesLines(options.buildContext.spec));
  }

  if (verbose) {
    lines.push(...formatRepeatingModifierRowsLines(creature, Boolean(options.buildContext)));
  }

  const hasMagPowerPermRow = creature
    .getModifierRows('permanent')
    .some((row) => row.effects.some((e) => e.statistic === 'magical_power'));
  if (magPermMod === 0 && hasMagPowerPermRow) {
    lines.push('\n--- Custom Modifier Status ---');
    lines.push(
      '  [!] Repeating permanent modifiers affecting magical_power are present in sheet rows, but magical_power_permanent_modifier is 0.',
    );
    lines.push(
      "      Cause: handleCustomModifiers() does not run on 'sheet:opened', and modifiers were added before event listeners attached.",
    );
  }

  lines.push(...formatCombatantWeaponsLines(combatant));

  if (options.buildContext) {
    const hasSheetSnapshot = Boolean(options.buildContext.spec.sheetSnapshot?.derivedStats);
    if (verbose) {
      lines.push(...formatSheetSnapshotModifiersLines(options.buildContext.spec));
    }
    lines.push(
      ...formatBuildDiagnosticsLines(options.buildContext.diagnostics, hasSheetSnapshot, verbose),
    );
    lines.push(
      ...formatParityDiffLines(
        creature,
        options.buildContext.spec,
        options.buildContext.parityDiffs,
      ),
    );
    lines.push(...formatCompilerSummaryLines(options.buildContext, verbose));
  }

  lines.push('='.repeat(80));
  return lines;
}
