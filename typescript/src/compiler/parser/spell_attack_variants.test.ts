import { describe, expect, it } from 'vitest';
import { createCursor } from '@src/compiler/combinators';
import { parseActiveAbility } from '@src/compiler/parser/ability_parser';
import { activeAbilityRegistry } from '@src/compiler/parser/clause_patterns';

function matchClause(text: string) {
  const res = activeAbilityRegistry.parse(createCursor(text));
  return res.ok ? res.value : undefined;
}

describe('spell_attack_variants', () => {
  describe('size, grounded, and target-count attack headers', () => {
    it('parses size-capped creature and object attacks with optional accuracy modifiers', () => {
      const bubble = parseActiveAbility(
        'Make an attack vs. Brawn against up to 2 Huge or smaller creatures within Medium range.',
        'spell:test_bubble',
      );
      expect(bubble.ok).toBe(true);
      if (bubble.ok) {
        expect(bubble.ability.defenses).toEqual(['brawn']);
        expect(bubble.ability.targetRange).toBe('medium');
      }

      const magicObj = parseActiveAbility(
        'Make an attack vs. Mental with a +4 accuracy bonus against 1 Large or smaller magical object within Medium range.',
        'spell:test_magic_obj',
      );
      expect(magicObj.ok).toBe(true);
      if (magicObj.ok && magicObj.ability.clause.kind === 'clause_attack') {
        expect(magicObj.ability.defenses).toEqual(['mental']);
        expect(magicObj.ability.targetRange).toBe('medium');
        expect(magicObj.ability.clause.options?.accuracyModifier).toBe(4);
      }

      const groundedSingle = parseActiveAbility(
        'Make an attack vs. Brawn against up to 2 grounded creatures within Short range.',
        'spell:test_grounded_single',
      );
      expect(groundedSingle.ok).toBe(true);
      if (groundedSingle.ok) {
        expect(groundedSingle.ability.defenses).toEqual(['brawn']);
        expect(groundedSingle.ability.targetRange).toBe('short');
      }
    });

    it('parses grounded and size-filtered area attacks', () => {
      const tremor = parseActiveAbility(
        'Make an attack vs. Brawn and Reflex against everything in the area that is grounded.',
        'spell:test_tremor',
      );
      expect(tremor.ok).toBe(true);
      if (tremor.ok) {
        expect(tremor.ability.defenses).toEqual(['brawn', 'reflex']);
        expect(tremor.ability.areaSpec?.groundedSameSurface).toBe(true);
      }

      const puddle = parseActiveAbility(
        'Make an attack vs. Reflex against each Large or smaller grounded enemy in a Tiny radius within Short range.',
        'spell:test_puddle',
      );
      expect(puddle.ok).toBe(true);
      if (puddle.ok) {
        expect(puddle.ability.defenses).toEqual(['reflex']);
        expect(puddle.ability.areaSpec?.shape).toBe('radius');
        expect(puddle.ability.areaSpec?.size).toBe('tiny');
        expect(puddle.ability.areaSpec?.range).toBe('short');
        expect(puddle.ability.areaSpec?.selector).toBe('enemies');
        expect(puddle.ability.areaSpec?.groundedSameSurface).toBe(true);
      }

      const shrapnel = parseActiveAbility(
        'Make an attack vs. Armor and Reflex against everything within a Tiny radius in Short range.',
        'spell:test_shrapnel',
      );
      expect(shrapnel.ok).toBe(true);
      if (shrapnel.ok) {
        expect(shrapnel.ability.defenses).toEqual(['armor_defense', 'reflex']);
        expect(shrapnel.ability.areaSpec?.size).toBe('tiny');
        expect(shrapnel.ability.areaSpec?.range).toBe('short');
      }
    });

    it('parses touch/adjacent accuracy attacks and follow-up attack headers', () => {
      const poison = parseActiveAbility(
        'Make an attack vs. Fortitude with a -3 accuracy penalty against 1 creature you touch.',
        'spell:test_poison_touch',
      );
      expect(poison.ok).toBe(true);
      if (poison.ok && poison.ability.clause.kind === 'clause_attack') {
        expect(poison.ability.defenses).toEqual(['fortitude']);
        expect(poison.ability.targetRange).toBe('adjacent');
        expect(poison.ability.clause.options?.accuracyModifier).toBe(-3);
      }

      const club = parseActiveAbility(
        'Make an attack vs. Armor with a -1 accuracy penalty against anything adjacent to you.',
        'spell:test_club',
      );
      expect(club.ok).toBe(true);
      if (club.ok && club.ability.clause.kind === 'clause_attack') {
        expect(club.ability.defenses).toEqual(['armor_defense']);
        expect(club.ability.clause.options?.accuracyModifier).toBe(-1);
      }

      const followup = parseActiveAbility(
        'During your next turn, you can spend a standard action to touch a creature with a free hand. When you do, make an attack vs. Mental against that creature.',
        'spell:test_touch_followup',
      );
      expect(followup.ok).toBe(true);
      if (followup.ok) {
        expect(followup.ability.defenses).toEqual(['mental']);
        expect(followup.ability.targetRange).toBe('adjacent');
      }
    });
  });

  describe('mundane strikes, Sweeping, weapon tags, and rerolls', () => {
    it('parses mundane strike variants and Sweeping annotations', () => {
      const minorStrike = parseActiveAbility(
        'As a minor action, you can make a mundane strike.',
        'spell:test_minor_strike',
      );
      expect(minorStrike.ok).toBe(true);

      const doubleStrike = parseActiveAbility('Make 2 mundane strikes.', 'spell:test_two_mundane');
      expect(doubleStrike.ok).toBe(true);
      if (doubleStrike.ok && doubleStrike.ability.clause.kind === 'clause_attack') {
        expect(doubleStrike.ability.clause.options?.strikeCount).toBe(2);
      }

      const sweeping = parseActiveAbility(
        'Make a melee strike. The strike gains the Sweeping (8) weapon tag, allowing you to hit up to 8 additional targets.',
        'spell:test_sweeping',
      );
      expect(sweeping.ok).toBe(true);
      const sweepMatch = matchClause(
        'the strike gains the sweeping ( 8 ) weapon tag , allowing you to hit up to 8 additional targets',
      );
      expect(sweepMatch).toEqual({
        kind: 'clause_annotation',
        tag: 'sweeping_bonus',
        value: 8,
      });
    });

    it('routes weapon-tag grants and keep-highest rerolls to modifier_rule without mislabeling', () => {
      const longTag = parseActiveAbility(
        'Your melee strikes gain the Air tag and the Long weapon tag, allowing you to attack targets up to 10 feet away from you.',
        'spell:test_long_tag',
      );
      expect(longTag.ok).toBe(true);
      if (longTag.ok) {
        expect(longTag.ability.unmodeledDomain).toBeUndefined();
        expect(longTag.ability.weaponTagGrant).toEqual(['Air', 'Long']);
      }

      const reroll = parseActiveAbility(
        'Make a melee strike. You can reroll the attack roll for the strike up to 4 times, keeping the highest result.',
        'spell:test_reroll_highest',
      );
      expect(reroll.ok).toBe(true);
      if (reroll.ok) {
        expect(reroll.ability.unmodeledDomain).toBe('modifier_rule');
      }
    });
  });

  describe('variable and conditional accuracy bonuses', () => {
    it('parses crystal/charge-scaling and conditional accuracy bonus clauses', () => {
      const iceStrike = parseActiveAbility(
        'Make a melee strike with an accuracy bonus equal to the number of ice crystals you have.',
        'spell:test_ice_acc',
      );
      expect(iceStrike.ok).toBe(true);

      const kinetic = parseActiveAbility(
        'Make an attack vs. Armor against a creature within Short range. You gain an accuracy bonus with this attack equal to the number of kinetic charges you built up, to a maximum of +4.',
        'spell:test_kinetic_acc',
      );
      expect(kinetic.ok).toBe(true);
      const kineticMatch = matchClause(
        'you gain an accuracy bonus with this attack equal to the number of kinetic charges you built up , to a maximum of + 4',
      );
      expect(kineticMatch).toEqual({
        kind: 'clause_annotation',
        tag: 'conditional_accuracy_bonus',
        accuracyModifier: 4,
      });

      const windShear = parseActiveAbility(
        'Until your next turn, the target gains a +2 accuracy bonus with ranged strikes and is honed.',
        'spell:test_wind_shear',
      );
      expect(windShear.ok).toBe(true);
      if (windShear.ok) {
        expect(windShear.ability.hitEffects.map((e) => e.effect)).toEqual(['honed']);
      }
    });
  });

  describe('critical hit and injury riders', () => {
    it('parses not-doubled notes, critical hit riders, and injury riders', () => {
      const notDoubled = parseActiveAbility(
        'Make an attack vs. Brawn against up to 2 Large or smaller grounded creatures within Medium range. 3d10 damage plus 1d10 per 2 power. This damage is not doubled by critical hits.',
        'spell:test_not_doubled',
      );
      expect(notDoubled.ok).toBe(true);
      const notDoubledMatch = matchClause('this damage is not doubled by critical hits');
      expect(notDoubledMatch).toEqual({
        kind: 'clause_annotation',
        tag: 'not_doubled_note',
      });

      const critRider = parseActiveAbility(
        'Make an attack vs. Fortitude against a creature within Short range. Critical hit: the target is dazed as a condition.',
        'spell:test_crit_rider',
      );
      expect(critRider.ok).toBe(true);
      const critMatch = matchClause('critical hit : the target is dazed as a condition');
      expect(critMatch).toEqual({
        kind: 'target_effect',
        effect: 'dazed',
        duration: 'condition',
        requiresCrit: true,
      });

      const injuredSingle = parseActiveAbility(
        'If it was injured by the strike, it is also dazzled as a condition.',
        'spell:test_injured_single',
      );
      expect(injuredSingle.ok).toBe(true);
      const injuredMatch = matchClause(
        'if it was injured by the strike , it is also dazzled as a condition',
      );
      expect(injuredMatch).toEqual({
        kind: 'target_effect',
        effect: 'dazzled',
        duration: 'condition',
      });

      const injuredPair = parseActiveAbility(
        'If it is injured, it is also deafened and dazzled as a single condition.',
        'spell:test_injured_pair',
      );
      expect(injuredPair.ok).toBe(true);
      const injuredPairMatch = matchClause(
        'if it is injured , it is also deafened and dazzled as a single condition',
      );
      expect(injuredPairMatch).toEqual({
        kind: 'target_effect_pair',
        effects: ['deafened', 'dazzled'],
        duration: 'condition',
      });

      const critProtect = parseActiveAbility(
        'Whenever a damaging attack would get a critical hit against you, you automatically become briefly steeled, protecting you from the triggering attack.',
        'spell:test_crit_protect',
      );
      expect(critProtect.ok).toBe(true);
      if (critProtect.ok) {
        expect(critProtect.ability.preEffects.map((e) => e.effect)).toEqual(['steeled']);
      }
    });
  });

  describe('negative / reject checks', () => {
    it('fails closed on malformed attack headers', () => {
      const badDefense = parseActiveAbility(
        'Make an attack vs. Banana against up to 2 Huge or smaller creatures within Medium range.',
        'spell:test_bad_def',
      );
      expect(badDefense.ok).toBe(false);

      const missingRange = parseActiveAbility(
        'Make an attack vs. Brawn against up to 2 Huge or smaller creatures.',
        'spell:test_missing_range',
      );
      expect(missingRange.ok).toBe(false);

      const badSize = parseActiveAbility(
        'Make an attack vs. Reflex against each Enormous or smaller grounded enemy in a Tiny radius within Short range.',
        'spell:test_bad_size',
      );
      expect(badSize.ok).toBe(false);
    });
  });

  describe('parameter invariance (damage / area / range)', () => {
    it('reflects varied area size, range band, and damage dice without hard-coding', () => {
      const variants = [
        { area: 'Tiny', expectedSize: 'tiny', range: 'Short', expectedRange: 'short', dice: '2d6' },
        {
          area: 'Small',
          expectedSize: 'small',
          range: 'Medium',
          expectedRange: 'medium',
          dice: '3d8',
        },
        {
          area: 'Large',
          expectedSize: 'large',
          range: 'Long',
          expectedRange: 'long',
          dice: '4d10',
        },
      ] as const;

      for (const v of variants) {
        const res = parseActiveAbility(
          `Make an attack vs. Reflex against each Huge or smaller grounded enemy in a ${v.area} radius within ${v.range} range. ${v.dice} damage.`,
          `spell:test_inv_${v.area}`,
        );
        expect(res.ok).toBe(true);
        if (res.ok) {
          expect(res.ability.areaSpec?.size).toBe(v.expectedSize);
          expect(res.ability.areaSpec?.range).toBe(v.expectedRange);
          expect(res.ability.damageFormula?.dice.toString()).toBe(v.dice);
        }
      }
    });
  });
});
