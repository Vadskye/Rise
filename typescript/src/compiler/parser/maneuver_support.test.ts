import { describe, expect, it } from 'vitest';

import { allCombatStyles } from '@src/abilities/combat_styles';
import { extractAbilityUnit } from '@src/compiler/frontends';
import { compileActiveAbility, lowerActiveAbility } from '@src/compiler/lower/action_lower';
import { parseActiveAbility } from '@src/compiler/parser/ability_parser';
import { buildAbilityIndex } from '@src/compiler/resolve_functions_like';

const index = buildAbilityIndex({ combatStyles: allCombatStyles });

function findManeuverUnit(styleName: string, maneuverName: string) {
  const style = allCombatStyles.find((s) => s.name === styleName);
  const maneuver = style?.maneuvers.find((m) => m.name === maneuverName);
  if (!maneuver) {
    throw new Error(`Missing maneuver "${maneuverName}" in style "${styleName}".`);
  }
  return extractAbilityUnit('maneuver', maneuver, index).unit;
}

describe('maneuver_support patterns', () => {
  it('compiles sustain stances with sustained effects, stamina cost, and speed bonus', () => {
    const steadyFlex = compileActiveAbility(findManeuverUnit('Brute Force', 'Steady Flex'));
    expect(steadyFlex.kind).toBe('self_buff');
    if (steadyFlex.kind === 'self_buff') {
      expect(steadyFlex.durationType).toBe('sustain_standard');
      expect(steadyFlex.effects.map((e) => e.effectId)).toEqual(['fortified', 'maximized']);
      expect(steadyFlex.effects.every((e) => e.duration === 'sustained')).toBe(true);
    }

    const adrenaline = compileActiveAbility(findManeuverUnit('Mobile Hunter', 'Adrenaline'));
    expect(adrenaline.kind).toBe('self_buff');
    if (adrenaline.kind === 'self_buff') {
      expect(adrenaline.durationType).toBe('sustain_standard');
      expect(adrenaline.staminaCost).toBe(1);
      expect(adrenaline.speedBonus).toBe(10);
      expect(adrenaline.effects.map((e) => e.effectId)).toEqual(['primed']);
      expect(adrenaline.exertionConditions).toEqual(['unless_vital_wound']);
    }

    const bastion = compileActiveAbility(
      findManeuverUnit('Unbreakable Defense', 'Unbreakable Bastion'),
    );
    expect(bastion.kind).toBe('self_buff');
    if (bastion.kind === 'self_buff') {
      expect(bastion.effects.map((e) => e.effectId)).toEqual(['resistant']);
    }

    const cryOfRagePlus = compileActiveAbility(findManeuverUnit('Herald of War', 'Cry of Rage+'));
    expect(cryOfRagePlus.kind).toBe('self_buff');
    if (cryOfRagePlus.kind === 'self_buff') {
      expect(cryOfRagePlus.effects.map((e) => e.effectId)).toEqual([
        'primed',
        'empowered',
        'enraged',
      ]);
    }
  });

  it('compiles standalone heal actions including \\hprank Invigoration and Encouraging Battlecry', () => {
    const battlecry = compileActiveAbility(
      findManeuverUnit('Herald of War', 'Encouraging Battlecry'),
    );
    expect(battlecry.kind).toBe('heal');
    if (battlecry.kind === 'heal') {
      expect(battlecry.targetScope).toBe('self_and_allies');
      expect(battlecry.staminaCost).toBe(1);
      expect(battlecry.dice?.dice).toHaveLength(1);
      expect(battlecry.dice?.dice[0].size).toBe(6);
      expect(battlecry.powerMultiplier).toBe(1);
    }

    const battlecryPlus = compileActiveAbility(
      findManeuverUnit('Herald of War', 'Encouraging Battlecry+'),
    );
    expect(battlecryPlus.kind).toBe('heal');
    if (battlecryPlus.kind === 'heal') {
      expect(battlecryPlus.targetScope).toBe('self_and_allies');
      expect(battlecryPlus.staminaCost).toBe(1);
      expect(battlecryPlus.dice?.dice).toHaveLength(1);
      expect(battlecryPlus.dice?.dice[0].size).toBe(8);
      expect(battlecryPlus.powerMultiplier).toBe(1);
    }

    const invigoration = compileActiveAbility(
      findManeuverUnit('Unbreakable Defense', 'Invigoration'),
    );
    expect(invigoration.kind).toBe('heal');
    if (invigoration.kind === 'heal') {
      expect(invigoration.durationType).toBe('sustain_standard');
      expect(invigoration.targetScope).toBe('self');
      expect(invigoration.staminaCost).toBe(1);
      expect(invigoration.effects).toEqual(['empowered']);
      expect(invigoration.dice?.dice).toHaveLength(3);
      expect(invigoration.dice?.dice[0].size).toBe(8);
      expect(invigoration.powerMultiplier).toBe(0);
    }

    const greaterInvigoration = compileActiveAbility(
      findManeuverUnit('Unbreakable Defense', 'Greater Invigoration'),
    );
    expect(greaterInvigoration.kind).toBe('heal');
    if (greaterInvigoration.kind === 'heal') {
      expect(greaterInvigoration.durationType).toBe('sustain_standard');
      expect(greaterInvigoration.targetScope).toBe('self');
      expect(greaterInvigoration.staminaCost).toBe(1);
      expect(greaterInvigoration.effects).toEqual(['empowered']);
      expect(greaterInvigoration.dice?.dice).toHaveLength(9);
      expect(greaterInvigoration.dice?.dice[0].size).toBe(10);
      expect(greaterInvigoration.powerMultiplier).toBe(0);
    }
  });

  it('compiles attack-attached \\hprank heal hooks on Revitalizing Blow and +', () => {
    const rev = compileActiveAbility(findManeuverUnit('Unbreakable Defense', 'Revitalizing Blow'));
    expect(rev.kind).toBe('attack');
    if (rev.kind === 'attack') {
      expect(rev.options.staminaCost).toBe(1);
      expect(rev.hooks).toHaveLength(1);
      expect(rev.hooks[0].kind).toBe('heal');
      expect(rev.hooks[0].trigger).toBe('onHit');
      expect(rev.hooks[0].self).toBe(true);
      expect(rev.hooks[0].dice?.dice).toHaveLength(1);
      expect(rev.hooks[0].dice?.dice[0].size).toBe(8);
      expect(rev.hooks[0].powerMultiplier).toBe(1);
    }

    const revPlus = compileActiveAbility(
      findManeuverUnit('Unbreakable Defense', 'Revitalizing Blow+'),
    );
    expect(revPlus.kind).toBe('attack');
    if (revPlus.kind === 'attack') {
      expect(revPlus.options.globalMultiplier).toBe(2);
      expect(revPlus.hooks).toHaveLength(1);
      expect(revPlus.hooks[0].kind).toBe('heal');
      expect(revPlus.hooks[0].self).toBe(true);
      expect(revPlus.hooks[0].dice?.dice).toHaveLength(3);
      expect(revPlus.hooks[0].dice?.dice[0].size).toBe(8);
      expect(revPlus.hooks[0].powerMultiplier).toBe(1);
    }
  });

  it('compiles cleanse and ally boon maneuvers with targetScope and removeConditions', () => {
    const cleanse = compileActiveAbility(findManeuverUnit('Unbreakable Defense', 'Cleanse'));
    expect(cleanse.kind).toBe('self_buff');
    if (cleanse.kind === 'self_buff') {
      expect(cleanse.targetScope).toBe('self');
      expect(cleanse.removeConditions).toBe(1);
    }

    const cleansingBlow = compileActiveAbility(
      findManeuverUnit('Unbreakable Defense', 'Cleansing Blow'),
    );
    expect(cleansingBlow.kind).toBe('attack');
    if (cleansingBlow.kind === 'attack') {
      expect(cleansingBlow.removeConditions).toBe(1);
    }

    const rally = compileActiveAbility(findManeuverUnit('Herald of War', 'Rally the Troops'));
    expect(rally.kind).toBe('self_buff');
    if (rally.kind === 'self_buff') {
      expect(rally.targetScope).toBe('self_and_allies');
      expect(rally.removeConditions).toBe(1);
    }

    const standFirmPlus = compileActiveAbility(findManeuverUnit('Herald of War', 'Stand Firm+'));
    expect(standFirmPlus.kind).toBe('self_buff');
    if (standFirmPlus.kind === 'self_buff') {
      expect(standFirmPlus.targetScope).toBe('self_and_allies');
      expect(standFirmPlus.effects.map((e) => e.effectId)).toEqual(['fortified']);
    }

    const braceYourself = compileActiveAbility(findManeuverUnit('Herald of War', 'Brace Yourself'));
    expect(braceYourself.kind).toBe('self_buff');
    if (braceYourself.kind === 'self_buff') {
      expect(braceYourself.targetScope).toBe('ally');
      expect(braceYourself.effects.map((e) => e.effectId)).toEqual(['braced']);
    }

    const battleCommand = compileActiveAbility(
      findManeuverUnit('Non-Style Maneuvers', 'Battle Command'),
    );
    expect(battleCommand.kind).toBe('self_buff');
    if (battleCommand.kind === 'self_buff') {
      expect(battleCommand.targetScope).toBe('ally');
      expect(battleCommand.effects.map((e) => e.effectId)).toEqual(['focused']);
    }
  });

  it('lowers Elite Cleanse as triggered complete conditional_cleanse (roll_d10)', () => {
    const unit = findManeuverUnit('Non-Style Maneuvers', 'Elite Cleanse');
    expect(unit.usageTime).toBe('triggered');
    expect(unit.normalizedText).toContain('On an 7 or higher');

    const parsed = parseActiveAbility(unit.normalizedText, unit.unitKey);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }
    expect(parsed.ability.conditionalCleanseSpecs).toEqual([{ mode: 'roll_d10' }]);

    const lowered = lowerActiveAbility(parsed.ability, {
      corpus: unit.corpus,
      unitKey: unit.unitKey,
      name: unit.name,
      usageTime: unit.usageTime,
    });
    expect(lowered.status).toBe('complete');
    if (lowered.output?.kind === 'self_buff') {
      expect(lowered.output.hooks).toEqual([
        {
          trigger: 'onTurnEnd',
          kind: 'conditional_cleanse',
          cleanseMode: 'roll_d10',
        },
      ]);
    }
  });

  it('preserves parameter invariance for dice, speed, and range captures', () => {
    const speedRes = parseActiveAbility(
      'Type: Sustain (standard) Whenever you use or sustain this maneuver, you briefly gain a +15 foot bonus to your speed and are primed.',
      'maneuver:test-speed',
    );
    expect(speedRes.ok).toBe(true);
    if (speedRes.ok) {
      expect(speedRes.ability.speedBonus).toEqual({ amount: 15, bonusType: 'enhancement' });
      expect(speedRes.ability.preEffects).toEqual([{ effect: 'primed', duration: 'brief' }]);
    }

    const healRes = parseActiveAbility(
      'You and each ally in a Large radius from you each regain hit points equal to 2d10 + your power.',
      'maneuver:test-heal',
    );
    expect(healRes.ok).toBe(true);
    if (healRes.ok) {
      expect(healRes.ability.targetScope).toBe('self_and_allies');
      expect(healRes.ability.healSpec?.dice?.dice).toHaveLength(2);
      expect(healRes.ability.healSpec?.dice?.dice[0].size).toBe(10);
      expect(healRes.ability.healSpec?.powerMultiplier).toBe(1);
    }

    const boonRes = parseActiveAbility(
      'Up to 3 allies within Long range are briefly braced.',
      'maneuver:test-boon',
    );
    expect(boonRes.ok).toBe(true);
    if (boonRes.ok) {
      expect(boonRes.ability.targetScope).toBe('ally');
      expect(boonRes.ability.preEffects).toEqual([{ effect: 'braced', duration: 'brief' }]);
    }
  });
});
