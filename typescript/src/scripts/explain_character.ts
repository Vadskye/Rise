import { withLoadedBuild } from '@src/builds/build_loader';
import { sanitizeRawName } from '@src/builds/build_normalizer';
import type {
  AugmentRuntimeMetadata,
  BuildCombatState,
  BuildDiagnostic,
  CharacterBuildSpec,
  ParityDiffEntry,
  RawModifierRow,
} from '@src/builds/build_spec_types';
import { readBuildFile } from '@src/builds/read_build_file';
import { Creature } from '@src/character_sheet/creature';
import { StockCharacters } from '@src/character_sheet/stock_characters';
import { scoreActionForTargets } from '@src/combat/action_ai';
import { buildSnapshotForCreature } from '@src/combat/combat_scenario';
import { computeTotalAccuracy, floorAwayFromZero } from '@src/combat/combat_math';
import { createSeededRng } from '@src/combat/dice';
import type {
  AttackActionSpec,
  CombatantRuntimeState,
  CombatantSnapshot,
  FightState,
} from '@src/combat/combat_types';
import type { CompiledBuildIR } from '@src/compiler/lower/ir';
import { StockMonsters } from '@src/monsters/stock_monsters';
import { addStockLeaders } from '@src/monsters/stock_monsters/leader';
import { explainCreatureAttacks } from '@src/scripts/explain_monster';
import cli from 'commander';

const ATTRIBUTE_NAMES = [
  'strength',
  'dexterity',
  'constitution',
  'intelligence',
  'perception',
  'willpower',
] as const;

export interface BuildExplainContext {
  readonly spec: CharacterBuildSpec;
  readonly diagnostics: readonly BuildDiagnostic[];
  readonly parityDiffs: readonly ParityDiffEntry[];
  readonly snapshot?: CombatantSnapshot;
  readonly augmentMetadata?: readonly AugmentRuntimeMetadata[];
  readonly compiled?: CompiledBuildIR;
  readonly combatState?: BuildCombatState;
}

export interface ExplainCharacterOptions {
  readonly label?: string;
  readonly buildContext?: BuildExplainContext;
  readonly verbose?: boolean;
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
  return flags;
}

/**
 * Formats non-default, non-weapon actions from a resolved `CombatantSnapshot`
 * along with any matching `AugmentRuntimeMetadata` annotations (including deferred
 * target-gated augments).
 */
export function formatSnapshotActions(
  snapshot: CombatantSnapshot,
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

  for (const action of snapshot.actions) {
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

    const baseAccuracy =
      (action.isBrawling ? snapshot.brawlingAccuracy : snapshot.baseAccuracy) +
      (!action.isMagical && !action.isProjectile
        ? (snapshot.mundaneNonProjectileAccuracy ?? 0)
        : 0);
    const strikeAccuracyBonus = action.isStrike ? snapshot.strikeAccuracyBonus : 0;
    const effectiveAccuracy = computeTotalAccuracy({
      baseAccuracy,
      weaponAccuracy: action.weaponAccuracy,
      strikeAccuracyBonus,
      attackModifier: action.accuracyModifier,
      scalingAccuracyBonus: action.scalingAccuracyBonus,
      modifiers: [],
    });

    const headerParts: string[] = [action.sourceKind];
    if (action.rank !== undefined) {
      headerParts.push(`rank ${action.rank}`);
    }
    if (action.provenance) {
      headerParts.push(action.provenance);
    }
    const weapon =
      action.weaponIndex !== undefined ? snapshot.weapons[action.weaponIndex] : undefined;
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
      let powerSource: 'mundane' | 'magical';
      let rawPower: number;
      if (action.useHigherPower) {
        if (snapshot.magicalPower > snapshot.mundanePower) {
          powerSource = 'magical';
          rawPower = snapshot.magicalPower;
        } else {
          powerSource = 'mundane';
          rawPower = snapshot.mundanePower;
        }
      } else if (action.isMagical) {
        powerSource = 'magical';
        rawPower = snapshot.magicalPower;
      } else {
        powerSource = 'mundane';
        rawPower = snapshot.mundanePower;
      }
      const resolvedPower = floorAwayFromZero(rawPower * action.powerMultiplier);
      dmgParts.push(
        `power=${action.powerMultiplier}x ${powerSource} (${formatSigned(resolvedPower)})`,
      );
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

    const flagParts = formatAttackFlags(action);
    const flagSuffix = flagParts.length > 0 ? ` [${flagParts.join(', ')}]` : '';

    lines.push(
      `  - ${action.name} (${headerParts.join(', ')}${weaponLabel}): acc[${accParts.join(', ')}] dmg[${dmgParts.join(', ')}]${flagSuffix}`,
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

function formatBuildMetadata(spec: CharacterBuildSpec): void {
  if (spec.identity.species) {
    console.log(`  Species: ${spec.identity.species}`);
  }
  console.log(`  Size: ${spec.identity.size}`);

  const activeArchetypes = spec.archetypes.filter((a) => a.archetype !== 'Blank' && a.rank >= 1);
  if (activeArchetypes.length > 0) {
    const formatted = activeArchetypes.map((a) => `${a.archetype} ${a.rank}`).join(', ');
    console.log(`  Archetypes: ${formatted}`);
  } else {
    console.log('  Archetypes: (none)');
  }

  if (spec.feats.length > 0) {
    const formatted = spec.feats
      .map((f) => (f.subChoice ? `${f.name} (${f.subChoice})` : f.name))
      .join(', ');
    console.log(`  Feats: ${formatted}`);
  } else {
    console.log('  Feats: (none)');
  }

  if (spec.equipment.bodyArmor) {
    console.log(`  Body Armor: ${spec.equipment.bodyArmor}`);
  }
  if (spec.equipment.shield) {
    console.log(`  Shield: ${spec.equipment.shield}`);
  }
  if (spec.equipment.weapons.length > 0) {
    console.log(`  Weapons: ${spec.equipment.weapons.join(', ')}`);
  }
}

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

function formatSigned(value: number): string {
  return value >= 0 ? `+${value}` : `${value}`;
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

function makePreviewRuntimeState(snap: CombatantSnapshot): CombatantRuntimeState {
  return {
    hp: snap.maxHp,
    vitalWounds: {
      wounds: [],
      priorNegativeThresholdCount: 0,
      isDying: false,
      isDead: false,
    },
    stamina: { current: snap.maxStamina, effectiveMax: snap.maxStamina, penalty: 0 },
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

function scoreAttackActionsAgainstTarget(
  attackerSnap: CombatantSnapshot,
  targetSnap: CombatantSnapshot,
): Map<string, number> {
  const targetId = targetSnap.id === attackerSnap.id ? `${targetSnap.id}__twin` : targetSnap.id;
  const resolvedTarget: CombatantSnapshot = {
    ...targetSnap,
    id: targetId,
    teamName: 'Enemy',
  };
  const state = {
    round: 1,
    turnOrder: [attackerSnap.id, targetId],
    activeTeam: attackerSnap.teamName,
    rng: createSeededRng(42),
    snapshots: {
      [attackerSnap.id]: attackerSnap,
      [targetId]: resolvedTarget,
    },
    combatants: {
      [attackerSnap.id]: makePreviewRuntimeState(attackerSnap),
      [targetId]: makePreviewRuntimeState(resolvedTarget),
    },
    aliveIdsByTeam: {
      [attackerSnap.teamName]: [attackerSnap.id],
      [resolvedTarget.teamName]: [targetId],
    },
    zones: [],
    log: [],
  } as unknown as FightState;

  const scores = new Map<string, number>();
  for (const action of attackerSnap.actions) {
    if (action.kind !== 'attack' || action.usageTime === 'elite') {
      continue;
    }
    const scored = scoreActionForTargets(state, attackerSnap.id, action, [targetId]);
    scores.set(action.name, scored.expectedValue);
  }
  return scores;
}

/**
 * Formats a compact ranked AI scoring preview comparing all non-elite attacks
 * against a same-level Stock Elite Leader and a self-mirror target.
 */
export function formatActionAiPreviewLines(snapshot: CombatantSnapshot): string[] {
  const attacks = snapshot.actions.filter(
    (a): a is AttackActionSpec => a.kind === 'attack' && a.usageTime !== 'elite',
  );
  if (attacks.length === 0) {
    return [];
  }

  const leaderTarget = getPreviewLeaderTarget(snapshot.level);
  const leaderScores = leaderTarget
    ? scoreAttackActionsAgainstTarget(snapshot, leaderTarget)
    : undefined;
  const twinScores = scoreAttackActionsAgainstTarget(snapshot, snapshot);

  const rows = attacks.map((action) => {
    const leaderEv = leaderScores?.get(action.name);
    const twinEv = twinScores.get(action.name) ?? -Infinity;
    const primaryEv = leaderEv ?? twinEv;
    const weapon =
      action.weaponIndex !== undefined ? snapshot.weapons[action.weaponIndex] : undefined;
    const weaponLabel =
      weapon?.name ??
      (action.isStrike ? 'UNBOUND' : action.sourceKind === 'default' ? 'default' : '-');
    const multPrefix = action.weaponMultiplier !== 1 ? `${action.weaponMultiplier}x(` : '';
    const multSuffix = action.weaponMultiplier !== 1 ? ')' : '';
    const diceLabel = `${multPrefix}${action.damageDice.toString()}${multSuffix}`;
    const flags = formatAttackFlags(action);
    return {
      name: action.name,
      leaderEv,
      twinEv,
      primaryEv,
      weaponLabel,
      diceLabel,
      flagsLabel: flags.join(', '),
    };
  });

  rows.sort((a, b) => b.primaryEv - a.primaryEv);
  const bestName = rows[0]?.name;
  const leaderCol = leaderTarget ? `Leader (AD ${leaderTarget.defenses.armor_defense})` : undefined;
  const twinCol = `Twin (AD ${snapshot.defenses.armor_defense})`;
  const formatEv = (val: number | undefined): string =>
    val === undefined || !Number.isFinite(val) ? '  n/a' : val.toFixed(2).padStart(6);

  const out: string[] = ['\n--- Action AI Scoring Preview (Expected Value) ---'];
  const nameWidth = Math.min(32, Math.max(20, ...rows.map((r) => r.name.length)));
  const weaponWidth = Math.min(20, Math.max(8, ...rows.map((r) => r.weaponLabel.length)));
  const diceWidth = Math.min(16, Math.max(8, ...rows.map((r) => r.diceLabel.length)));
  const leaderHeader = leaderCol ? `${leaderCol.padStart(14)}  ` : '';
  out.push(
    `    ${'Action'.padEnd(nameWidth)}  ${leaderHeader}${twinCol.padStart(12)}  ${'Weapon'.padEnd(weaponWidth)}  ${'Dice'.padEnd(diceWidth)}  Flags`,
  );
  for (const row of rows) {
    const marker = row.name === bestName ? '*' : ' ';
    const leaderCell = leaderCol ? `${formatEv(row.leaderEv).padStart(14)}  ` : '';
    out.push(
      `  ${marker} ${row.name.slice(0, nameWidth).padEnd(nameWidth)}  ${leaderCell}${formatEv(row.twinEv).padStart(12)}  ${row.weaponLabel.slice(0, weaponWidth).padEnd(weaponWidth)}  ${row.diceLabel.slice(0, diceWidth).padEnd(diceWidth)}  ${row.flagsLabel}`,
    );
  }
  return out;
}

function formatBuildDiagnostics(
  diagnostics: readonly BuildDiagnostic[],
  hideParityMismatches = false,
  verbose = false,
): void {
  const filtered = hideParityMismatches
    ? diagnostics.filter((d) => d.code !== 'PARITY_MISMATCH')
    : diagnostics;
  const hiddenCount = diagnostics.length - filtered.length;
  const suffix = hiddenCount > 0 ? `; ${hiddenCount} parity mismatch(es) shown below` : '';

  if (!verbose) {
    const notable = filtered.filter(
      (d) => d.severity === 'error' || d.code === 'UNBOUND_STRIKE_ACTION',
    );
    const suppressedCount = filtered.length - notable.length;
    console.log(`\n--- Build Diagnostics (${filtered.length}${suffix}) ---`);
    if (filtered.length === 0) {
      console.log('  (none)');
      return;
    }
    for (const d of notable) {
      const loc = d.path || '<root>';
      console.log(`  - ${d.severity.toUpperCase()} [${d.code}] ${loc}: ${d.message}`);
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
      console.log(`  (${suppressedCount} warning(s) omitted; use --verbose to list: ${summary})`);
    }
    return;
  }

  console.log(`\n--- Build Diagnostics (${filtered.length}${suffix}) ---`);
  if (filtered.length === 0) {
    console.log('  (none)');
    return;
  }
  for (const d of filtered) {
    const loc = d.path || '<root>';
    console.log(`  - ${d.severity.toUpperCase()} [${d.code}] ${loc}: ${d.message}`);
  }
}

function formatSnapshotModifiers(spec: CharacterBuildSpec): void {
  const modifiers = spec.sheetSnapshot?.modifiers;
  if (!modifiers || modifiers.length === 0) {
    return;
  }

  const active = modifiers.filter((m) => m.isActive);
  const inactive = modifiers.filter((m) => !m.isActive);
  console.log(
    `\n--- Sheet Snapshot Modifiers (${active.length} active, ${inactive.length} inactive) ---`,
  );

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
    console.log(`  [${section}] (${rows.length} active):`);
    for (const { row, count } of grouped) {
      const countSuffix = count > 1 ? ` x${count}` : '';
      const deepSuffix = row.isDeep ? ' (deep)' : '';
      const statsStr = row.stats.map((s) => `${s.statistic}: ${formatSigned(s.value)}`).join(', ');
      console.log(`    - "${row.name}"${countSuffix}${deepSuffix} -> [${statsStr}]`);
    }
  }

  if (inactive.length > 0) {
    console.log(`  Inactive (${inactive.length}): ${inactive.map((m) => m.name).join(', ')}`);
  }
}

function formatSnapshotAbilities(spec: CharacterBuildSpec): void {
  const rows = spec.sheetSnapshot?.abilityRows;
  if (!rows || rows.length === 0) {
    return;
  }

  console.log(`\n--- Snapshot Abilities (${rows.length}) ---`);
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
      console.log(`  - ${cleanName} (${parts.join(', ')}) -> ${wr}`);
    } else if (row.calculatedAccuracy) {
      console.log(`  - ${cleanName} (${parts.join(', ')}) -> acc ${row.calculatedAccuracy}`);
    } else {
      const summary = row.effect ? row.effect.replace(/\s+/g, ' ').trim().slice(0, 90) : '';
      const suffix = summary
        ? ` -> ${summary}${row.effect && row.effect.length > 90 ? '...' : ''}`
        : '';
      console.log(`  - ${cleanName} (${parts.join(', ')})${suffix}`);
    }
  }
}

function formatParityDiffs(
  creature: Creature,
  spec: CharacterBuildSpec,
  parityDiffs: readonly ParityDiffEntry[],
): void {
  if (!spec.sheetSnapshot?.derivedStats) {
    return;
  }
  console.log(`\n--- Sheet Snapshot Parity Diffs (${parityDiffs.length}) ---`);
  if (parityDiffs.length === 0) {
    console.log('  (exact match)');
    return;
  }
  const calcs = spec.sheetSnapshot.calculations;
  for (const diff of parityDiffs) {
    console.log(
      `  - ${diff.stat}: compiled=${diff.compiled} vs snapshot=${diff.snapshot} (delta=${formatSigned(diff.delta)})`,
    );
    const explainKey = PARITY_STAT_TO_CREATURE_EXPLANATION[diff.stat];
    if (explainKey) {
      const compiledExp = creature.explainProperty(
        explainKey as Parameters<Creature['explainProperty']>[0],
      );
      console.log(`      compiled: ${compiledExp}`);
    }
    const snapExp = calcs?.[diff.stat]?.explanation;
    if (snapExp) {
      console.log(`      snapshot: ${snapExp}`);
    }
  }
}

export function formatCompilerSummaryLines(ctx: BuildExplainContext, verbose = false): string[] {
  const compiled = ctx.compiled;
  if (!compiled) {
    return [];
  }

  const fallbacks = compiled.actionFallbacks ?? [];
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
    `  Actions: ${compiled.actions.length} | Fallbacks: ${fallbacks.length} | Escape hatches: ${compiled.escapeHatchUnitKeys.length} | Excluded: ${compiled.excludedUnitKeys.length}`,
  ];

  const hasLegacyActions =
    ctx.snapshot?.actions.some(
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

  if (fallbacks.length > 0) {
    out.push('  Action Fallbacks:');
    for (const fb of fallbacks) {
      out.push(`    - ${fb.name} (${fb.status}: ${fb.reasonCode}): ${fb.message}`);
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

function formatCompilerSummary(ctx: BuildExplainContext, verbose = false): void {
  for (const line of formatCompilerSummaryLines(ctx, verbose)) {
    console.log(line);
  }
}

export function explainCharacter(creature: Creature, options: ExplainCharacterOptions = {}) {
  const sheet = creature['sheet'];
  const label = options.label ?? (options.buildContext ? 'Build Character' : 'Character');

  console.log('='.repeat(80));
  console.log(` ${label}: ${creature.name} (Level ${creature.level} ${creature.base_class})`);
  console.log('='.repeat(80));

  console.log('\n--- Core ---');
  if (!options.buildContext || creature.is_monster) {
    console.log(`  Monster: ${creature.is_monster}`);
  }
  if (!options.buildContext || creature.elite) {
    console.log(`  Elite: ${creature.elite}`);
  }
  if (!options.buildContext || creature.monster_type) {
    console.log(`  Monster Type: ${creature.monster_type}`);
  }
  if (options.buildContext) {
    formatBuildMetadata(options.buildContext.spec);
  }

  // Attributes
  console.log('\n--- Attributes ---');
  for (const attr of ATTRIBUTE_NAMES) {
    const atCreation = Number(sheet.getPropertyValue(`${attr}_at_creation`) || 0);
    const levelScaling = Number(sheet.getPropertyValue(`${attr}_level_scaling`) || 0);
    const permMod = Number(sheet.getPropertyValue(`${attr}_permanent_modifier`) || 0);
    const total = Number(sheet.getPropertyValue(attr) || 0);
    console.log(
      `  ${attr.padEnd(14)}: ${total.toString().padStart(2)} (Creation: ${atCreation}, Level Scaling: ${levelScaling}, Perm Mod: ${permMod})`,
    );
  }

  // Power
  console.log('\n--- Power ---');
  const magPower = creature.magical_power;
  const magExp = sheet.getPropertyValue('magical_power_explanation') || '(none)';
  const magPermMod = Number(sheet.getPropertyValue('magical_power_permanent_modifier') || 0);
  const magAttunedMod = Number(sheet.getPropertyValue('magical_power_attuned_modifier') || 0);
  const magExtras = [
    ...(magPermMod !== 0 ? [`perm: ${formatSigned(magPermMod)}`] : []),
    ...(magAttunedMod !== 0 ? [`attuned: ${formatSigned(magAttunedMod)}`] : []),
  ];
  console.log(
    `  Magical Power  : ${magPower} [${magExp}]${magExtras.length > 0 ? ` (${magExtras.join(', ')})` : ''}`,
  );

  const munPower = creature.mundane_power;
  const munExp = sheet.getPropertyValue('mundane_power_explanation') || '(none)';
  const munPermMod = Number(sheet.getPropertyValue('mundane_power_permanent_modifier') || 0);
  const munAttunedMod = Number(sheet.getPropertyValue('mundane_power_attuned_modifier') || 0);
  const munExtras = [
    ...(munPermMod !== 0 ? [`perm: ${formatSigned(munPermMod)}`] : []),
    ...(munAttunedMod !== 0 ? [`attuned: ${formatSigned(munAttunedMod)}`] : []),
  ];
  console.log(
    `  Mundane Power  : ${munPower} [${munExp}]${munExtras.length > 0 ? ` (${munExtras.join(', ')})` : ''}`,
  );

  // Defenses
  console.log('\n--- Defenses ---');
  console.log(
    `  Armor Defense  : ${creature.armor_defense} [${creature.armor_defense_explanation}]`,
  );
  console.log(`  Brawn Defense  : ${creature.brawn} [${creature.brawn_explanation}]`);
  console.log(`  Fortitude      : ${creature.fortitude} [${creature.fortitude_explanation}]`);
  console.log(`  Mental Defense : ${creature.mental} [${creature.mental_explanation}]`);
  console.log(`  Reflex Defense : ${creature.reflex} [${creature.reflex_explanation}]`);

  // Hit Points, Durability & Resources
  console.log('\n--- Durability, HP & Resources ---');
  console.log(`  Durability     : ${creature.explainProperty('durability')}`);
  console.log(`  Hit Points     : ${creature.explainProperty('hit_points')}`);
  console.log(`  Injury Point   : ${creature.explainProperty('injury_point')}`);
  console.log(`  Max Stamina    : ${creature.explainProperty('maximum_stamina')}`);
  console.log(`  Attunement Pts : ${creature.explainProperty('attunement_points')}`);
  console.log(`  Speed          : ${creature.explainProperty('speed')}`);
  if (creature.vital_rolls !== 0) {
    console.log(`  Vital Rolls    : ${creature.explainProperty('vital_rolls')}`);
  }

  // Accuracy & Rank
  console.log('\n--- Core Accuracy & Rank ---');
  console.log(`  Base Accuracy      : ${creature.explainProperty('accuracy')}`);
  console.log(`  Brawling Accuracy  : ${creature.explainProperty('brawling_accuracy')}`);
  if (creature.accuracy_with_strikes !== 0) {
    console.log(`  Strike Accuracy    : ${creature.explainProperty('accuracy_with_strikes')}`);
  }
  console.log(`  Weapon Dice Incr.  : ${creature.explainProperty('weapon_dice_increment')}`);
  console.log(`  Character Rank     : ${creature.calculateRank()}`);

  // Attack Accuracy & Damage
  console.log('\n--- Attack Accuracy & Damage ---');
  if (options.buildContext?.snapshot) {
    for (const line of formatSnapshotActions(
      options.buildContext.snapshot,
      options.buildContext.augmentMetadata,
    )) {
      console.log(line);
    }
    for (const line of formatActionAiPreviewLines(options.buildContext.snapshot)) {
      console.log(line);
    }
  } else {
    explainCreatureAttacks(creature);
  }

  const verbose = Boolean(options.verbose);
  if (options.buildContext && verbose) {
    formatSnapshotAbilities(options.buildContext.spec);
  }

  // Repeating Custom Modifiers (verbose only for builds; always shown for stock characters)
  if (!options.buildContext || verbose) {
    console.log('\n--- Repeating Modifier Rows Registered On Sheet ---');
    const emptySections: string[] = [];
    for (const modType of ['permanent', 'attuned', 'legacy', 'temporary'] as const) {
      const section = `repeating_${modType}modifiers`;
      const repSection = sheet.getRepeatingSection(section);
      const rowIds = repSection.getRowIds();
      if (rowIds.length === 0) {
        emptySections.push(section);
        continue;
      }
      const emptyNames: string[] = [];
      const activeLines: string[] = [];
      for (const rowId of rowIds) {
        const name = String(repSection.getRowValue(rowId, 'name') ?? '');
        const isActive = repSection.getRowValue(rowId, 'is_active');
        const effects: string[] = [];
        for (let i = 0; i < 3; i++) {
          const stat = repSection.getRowValue(rowId, `statistic${i}`);
          const val = repSection.getRowValue(rowId, `value${i}`);
          if (stat) {
            effects.push(`${stat}: ${formatSigned(Number(val))}`);
          }
        }
        if (effects.length === 0 && options.buildContext) {
          emptyNames.push(name);
        } else {
          const activeStr = isActive !== undefined ? ` (is_active: ${isActive})` : '';
          activeLines.push(`    - Row ${rowId}: "${name}"${activeStr} -> [${effects.join(', ')}]`);
        }
      }
      console.log(`  [${section}] (${rowIds.length} row(s)):`);
      for (const line of activeLines) {
        console.log(line);
      }
      if (emptyNames.length > 0) {
        console.log(
          `    - (${emptyNames.length} empty trait/marker row(s): ${emptyNames.join(', ')})`,
        );
      }
    }
    if (emptySections.length > 0 && options.buildContext) {
      console.log(`  Empty sections: ${emptySections.join(', ')}`);
    }
  }

  // Only emit custom modifier warning when unprocessed magical_power rows exist.
  const permSection = sheet.getRepeatingSection('repeating_permanentmodifiers');
  const hasMagPowerPermRow = permSection.getRowIds().some((rowId) => {
    for (let i = 0; i < 3; i++) {
      if (permSection.getRowValue(rowId, `statistic${i}`) === 'magical_power') {
        return true;
      }
    }
    return false;
  });
  if (magPermMod === 0 && hasMagPowerPermRow) {
    console.log('\n--- Custom Modifier Status ---');
    console.log(
      `  [!] Repeating permanent modifiers affecting magical_power are present in sheet rows, but magical_power_permanent_modifier is 0.`,
    );
    console.log(
      `      Cause: handleCustomModifiers() does not run on 'sheet:opened', and modifiers were added before event listeners attached.`,
    );
  }

  function formatSnapshotWeapons(snapshot: CombatantSnapshot): void {
    console.log('\n--- Snapshot Weapons & Strikes ---');
    const mundaneBonus = snapshot.mundaneNonProjectileAccuracy ?? 0;
    console.log(
      `  baseAccuracy=${snapshot.baseAccuracy}, brawlingAccuracy=${snapshot.brawlingAccuracy}, strikeAccuracyBonus=${snapshot.strikeAccuracyBonus}, mundaneNonProjectileAccuracy=${mundaneBonus >= 0 ? `+${mundaneBonus}` : mundaneBonus}`,
    );
    if (snapshot.weapons.length === 0) {
      console.log('  (none)');
      return;
    }
    for (const weapon of snapshot.weapons) {
      const effectiveStrike =
        snapshot.baseAccuracy + weapon.accuracy + snapshot.strikeAccuracyBonus + mundaneBonus;
      console.log(
        `  - ${weapon.name}: damage=${weapon.damageDice.toString()}, weaponAccuracy=${weapon.accuracy >= 0 ? `+${weapon.accuracy}` : weapon.accuracy}, effectiveStrikeAccuracy=${effectiveStrike >= 0 ? `+${effectiveStrike}` : effectiveStrike}`,
      );
    }
  }

  if (options.buildContext) {
    const hasSnapshot = Boolean(options.buildContext.spec.sheetSnapshot?.derivedStats);
    if (options.buildContext.snapshot) {
      formatSnapshotWeapons(options.buildContext.snapshot);
    }
    if (verbose) {
      formatSnapshotModifiers(options.buildContext.spec);
    }
    formatBuildDiagnostics(options.buildContext.diagnostics, hasSnapshot, verbose);
    formatParityDiffs(creature, options.buildContext.spec, options.buildContext.parityDiffs);
    formatCompilerSummary(options.buildContext, verbose);
  }

  console.log('='.repeat(80) + '\n');
}

export function explainBuildFile(
  buildPath: string,
  options: { combatState?: BuildCombatState; verbose?: boolean } = {},
): void {
  const combatState = options.combatState ?? 'in_combat';
  const entry = readBuildFile(buildPath, { throwOnError: false });

  if (!entry.spec) {
    console.error(`Failed to parse build file "${entry.filePath}":`);
    formatBuildDiagnostics(entry.diagnostics, false, Boolean(options.verbose));
    process.exit(1);
  }

  withLoadedBuild(
    entry.spec,
    {
      actionMode: 'fallback',
      combatState,
      throwOnError: false,
      initialDiagnostics: entry.diagnostics,
    },
    ({ creature, loaded, compiled }) => {
      explainCharacter(creature, {
        label: `Compiled Build Character (${combatState})`,
        verbose: Boolean(options.verbose),
        buildContext: {
          spec: loaded.spec,
          diagnostics: loaded.diagnostics,
          parityDiffs: loaded.parityDiffs,
          snapshot: loaded.snapshot,
          augmentMetadata: loaded.augmentMetadata,
          compiled,
          combatState,
        },
      });
    },
  );
}

async function main() {
  cli
    .option('-b, --build <path>', 'Path to a character build JSON file (e.g. custom/sevrin.json)')
    .option(
      '--combat-state <state>',
      'Combat state for build evaluation (baseline or in_combat)',
      'baseline',
    )
    .option(
      '-v, --verbose',
      'Show verbose raw snapshot, modifier, diagnostic, and compiler details',
    )
    .option('-c, --character <name>', 'Stock character name (e.g. "Sorcerer 4" or "Fighter 1")')
    .option('--class <string>', 'Filter stock character by class (e.g. "sorcerer")', 'sorcerer')
    .option('-l, --level <number>', 'Filter stock character by level (e.g. 4)', (val) =>
      parseInt(val, 10),
    )
    .parse(process.argv);

  if (cli.build) {
    const rawState = String(cli.combatState ?? 'baseline').trim();
    if (rawState !== 'baseline' && rawState !== 'in_combat') {
      console.error(`Invalid --combat-state "${rawState}". Expected "baseline" or "in_combat".`);
      process.exit(1);
    }
    explainBuildFile(cli.build, {
      combatState: rawState,
      verbose: Boolean(cli.verbose),
    });
    return;
  }

  const stock = new StockCharacters();
  stock.addAllCharacters();

  let targetName: string;
  if (cli.character) {
    targetName = cli.character;
  } else if (cli.level !== undefined) {
    const className = cli.class.charAt(0).toUpperCase() + cli.class.slice(1).toLowerCase();
    targetName = `${className} ${cli.level}`;
  } else {
    cli.help();
    return;
  }

  const creature = stock.getCharacter(targetName);
  if (!creature) {
    console.error(`Character "${targetName}" not found in stock characters.`);
    process.exit(1);
  }

  explainCharacter(creature, { label: 'Stock Character' });
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
