import { Creature } from '@src/character_sheet/creature';
import {
  createCharacterSheet,
  deleteCharacterSheet,
} from '@src/character_sheet/current_character_sheet';
import { applyArchetypeActiveAbilities } from '@src/classes/archetypes/apply_archetypes';
import { buildSnapshotForCreature } from '@src/combat/combat_scenario';
import type { MonsterWeapon } from '@src/monsters/weapons';
import { ARCHETYPE_REGISTRY } from './archetype_registry';
import {
  lookupManeuverCanonicalName,
  lookupSpellCanonicalName,
  normalizeBuildSpec,
} from './build_normalizer';
import { diffSheetSnapshot } from './build_parity';
import type {
  BuildDiagnostic,
  CharacterBuildSpec,
  CreaturePassiveMod,
  LoadedBuild,
  SnapshotPassiveMod,
} from './build_spec_types';
import { assertValidBuildSpec, validateBuildSpec } from './build_validator';
import { applySnapshotPassives, applyStaticPassivesToCreature } from './static_passives';

export interface LoadBuildOptions {
  teamName?: string;
  throwOnError?: boolean;
  strict?: boolean;
  creaturePassives?: readonly CreaturePassiveMod[];
  snapshotPassives?: readonly SnapshotPassiveMod[];
}

let stagingCounter = 0;

function nextStagingSheetId(): string {
  stagingCounter += 1;
  return `__build_loader_${stagingCounter}`;
}

/**
 * Normalizes, validates, compiles on an isolated staging CharacterSheet, and snapshots a build spec.
 */
export function loadBuildSpec(raw: unknown, options: LoadBuildOptions = {}): LoadedBuild {
  const teamName = options.teamName ?? 'Party';
  const throwOnError = options.throwOnError ?? true;
  const strict = options.strict ?? false;

  const normalized = normalizeBuildSpec(raw);
  const { spec, diagnostics } = validateBuildSpec(normalized);

  if (!spec) {
    assertValidBuildSpec(diagnostics, strict);
    throw new Error('Invalid build spec: validation returned no compiled spec.');
  }

  if (throwOnError) {
    assertValidBuildSpec(diagnostics, strict);
  }

  const stagingId = nextStagingSheetId();
  try {
    const sheet = createCharacterSheet(stagingId);
    const creature = new Creature(sheet);
    creature.setProperties({ name: spec.name });

    creature.setRequiredProperties({
      alignment: spec.identity.alignment ?? 'neutral',
      base_class: spec.identity.baseClass,
      elite: Boolean(spec.identity.elite),
      creature_origin: spec.identity.origin ?? 'natural',
      creature_types: spec.identity.creatureTypes ?? ['humanoid'],
      level: spec.identity.level,
      size: spec.identity.size,
    });

    creature.setBaseAttributes([
      spec.baseAttributes.strength,
      spec.baseAttributes.dexterity,
      spec.baseAttributes.constitution,
      spec.baseAttributes.intelligence,
      spec.baseAttributes.perception,
      spec.baseAttributes.willpower,
    ]);

    const scalingProps: Record<string, number> = {};
    for (const [attr, value] of Object.entries(spec.attributeScaling)) {
      if (value !== undefined) {
        scalingProps[`${attr}_level_scaling`] = value;
      }
    }
    if (Object.keys(scalingProps).length > 0) {
      creature.setProperties(scalingProps);
    }

    if (spec.equipment.bodyArmor || spec.equipment.shield) {
      const armorOpts = {
        bodyArmor: spec.equipment.bodyArmor,
        shield: spec.equipment.shield,
      };
      creature.setEquippedArmorName(armorOpts);
      creature.setEquippedArmorEffects(armorOpts);
    }

    const addedWeapons = new Set<string>();
    for (const weapon of spec.equipment.weapons) {
      creature.addWeapon(weapon as MonsterWeapon);
      addedWeapons.add(weapon.toLowerCase());
    }
    // Keep weaponMult weapons visible to buildWeaponSnapshots() when equipment.weapons is non-empty.
    if (spec.equipment.weapons.length > 0 && spec.equipment.weaponMults) {
      for (const weapon of spec.equipment.weaponMults) {
        if (!addedWeapons.has(weapon.toLowerCase())) {
          creature.addWeapon(weapon as MonsterWeapon);
          addedWeapons.add(weapon.toLowerCase());
        }
      }
    }

    // Apply passive archetype modifiers first, clear hardcoded sample abilities,
    // then re-apply canonical archetype active abilities.
    const activeArchetypes = spec.archetypes.filter(
      (
        choice,
      ): choice is {
        archetype: Exclude<typeof choice.archetype, 'Blank'>;
        rank: number;
      } => choice.archetype !== 'Blank' && choice.rank >= 1,
    );
    for (const choice of activeArchetypes) {
      ARCHETYPE_REGISTRY[choice.archetype].applyModifiers(creature, choice.rank);
    }

    creature.resetActiveAbilities();

    for (const choice of activeArchetypes) {
      applyArchetypeActiveAbilities(
        creature,
        ARCHETYPE_REGISTRY[choice.archetype].getRankAbilities(),
        choice.rank,
      );
    }

    if (spec.identity.elite === true) {
      creature.addManeuver('Elite Cleanse');
    }

    for (const weapon of spec.equipment.weaponMults ?? []) {
      creature.addWeaponMult(weapon as MonsterWeapon);
    }
    for (const maneuver of spec.abilities.maneuvers) {
      creature.addManeuver(lookupManeuverCanonicalName(maneuver) ?? maneuver);
    }
    for (const spell of spec.abilities.spells) {
      creature.addSpell(lookupSpellCanonicalName(spell) ?? spell);
    }

    if (options.creaturePassives && options.creaturePassives.length > 0) {
      applyStaticPassivesToCreature(creature, options.creaturePassives);
    }

    sheet.triggerRecalculation();

    const activeAttunementCost = (spec.equipment.attunements ?? [])
      .filter((entry) => entry.active)
      .reduce((sum, entry) => sum + (entry.deep ? 2 : 1), 0);
    const maxAttunements = creature.attunement_points || 0;
    if (activeAttunementCost > maxAttunements) {
      const overflowDiagnostic: BuildDiagnostic = {
        severity: 'error',
        code: 'ATTUNEMENT_OVERFLOW',
        path: 'equipment.attunements',
        message: `Active attunement cost (${activeAttunementCost}) exceeds attunement points (${maxAttunements}).`,
      };
      diagnostics.push(overflowDiagnostic);
    }

    let snapshot = buildSnapshotForCreature(creature, teamName, spec.simHints);
    if (options.snapshotPassives && options.snapshotPassives.length > 0) {
      snapshot = applySnapshotPassives(snapshot, options.snapshotPassives);
    }
    const { parityDiffs, diagnostics: parityDiagnostics } = diffSheetSnapshot(
      creature,
      spec.sheetSnapshot,
    );
    diagnostics.push(...parityDiagnostics);

    if (throwOnError) {
      assertValidBuildSpec(diagnostics, strict);
    }

    return {
      spec: spec as CharacterBuildSpec,
      snapshot,
      diagnostics,
      parityDiffs,
    };
  } finally {
    deleteCharacterSheet(stagingId);
  }
}
