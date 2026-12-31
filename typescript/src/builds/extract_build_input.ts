import { allCombatStyles } from '@src/abilities/combat_styles';
import { allMysticSpheres } from '@src/abilities/mystic_spheres';
import type { BuildCompileInput } from '@src/compiler/compile_build';
import { ESCAPE_HATCH_REGISTRY } from '@src/compiler/escape_hatches';
import { extractAbilityUnit, extractFeatUnits } from '@src/compiler/frontends';
import { buildAbilityIndex } from '@src/compiler/resolve_functions_like';
import type { IntermediateUnit } from '@src/compiler/types';
import { FEATS_DATA } from '@src/generated/feats.generated';
import type { CharacterBuildSpec } from './build_spec_types';
import { extractAugmentUnits, extractMaterialEntries } from './material_augment_adapter';
import { extractActiveArchetypeUnits } from './passive_mod_translator';

/**
 * Extracts active-at-build-rank/level archetype, feat, and active-ability units
 * for a validated `CharacterBuildSpec`, ready to pass into `compileBuildUnits`.
 */
export function extractBuildCompileInput(spec: CharacterBuildSpec): BuildCompileInput {
  const archetypeUnits = extractActiveArchetypeUnits(spec.archetypes);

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
