import { describe, expect, it } from 'vitest';
import { allMysticSpheres } from '@src/abilities/mystic_spheres';
import { nonsphereSpells } from '@src/abilities/mystic_spheres/nonsphere_spells';
import { universal } from '@src/abilities/mystic_spheres/universal';
import { extractAbilityUnit } from '@src/compiler/frontends';
import { lowerActiveAbility } from '@src/compiler/lower/action_lower';
import { parseActiveAbility } from '@src/compiler/parser/ability_parser';
import { parseAbilityFromUnit } from '@src/compiler/parser/functions_like_delta';
import { buildAbilityIndex } from '@src/compiler/resolve_functions_like';

const spellIndex = buildAbilityIndex({ mysticSpheres: allMysticSpheres });

function findCantrip(name: string) {
  for (const sphere of allMysticSpheres) {
    const found = sphere.cantrips?.find((c) => c.name === name);
    if (found) {
      return found;
    }
  }
  throw new Error(`Cantrip not found: ${name}`);
}

describe('spell_metadata_boons', () => {
  describe('casting metadata & prerequisite extraction', () => {
    it('extracts noSomatic, freeHandRequired, and shadowedRequired flags', () => {
      const noSom = parseActiveAbility(
        'This spell has no somatic components. Make a melee strike.',
        'spell:test_no_som',
      );
      expect(noSom.ok).toBe(true);
      if (noSom.ok) {
        expect(noSom.ability.castingMeta?.noSomatic).toBe(true);
      }

      const freeHand = parseActiveAbility(
        'You must have a free hand to cast this spell. Make an attack vs. Armor against a creature within Short range.',
        'spell:test_free_hand',
      );
      expect(freeHand.ok).toBe(true);
      if (freeHand.ok) {
        expect(freeHand.ability.castingMeta?.freeHandRequired).toBe(true);
      }

      const shadowed = parseActiveAbility(
        'You must be shadowed to cast or sustain this spell. Whenever you cast or sustain this spell, you are briefly shielded.',
        'spell:test_shadowed',
      );
      expect(shadowed.ok).toBe(true);
      if (shadowed.ok) {
        expect(shadowed.ability.castingMeta?.shadowedRequired).toBe(true);
      }
    });

    it('extracts environmental prerequisite clauses (within / touching)', () => {
      const fire = parseActiveAbility(
        'Cost: You must be within Short range of a Small or larger active fire to cast this spell. Make an attack vs. Mental against a creature within Medium range.',
        'spell:test_env_fire',
      );
      expect(fire.ok).toBe(true);
      if (fire.ok) {
        expect(fire.ability.castingMeta?.environmentalPrereqs).toEqual([
          'must be within short range of a small or larger active fire to cast this spell',
        ]);
      }

      const water = parseActiveAbility(
        'Cost: You must be touching a Small or larger area of water to cast this spell. Make an attack vs. Mental against a creature within Medium range.',
        'spell:test_env_water',
      );
      expect(water.ok).toBe(true);
      if (water.ok) {
        expect(water.ability.castingMeta?.environmentalPrereqs).toEqual([
          'must be touching a small or larger area of water to cast this spell',
        ]);
      }

      const pair = parseActiveAbility(
        'Make an attack vs. Mental against a creature within Medium range. Both targets must be within Short range of each other.',
        'spell:test_env_pair',
      );
      expect(pair.ok).toBe(true);
      if (pair.ok) {
        expect(pair.ability.castingMeta?.environmentalPrereqs).toEqual([
          'both targets must be within short range of each other',
        ]);
      }
    });
  });

  describe('Non-Sphere Spells (47/47)', () => {
    it('parses all 47 Non-Sphere Spells cleanly', () => {
      expect(nonsphereSpells.spells).toHaveLength(47);
      const failures: string[] = [];
      for (const spell of nonsphereSpells.spells) {
        const { unit } = extractAbilityUnit('spell', spell, spellIndex);
        const parsed = parseAbilityFromUnit(unit);
        if (!parsed.ok) {
          failures.push(`${spell.name}: ${parsed.unparsedClauses.join(' | ')}`);
        }
      }
      expect(failures).toEqual([]);
    });

    it('parses True Strike and Empowered True Strike as ally boons', () => {
      const trueStrike = nonsphereSpells.spells.find((s) => s.name === 'True Strike');
      const empowered = nonsphereSpells.spells.find((s) => s.name === 'Empowered True Strike');
      expect(trueStrike).toBeDefined();
      expect(empowered).toBeDefined();

      const { unit: tsUnit } = extractAbilityUnit('spell', trueStrike!, spellIndex);
      const tsParsed = parseAbilityFromUnit(tsUnit);
      expect(tsParsed.ok).toBe(true);
      if (tsParsed.ok) {
        expect(tsParsed.ability.targetScope).toBe('ally');
        expect(tsParsed.ability.preEffects.map((e) => e.effect)).toEqual(['focused']);
      }

      const { unit: empUnit } = extractAbilityUnit('spell', empowered!, spellIndex);
      const empParsed = parseAbilityFromUnit(empUnit);
      expect(empParsed.ok).toBe(true);
      if (empParsed.ok) {
        expect(empParsed.ability.targetScope).toBe('ally');
        expect(empParsed.ability.preEffects.map((e) => e.effect)).toEqual(['focused', 'honed']);
      }
    });
  });

  describe('Universal Mystic Sphere spells (5/5)', () => {
    it('parses all 5 Universal spells and marks genericSphereChoice', () => {
      expect(universal.spells).toHaveLength(5);
      const failures: string[] = [];
      for (const spell of universal.spells) {
        const { unit } = extractAbilityUnit('spell', spell, spellIndex);
        const parsed = parseAbilityFromUnit(unit);
        if (!parsed.ok) {
          failures.push(`${spell.name}: ${parsed.unparsedClauses.join(' | ')}`);
          continue;
        }
        expect(parsed.ability.genericSphereChoice).toBe(true);
      }
      expect(failures).toEqual([]);
    });

    it('preserves Chaotic Bolt -2 accuracy penalty', () => {
      const chaotic = universal.spells.find((s) => s.name === 'Chaotic Bolt');
      expect(chaotic).toBeDefined();
      const { unit } = extractAbilityUnit('spell', chaotic!, spellIndex);
      const parsed = parseAbilityFromUnit(unit);
      expect(parsed.ok).toBe(true);
      if (parsed.ok && parsed.ability.clause.kind === 'clause_attack') {
        expect(parsed.ability.clause.options?.accuracyModifier).toBe(-2);
      }
    });
  });

  describe('cantrip boons & attacks (Fortifying Boon, Spark, Rocky Carapace)', () => {
    it('parses and lowers Fortifying Boon', () => {
      const { unit } = extractAbilityUnit('cantrip', findCantrip('Fortifying Boon'), spellIndex);
      const parsed = parseAbilityFromUnit(unit);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.ability.targetScope).toBe('ally');
        expect(parsed.ability.preEffects.map((e) => e.effect)).toEqual(['fortified']);
        const lowered = lowerActiveAbility(parsed.ability, {
          corpus: 'cantrip',
          unitKey: unit.unitKey,
          name: unit.name,
        });
        expect(lowered.status).toBe('complete');
      }
    });

    it('parses and lowers Spark', () => {
      const { unit } = extractAbilityUnit('cantrip', findCantrip('Spark'), spellIndex);
      const parsed = parseAbilityFromUnit(unit);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.ability.defenses).toEqual(['fortitude']);
        expect(parsed.ability.targetRange).toBe('short');
        expect(parsed.ability.damageFormula?.powerFactor).toBe(1);
        const lowered = lowerActiveAbility(parsed.ability, {
          corpus: 'cantrip',
          unitKey: unit.unitKey,
          name: unit.name,
        });
        expect(lowered.status).toBe('complete');
        if (lowered.output?.kind === 'attack') {
          expect(lowered.output.powerMultiplier).toBe(1);
        }
      }
    });

    it('parses and lowers Rocky Carapace', () => {
      const { unit } = extractAbilityUnit('cantrip', findCantrip('Rocky Carapace'), spellIndex);
      const parsed = parseAbilityFromUnit(unit);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.ability.preEffects.map((e) => e.effect)).toEqual(['braced', 'fortified']);
        const lowered = lowerActiveAbility(parsed.ability, {
          corpus: 'cantrip',
          unitKey: unit.unitKey,
          name: unit.name,
        });
        expect(lowered.status).toBe('complete');
        if (lowered.output?.kind === 'self_buff') {
          expect(lowered.output.durationType).toBe('sustain_standard');
          expect(lowered.output.effects.map((e) => e.effectId)).toEqual(['braced', 'fortified']);
        }
      }
    });
  });
});
