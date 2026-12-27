/**
 * Adapter translating pure weapon special material IR (`CompiledMaterialIR`) and
 * archetype augment IR (`CompiledAugmentIR`) into isolated per-`weaponIndex`
 * snapshot modifiers, embedded actions, and `onAttackRoll` attribution hooks.
 */

import { allCombatStyles } from '@src/abilities/combat_styles';
import { allMysticSpheres } from '@src/abilities/mystic_spheres';
import type {
  AttackActionSpec,
  CombatActionSpec,
  CombatHookEntry,
  CombatantSnapshot,
  WeaponSnapshot,
} from '@src/combat/combat_types';
import type { BuildMaterialEntry } from '@src/compiler/compile_build';
import { buildAugmentUnitKey, splitParheadSections } from '@src/compiler/frontends';
import {
  resolveManeuverAugmentDelta,
  resolveSpellAugmentDelta,
} from '@src/compiler/lower/augment_lower';
import type { CompiledAugmentIR, CompiledMaterialIR } from '@src/compiler/lower/ir';
import type { IntermediateUnit } from '@src/compiler/types';
import { ARCHETYPE_REGISTRY } from './archetype_registry';
import type { BuildAugmentEntry, CharacterBuildSpec, SnapshotPassiveMod } from './build_spec_types';
import { lookupDragonType, lookupMaterial } from './material_augment_validator';
import { applySnapshotPassives } from './static_passives';

export interface MaterialActionTranslateContext {
  readonly magicalPower: number;
  readonly mundanePower: number;
  readonly defaultRank: AttackActionSpec['rank'];
}

export interface MaterialWeaponMetadata {
  readonly weaponIndex: number;
  readonly materialId: string;
  readonly name: string;
  readonly dragonType?: string;
  readonly elementTag?: string;
  readonly doubleObjectDamage?: boolean;
  readonly vulnerabilityMaterial?: 'cold iron' | 'silver';
  readonly minStrNormal?: number;
  readonly minStrHeavy?: number;
}

export interface AugmentRuntimeMetadata {
  readonly augment: string;
  readonly targetAbility: string;
  readonly targetKind: 'maneuver' | 'spell';
  readonly deferred: boolean;
  readonly briefAllDefensesDelta?: number;
  readonly excessRank?: number;
  readonly archetypeRank?: number;
}

const DEFERRED_CONDITIONS = new Set([
  'attacked_self_since_last_turn',
  'not_attacked_since_start_of_last_turn',
  'grounded_caster',
]);

let abilityRankCache: {
  maneuvers: Map<string, number>;
  spells: Map<string, number>;
} | null = null;

function ensureAbilityRankCache(): {
  maneuvers: Map<string, number>;
  spells: Map<string, number>;
} {
  if (!abilityRankCache) {
    const maneuvers = new Map<string, number>();
    for (const style of allCombatStyles) {
      for (const m of style.maneuvers) {
        const key = m.name.toLowerCase();
        if (!maneuvers.has(key)) {
          maneuvers.set(key, m.rank);
        }
      }
    }
    const spells = new Map<string, number>();
    for (const sphere of allMysticSpheres) {
      for (const s of sphere.spells) {
        const key = s.name.toLowerCase();
        if (!spells.has(key)) {
          spells.set(key, s.rank);
        }
      }
      if (sphere.cantrips) {
        for (const c of sphere.cantrips) {
          const key = c.name.toLowerCase();
          if (!spells.has(key)) {
            spells.set(key, 0);
          }
        }
      }
    }
    abilityRankCache = { maneuvers, spells };
  }
  return abilityRankCache;
}

/**
 * Resolves `spec.equipment.specialMaterials` entries against locked
 * `MATERIALS_DATA` / `DRAGON_TYPES_DATA` records for `compileBuildUnits`.
 */
export function extractMaterialEntries(spec: CharacterBuildSpec): BuildMaterialEntry[] {
  const entries: BuildMaterialEntry[] = [];
  for (const raw of spec.equipment.specialMaterials ?? []) {
    const record = lookupMaterial(raw.material);
    if (!record) {
      continue;
    }
    const dragonType = raw.dragonType ? (lookupDragonType(raw.dragonType) ?? undefined) : undefined;
    entries.push({ record, ...(dragonType ? { dragonType } : {}) });
  }
  return entries;
}

/**
 * Extracts active `\parhead` augment `IntermediateUnit[]` referenced by
 * `spec.abilities.augments`, using `splitParheadSections` and PascalCase
 * `archetypeId` keys matching `audit_rules.ts`.
 */
export function extractAugmentUnits(spec: CharacterBuildSpec): IntermediateUnit[] {
  const requested = spec.abilities.augments ?? [];
  if (requested.length === 0) {
    return [];
  }

  const wantedByName = new Map<string, BuildAugmentEntry[]>();
  for (const entry of requested) {
    const key = entry.augment.trim().toLowerCase();
    const list = wantedByName.get(key) ?? [];
    list.push(entry);
    wantedByName.set(key, list);
  }

  const units: IntermediateUnit[] = [];
  const seenUnitKeys = new Set<string>();

  for (const choice of spec.archetypes) {
    if (choice.archetype === 'Blank' || choice.rank < 1) {
      continue;
    }
    const archetypeId = choice.archetype;
    const registryEntry = ARCHETYPE_REGISTRY[archetypeId];
    for (const ability of registryEntry.getRankAbilities().filter((a) => a.rank <= choice.rank)) {
      for (const section of splitParheadSections(ability.description)) {
        if (!section.isAugment) {
          continue;
        }
        const entries = wantedByName.get(section.title.toLowerCase());
        if (!entries) {
          continue;
        }
        const matchesArchetype = entries.some(
          (entry) => !entry.archetype || entry.archetype === archetypeId,
        );
        if (!matchesArchetype) {
          continue;
        }
        const unitKey = buildAugmentUnitKey(archetypeId, section.title);
        if (seenUnitKeys.has(unitKey)) {
          continue;
        }
        seenUnitKeys.add(unitKey);
        units.push({
          corpus: 'augment',
          unitKey,
          name: section.title,
          rank: ability.rank,
          rawText: section.rawText,
          normalizedText: section.normalizedText,
          metadata: {
            archetypeId,
            parentFeature: ability.name,
            isAugment: true,
          },
        });
      }
    }
  }

  return units;
}

/**
 * Binds 0-based `weaponIndex` onto weapon/strike `AttackActionSpec` entries
 * that do not already carry one, isolating dual-wielded identical weapons.
 */
export function bindWeaponIndicesOnSnapshot(snapshot: CombatantSnapshot): CombatantSnapshot {
  if (snapshot.weapons.length === 0) {
    return snapshot;
  }

  const usedIndices = new Set<number>();
  let changed = false;
  const actions: CombatActionSpec[] = snapshot.actions.map((action) => {
    if (action.kind !== 'attack' || action.weaponIndex !== undefined) {
      if (action.kind === 'attack' && action.weaponIndex !== undefined) {
        usedIndices.add(action.weaponIndex);
      }
      return action;
    }
    if (action.sourceKind !== 'weapon' && !action.isStrike) {
      return action;
    }

    const actionLower = action.name.toLowerCase();
    let matchedIndex: number | undefined;
    let firstMatchingIndex: number | undefined;
    for (let i = 0; i < snapshot.weapons.length; i++) {
      const weaponLower = snapshot.weapons[i].name.toLowerCase();
      if (actionLower.includes(weaponLower)) {
        if (firstMatchingIndex === undefined) {
          firstMatchingIndex = i;
        }
        if (!usedIndices.has(i)) {
          matchedIndex = i;
          break;
        }
      }
    }

    const assigned = matchedIndex ?? firstMatchingIndex;
    if (assigned === undefined) {
      return action;
    }
    usedIndices.add(assigned);
    changed = true;
    return { ...action, weaponIndex: assigned };
  });

  return changed ? { ...snapshot, actions } : snapshot;
}

function collectMaterialTagFlips(
  material: CompiledMaterialIR,
  weapon: WeaponSnapshot,
  weaponIndex: number,
  sourceKey: string,
): SnapshotPassiveMod[] {
  const mods: SnapshotPassiveMod[] = [];
  for (const flip of material.tagFlips) {
    switch (flip.when) {
      case 'non_heavy':
        if (!weapon.isHeavy) {
          mods.push({ kind: 'weapon_tag', weaponIndex, addTag: flip.addTag });
        }
        break;
      case 'heavy':
        if (weapon.isHeavy) {
          mods.push({
            kind: 'weapon_tag',
            weaponIndex,
            removeTag: flip.removeTag,
            addTag: flip.addTag,
          });
        }
        break;
      case 'light':
        if (weapon.isLight) {
          mods.push({ kind: 'weapon_tag', weaponIndex, removeTag: flip.removeTag });
        }
        break;
      case 'non_heavy_non_projectile':
        if (!weapon.isHeavy && !weapon.isProjectile) {
          mods.push({ kind: 'weapon_tag', weaponIndex, addTag: flip.addTag });
        }
        break;
      case 'heavy_or_projectile':
        if (weapon.isHeavy || weapon.isProjectile) {
          mods.push({
            kind: 'strike_accuracy',
            weaponIndex,
            bonus: flip.accuracyDelta,
            sourceKey,
          });
        }
        break;
    }
  }
  return mods;
}

function matchesActionForWeaponIndex(
  action: CombatActionSpec,
  weapon: WeaponSnapshot,
  weaponIndex: number,
): action is AttackActionSpec {
  if (action.kind !== 'attack') {
    return false;
  }
  if (action.sourceKind !== 'weapon' && !action.isStrike) {
    return false;
  }
  if (action.weaponIndex !== undefined) {
    return action.weaponIndex === weaponIndex;
  }
  return action.name.toLowerCase().includes(weapon.name.toLowerCase());
}

/**
 * Applies compiled weapon special material IR onto a `CombatantSnapshot`
 * strictly isolated per `weaponIndex`.
 */
export function applyCompiledMaterialsToSnapshot(
  snapshot: CombatantSnapshot,
  spec: CharacterBuildSpec,
  compiledMaterials: readonly CompiledMaterialIR[],
  translateAction: (
    ir: NonNullable<CompiledMaterialIR['embeddedAction']>,
    ctx: MaterialActionTranslateContext,
  ) => CombatActionSpec,
  actionCtx: MaterialActionTranslateContext,
): { snapshot: CombatantSnapshot; metadata: MaterialWeaponMetadata[] } {
  const rawEntries = spec.equipment.specialMaterials ?? [];
  if (rawEntries.length === 0 || compiledMaterials.length === 0) {
    return { snapshot, metadata: [] };
  }

  const passiveMods: SnapshotPassiveMod[] = [];
  const hooksByWeaponIndex = new Map<number, CombatHookEntry[]>();
  const elementTagByWeaponIndex = new Map<number, string>();
  const embeddedActions: CombatActionSpec[] = [];
  const metadata: MaterialWeaponMetadata[] = [];

  for (let i = 0; i < rawEntries.length; i++) {
    const raw = rawEntries[i];
    const material =
      compiledMaterials.find(
        (m) =>
          m.materialId === raw.material.trim().toLowerCase() ||
          m.name.toLowerCase() === raw.material.trim().toLowerCase(),
      ) ?? compiledMaterials[i];
    if (!material) {
      continue;
    }

    const weaponIndex = raw.weaponIndex;
    const weapon = snapshot.weapons[weaponIndex];
    if (!weapon) {
      continue;
    }

    const sourceKey = `material:${weaponIndex}:${material.materialId}`;
    passiveMods.push(...collectMaterialTagFlips(material, weapon, weaponIndex, sourceKey));

    if (material.accuracyBonus !== undefined && material.accuracyBonus !== 0) {
      passiveMods.push({
        kind: 'strike_accuracy',
        weaponIndex,
        bonus: material.accuracyBonus,
        sourceKey,
      });
    }
    if (material.critAccuracyBonus !== undefined && material.critAccuracyBonus !== 0) {
      passiveMods.push({
        kind: 'crit_accuracy',
        weaponIndex,
        bonus: material.critAccuracyBonus,
        sourceKey,
      });
    }

    if (material.extraDamage) {
      const hook: CombatHookEntry = {
        trigger: 'onAttackRoll',
        effect:
          material.extraDamage.kind === 'flat'
            ? { kind: 'extra_damage', flat: material.extraDamage.value, source: 'material' }
            : { kind: 'extra_damage', dice: material.extraDamage.pool, source: 'material' },
      };
      const existing = hooksByWeaponIndex.get(weaponIndex) ?? [];
      existing.push(hook);
      hooksByWeaponIndex.set(weaponIndex, existing);
    }

    if (material.elementTag) {
      elementTagByWeaponIndex.set(weaponIndex, material.elementTag);
    }

    if (material.embeddedAction) {
      const translated = translateAction(material.embeddedAction, actionCtx);
      if (translated.kind === 'attack') {
        const nextTags = material.elementTag
          ? [
              ...new Set([
                ...translated.tags,
                material.elementTag as AttackActionSpec['tags'][number],
              ]),
            ]
          : translated.tags;
        embeddedActions.push({
          ...translated,
          weaponIndex,
          sourceKind: 'material',
          cannotDualStrike: true,
          cooldown: material.embeddedAction.cooldown ?? translated.cooldown,
          tags: nextTags,
        });
      } else {
        embeddedActions.push(translated);
      }
    }

    metadata.push({
      weaponIndex,
      materialId: material.materialId,
      name: material.name,
      ...(material.dragonType ? { dragonType: material.dragonType } : {}),
      ...(material.elementTag ? { elementTag: material.elementTag } : {}),
      ...(material.doubleObjectDamage !== undefined
        ? { doubleObjectDamage: material.doubleObjectDamage }
        : {}),
      ...(material.vulnerabilityMaterial
        ? { vulnerabilityMaterial: material.vulnerabilityMaterial }
        : {}),
      ...(material.minStrNormal !== undefined ? { minStrNormal: material.minStrNormal } : {}),
      ...(material.minStrHeavy !== undefined ? { minStrHeavy: material.minStrHeavy } : {}),
    });
  }

  let updated = passiveMods.length > 0 ? applySnapshotPassives(snapshot, passiveMods) : snapshot;

  if (
    hooksByWeaponIndex.size > 0 ||
    elementTagByWeaponIndex.size > 0 ||
    embeddedActions.length > 0
  ) {
    const actions: CombatActionSpec[] = updated.actions.map((action) => {
      if (action.kind !== 'attack') {
        return action;
      }
      let nextAction: AttackActionSpec = action;
      for (const [weaponIndex, hooks] of hooksByWeaponIndex.entries()) {
        const weapon = updated.weapons[weaponIndex];
        if (weapon && matchesActionForWeaponIndex(nextAction, weapon, weaponIndex)) {
          nextAction = { ...nextAction, hooks: [...nextAction.hooks, ...hooks] };
        }
      }
      for (const [weaponIndex, elementTag] of elementTagByWeaponIndex.entries()) {
        const weapon = updated.weapons[weaponIndex];
        if (weapon && matchesActionForWeaponIndex(nextAction, weapon, weaponIndex)) {
          const tag = elementTag as AttackActionSpec['tags'][number];
          if (!nextAction.tags.includes(tag)) {
            nextAction = { ...nextAction, tags: [...nextAction.tags, tag] };
          }
        }
      }
      return nextAction;
    });

    actions.push(...embeddedActions);
    updated = { ...updated, actions };
  }

  return { snapshot: updated, metadata };
}

function getArchetypeIdFromUnitKey(unitKey: string): string | undefined {
  if (!unitKey.startsWith('augment:')) {
    return undefined;
  }
  const rest = unitKey.slice('augment:'.length);
  const sep = rest.indexOf(':');
  return sep === -1 ? undefined : rest.slice(0, sep);
}

function findMatchingAugmentIr(
  entry: BuildAugmentEntry,
  compiledAugments: readonly CompiledAugmentIR[],
): CompiledAugmentIR | undefined {
  const nameLower = entry.augment.trim().toLowerCase();
  if (entry.archetype) {
    const exact = compiledAugments.find(
      (ir) =>
        ir.name.toLowerCase() === nameLower &&
        getArchetypeIdFromUnitKey(ir.unitKey) === entry.archetype,
    );
    if (exact) {
      return exact;
    }
  }
  return compiledAugments.find((ir) => ir.name.toLowerCase() === nameLower);
}

function getArchetypeRank(
  spec: CharacterBuildSpec,
  entry: BuildAugmentEntry,
  ir: CompiledAugmentIR,
): number {
  const targetId = entry.archetype ?? getArchetypeIdFromUnitKey(ir.unitKey);
  if (targetId) {
    const choice = spec.archetypes.find((a) => a.archetype === targetId);
    if (choice) {
      return choice.rank;
    }
  }
  return spec.archetypes.reduce((max, choice) => Math.max(max, choice.rank), 0);
}

function isDeferredManeuverAugment(
  ir: Extract<CompiledAugmentIR, { targetKind: 'maneuver' }>,
): boolean {
  if (ir.condition && DEFERRED_CONDITIONS.has(ir.condition.kind)) {
    return true;
  }
  if (ir.effects.some((e) => e.kind === 'spellfused_reactive_spell')) {
    return true;
  }
  if (ir.effects.length > 0 && ir.effects.every((e) => e.kind === 'walk_feet_per_excess')) {
    return true;
  }
  return false;
}

function isDeferredSpellAugment(ir: Extract<CompiledAugmentIR, { targetKind: 'spell' }>): boolean {
  return Boolean(ir.condition && DEFERRED_CONDITIONS.has(ir.condition.kind));
}

/**
 * Applies direct compiled augment modifiers (`onAttackRoll` `extra_damage` hooks
 * with `source: 'augment'`, accuracy, `damageMultiplier`, `extraStrike`,
 * `rangeStepDelta`, `areaStepDelta`, `forceConeArea`, `powerAttrOverride`).
 * Deferred conditional effects (`Counter`, `Ambush`, `Mobile`, `Grounded Spell`,
 * `Spellfused Maneuver`) are preserved strictly as metadata.
 */
export function applyCompiledAugmentsToSnapshot(
  snapshot: CombatantSnapshot,
  spec: CharacterBuildSpec,
  compiledAugments: readonly CompiledAugmentIR[],
): { snapshot: CombatantSnapshot; metadata: AugmentRuntimeMetadata[] } {
  const entries = spec.abilities.augments ?? [];
  if (entries.length === 0 || compiledAugments.length === 0) {
    return { snapshot, metadata: [] };
  }

  const ranks = ensureAbilityRankCache();
  const actions: CombatActionSpec[] = snapshot.actions.map((action) => ({ ...action }));
  const metadata: AugmentRuntimeMetadata[] = [];

  for (const entry of entries) {
    const ir = findMatchingAugmentIr(entry, compiledAugments);
    if (!ir) {
      continue;
    }

    const targetLower = entry.targetAbility.trim().toLowerCase();
    const archetypeRank = getArchetypeRank(spec, entry, ir);

    if (ir.targetKind === 'maneuver') {
      const abilityRank = ranks.maneuvers.get(targetLower) ?? 0;
      const excessRank = entry.excessRank ?? Math.max(0, archetypeRank - abilityRank);
      const delta = resolveManeuverAugmentDelta(ir, excessRank);
      const deferred = isDeferredManeuverAugment(ir);

      metadata.push({
        augment: ir.name,
        targetAbility: entry.targetAbility,
        targetKind: 'maneuver',
        deferred,
        excessRank,
        archetypeRank,
        ...(delta.briefAllDefensesDelta > 0
          ? { briefAllDefensesDelta: delta.briefAllDefensesDelta }
          : {}),
      });

      if (deferred) {
        continue;
      }

      for (let i = 0; i < actions.length; i++) {
        const action = actions[i];
        if (action.kind !== 'attack' || action.name.trim().toLowerCase() !== targetLower) {
          continue;
        }
        const nextHooks = [...action.hooks];
        const flatBonus = delta.extraDamageBonus + delta.extraDamagePerStrike;
        if (flatBonus !== 0) {
          nextHooks.push({
            trigger: 'onAttackRoll',
            effect: { kind: 'extra_damage', flat: flatBonus, source: 'augment' },
          });
        }
        actions[i] = {
          ...action,
          accuracyModifier: action.accuracyModifier + delta.accuracyBonus,
          globalMultiplier: action.globalMultiplier * delta.damageMultiplier,
          ...(delta.extraStrikes > 0
            ? { strikeCount: (action.strikeCount ?? 1) + delta.extraStrikes }
            : {}),
          hooks: nextHooks,
        };
      }
      continue;
    }

    const delta = resolveSpellAugmentDelta(ir, archetypeRank);
    const deferred = isDeferredSpellAugment(ir);
    metadata.push({
      augment: ir.name,
      targetAbility: entry.targetAbility,
      targetKind: 'spell',
      deferred,
      archetypeRank,
    });

    if (deferred) {
      continue;
    }

    for (let i = 0; i < actions.length; i++) {
      const action = actions[i];
      if (action.kind !== 'attack' || action.name.trim().toLowerCase() !== targetLower) {
        continue;
      }
      const nextHooks = [...action.hooks];
      if (delta.extraDamageBonus !== 0) {
        nextHooks.push({
          trigger: 'onAttackRoll',
          effect: { kind: 'extra_damage', flat: delta.extraDamageBonus, source: 'augment' },
        });
      }
      actions[i] = {
        ...action,
        accuracyModifier: action.accuracyModifier + delta.accuracyBonus,
        ...(delta.rangeStepDelta !== 0
          ? { rangeStepDelta: (action.rangeStepDelta ?? 0) + delta.rangeStepDelta }
          : {}),
        ...(delta.areaStepDelta !== 0
          ? { areaStepDelta: (action.areaStepDelta ?? 0) + delta.areaStepDelta }
          : {}),
        ...(delta.forceConeArea ? { forceConeArea: true } : {}),
        ...(delta.powerAttrOverride ? { powerAttrOverride: delta.powerAttrOverride } : {}),
        hooks: nextHooks,
      };
    }
  }

  return { snapshot: { ...snapshot, actions }, metadata };
}
