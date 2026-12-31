import { beforeAll, describe, expect, it } from 'vitest';

import { translateActionIr } from '@src/combat/action_ir_translator';
import { compileBuildUnits } from '@src/compiler/compile_build';
import { ESCAPE_HATCH_REGISTRY, findRuleOfTwoCandidates } from '@src/compiler/escape_hatches';
import { extractAbilityUnit } from '@src/compiler/frontends';
import { assertStrictCompileResult, StrictCompileError } from '@src/compiler/lower';
import {
  MANEUVER_SPATIAL_EXCLUSIONS,
  compileActiveAbility,
  compileActiveAbilityResult,
  lowerActiveAbility,
} from '@src/compiler/lower/action_lower';
import type { CompiledActionIR } from '@src/compiler/lower/ir';
import { normalizeUnitText } from '@src/compiler/normalize';
import type { ParsedAbility } from '@src/compiler/parser/ability_parser';
import { parseActiveAbility } from '@src/compiler/parser/ability_parser';
import { parseAbilityFromUnit } from '@src/compiler/parser/functions_like_delta';
import type { IntermediateUnit } from '@src/compiler/types';
import { DicePool } from '@src/core_mechanics/dice_pool';
import { FEATS_DATA } from '@src/generated/feats.generated';
import { runRulesAudit } from '@src/scripts/audit_rules';

const STARTER_MANEUVER_KEYS = [
  'maneuver:steady slam',
  'maneuver:heartpiercer',
  'maneuver:desperate pierce',
  'maneuver:pure precision',
  'maneuver:crush the fallen',
  'maneuver:eye poke',
  'maneuver:fake out',
  'maneuver:bloodletter',
  'maneuver:sneak attack 4',
  'maneuver:two-weapon rend',
  'maneuver:twinblade carver',
  'maneuver:twinblade exposure',
  'maneuver:desperate double flurry',
  'maneuver:muscle burst',
  'maneuver:double damage',
  'maneuver:building frenzy',
  'maneuver:blood trance',
] as const;

const STARTER_SPELL_KEYS = [
  'spell:armor bolt rank 4',
  'spell:fortitude bolt rank 4',
  'spell:reflex cone rank 4',
  'spell:fireball',
  'spell:delayed fireball',
  'spell:mighty fan of flames',
  'spell:fire shield',
  'spell:arcane surge',
  'spell:haste',
] as const;

let unitsByKey: ReadonlyMap<string, IntermediateUnit>;
let spectralSliceUnit: IntermediateUnit;

function getUnit(key: string): IntermediateUnit {
  if (key === spectralSliceUnit.unitKey) {
    return spectralSliceUnit;
  }
  const unit = unitsByKey.get(key);
  if (!unit) {
    throw new Error(`Missing audit unit for "${key}".`);
  }
  return unit;
}

function mustLower(key: string, level?: number): CompiledActionIR {
  const unit = getUnit(key);
  const parsed = parseActiveAbility(unit.normalizedText, unit.unitKey);
  expect(parsed.ok, parsed.ok ? '' : parsed.message).toBe(true);
  if (!parsed.ok) {
    throw new Error(parsed.message);
  }
  const lowered = lowerActiveAbility(
    parsed.ability,
    {
      corpus: unit.corpus,
      unitKey: unit.unitKey,
      name: unit.name,
      ...(unit.rank !== undefined ? { rank: unit.rank } : {}),
      ...(level !== undefined ? { level } : {}),
    },
    ESCAPE_HATCH_REGISTRY,
  );
  const verified = assertStrictCompileResult(lowered);
  expect(verified.status).toBe('complete');
  expect(verified.output).toBeDefined();
  return verified.output!;
}

beforeAll(() => {
  const report = runRulesAudit({});
  unitsByKey = new Map(report.units.map((u) => [u.unitKey, u]));

  const ghostblade = FEATS_DATA.find((f) => f.name === 'Ghostblade');
  const spectral = ghostblade?.features.find((ft) => ft.name === 'Spectral Slice');
  const raw = spectral?.embeddedAbilities[0]?.rawText;
  if (!raw) {
    throw new Error('Missing Ghostblade Spectral Slice embedded ability in FEATS_DATA.');
  }
  spectralSliceUnit = {
    corpus: 'feat_feature',
    unitKey: 'feat_feature:Ghostblade:6:0',
    name: 'Spectral Slice',
    rawText: raw,
    normalizedText: normalizeUnitText(raw),
  };
});

describe('ESCAPE_HATCH_REGISTRY production invariants', () => {
  it('is empty and frozen after graduating delayed fireball in Part 2', () => {
    expect(Object.keys(ESCAPE_HATCH_REGISTRY)).toEqual([]);
    expect(Object.isFrozen(ESCAPE_HATCH_REGISTRY)).toBe(true);
    expect(findRuleOfTwoCandidates(ESCAPE_HATCH_REGISTRY)).toEqual([]);
  });
});

describe('lowerActiveAbility: all 27 active abilities', () => {
  it('strictly lowers all 17 maneuvers, 9 spells, and Ghostblade Spectral Slice', () => {
    const allKeys = [...STARTER_MANEUVER_KEYS, ...STARTER_SPELL_KEYS, spectralSliceUnit.unitKey];
    expect(allKeys).toHaveLength(27);

    const results = allKeys.map((key) => compileActiveAbility(getUnit(key)));
    expect(results).toHaveLength(27);
  });

  it('lowers arcane surge, haste, and blood trance to self_buff IR', () => {
    const surge = mustLower('spell:arcane surge');
    expect(surge).toMatchObject({
      kind: 'self_buff',
      sourceKind: 'spell',
      usageTime: 'standard',
      durationType: 'sustain_standard',
      effects: [{ effectId: 'maximized', duration: 'sustained' }],
    });

    const haste = mustLower('spell:haste');
    expect(haste).toMatchObject({
      kind: 'self_buff',
      sourceKind: 'spell',
      usageTime: 'standard',
      durationType: 'attune',
      effects: [],
      speedBonus: 10,
    });

    const bloodTrance = mustLower('maneuver:blood trance');
    expect(bloodTrance).toMatchObject({
      kind: 'self_buff',
      sourceKind: 'maneuver',
      usageTime: 'standard',
      durationType: 'sustain_standard',
      selfDamageFractionMaxHp: 0.25,
      requireInjured: true,
      effects: [
        { effectId: 'primed', duration: 'sustained' },
        { effectId: 'empowered', duration: 'sustained' },
      ],
    });
  });

  it('lowers fire shield to self_buff with onAttacked retaliation hook', () => {
    const shield = mustLower('spell:fire shield');
    expect(shield.kind).toBe('self_buff');
    if (shield.kind === 'self_buff') {
      expect(shield.effects).toEqual([{ effectId: 'empowered', duration: 'fixed' }]);
      expect(shield.durationRemaining).toBe(1);
      expect(shield.hooks).toHaveLength(1);
      expect(shield.hooks?.[0].trigger).toBe('onAttacked');
      expect(shield.hooks?.[0].kind).toBe('retaliate');
      expect(shield.hooks?.[0].isMagical).toBe(true);
      expect(shield.hooks?.[0].defenses).toEqual(['armor_defense', 'reflex']);
      expect(shield.hooks?.[0].dice?.toString()).toBe('1d8');
      expect(shield.hooks?.[0].powerMultiplier).toBe(1);
    }
  });

  it('lowers graduated delayed fireball without escapeHatch flag and core action preserved', () => {
    const delayed = mustLower('spell:delayed fireball');
    expect(delayed.kind).toBe('attack');
    if (delayed.kind === 'attack') {
      expect(delayed.escapeHatch).toBeUndefined();
      expect(delayed.isMagical).toBe(true);
      expect(delayed.defenses).toEqual(['armor_defense', 'reflex']);
      expect(delayed.areaShape).toBe('radius');
      expect(delayed.areaSize).toBe('med');
      expect(delayed.options.halfOnMiss).toBe(true);
      expect(delayed.hooks).toHaveLength(1);
      expect(delayed.hooks[0]).toMatchObject({
        kind: 'delayed_damage',
        delayTurns: 1,
        areaShape: 'radius',
        areaSize: 'med',
      });
    }

    const rend = mustLower('maneuver:two-weapon rend');
    expect(rend.kind).toBe('attack');
    if (rend.kind === 'attack') {
      expect(rend.escapeHatch).toBeUndefined();
      expect(rend.options).toEqual({
        isStrike: true,
        isDualStrike: true,
        reroll: { mode: 'lower' },
      });
      expect(rend.hooks).toEqual([
        { trigger: 'onHit', kind: 'bleed_equal_to_damage', duration: 'brief' },
      ]);
    }
  });

  it('lowers Ghostblade Spectral Slice with useHigherPower and optional level-scaled upgrades', () => {
    const spectral = mustLower('feat_feature:Ghostblade:6:0');
    expect(spectral.kind).toBe('attack');
    if (spectral.kind === 'attack') {
      expect(spectral.sourceKind).toBe('feat_feature');
      expect(spectral.useHigherPower).toBe(true);
      expect(spectral.defenses).toEqual(['reflex']);
      expect(spectral.powerMultiplier).toBe(1);
      expect(spectral.hooks).toEqual([
        { trigger: 'onHit', kind: 'apply_effect', effectId: 'slowed' },
        { trigger: 'onInjury', kind: 'apply_effect', effectId: 'slowed' },
      ]);
    }

    const spectral11 = mustLower('feat_feature:Ghostblade:6:0', 11);
    if (spectral11.kind === 'attack') {
      expect(spectral11.options.weaponMultiplier).toBe(2);
    }
  });

  it('preserves pre/post self-buffs on Muscle Burst and Building Frenzy', () => {
    const muscle = mustLower('maneuver:muscle burst');
    expect(muscle.kind).toBe('attack');
    if (muscle.kind === 'attack') {
      expect(muscle.preSelfEffects).toEqual(['empowered']);
    }

    const frenzy = mustLower('maneuver:building frenzy');
    expect(frenzy.kind).toBe('attack');
    if (frenzy.kind === 'attack') {
      expect(frenzy.postSelfEffects).toEqual(['focused']);
      expect(frenzy.options.accuracyModifier).toBe(-1);
    }
  });

  it('preserves multihit_crit and burn/bleed dot hooks', () => {
    const bloodletter = mustLower('maneuver:bloodletter');
    if (bloodletter.kind === 'attack') {
      expect(bloodletter.hooks).toEqual([
        { trigger: 'onCrit', kind: 'multihit_crit' },
        { trigger: 'onInjury', kind: 'dot', effectId: 'bleed', powerMultiplier: 0.5 },
      ]);
    }

    const fan = mustLower('spell:mighty fan of flames');
    if (fan.kind === 'attack') {
      expect(fan.hooks).toHaveLength(2);
      expect(fan.hooks[0]).toEqual({ trigger: 'onCrit', kind: 'multihit_crit' });
      expect(fan.hooks[1].trigger).toBe('onHit');
      expect(fan.hooks[1].kind).toBe('dot');
      expect(fan.hooks[1].effectId).toBe('burn');
      expect(fan.hooks[1].dice?.toString()).toBe('2d6');
      expect(fan.hooks[1].powerMultiplier).toBe(1);
    }
  });
});

describe('lowerActiveAbility: fail-closed and parameter invariance', () => {
  it('fails closed when an escape-hatch ability is lowered with an empty registry', () => {
    const delayed = getUnit('spell:delayed fireball');
    const parsedDelayed = parseActiveAbility(delayed.normalizedText, delayed.unitKey);
    expect(parsedDelayed.ok).toBe(true);
    if (parsedDelayed.ok) {
      const result = lowerActiveAbility(
        parsedDelayed.ability,
        { corpus: 'spell', unitKey: delayed.unitKey, name: delayed.name },
        Object.freeze({}),
      );
      // Delayed fireball now lowers via standard delayed_damage IR without requiring a hatch.
      expect(result.status).toBe('complete');
    }

    const rend = getUnit('maneuver:two-weapon rend');
    const parsedRend = parseActiveAbility(rend.normalizedText, rend.unitKey);
    expect(parsedRend.ok).toBe(true);
    if (parsedRend.ok) {
      const result = lowerActiveAbility(
        parsedRend.ability,
        { corpus: 'maneuver', unitKey: rend.unitKey, name: rend.name },
        Object.freeze({}),
      );
      expect(result.status).toBe('complete');
    }
  });

  it('rejects unsupported corpus for self_buff and malformed input text', () => {
    const badUnit: IntermediateUnit = {
      corpus: 'spell',
      unitKey: 'spell:bad',
      name: 'Bad Spell',
      rawText: 'Summon invisible noodles.',
      normalizedText: 'Summon invisible noodles.',
    };
    expect(() => compileActiveAbility(badUnit)).toThrow(StrictCompileError);

    const parsedBuff = parseActiveAbility(
      'You gain a +10 foot enhancement bonus to your speed.',
      'material:bad_buff',
    );
    expect(parsedBuff.ok).toBe(true);
    if (parsedBuff.ok) {
      const res = lowerActiveAbility(parsedBuff.ability, {
        corpus: 'material',
        unitKey: 'material:bad_buff',
        name: 'Bad Buff',
      });
      expect(res.status).toBe('unsupported');
      expect(() => assertStrictCompileResult(res)).toThrow(StrictCompileError);
    }
  });

  it('scales dice, accuracy, and speed parameters proportionally', () => {
    for (const dieCount of [1, 2, 4]) {
      const unit: IntermediateUnit = {
        corpus: 'spell',
        unitKey: `spell:scale_${dieCount}`,
        name: `Scale ${dieCount}`,
        rawText: `Make an attack vs. Reflex against a creature within Short range. Hit: ${dieCount}d6 damage + power.`,
        normalizedText: `Make an attack vs. Reflex against a creature within Short range. Hit: ${dieCount}d6 damage + power.`,
      };
      const lowered = compileActiveAbility(unit);
      expect(lowered.kind).toBe('attack');
      if (lowered.kind === 'attack') {
        expect(lowered.damageDice?.toString()).toBe(`${dieCount}d6`);
        expect(lowered.powerMultiplier).toBe(1);
      }
    }

    for (const acc of [1, 3, 5]) {
      const unit: IntermediateUnit = {
        corpus: 'maneuver',
        unitKey: `maneuver:acc_${acc}`,
        name: `Acc ${acc}`,
        rawText: `Make a strike with a +${acc} accuracy bonus.`,
        normalizedText: `Make a strike with a +${acc} accuracy bonus.`,
      };
      const lowered = compileActiveAbility(unit);
      expect(lowered.kind).toBe('attack');
      if (lowered.kind === 'attack') {
        expect(lowered.options.accuracyModifier).toBe(acc);
      }
    }

    for (const speed of [5, 10, 20]) {
      const unit: IntermediateUnit = {
        corpus: 'spell',
        unitKey: `spell:speed_${speed}`,
        name: `Speed ${speed}`,
        rawText: `Type: Attune You gain a +${speed} foot enhancement bonus to your speed.`,
        normalizedText: `Type: Attune You gain a +${speed} foot enhancement bonus to your speed.`,
      };
      const lowered = compileActiveAbility(unit);
      expect(lowered.kind).toBe('self_buff');
      if (lowered.kind === 'self_buff') {
        expect(lowered.speedBonus).toBe(speed);
      }
    }
  });
});

describe('Step 3: usageTime propagation, retaliate isMagical, and adapter support', () => {
  it('propagates usageTime through extractAbilityUnit and compileActiveAbility with standard default', () => {
    const triggered = extractAbilityUnit('maneuver', {
      name: 'Counter Guard',
      usageTime: 'triggered',
      effect: 'Make a strike with a +1 accuracy bonus.',
    });
    expect(triggered.unit.usageTime).toBe('triggered');
    const loweredTriggered = compileActiveAbility(triggered.unit);
    expect(loweredTriggered.usageTime).toBe('triggered');

    const omitted = extractAbilityUnit('maneuver', {
      name: 'Plain Strike',
      effect: 'Make a strike with a +1 accuracy bonus.',
    });
    expect(omitted.unit.usageTime).toBeUndefined();
    const loweredDefault = compileActiveAbility(omitted.unit);
    expect(loweredDefault.usageTime).toBe('standard');

    const invalid = extractAbilityUnit('maneuver', {
      name: 'Bad Usage',
      usageTime: 'bonus',
      effect: 'Make a strike with a +1 accuracy bonus.',
    });
    expect(() => compileActiveAbility(invalid.unit)).toThrow(/Unsupported usageTime "bonus"/);
  });

  it('sets retaliate isMagical from corpus rather than hardcoding true', () => {
    const shieldText = getUnit('spell:fire shield').normalizedText;
    const parsed = parseActiveAbility(shieldText, 'test:retaliate');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }

    const maneuverRes = lowerActiveAbility(parsed.ability, {
      corpus: 'maneuver',
      unitKey: 'maneuver:test_retaliate',
      name: 'Test Retaliate',
    });
    expect(maneuverRes.status).toBe('complete');
    expect(maneuverRes.output?.kind).toBe('self_buff');
    if (maneuverRes.output?.kind === 'self_buff') {
      expect(maneuverRes.output.hooks?.[0].kind).toBe('retaliate');
      expect(maneuverRes.output.hooks?.[0].isMagical).toBe(false);
    }

    const spellRes = lowerActiveAbility(parsed.ability, {
      corpus: 'spell',
      unitKey: 'spell:test_retaliate',
      name: 'Test Retaliate Spell',
    });
    expect(spellRes.status).toBe('complete');
    if (spellRes.output?.kind === 'self_buff') {
      expect(spellRes.output.hooks?.[0].kind).toBe('retaliate');
      expect(spellRes.output.hooks?.[0].isMagical).toBe(true);
    }
  });

  it('selects mundanePower for maneuver self_buff/heal and forwards staminaCost', () => {
    const ctx = { magicalPower: 12, mundanePower: 6, defaultRank: 2 as const };

    const maneuverBuff: CompiledActionIR = {
      kind: 'self_buff',
      unitKey: 'maneuver:brace',
      name: 'Brace',
      sourceKind: 'maneuver',
      usageTime: 'triggered',
      durationType: 'instant',
      staminaCost: 2,
      effects: [{ effectId: 'empowered', duration: 'fixed' }],
      hooks: [
        {
          trigger: 'onMissAgainstSelf',
          kind: 'retaliate',
          isMagical: false,
          powerMultiplier: 1,
        },
        {
          trigger: 'onAttacked',
          kind: 'heal',
          dice: DicePool.xdy(1, 6),
          flat: 2,
          powerMultiplier: 0.5,
          self: true,
        },
      ],
    };

    const buffSpec = translateActionIr(maneuverBuff, ctx);
    expect(buffSpec.kind).toBe('self_buff');
    if (buffSpec.kind === 'self_buff') {
      expect(buffSpec.isMagical).toBe(false);
      expect(buffSpec.usageTime).toBe('triggered');
      expect(buffSpec.staminaCost).toBe(2);
      expect(buffSpec.hooks[0]).toEqual({
        trigger: 'onMissAgainstSelf',
        effect: { kind: 'retaliate', damageFlat: 6, isMagical: false },
      });
      expect(buffSpec.hooks[1].trigger).toBe('onAttacked');
      expect(buffSpec.hooks[1].effect.kind).toBe('heal');
      if (buffSpec.hooks[1].effect.kind === 'heal') {
        expect(buffSpec.hooks[1].effect.dice?.toString()).toBe('1d6');
        expect(buffSpec.hooks[1].effect.flat).toBe(5);
        expect(buffSpec.hooks[1].effect.self).toBe(true);
      }
    }

    const spellBuff: CompiledActionIR = {
      ...maneuverBuff,
      unitKey: 'spell:ward',
      name: 'Ward',
      sourceKind: 'spell',
      staminaCost: undefined,
      hooks: [{ trigger: 'onAttacked', kind: 'retaliate', isMagical: true, powerMultiplier: 1 }],
    };
    const spellBuffSpec = translateActionIr(spellBuff, ctx);
    expect(spellBuffSpec.staminaCost).toBe(0);
    expect(spellBuffSpec.hooks[0]).toEqual({
      trigger: 'onAttacked',
      effect: { kind: 'retaliate', damageFlat: 12, isMagical: true },
    });
  });

  it('emits HealActionSpec with targetScope mapping and power selection', () => {
    const ctx = { magicalPower: 14, mundanePower: 8, defaultRank: 3 as const };

    const selfHeal = translateActionIr(
      {
        kind: 'heal',
        unitKey: 'maneuver:second wind',
        name: 'Second Wind',
        sourceKind: 'maneuver',
        usageTime: 'minor',
        targetScope: 'self',
        dice: DicePool.xdy(2, 4),
        flat: 1,
        powerMultiplier: 0.5,
        staminaCost: 1,
      },
      ctx,
    );
    expect(selfHeal.kind).toBe('heal');
    if (selfHeal.kind === 'heal') {
      expect(selfHeal.isMagical).toBe(false);
      expect(selfHeal.usageTime).toBe('minor');
      expect(selfHeal.targetScope).toBe('self');
      expect(selfHeal.staminaCost).toBe(1);
      expect(selfHeal.dice?.toString()).toBe('2d4');
      expect(selfHeal.flat).toBe(5);
    }

    const allyHeal = translateActionIr(
      {
        kind: 'heal',
        unitKey: 'spell:mend',
        name: 'Mend',
        sourceKind: 'spell',
        usageTime: 'standard',
        targetScope: 'ally',
        powerMultiplier: 1,
      },
      ctx,
    );
    expect(allyHeal.kind).toBe('heal');
    if (allyHeal.kind === 'heal') {
      expect(allyHeal.isMagical).toBe(true);
      expect(allyHeal.targetScope).toBe('ally');
      expect(allyHeal.flat).toBe(14);
    }

    const groupHeal = translateActionIr(
      {
        kind: 'heal',
        unitKey: 'maneuver:rally',
        name: 'Rally',
        sourceKind: 'maneuver',
        usageTime: 'standard',
        targetScope: 'self_and_allies',
        powerMultiplier: 1,
      },
      ctx,
    );
    expect(groupHeal.kind).toBe('heal');
    if (groupHeal.kind === 'heal') {
      expect(groupHeal.isMagical).toBe(false);
      expect(groupHeal.targetScope).toBe('ally');
      expect(groupHeal.flat).toBe(8);
    }
  });
});

describe('lowerActiveAbility: Stage 5f-b §2.2 fail-closed engine-gap routing', () => {
  function emptyParsed(unitKey: string): ParsedAbility {
    return {
      sourceKey: unitKey,
      clause: { kind: 'clause_sequence', clauses: [] },
      boilerplateConstants: [],
      dotSpecs: [],
      preEffects: [],
      postEffects: [],
      hitEffects: [],
      injuryEffects: [],
      rankUpgrades: [],
    };
  }

  it('emits MISSING_HOOK_ZONE_BARRIER for zoneBarrierSpec with no modeled primary action', () => {
    const base = emptyParsed('spell:test_wall');
    const result = lowerActiveAbility(
      { ...base, zoneBarrierSpec: { kind: 'wall', blocksPassage: true, hpFormula: 'twice_power' } },
      { corpus: 'spell', unitKey: 'spell:test_wall', name: 'Test Wall' },
    );
    expect(result.status).toBe('unsupported_engine_gap');
    expect(result.diagnostics[0]?.reasonCode).toBe('MISSING_HOOK_ZONE_BARRIER');
    expect(() => assertStrictCompileResult(result)).toThrow(StrictCompileError);
  });

  it('lowers delayed_form and next_turn_repeat hazards to complete delayed_damage IR', () => {
    for (const [mode, expectedTickOn] of [
      ['delayed_form', 'source_turn_start'],
      ['next_turn_repeat', 'source_turn_end'],
    ] as const) {
      const unitKey = `spell:test_${mode}`;
      const result = lowerActiveAbility(
        { ...emptyParsed(unitKey), hazardRepeatSpec: { mode } },
        { corpus: 'spell', unitKey, name: `Test ${mode}` },
      );
      expect(result.status).toBe('complete');
      expect(result.output?.kind).toBe('attack');
      if (result.output?.kind === 'attack') {
        expect(result.output.hooks).toEqual([
          expect.objectContaining({
            trigger: 'onHit',
            kind: 'delayed_damage',
            delayTurns: 1,
            tickOn: expectedTickOn,
          }),
        ]);
      }
    }
  });

  it('emits MISSING_HOOK_POISON_STAGE for poison progressStages and accuracyFromSpell', () => {
    const withStages = lowerActiveAbility(
      { ...emptyParsed('spell:test_poison_stages'), poisonSpec: { progressStages: 1 } },
      { corpus: 'spell', unitKey: 'spell:test_poison_stages', name: 'Test Poison Stages' },
    );
    expect(withStages.status).toBe('unsupported_engine_gap');
    expect(withStages.diagnostics[0]?.reasonCode).toBe('MISSING_HOOK_POISON_STAGE');
    expect(() => assertStrictCompileResult(withStages)).toThrow(StrictCompileError);

    const withAccuracy = lowerActiveAbility(
      { ...emptyParsed('spell:test_poison_acc'), poisonSpec: { accuracyFromSpell: true } },
      { corpus: 'spell', unitKey: 'spell:test_poison_acc', name: 'Test Poison Acc' },
    );
    expect(withAccuracy.status).toBe('unsupported_engine_gap');
    expect(withAccuracy.diagnostics[0]?.reasonCode).toBe('MISSING_HOOK_POISON_STAGE');
    expect(() => assertStrictCompileResult(withAccuracy)).toThrow(StrictCompileError);
  });

  it('lowers on_attack_roll or dismissOnUse trigger specs as complete self_buff IR', () => {
    const onAttackRoll = lowerActiveAbility(
      {
        ...emptyParsed('spell:instant_reversal'),
        sustainTriggerSpec: { phase: 'on_attack_roll' },
      },
      { corpus: 'spell', unitKey: 'spell:instant_reversal', name: 'Instant Reversal' },
    );
    expect(onAttackRoll.status).toBe('complete');
    expect(onAttackRoll.output?.kind).toBe('self_buff');

    const dismissOnUse = lowerActiveAbility(
      {
        ...emptyParsed('spell:instant_reversal_dismiss'),
        sustainTriggerSpec: { phase: 'on_sustain', dismissOnUse: true },
      },
      {
        corpus: 'spell',
        unitKey: 'spell:instant_reversal_dismiss',
        name: 'Instant Reversal Dismiss',
      },
    );
    expect(dismissOnUse.status).toBe('complete');
    expect(dismissOnUse.output?.kind).toBe('self_buff');
  });

  it('lowers spell:icecraft with Cold weapon tag grant and spell:time lock -- location with flickerActive', () => {
    const icecraft = parseAbilityFromUnit(getUnit('spell:icecraft'));
    expect(icecraft.ok).toBe(true);
    if (icecraft.ok) {
      const result = lowerActiveAbility(icecraft.ability, {
        corpus: 'spell',
        unitKey: 'spell:icecraft',
        name: 'Icecraft',
      });
      expect(result.status).toBe('complete');
      expect(result.output?.kind).toBe('self_buff');
      if (result.output?.kind === 'self_buff') {
        expect(result.output.weaponTagGrant).toEqual(['Cold']);
      }
    }

    const timeLockLoc = parseAbilityFromUnit(getUnit('spell:time lock -- location'));
    expect(timeLockLoc.ok).toBe(true);
    if (timeLockLoc.ok) {
      const result = lowerActiveAbility(timeLockLoc.ability, {
        corpus: 'spell',
        unitKey: 'spell:time lock -- location',
        name: 'Time Lock -- Location',
      });
      expect(result.status).toBe('complete');
      expect(result.output?.kind).toBe('self_buff');
      if (result.output?.kind === 'self_buff') {
        expect(result.output.flickerActive).toBe(true);
        expect(result.output.missChanceValue).toBe(0.5);
      }
    }
  });

  it('keeps modeled attack spells complete when carrying secondary zone/repeat/poison riders', () => {
    const parsed = parseActiveAbility(
      'Make an attack vs. Reflex against a creature within Short range. Hit: 2d6 damage + power.',
      'spell:modeled_with_rider',
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }
    const result = lowerActiveAbility(
      {
        ...parsed.ability,
        zoneBarrierSpec: { kind: 'zone', growsOverTime: true },
        hazardRepeatSpec: { mode: 'next_turn_repeat' },
        poisonSpec: { accuracyFromSpell: true },
        sustainTriggerSpec: { phase: 'on_attack_roll', dismissOnUse: true },
      },
      { corpus: 'spell', unitKey: 'spell:modeled_with_rider', name: 'Modeled With Rider' },
    );
    expect(result.status).toBe('complete');
    expect(result.output?.kind).toBe('attack');
  });
});

describe('Stage 5f-d Step 1: deterministic routing for all 15 previously UNPARSED_CLAUSE units', () => {
  it.each([
    ['cantrip:feather fall', 'unsupported_engine_gap', 'MISSING_HOOK_MOVEMENT_MODE'],
    ['cantrip:aquatic freedom', 'unsupported_engine_gap', 'MISSING_HOOK_MOVEMENT_MODE'],
    ['cantrip:crystal growth', 'unsupported_engine_gap', 'MISSING_HOOK_RESOURCE_ECONOMY'],
    ['spell:wind screen', 'complete', undefined],
    ['spell:greater wind screen', 'complete', undefined],
    ['spell:endure tribulation', 'complete', undefined],
    ['spell:sudden jellification', 'complete', undefined],
    ['spell:kinetic ablation', 'complete', undefined],
    ['spell:daunting presence', 'complete', undefined],
    ['spell:efficient daunting presence', 'complete', undefined],
    ['spell:enduring fearsome aura', 'complete', undefined],
    ['spell:intense fearsome aura', 'complete', undefined],
    ['spell:earthen anchor', 'complete', undefined],
    ['spell:mass earthen anchor', 'complete', undefined],
    ['spell:extra chain', 'complete', undefined],
  ] as const)('routes %s -> %s (%s)', (unitKey, expectedStatus, expectedReason) => {
    const unit = getUnit(unitKey);
    const parsed = parseAbilityFromUnit(unit);
    expect(parsed.ok, parsed.ok ? '' : parsed.message).toBe(true);
    if (!parsed.ok) {
      return;
    }
    const lowered = lowerActiveAbility(
      parsed.ability,
      {
        corpus: unit.corpus,
        unitKey: unit.unitKey,
        name: unit.name,
        ...(unit.rank !== undefined ? { rank: unit.rank } : {}),
        ...(unit.usageTime !== undefined ? { usageTime: unit.usageTime } : {}),
      },
      ESCAPE_HATCH_REGISTRY,
    );
    expect(lowered.status).toBe(expectedStatus);
    if (expectedReason) {
      expect(lowered.diagnostics[0]?.reasonCode).toBe(expectedReason);
    } else {
      const expectedKind =
        unitKey === 'spell:endure tribulation' ||
        unitKey === 'spell:sudden jellification' ||
        unitKey === 'spell:kinetic ablation' ||
        unitKey === 'spell:wind screen' ||
        unitKey === 'spell:greater wind screen' ||
        unitKey === 'spell:earthen anchor' ||
        unitKey === 'spell:mass earthen anchor' ||
        unitKey === 'spell:extra chain'
          ? 'self_buff'
          : 'attack';
      expect(lowered.output?.kind).toBe(expectedKind);
    }
  });
});

describe('compileActiveAbilityResult & compileBuildUnits strict compilation', () => {
  it('returns ok: true for complete ability and ok: false fallback for unmodeled allowlisted cantrip', () => {
    const complete = compileActiveAbilityResult(getUnit('spell:fireball'));
    expect(complete.ok).toBe(true);
    if (complete.ok) {
      expect(complete.action.kind).toBe('attack');
    }

    const gap = compileActiveAbilityResult(getUnit('spell:acidic blood'));
    expect(gap.ok).toBe(true);
    if (gap.ok) {
      expect(gap.action.kind).toBe('self_buff');
    }

    const unparsed = compileActiveAbilityResult(getUnit('spell:amnesiac charm'));
    expect(unparsed.ok).toBe(true);
    if (unparsed.ok) {
      expect(unparsed.action.kind).toBe('attack');
    }

    const cantrip = compileActiveAbilityResult(getUnit('cantrip:bramblepatch'));
    expect(cantrip.ok).toBe(false);
    if (!cantrip.ok) {
      expect(cantrip.fallback.status).toBe('unsupported_engine_gap');
    }
  });

  it('excludes allowlisted unmodeled cantrips and narrative-only abilities into excludedUnitKeys and throws on unknown failures', () => {
    const narrativeUnit: IntermediateUnit = {
      ...getUnit('spell:instant copy'),
      roles: ['narrative'],
    };
    const actionUnits = [
      getUnit('spell:fireball'),
      getUnit('spell:delayed fireball'),
      getUnit('spell:acidic blood'),
      getUnit('cantrip:bramblepatch'),
      narrativeUnit,
    ];

    const compiled = compileBuildUnits({
      archetypeUnits: [],
      featUnits: [],
      actionUnits,
    });

    expect(compiled.actions.map((a) => a.unitKey)).toEqual([
      'spell:fireball',
      'spell:delayed fireball',
      'spell:acidic blood',
    ]);
    expect(compiled.escapeHatchUnitKeys).toEqual([]);
    expect(compiled.excludedUnitKeys).toEqual(['cantrip:bramblepatch', 'spell:instant copy']);

    const unknownUnit = {
      ...getUnit('cantrip:bramblepatch'),
      unitKey: 'spell:unknown_unmodeled_test',
      name: 'Unknown Unmodeled Test',
    };
    expect(() =>
      compileBuildUnits({
        archetypeUnits: [],
        featUnits: [],
        actionUnits: [unknownUnit],
      }),
    ).toThrow(StrictCompileError);
  });

  it('does not exclude mixed-role abilities that include narrative alongside a combat role', () => {
    const mixedRoleUnit = {
      ...getUnit('spell:fireball'),
      roles: ['damage', 'narrative'],
    };
    const compiled = compileBuildUnits({
      archetypeUnits: [],
      featUnits: [],
      actionUnits: [mixedRoleUnit],
    });
    expect(compiled.excludedUnitKeys).toEqual([]);
    expect(compiled.actions.map((a) => a.unitKey)).toEqual(['spell:fireball']);
  });

  it('leaves excludedUnitKeys empty when every active ability compiles cleanly', () => {
    const delayedRes = compileActiveAbilityResult(getUnit('spell:delayed fireball'));
    expect(delayedRes.ok).toBe(true);
    if (delayedRes.ok && delayedRes.action.kind === 'attack') {
      expect(delayedRes.action.escapeHatch).toBeUndefined();
    }

    const compiled = compileBuildUnits({
      archetypeUnits: [],
      featUnits: [],
      actionUnits: [getUnit('spell:fireball'), getUnit('spell:delayed fireball')],
    });
    expect(compiled.excludedUnitKeys).toEqual([]);
    expect(compiled.escapeHatchUnitKeys).toEqual([]);
  });

  it('applies rank upgrades using meta.rank for archetype corpus and supports extended upgrade kinds', () => {
    const parsed: ParsedAbility = {
      sourceKey: 'archetype:test_blade',
      boilerplateConstants: [],
      dotSpecs: [],
      preEffects: [],
      postEffects: [],
      hitEffects: [],
      injuryEffects: [],
      clause: {
        kind: 'clause_attack',
        defense: { kind: 'defense_handle', defense: 'armor_defense' },
        target: { kind: 'target_single', selector: 'enemy' },
        onHit: { kind: 'clause_sequence', clauses: [] },
        options: {
          isStrike: true,
          conditionalMultiplier: { requires: 'injured', multiplier: 2 },
        },
      },
      rankUpgrades: [
        { level: 2, kind: 'weapon_multiplier', multiplier: 3 },
        { level: 2, kind: 'accuracy_bonus', value: 2 },
        { level: 2, kind: 'extra_damage_power_factor', powerFactor: 0.5 },
        {
          level: 2,
          kind: 'extra_damage_power_per_die',
          powerPerDie: { dieSize: 6, powerDivisor: 2 },
        },
        { level: 2, kind: 'conditional_multiplier_upgrade', multiplier: 3 },
        { level: 4, kind: 'global_multiplier', multiplier: 2 },
      ],
    };
    const result = lowerActiveAbility(parsed, {
      corpus: 'archetype',
      unitKey: 'archetype:test_blade',
      name: 'Test Blade',
      rank: 2,
    });
    expect(result.status).toBe('complete');
    if (result.output?.kind === 'attack') {
      expect(result.output.options.weaponMultiplier).toBe(3);
      expect(result.output.options.accuracyModifier).toBe(2);
      expect(result.output.options.extraDamage?.powerFactor).toBe(0.5);
      expect(result.output.options.extraDamage?.powerPerDie).toEqual({
        dieSize: 6,
        powerDivisor: 2,
      });
      expect(result.output.options.conditionalMultiplier?.multiplier).toBe(3);
      expect(result.output.options.globalMultiplier).toBeUndefined();
    }
  });

  it('attaches spatialExclusions for non-grid maneuvers via MANEUVER_SPATIAL_EXCLUSIONS', () => {
    expect(Object.isFrozen(MANEUVER_SPATIAL_EXCLUSIONS)).toBe(true);

    const makeParsedAttack = (halfOnMiss = false): ParsedAbility => ({
      sourceKey: 'test:spatial',
      boilerplateConstants: [],
      dotSpecs: [],
      preEffects: [],
      postEffects: [],
      hitEffects: [],
      injuryEffects: [],
      clause: {
        kind: 'clause_attack',
        defense: { kind: 'defense_handle', defense: 'armor_defense' },
        target: { kind: 'target_single', selector: 'enemy' },
        onHit: { kind: 'clause_sequence', clauses: [] },
        options: { isStrike: true, ...(halfOnMiss ? { halfOnMiss: true } : {}) },
      },
      rankUpgrades: [],
    });

    const cases = [
      { key: 'maneuver:body bludgeon', name: 'Body Bludgeon', expected: ['target_bounce'] },
      { key: 'maneuver:body bludgeon+', name: 'Body Bludgeon+', expected: ['target_bounce'] },
      {
        key: 'maneuver:rain of arrows',
        name: 'Rain of Arrows',
        expected: ['movement_path'],
        halfOnMiss: true,
      },
      {
        key: 'maneuver:rain of arrows+',
        name: 'Rain of Arrows+',
        expected: ['movement_path'],
        halfOnMiss: true,
      },
      { key: 'maneuver:ricochet', name: 'Ricochet', expected: ['target_bounce'] },
      { key: 'maneuver:ricochet+', name: 'Ricochet+', expected: ['target_bounce'] },
    ] as const;

    for (const c of cases) {
      const lowered = lowerActiveAbility(makeParsedAttack('halfOnMiss' in c && c.halfOnMiss), {
        corpus: 'maneuver',
        unitKey: c.key,
        name: c.name,
        rank: 3,
      });
      expect(lowered.status).toBe('complete');
      expect(lowered.output?.spatialExclusions).toEqual(c.expected);
      if ('halfOnMiss' in c && c.halfOnMiss && lowered.output?.kind === 'attack') {
        expect(lowered.output.options.halfOnMiss).toBe(true);
      }
    }
  });
});

describe('Step 2: amnesiac charm, deep earthen anchor, and dispel/suppress spells', () => {
  it('parses and lowers spell:amnesiac charm as complete Mental attack', () => {
    const res = compileActiveAbilityResult(getUnit('spell:amnesiac charm'));
    expect(res.ok).toBe(true);
    if (!res.ok) {
      return;
    }
    expect(res.action.kind).toBe('attack');
    if (res.action.kind === 'attack') {
      expect(res.action.defenses).toEqual(['mental']);
      expect(res.action.isMagical).toBe(true);
      expect(res.action.durationType).toBe('sustain_minor');
    }
  });

  it('parses and lowers spell:deep earthen anchor with optimal grounded toggle', () => {
    const res = compileActiveAbilityResult(getUnit('spell:deep earthen anchor'));
    expect(res.ok).toBe(true);
    if (!res.ok) {
      return;
    }
    expect(res.action.kind).toBe('self_buff');
    if (res.action.kind === 'self_buff') {
      expect(res.action.groundedAnchorImmunity).toBe(true);
      expect(res.action.groundedOptimal).toBe(true);
      expect(res.action.durationType).toBe('attune');
    }
  });

  it('lowers suppress magic, greater suppress magic, and dispel magic with dispel_effect hook and area_square_random', () => {
    const cases = [
      { key: 'spell:suppress magic', dispelMode: 'suppress', affectsCurses: undefined },
      { key: 'spell:greater suppress magic', dispelMode: 'suppress', affectsCurses: true },
      { key: 'spell:dispel magic', dispelMode: 'end', affectsCurses: undefined },
    ] as const;

    for (const c of cases) {
      const res = compileActiveAbilityResult(getUnit(c.key));
      expect(res.ok, c.key).toBe(true);
      if (!res.ok) {
        continue;
      }
      expect(res.action.kind).toBe('attack');
      if (res.action.kind === 'attack') {
        expect(res.action.options.cannotExplode).toBe(true);
        expect(res.action.spatialExclusions).toEqual(['area_square_random']);
        expect(res.action.hooks).toEqual([
          {
            trigger: 'onHit',
            kind: 'dispel_effect',
            dispelMode: c.dispelMode,
            ...(c.affectsCurses !== undefined ? { affectsCurses: c.affectsCurses } : {}),
            affectsTargetScope: 'random_active_magic',
          },
        ]);
      }
    }
  });
});

describe('resolveCostCooldown', () => {
  it('lowers brief_cooldown, barrier_cooldown, and ice_crystal (with alsoBarrierCooldown) to cooldown: 2', () => {
    const cases: Array<{ label: string; text: string }> = [
      {
        label: 'brief_cooldown',
        text: "Cost: You briefly can't use this ability again. Make a melee strike.",
      },
      {
        label: 'barrier_cooldown',
        text: 'Cost: You briefly cannot use this ability or any other Barrier ability. Make a melee strike.',
      },
      {
        label: 'ice_crystal with alsoBarrierCooldown',
        text: 'Cost: 1 ice crystal. In addition, you briefly cannot use this ability or any other Barrier ability. Make a melee strike.',
      },
    ];

    for (const c of cases) {
      const parsed = parseActiveAbility(normalizeUnitText(c.text), `maneuver:test ${c.label}`);
      expect(parsed.ok, `${c.label}: ${parsed.ok ? '' : parsed.message}`).toBe(true);
      if (!parsed.ok) {
        continue;
      }
      const lowered = lowerActiveAbility(
        parsed.ability,
        {
          corpus: 'maneuver',
          unitKey: `maneuver:test ${c.label}`,
          name: `Test ${c.label}`,
          rank: 1,
        },
        ESCAPE_HATCH_REGISTRY,
      );
      expect(lowered.status, c.label).toBe('complete');
      expect(lowered.output?.kind, c.label).toBe('attack');
      if (lowered.output?.kind === 'attack') {
        expect(lowered.output.cooldown, c.label).toBe(2);
      }
    }
  });

  it('does not set cooldown on Steady Slam despite \\briefly \\dazed in its injury clause', () => {
    const steadySlam = mustLower('maneuver:steady slam');
    expect(steadySlam.kind).toBe('attack');
    if (steadySlam.kind === 'attack') {
      expect(steadySlam.cooldown).toBeUndefined();
    }
  });
});
