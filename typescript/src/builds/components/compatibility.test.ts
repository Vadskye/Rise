import { describe, expect, it } from 'vitest';
import { composeBuildSpec } from './compose';
import { checkBuildComponentCompatibility } from './compatibility';

describe('build component compatibility checks', () => {
  it('emits no warnings for a standard matching fighter build', () => {
    const spec = composeBuildSpec({ baseClass: 'fighter', level: 11 });
    const warnings = checkBuildComponentCompatibility(spec);
    expect(warnings).toEqual([]);
  });

  it('warns on cross-class archetype mismatch without throwing', () => {
    const spec = composeBuildSpec({
      baseClass: 'fighter',
      level: 11,
      archetypes: ['WizardArcaneMagic'],
    });
    const warnings = checkBuildComponentCompatibility(spec);
    expect(
      warnings.some(
        (w) =>
          w.severity === 'warning' &&
          w.code === 'COMPONENT_COMPATIBILITY_WARNING' &&
          w.path === 'archetypes[0].archetype',
      ),
    ).toBe(true);
  });

  it('warns when a shield is paired with a Heavy weapon', () => {
    const spec = composeBuildSpec({
      baseClass: 'fighter',
      level: 11,
      shield: 'medium',
      weapons: ['greataxe'],
    });
    const warnings = checkBuildComponentCompatibility(spec);
    expect(
      warnings.some(
        (w) =>
          w.code === 'COMPONENT_COMPATIBILITY_WARNING' &&
          w.path === 'equipment.weapons[0]' &&
          /heavy/i.test(w.message),
      ),
    ).toBe(true);
  });

  it('warns when spells are equipped without any casting archetype', () => {
    const spec = composeBuildSpec({
      baseClass: 'fighter',
      level: 11,
      abilities: 'generic_spells',
    });
    const warnings = checkBuildComponentCompatibility(spec, { abilities: 'generic_spells' });
    expect(
      warnings.some(
        (w) =>
          w.code === 'COMPONENT_COMPATIBILITY_WARNING' &&
          w.path === 'abilities.spells' &&
          /casting archetype/i.test(w.message),
      ),
    ).toBe(true);
  });

  it('does not warn on a wizard with generic_spells', () => {
    const spec = composeBuildSpec({
      baseClass: 'wizard',
      level: 11,
      abilities: 'generic_spells',
    });
    const warnings = checkBuildComponentCompatibility(spec);
    expect(warnings).toEqual([]);
  });
});
