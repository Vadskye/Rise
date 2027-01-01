import type {
  BuildDiagnostic,
  CharacterBuildSpec,
  NormalizedBuildDraft,
} from '@src/builds/build_spec_types';
import { getArchetypeClass, isArchetypeMagical } from '@src/classes/archetypes';
import { isHeavyWeapon } from '@src/monsters/weapons';
import type { BuildComponentSelection } from './types';

function formatClassNameForComparison(baseClass: string): string {
  return baseClass.trim().toLowerCase();
}

/**
 * Checks a composed or normalized build spec for non-blocking cross-class
 * compatibility issues and emits `'COMPONENT_COMPATIBILITY_WARNING'` diagnostics.
 */
export function checkBuildComponentCompatibility(
  spec: Pick<
    CharacterBuildSpec | NormalizedBuildDraft,
    'identity' | 'archetypes' | 'equipment' | 'abilities'
  >,
  selection?: Partial<BuildComponentSelection>,
): BuildDiagnostic[] {
  const diagnostics: BuildDiagnostic[] = [];
  const baseClassLower = formatClassNameForComparison(spec.identity.baseClass);

  // 1. Archetype class mismatch
  for (let i = 0; i < spec.archetypes.length; i++) {
    const choice = spec.archetypes[i];
    if (choice.archetype === 'Blank') {
      continue;
    }
    const archClass = getArchetypeClass(choice.archetype).toLowerCase();
    if (archClass !== baseClassLower) {
      diagnostics.push({
        severity: 'warning',
        code: 'COMPONENT_COMPATIBILITY_WARNING',
        path: `archetypes[${i}].archetype`,
        message: `Archetype '${choice.archetype}' belongs to class '${archClass}', not '${baseClassLower}'.`,
      });
    }
  }

  // 2. Shield paired with a Heavy (two-handed) weapon
  if (spec.equipment.shield) {
    for (let i = 0; i < spec.equipment.weapons.length; i++) {
      const weapon = spec.equipment.weapons[i];
      if (isHeavyWeapon(weapon)) {
        diagnostics.push({
          severity: 'warning',
          code: 'COMPONENT_COMPATIBILITY_WARNING',
          path: `equipment.weapons[${i}]`,
          message: `Shield '${spec.equipment.shield}' is equipped alongside two-handed/heavy weapon '${weapon}'.`,
        });
      }
    }
  }

  // 3. Spell loadout without any casting archetype
  const hasSpells = spec.abilities.spells.length > 0;
  const hasCastingArchetype = spec.archetypes.some(
    (choice) => choice.archetype !== 'Blank' && isArchetypeMagical(choice.archetype),
  );
  if (hasSpells && !hasCastingArchetype) {
    diagnostics.push({
      severity: 'warning',
      code: 'COMPONENT_COMPATIBILITY_WARNING',
      path: 'abilities.spells',
      message: `Build includes ${spec.abilities.spells.length} spell(s)${selection?.abilities ? ` (source '${selection.abilities}')` : ''} without any casting archetype.`,
    });
  }

  return diagnostics;
}
