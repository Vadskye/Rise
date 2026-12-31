import type { Creature } from '@src/character_sheet/creature';
import type { RiseAttribute } from '@src/character_sheet/rise_data';
import { buildSnapshotForCreature } from '@src/combat/combat_scenario';
import type { CombatActionSpec, CombatantSnapshot } from '@src/combat/combat_types';
import type { CompiledBuildIR } from '@src/compiler/lower/ir';
import { withBuiltCreature, type LoadBuildOptions } from './build_loader';
import type {
  BuildDiagnostic,
  CharacterBuildSpec,
  ParityDiffEntry,
  SheetSnapshot,
  SnapshotPassiveMod,
} from './build_spec_types';
import {
  expandActionIrVariants,
  mergeCompiledActions,
  translatePassiveMod,
} from './compiler_adapter';
import { applySnapshotPassives } from './static_passives';

type DerivedStatKey = keyof SheetSnapshot['derivedStats'];
export type CreatureStatKey = RiseAttribute | DerivedStatKey;

const ATTRIBUTE_READERS: Record<RiseAttribute, (creature: Creature) => number> = {
  strength: (c) => c.strength,
  dexterity: (c) => c.dexterity,
  constitution: (c) => c.constitution,
  intelligence: (c) => c.intelligence,
  perception: (c) => c.perception,
  willpower: (c) => c.willpower,
};

const DERIVED_STAT_READERS: Record<DerivedStatKey, (creature: Creature) => number> = {
  hit_points_max: (c) => c.hit_points,
  injury_point: (c) => c.injury_point,
  maximum_stamina: (c) => c.maximum_stamina,
  attunement_points: (c) => c.attunement_points,
  armor_defense: (c) => c.armor_defense,
  brawn: (c) => c.brawn,
  fortitude: (c) => c.fortitude,
  reflex: (c) => c.reflex,
  mental: (c) => c.mental,
  accuracy: (c) => c.accuracy,
  brawling_accuracy: (c) => c.brawling_accuracy,
  accuracy_with_strikes: (c) => c.accuracy_with_strikes,
  mundane_power: (c) => c.mundane_power,
  magical_power: (c) => c.magical_power,
  speed: (c) => c.speed,
  vital_rolls: (c) => c.vital_rolls,
  weapon_dice_increment: (c) => c.weapon_dice_increment,
  durability: (c) => c.durability,
};

export interface CreatureStatDiffEntry {
  readonly stat: CreatureStatKey;
  readonly legacy: number;
  readonly compiled: number;
  readonly delta: number; // compiled - legacy
}

export interface ActionFieldDiff {
  readonly field: string;
  readonly legacy: string;
  readonly compiled: string;
}

export interface ActionDiffEntry {
  readonly name: string;
  readonly kind: CombatActionSpec['kind'];
  readonly fields: readonly ActionFieldDiff[];
}

export interface ActionSnapshotDiff {
  readonly added: readonly CombatActionSpec[];
  readonly removed: readonly CombatActionSpec[];
  readonly changed: readonly ActionDiffEntry[];
}

export interface BuildParityResult {
  readonly legacySheetId: string;
  readonly compiledSheetId: string;
  readonly statDiffs: readonly CreatureStatDiffEntry[];
  readonly actionDiffs: ActionSnapshotDiff;
  readonly legacySnapshot: CombatantSnapshot;
  readonly compiledSnapshot: CombatantSnapshot;
  readonly legacyDiagnostics: readonly BuildDiagnostic[];
  readonly compiledDiagnostics: readonly BuildDiagnostic[];
}

function summarizeHooks(action: CombatActionSpec): string {
  return action.hooks
    .map((h) => `${h.trigger}:${h.effect.kind}`)
    .sort()
    .join(',');
}

function compareField(
  fields: ActionFieldDiff[],
  field: string,
  legacyValue: unknown,
  compiledValue: unknown,
): void {
  const legacyStr = String(legacyValue ?? '');
  const compiledStr = String(compiledValue ?? '');
  if (legacyStr !== compiledStr) {
    fields.push({ field, legacy: legacyStr, compiled: compiledStr });
  }
}

function diffSingleAction(legacy: CombatActionSpec, compiled: CombatActionSpec): ActionFieldDiff[] {
  const fields: ActionFieldDiff[] = [];
  compareField(fields, 'kind', legacy.kind, compiled.kind);
  if (legacy.kind !== compiled.kind) {
    return fields;
  }

  compareField(fields, 'usageTime', legacy.usageTime, compiled.usageTime);
  compareField(fields, 'durationType', legacy.durationType, compiled.durationType);
  compareField(fields, 'staminaCost', legacy.staminaCost, compiled.staminaCost);
  compareField(fields, 'isMagical', legacy.isMagical, compiled.isMagical);
  compareField(fields, 'hooks', summarizeHooks(legacy), summarizeHooks(compiled));

  if (legacy.kind === 'attack' && compiled.kind === 'attack') {
    compareField(
      fields,
      'damageDice',
      legacy.damageDice.toString(),
      compiled.damageDice.toString(),
    );
    compareField(
      fields,
      'extraDamageDice',
      legacy.extraDamageDice.toString(),
      compiled.extraDamageDice.toString(),
    );
    compareField(fields, 'extraDamageFlat', legacy.extraDamageFlat, compiled.extraDamageFlat);
    compareField(fields, 'powerMultiplier', legacy.powerMultiplier, compiled.powerMultiplier);
    compareField(fields, 'weaponMultiplier', legacy.weaponMultiplier, compiled.weaponMultiplier);
    compareField(fields, 'globalMultiplier', legacy.globalMultiplier, compiled.globalMultiplier);
    compareField(fields, 'accuracyModifier', legacy.accuracyModifier, compiled.accuracyModifier);
    compareField(fields, 'critAccuracyBonus', legacy.critAccuracyBonus, compiled.critAccuracyBonus);
    compareField(fields, 'weaponAccuracy', legacy.weaponAccuracy, compiled.weaponAccuracy);
    compareField(
      fields,
      'scalingAccuracyBonus',
      legacy.scalingAccuracyBonus,
      compiled.scalingAccuracyBonus,
    );
    compareField(fields, 'defenses', legacy.defenses.join(','), compiled.defenses.join(','));
    compareField(fields, 'halfOnMiss', legacy.halfOnMiss, compiled.halfOnMiss);
    compareField(fields, 'isStrike', legacy.isStrike, compiled.isStrike);
    compareField(fields, 'useHigherPower', legacy.useHigherPower, compiled.useHigherPower);
    compareField(fields, 'rerollMode', legacy.rerollMode, compiled.rerollMode);
    compareField(fields, 'rerollStaminaCost', legacy.rerollStaminaCost, compiled.rerollStaminaCost);
    compareField(
      fields,
      'rerollAccuracyBonus',
      legacy.rerollAccuracyBonus,
      compiled.rerollAccuracyBonus,
    );
    compareField(fields, 'cannotCrit', legacy.cannotCrit, compiled.cannotCrit);
    compareField(
      fields,
      'cannotDesperateExertion',
      legacy.cannotDesperateExertion,
      compiled.cannotDesperateExertion,
    );
    compareField(fields, 'strikeCount', legacy.strikeCount, compiled.strikeCount);
    compareField(fields, 'isDualStrike', legacy.isDualStrike, compiled.isDualStrike);
    compareField(
      fields,
      'extraDamageRequires',
      legacy.extraDamageRequires,
      compiled.extraDamageRequires,
    );
    compareField(
      fields,
      'doubleExtraIfFullyUnaware',
      legacy.doubleExtraIfFullyUnaware,
      compiled.doubleExtraIfFullyUnaware,
    );
    compareField(
      fields,
      'noExtraIfCritImmune',
      legacy.noExtraIfCritImmune,
      compiled.noExtraIfCritImmune,
    );
    compareField(
      fields,
      'conditionalExtra',
      legacy.conditionalExtra ? JSON.stringify(legacy.conditionalExtra) : '',
      compiled.conditionalExtra ? JSON.stringify(compiled.conditionalExtra) : '',
    );
  } else if (legacy.kind === 'self_buff' && compiled.kind === 'self_buff') {
    compareField(
      fields,
      'effectsToApply',
      JSON.stringify(legacy.effectsToApply),
      JSON.stringify(compiled.effectsToApply),
    );
    compareField(fields, 'speedBonus', legacy.speedBonus, compiled.speedBonus);
    compareField(
      fields,
      'selfDamageFractionMaxHp',
      legacy.selfDamageFractionMaxHp,
      compiled.selfDamageFractionMaxHp,
    );
    compareField(fields, 'requireInjured', legacy.requireInjured, compiled.requireInjured);
  } else if (legacy.kind === 'heal' && compiled.kind === 'heal') {
    compareField(fields, 'dice', legacy.dice?.toString(), compiled.dice?.toString());
    compareField(fields, 'flat', legacy.flat, compiled.flat);
    compareField(fields, 'removeVitalWounds', legacy.removeVitalWounds, compiled.removeVitalWounds);
    compareField(fields, 'targetScope', legacy.targetScope, compiled.targetScope);
  }

  return fields;
}

/**
 * Compares snapshot action lists keyed by lowercased action name.
 */
export function diffSnapshotActions(
  legacyActions: readonly CombatActionSpec[],
  compiledActions: readonly CombatActionSpec[],
): ActionSnapshotDiff {
  const legacyByKey = new Map<string, CombatActionSpec>();
  for (const action of legacyActions) {
    legacyByKey.set(action.name.trim().toLowerCase(), action);
  }

  const compiledByKey = new Map<string, CombatActionSpec>();
  for (const action of compiledActions) {
    compiledByKey.set(action.name.trim().toLowerCase(), action);
  }

  const added: CombatActionSpec[] = [];
  const removed: CombatActionSpec[] = [];
  const changed: ActionDiffEntry[] = [];

  for (const [key, compiledAction] of compiledByKey) {
    const legacyAction = legacyByKey.get(key);
    if (!legacyAction) {
      added.push(compiledAction);
      continue;
    }
    const fields = diffSingleAction(legacyAction, compiledAction);
    if (fields.length > 0) {
      changed.push({ name: compiledAction.name, kind: compiledAction.kind, fields });
    }
  }

  for (const [key, legacyAction] of legacyByKey) {
    if (!compiledByKey.has(key)) {
      removed.push(legacyAction);
    }
  }

  return { added, removed, changed };
}

/**
 * Compares attributes and derived stats between a legacy `Creature` and a compiled `Creature`.
 */
export function diffCreatures(legacy: Creature, compiled: Creature): CreatureStatDiffEntry[] {
  const diffs: CreatureStatDiffEntry[] = [];

  for (const attr of Object.keys(ATTRIBUTE_READERS) as RiseAttribute[]) {
    const legacyValue = ATTRIBUTE_READERS[attr](legacy);
    const compiledValue = ATTRIBUTE_READERS[attr](compiled);
    const delta = compiledValue - legacyValue;
    if (delta !== 0) {
      diffs.push({ stat: attr, legacy: legacyValue, compiled: compiledValue, delta });
    }
  }

  for (const key of Object.keys(DERIVED_STAT_READERS) as DerivedStatKey[]) {
    const legacyValue = DERIVED_STAT_READERS[key](legacy);
    const compiledValue = DERIVED_STAT_READERS[key](compiled);
    const delta = compiledValue - legacyValue;
    if (delta !== 0) {
      diffs.push({ stat: key, legacy: legacyValue, compiled: compiledValue, delta });
    }
  }

  return diffs;
}

function resolveFeatSubChoice(spec: CharacterBuildSpec, unitKey: string): string | undefined {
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

function applyCompiledSnapshotExtras(
  spec: CharacterBuildSpec,
  baseSnapshot: CombatantSnapshot,
  compiled: CompiledBuildIR,
): CombatantSnapshot {
  const compiledActions = compiled.actions.flatMap((ir) =>
    expandActionIrVariants(ir, {
      magicalPower: baseSnapshot.magicalPower,
      mundanePower: baseSnapshot.mundanePower,
      defaultRank: baseSnapshot.rank,
    }),
  );
  let snapshot: CombatantSnapshot = {
    ...baseSnapshot,
    actions: mergeCompiledActions(baseSnapshot.actions, compiledActions),
  };

  const snapshotPassives: SnapshotPassiveMod[] = [];
  for (const passive of compiled.passives) {
    const subChoice = resolveFeatSubChoice(spec, passive.unitKey);
    for (const mod of passive.mods) {
      snapshotPassives.push(
        ...translatePassiveMod(mod, {
          sourceKey: passive.unitKey,
          spec,
          weapons: snapshot.weapons,
          subChoice,
        }).snapshotPassives,
      );
    }
  }
  if (snapshotPassives.length > 0) {
    snapshot = applySnapshotPassives(snapshot, snapshotPassives);
  }
  return snapshot;
}

/**
 * Runs two isolated staging `Creature`s (legacy vs. compiled) using `withBuiltCreature`
 * so each gets a distinct sheet ID and both are cleaned up in `finally`.
 * Returns structured stat and action-snapshot diffs.
 */
export function diffCompiledVsLegacyBuild(
  spec: CharacterBuildSpec,
  options: Omit<LoadBuildOptions, 'useCompiler'> = {},
): BuildParityResult {
  const teamName = options.teamName ?? 'Parity';
  const baseOptions: Omit<LoadBuildOptions, 'useCompiler'> = {
    ...options,
    throwOnError: options.throwOnError ?? false,
  };

  return withBuiltCreature(spec, { ...baseOptions, useCompiler: false }, (legacyCtx) => {
    return withBuiltCreature(spec, { ...baseOptions, useCompiler: true }, (compiledCtx) => {
      if (!compiledCtx.compiled) {
        throw new Error('Compiled build context is missing CompiledBuildIR.');
      }

      const legacySnapshot = buildSnapshotForCreature(
        legacyCtx.creature,
        teamName,
        legacyCtx.spec.simHints,
      );
      const compiledBaseSnapshot = buildSnapshotForCreature(
        compiledCtx.creature,
        teamName,
        compiledCtx.spec.simHints,
      );
      const compiledSnapshot = applyCompiledSnapshotExtras(
        compiledCtx.spec,
        compiledBaseSnapshot,
        compiledCtx.compiled,
      );

      return {
        legacySheetId: legacyCtx.creature.id,
        compiledSheetId: compiledCtx.creature.id,
        statDiffs: diffCreatures(legacyCtx.creature, compiledCtx.creature),
        actionDiffs: diffSnapshotActions(legacySnapshot.actions, compiledSnapshot.actions),
        legacySnapshot,
        compiledSnapshot,
        legacyDiagnostics: legacyCtx.diagnostics,
        compiledDiagnostics: compiledCtx.diagnostics,
      };
    });
  });
}

/**
 * Compares a compiled Creature's derived stats against an optional Roll20 SheetSnapshot.
 * Strictly ignores `sheetSnapshot.modifiers` — never reads or sums raw modifier rows.
 */
export function diffSheetSnapshot(
  creature: Creature,
  sheetSnapshot?: SheetSnapshot,
): { parityDiffs: ParityDiffEntry[]; diagnostics: BuildDiagnostic[] } {
  const parityDiffs: ParityDiffEntry[] = [];
  const diagnostics: BuildDiagnostic[] = [];

  if (!sheetSnapshot?.derivedStats) {
    return { parityDiffs, diagnostics };
  }

  for (const key of Object.keys(DERIVED_STAT_READERS) as DerivedStatKey[]) {
    const snapshotValue = sheetSnapshot.derivedStats[key];
    if (snapshotValue === undefined) {
      continue;
    }

    const compiledValue = DERIVED_STAT_READERS[key](creature);
    const delta = compiledValue - snapshotValue;

    if (delta !== 0) {
      parityDiffs.push({
        stat: key,
        compiled: compiledValue,
        snapshot: snapshotValue,
        delta,
      });
      diagnostics.push({
        severity: 'warning',
        code: 'PARITY_MISMATCH',
        path: `sheetSnapshot.derivedStats.${key}`,
        message: `Parity mismatch for ${key}: compiled=${compiledValue}, snapshot=${snapshotValue} (delta=${delta > 0 ? `+${delta}` : delta}).`,
      });
    }
  }

  return { parityDiffs, diagnostics };
}
