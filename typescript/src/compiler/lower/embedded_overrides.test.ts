import { describe, expect, it } from 'vitest';

import {
  KNOWN_ENGINE_GAP_REASONS,
  NON_COMBAT_REASONS,
  NON_COMBAT_SPATIAL_EXCLUSIONS,
  PENDING_CHOICE_REASONS,
} from '@src/compiler/lower/embedded_action_classifications';
import type { EmbeddedActionContext } from '@src/compiler/lower/embedded_action_lower';
import { EMBEDDED_FORM_OVERRIDES } from '@src/compiler/lower/embedded_form_overrides';
import { EMBEDDED_STRIKE_OVERRIDES } from '@src/compiler/lower/embedded_strike_overrides';
import { EMBEDDED_SUPPORT_OVERRIDES } from '@src/compiler/lower/embedded_support_overrides';

function ctx(overrides: Partial<EmbeddedActionContext> = {}): EmbeddedActionContext {
  return {
    corpus: 'archetype',
    unitKey: 'test_unit',
    rank: 3,
    ...overrides,
  };
}

const DEFERRED_PENDING_CHOICE = ['shift_body', 'creature_of_the_night'] as const;

const DEFERRED_NON_COMBAT = [
  'miracle',
  'revivify',
  'elemental_control',
  'form_of_the_fish',
  'form_of_the_hawk',
  'form_of_the_monkey',
  'form_of_the_rat',
  'myriad_form',
  'photosynthesis',
  'plantspeaker',
  'detect_anathema',
  'ingest_object',
  'fey_charm',
  'luring_song',
  'siren_song',
  'charming_gaze',
] as const;

const DEFERRED_NARRATIVE_SOCIAL = [
  'miracle',
  'fey_charm',
  'luring_song',
  'siren_song',
  'charming_gaze',
] as const;

const DEFERRED_ENGINE_GAPS = [
  'form_of_the_viper',
  'pass_judgment',
  'ancestral_battlecry',
  'share_boon',
  'celestial_benevolence',
  'fateseal',
  'imbue_projectile',
  'spellstrike',
  'countermagic',
  'twinspell',
  'consume_wealth',
  'dominating_gaze',
] as const;

const DEFERRED_STRIKES = [
  'elemental_infusion',
  'smite',
  'shifting_claw',
  'sharpening_slash',
  'violent_hand',
] as const;

const DEFERRED_SUPPORT = [
  'divine_aid',
  'lay_on_hands',
  'vital_restoration',
  'exchange_soul_fragment',
  'exchange_vitality',
  'denounce_the_heathens',
  'scouring_light',
  'draconic_breath',
  'dragon_breath',
  'sudden_entropy',
  'essence_spike',
  'mindbreak',
  'animate_plants',
  'quarry',
] as const;

const DEFERRED_FORMS = [
  'form_of_the_bear',
  'form_of_the_bull',
  'form_of_the_constrictor',
  'form_of_the_hound',
  'form_of_the_wolf',
] as const;

describe('embedded_overrides Step 3 coverage', () => {
  it('classifies all 30 deferred non-compiled slugs and removes quarry from engine gaps', () => {
    for (const slug of DEFERRED_PENDING_CHOICE) {
      expect(PENDING_CHOICE_REASONS[slug], slug).toBeTruthy();
    }
    for (const slug of DEFERRED_NON_COMBAT) {
      expect(NON_COMBAT_REASONS[slug], slug).toBeTruthy();
    }
    for (const slug of DEFERRED_NARRATIVE_SOCIAL) {
      expect(NON_COMBAT_SPATIAL_EXCLUSIONS[slug], slug).toBe('narrative_social');
    }
    for (const slug of DEFERRED_ENGINE_GAPS) {
      expect(KNOWN_ENGINE_GAP_REASONS[slug], slug).toBeTruthy();
    }
    expect(KNOWN_ENGINE_GAP_REASONS.quarry).toBeUndefined();
  });

  it('registers all 5 strikes, 14 support overrides (incl. quarry), and 5 forms with no table overlap', () => {
    for (const slug of DEFERRED_STRIKES) {
      expect(EMBEDDED_STRIKE_OVERRIDES[slug], slug).toBeTypeOf('function');
    }
    for (const slug of DEFERRED_SUPPORT) {
      expect(EMBEDDED_SUPPORT_OVERRIDES[slug], slug).toBeTypeOf('function');
    }
    for (const slug of DEFERRED_FORMS) {
      expect(EMBEDDED_FORM_OVERRIDES[slug], slug).toBeTypeOf('function');
    }

    const buckets: readonly [string, readonly string[]][] = [
      ['PENDING_CHOICE_REASONS', Object.keys(PENDING_CHOICE_REASONS)],
      ['NON_COMBAT_REASONS', Object.keys(NON_COMBAT_REASONS)],
      ['KNOWN_ENGINE_GAP_REASONS', Object.keys(KNOWN_ENGINE_GAP_REASONS)],
      ['EMBEDDED_STRIKE_OVERRIDES', Object.keys(EMBEDDED_STRIKE_OVERRIDES)],
      ['EMBEDDED_SUPPORT_OVERRIDES', Object.keys(EMBEDDED_SUPPORT_OVERRIDES)],
      ['EMBEDDED_FORM_OVERRIDES', Object.keys(EMBEDDED_FORM_OVERRIDES)],
    ];
    const seen = new Map<string, string>();
    for (const [bucketName, keys] of buckets) {
      for (const key of keys) {
        expect(seen.get(key), `${key} duplicated in ${bucketName}`).toBeUndefined();
        seen.set(key, bucketName);
      }
    }
  });

  it('scales embedded strike overrides across ranks and levels', () => {
    const ei1 = EMBEDDED_STRIKE_OVERRIDES.elemental_infusion!(
      'Elemental Infusion',
      ctx({ rank: 1 }),
    );
    const ei4 = EMBEDDED_STRIKE_OVERRIDES.elemental_infusion!(
      'Elemental Infusion',
      ctx({ rank: 4 }),
    );
    const ei7 = EMBEDDED_STRIKE_OVERRIDES.elemental_infusion!(
      'Elemental Infusion',
      ctx({ rank: 7 }),
    );
    expect(ei1.kind).toBe('attack');
    if (ei1.kind === 'attack' && ei4.kind === 'attack' && ei7.kind === 'attack') {
      expect(ei1.isMagical).toBe(true);
      expect(ei1.hybridPowerStrengthFactor).toBeUndefined();
      expect(ei1.options.variantChoices?.map((v) => v.label)).toEqual([
        'Air',
        'Earth',
        'Fire',
        'Water',
      ]);
      expect(ei4.hybridPowerStrengthFactor).toBe(0.5);
      expect(ei4.options.extraDamage?.powerPerDie?.powerDivisor).toBe(8);
      expect(ei7.options.weaponMultiplier).toBe(3);
      expect(ei7.options.extraDamage?.powerPerDie?.powerDivisor).toBe(6);
    }

    const smite1 = EMBEDDED_STRIKE_OVERRIDES.smite!('Smite', ctx({ rank: 1 }));
    const smite2 = EMBEDDED_STRIKE_OVERRIDES.smite!('Smite', ctx({ rank: 2 }));
    const smite3 = EMBEDDED_STRIKE_OVERRIDES.smite!('Smite', ctx({ rank: 3 }));
    const smite4 = EMBEDDED_STRIKE_OVERRIDES.smite!('Smite', ctx({ rank: 4 }));
    const smite5 = EMBEDDED_STRIKE_OVERRIDES.smite!('Smite', ctx({ rank: 5 }));
    const smite6 = EMBEDDED_STRIKE_OVERRIDES.smite!('Smite', ctx({ rank: 6 }));
    const smite7 = EMBEDDED_STRIKE_OVERRIDES.smite!('Smite', ctx({ rank: 7 }));
    if (
      smite1.kind === 'attack' &&
      smite2.kind === 'attack' &&
      smite3.kind === 'attack' &&
      smite4.kind === 'attack' &&
      smite5.kind === 'attack' &&
      smite6.kind === 'attack' &&
      smite7.kind === 'attack'
    ) {
      expect(smite1.hybridPowerStrengthFactor).toBe(0.5);
      expect(smite1.options.weaponMultiplier).toBe(1);
      expect(smite1.options.extraDamage).toBeUndefined();

      expect(smite2.hybridPowerStrengthFactor).toBe(1);
      expect(smite2.options.weaponMultiplier).toBe(1);
      expect(smite2.options.extraDamage).toBeUndefined();

      expect(smite3.options.weaponMultiplier).toBe(1);
      expect(smite3.options.extraDamage).toEqual({ powerFactor: 0.5 });

      expect(smite4.options.weaponMultiplier).toBe(2);
      expect(smite4.options.extraDamage).toEqual({ powerFactor: 0.5 });

      expect(smite5.options.weaponMultiplier).toBe(2);
      expect(smite5.options.extraDamage).toEqual({ powerFactor: 1 });

      expect(smite6.options.weaponMultiplier).toBe(4);
      expect(smite6.options.extraDamage).toEqual({ powerFactor: 1 });

      expect(smite7.hybridPowerStrengthFactor).toBe(1);
      expect(smite7.options.weaponMultiplier).toBe(4);
      expect(smite7.options.extraDamage).toEqual({
        powerPerDie: { dieSize: 6, powerDivisor: 2 },
      });
    }

    const claw3 = EMBEDDED_STRIKE_OVERRIDES.shifting_claw!('Shifting Claw', ctx({ rank: 3 }));
    const claw5 = EMBEDDED_STRIKE_OVERRIDES.shifting_claw!('Shifting Claw', ctx({ rank: 5 }));
    const claw7 = EMBEDDED_STRIKE_OVERRIDES.shifting_claw!('Shifting Claw', ctx({ rank: 7 }));
    if (claw3.kind === 'attack' && claw5.kind === 'attack' && claw7.kind === 'attack') {
      expect(claw3.options.weaponMultiplier).toBe(2);
      expect(claw5.options.weaponMultiplier).toBe(3);
      expect(claw5.options.extraDamage?.powerFactor).toBe(0.5);
      expect(claw7.options.weaponMultiplier).toBe(2);
      expect(claw7.options.extraDamage?.powerFactor).toBe(1);
    }

    const slash = EMBEDDED_STRIKE_OVERRIDES.sharpening_slash!('Sharpening Slash', ctx({ rank: 5 }));
    if (slash.kind === 'attack') {
      expect(slash.isMagical).toBe(false);
      expect(slash.postSelfEffects).toEqual(['honed']);
      expect(slash.options.weaponMultiplier).toBe(2);
    }

    const vh6 = EMBEDDED_STRIKE_OVERRIDES.violent_hand!('Violent Hand', ctx({ level: 6 }));
    const vh12 = EMBEDDED_STRIKE_OVERRIDES.violent_hand!('Violent Hand', ctx({ level: 12 }));
    const vh18 = EMBEDDED_STRIKE_OVERRIDES.violent_hand!('Violent Hand', ctx({ level: 18 }));
    if (vh6.kind === 'attack' && vh12.kind === 'attack' && vh18.kind === 'attack') {
      expect(vh6.options.isMelee).toBe(true);
      expect(vh6.options.weaponMultiplier).toBe(2);
      expect(vh6.options.extraDamage).toBeUndefined();
      expect(vh12.options.weaponMultiplier).toBe(3);
      expect(vh12.options.extraDamage?.powerFactor).toBe(0.5);
      expect(vh18.options.weaponMultiplier).toBe(8);
    }
  });

  it('scales embedded support, heal, attack, and quarry overrides', () => {
    const da = EMBEDDED_SUPPORT_OVERRIDES.divine_aid!('Divine Aid', ctx({ rank: 7 }));
    expect(da.kind).toBe('heal');
    if (da.kind === 'heal') {
      expect(da.staminaCost).toBe(1);
      expect(da.targetScope).toBe('ally');
      expect(da.effects).toEqual(['braced']);
      expect(da.powerMultiplier).toBe(1);
    }

    const loh = EMBEDDED_SUPPORT_OVERRIDES.lay_on_hands!('Lay on Hands', ctx({ rank: 5 }));
    if (loh.kind === 'heal') {
      expect(loh.removeConditions).toBe(1);
      expect(loh.staminaCost).toBe(1);
    }

    const vr3 = EMBEDDED_SUPPORT_OVERRIDES.vital_restoration!(
      'Vital Restoration',
      ctx({ rank: 3 }),
    );
    const vr7 = EMBEDDED_SUPPORT_OVERRIDES.vital_restoration!(
      'Vital Restoration',
      ctx({ rank: 7 }),
    );
    if (vr3.kind === 'heal' && vr7.kind === 'heal') {
      expect(vr3.staminaCost).toBe(3);
      expect(vr3.removeVitalWounds).toBe(1);
      expect(vr7.staminaCost).toBe(1);
      expect(vr7.removeVitalWounds).toBe(2);
    }

    const esf = EMBEDDED_SUPPORT_OVERRIDES.exchange_soul_fragment!(
      'Exchange Soul Fragment',
      ctx({ rank: 6 }),
    );
    if (esf.kind === 'heal') {
      expect(esf.targetScope).toBe('self');
      expect(esf.removeConditions).toBe(1);
      expect(esf.hooks?.[0]?.repeatNextTurn).toBe(true);
    }

    const ev = EMBEDDED_SUPPORT_OVERRIDES.exchange_vitality!('Exchange Vitality', ctx());
    if (ev.kind === 'self_buff') {
      expect(ev.effects.map((e) => e.effectId)).toEqual(['empowered', 'fortified']);
      expect(ev.hooks?.[0]?.repeatNextTurn).toBe(true);
    }

    const dth3 = EMBEDDED_SUPPORT_OVERRIDES.denounce_the_heathens!(
      'Denounce the Heathens',
      ctx({ rank: 3 }),
    );
    const dth7 = EMBEDDED_SUPPORT_OVERRIDES.denounce_the_heathens!(
      'Denounce the Heathens',
      ctx({ rank: 7 }),
    );
    if (dth3.kind === 'attack' && dth7.kind === 'attack') {
      expect(dth3.defenses).toEqual(['mental']);
      expect(dth3.areaShape).toBe('radius');
      expect(dth3.areaSize).toBe('med');
      expect(dth3.hooks[0]?.duration).toBe('brief');
      expect(dth7.hooks[0]?.duration).toBe('condition');
    }

    const sl = EMBEDDED_SUPPORT_OVERRIDES.scouring_light!('Scouring Light', ctx({ level: 15 }));
    if (sl.kind === 'attack') {
      expect(sl.durationType).toBe('sustain_standard');
      expect(sl.areaShape).toBe('line');
      expect(sl.options.halfOnMiss).toBe(true);
      expect(sl.powerMultiplier).toBe(1);
    }

    const db1 = EMBEDDED_SUPPORT_OVERRIDES.draconic_breath!('Draconic Breath', ctx({ rank: 8 }));
    const db2 = EMBEDDED_SUPPORT_OVERRIDES.dragon_breath!('Dragon Breath', ctx({ rank: 8 }));
    if (db1.kind === 'attack' && db2.kind === 'attack') {
      expect(db1.cooldown).toBe(2);
      expect(db1.areaShape).toBe('line');
      expect(db1.damageDice?.toString()).toBe(db2.damageDice?.toString());
    }

    const se = EMBEDDED_SUPPORT_OVERRIDES.sudden_entropy!('Sudden Entropy', ctx({ level: 18 }));
    if (se.kind === 'attack') {
      expect(se.defenses).toEqual(['fortitude']);
      expect(se.powerMultiplier).toBe(1);
    }

    const es = EMBEDDED_SUPPORT_OVERRIDES.essence_spike!('Essence Spike', ctx({ rank: 5 }));
    if (es.kind === 'attack') {
      expect(es.defenses).toEqual(['armor_defense']);
      expect(es.useHigherPower).toBe(true);
    }

    const mb6 = EMBEDDED_SUPPORT_OVERRIDES.mindbreak!('Mindbreak', ctx({ level: 6 }));
    const mb21 = EMBEDDED_SUPPORT_OVERRIDES.mindbreak!('Mindbreak', ctx({ level: 21 }));
    if (mb6.kind === 'attack' && mb21.kind === 'attack') {
      expect(mb6.cooldown).toBe(2);
      expect(mb6.hooks[0]?.effectId).toBe('dazed');
      expect(mb21.hooks[0]?.effectId).toBe('confused');
    }

    const ap3 = EMBEDDED_SUPPORT_OVERRIDES.animate_plants!('Animate Plants', ctx({ rank: 3 }));
    const ap7 = EMBEDDED_SUPPORT_OVERRIDES.animate_plants!('Animate Plants', ctx({ rank: 7 }));
    if (ap3.kind === 'attack' && ap7.kind === 'attack') {
      expect(ap3.defenses).toEqual(['reflex']);
      expect(ap3.hooks[0]?.effectId).toBe('slowed');
      expect(ap3.hooks[1]?.dice?.toString()).toBe('1d8');
      expect(ap7.hooks[1]?.dice?.toString()).toBe('2d10');
    }

    const q1 = EMBEDDED_SUPPORT_OVERRIDES.quarry!('Quarry', ctx({ rank: 1 }));
    const q6 = EMBEDDED_SUPPORT_OVERRIDES.quarry!('Quarry', ctx({ rank: 6 }));
    if (q1.kind === 'self_buff' && q6.kind === 'self_buff') {
      expect(q1.usageTime).toBe('minor');
      expect(q1.durationType).toBe('sustain_minor');
      expect(q1.targetScope).toBe('ally');
      expect(q1.setsQuarry).toBe(1);
      expect(q6.setsQuarry).toBe(2);
    }
  });

  it('builds all 5 Shifter combat form overlays with expected traits', () => {
    const bear = EMBEDDED_FORM_OVERRIDES.form_of_the_bear!('Form of the Bear', ctx({ rank: 4 }));
    if (bear.kind === 'self_buff') {
      expect(bear.defenseModifiers?.[0]).toEqual({
        defense: 'fortitude',
        value: 2,
        sourceKind: 'enhancement',
      });
      expect(bear.naturalWeaponOverlay?.name).toBe('Bite');
    }

    const bull = EMBEDDED_FORM_OVERRIDES.form_of_the_bull!('Form of the Bull', ctx({ rank: 1 }));
    if (bull.kind === 'self_buff') {
      expect(bull.naturalWeaponOverlay?.name).toBe('Gore');
      expect(bull.spatialExclusions).toContain('movement_path');
    }

    const constrictor = EMBEDDED_FORM_OVERRIDES.form_of_the_constrictor!(
      'Form of the Constrictor',
      ctx({ rank: 1 }),
    );
    if (constrictor.kind === 'self_buff') {
      expect(constrictor.defenseModifiers?.[0]?.defense).toBe('brawn');
      expect(constrictor.defenseModifiers?.[0]?.value).toBe(1);
    }

    const hound = EMBEDDED_FORM_OVERRIDES.form_of_the_hound!('Form of the Hound', ctx({ rank: 5 }));
    if (hound.kind === 'self_buff') {
      expect(hound.speedBonus).toBe(10);
      expect(hound.naturalWeaponOverlay?.tags).toContain('Heavy');
    }

    const wolf = EMBEDDED_FORM_OVERRIDES.form_of_the_wolf!('Form of the Wolf', ctx({ rank: 5 }));
    if (wolf.kind === 'self_buff') {
      expect(wolf.naturalWeaponOverlay?.name).toBe('Bite');
      expect(wolf.spatialExclusions).toContain('adjacency_flanking');
    }
  });
});
