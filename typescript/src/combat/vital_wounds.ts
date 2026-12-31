import type {
  CombatantRuntimeState,
  CombatantSnapshot,
  SeededRng,
  VitalWoundEffect,
} from '@src/combat/combat_types';

export interface VitalWoundModifiers {
  accuracy: number;
  defenses: number;
  speed: number;
  brawn: number;
  fortitude: number;
  reflex: number;
  mental: number;
}

export interface DamageApplicationResult {
  woundsTaken: number;
  triggeredInjury: boolean;
}

/**
 * Maps a vital roll result (1d10 - 2 * priorWounds + vitalRollsBonus) to its VitalWoundEffect
 * per Combat.tex Table "Vital Wound Effects" (L160-175).
 */
export function resolveVitalRollEffect(roll: number): VitalWoundEffect {
  if (roll <= -6) {
    return 'immediate_death';
  }
  if (roll <= 0) {
    return 'dying';
  }
  switch (roll) {
    case 1:
      return 'unconscious_while_injured';
    case 2:
      return 'accuracy_minus_1';
    case 3:
      return 'speed_minus_5';
    case 4:
      return 'max_stamina_minus_2';
    case 5:
      return 'all_defenses_minus_1';
    case 6:
      return 'brawn_minus_2';
    case 7:
      return 'fortitude_minus_2';
    case 8:
      return 'reflex_minus_2';
    case 9:
      return 'mental_minus_2';
    default:
      return 'none';
  }
}

/**
 * Updates negative-stamina penalty (0 or -1..-4) and marks combatant defeated at <= -5
 * (unconscious per resources.tex).
 */
export function updateStaminaPenalty(combatant: CombatantRuntimeState): void {
  if (combatant.stamina.current >= 0) {
    combatant.stamina.penalty = 0;
  } else {
    combatant.stamina.penalty = Math.max(-4, combatant.stamina.current);
  }
  if (combatant.stamina.current <= -5) {
    combatant.defeated = true;
  }
}

/**
 * Applies damage to a PC combatant, evaluating Injury after subtracting damage,
 * Negative HP vital wound threshold crossings, sequential vital rolls (or Subdual -3 stamina
 * redirection), and Combat.tex Vital Wound Effects.
 */
export function applyPcDamageWithVitalWounds(
  combatant: CombatantRuntimeState,
  snapshot: CombatantSnapshot,
  damage: number,
  isSubdual: boolean,
  rng: SeededRng,
): DamageApplicationResult {
  combatant.hp -= damage;

  // Evaluate Injury AFTER subtracting attack damage (Combat.tex L117-120).
  const triggeredInjury = combatant.hp <= snapshot.injuryPoint;

  // Existing "unconscious while injured" wound knocks combatant out whenever injured.
  if (triggeredInjury && combatant.vitalWounds.wounds.includes('unconscious_while_injured')) {
    combatant.defeated = true;
  }

  let woundsTaken = 0;
  if (combatant.hp < 0) {
    // Divide-by-zero guard for maxHp <= 1.
    const thresholdStep = Math.max(1, Math.floor(snapshot.maxHp / 2));
    const totalThresholdsCrossed = 1 + Math.floor(Math.abs(combatant.hp) / thresholdStep);
    const newCrossings = Math.max(
      0,
      totalThresholdsCrossed - combatant.vitalWounds.priorNegativeThresholdCount,
    );

    if (newCrossings > 0) {
      combatant.vitalWounds.priorNegativeThresholdCount = totalThresholdsCrossed;

      for (let i = 0; i < newCrossings; i++) {
        if (isSubdual) {
          // Subdual damage redirects each vital wound to a non-cost -3 Stamina reduction
          // (Combat.tex L136-140).
          combatant.stamina.current -= 3;
          updateStaminaPenalty(combatant);
          continue;
        }

        if (combatant.negateNextVitalWound) {
          const { sourceKey } = combatant.negateNextVitalWound;
          combatant.negateNextVitalWound = undefined;
          const bareName = sourceKey.includes(':')
            ? sourceKey.slice(sourceKey.indexOf(':') + 1)
            : sourceKey;
          combatant.effects = combatant.effects.filter(
            (e) => e.sourceKey !== sourceKey && !e.sourceKey.startsWith(`${sourceKey}:`),
          );
          combatant.attunements = combatant.attunements.filter(
            (a) =>
              a.abilityName.toLowerCase() !== sourceKey.toLowerCase() &&
              a.abilityName.toLowerCase() !== bareName.toLowerCase(),
          );
          continue;
        }

        // Vital roll: 1d10 - 2 * priorVitalWounds + vitalRollsBonus (no explosion, no Desperate Exertion).
        const priorWoundCount = combatant.vitalWounds.wounds.length;
        const roll = rng.rollDie(10) - 2 * priorWoundCount + snapshot.vitalRollsBonus;
        const effect = resolveVitalRollEffect(roll);

        // 'none' on 10+ still appends to wounds[] so future rolls take the -2 penalty.
        combatant.vitalWounds.wounds.push(effect);
        woundsTaken += 1;

        switch (effect) {
          case 'immediate_death':
            combatant.vitalWounds.isDead = true;
            combatant.defeated = true;
            break;
          case 'dying':
            combatant.vitalWounds.isDying = true;
            combatant.defeated = true;
            break;
          case 'unconscious_while_injured':
            if (triggeredInjury) {
              combatant.defeated = true;
            }
            break;
          case 'max_stamina_minus_2':
            combatant.stamina.effectiveMax -= 2;
            combatant.stamina.current = Math.min(
              combatant.stamina.current,
              combatant.stamina.effectiveMax,
            );
            updateStaminaPenalty(combatant);
            break;
          default:
            break;
        }
      }
    }
  }

  return { woundsTaken, triggeredInjury };
}

/**
 * Applies damage to any combatant: monsters drop at HP <= 0, PCs use Vital Wounds.
 */
export function applyDamageToCombatant(
  combatant: CombatantRuntimeState,
  snapshot: CombatantSnapshot,
  damage: number,
  isSubdual: boolean,
  rng: SeededRng,
): DamageApplicationResult {
  if (snapshot.isMonster) {
    combatant.hp -= damage;
    const triggeredInjury = combatant.hp <= snapshot.injuryPoint;
    if (combatant.hp <= 0) {
      combatant.defeated = true;
    }
    return { woundsTaken: 0, triggeredInjury };
  }

  return applyPcDamageWithVitalWounds(combatant, snapshot, damage, isSubdual, rng);
}

const EMPTY_VITAL_WOUND_MODIFIERS: Readonly<VitalWoundModifiers> = Object.freeze({
  accuracy: 0,
  defenses: 0,
  speed: 0,
  brawn: 0,
  fortitude: 0,
  reflex: 0,
  mental: 0,
});

/**
 * Computes stacked stat penalties from a combatant's accumulated vital wounds.
 */
export function getVitalWoundModifiers(wounds: readonly VitalWoundEffect[]): VitalWoundModifiers {
  if (wounds.length === 0) {
    return EMPTY_VITAL_WOUND_MODIFIERS;
  }
  const mods: VitalWoundModifiers = {
    accuracy: 0,
    defenses: 0,
    speed: 0,
    brawn: 0,
    fortitude: 0,
    reflex: 0,
    mental: 0,
  };

  for (const wound of wounds) {
    switch (wound) {
      case 'accuracy_minus_1':
        mods.accuracy -= 1;
        break;
      case 'speed_minus_5':
        mods.speed -= 5;
        break;
      case 'all_defenses_minus_1':
        mods.defenses -= 1;
        break;
      case 'brawn_minus_2':
        mods.brawn -= 2;
        break;
      case 'fortitude_minus_2':
        mods.fortitude -= 2;
        break;
      case 'reflex_minus_2':
        mods.reflex -= 2;
        break;
      case 'mental_minus_2':
        mods.mental -= 2;
        break;
      default:
        break;
    }
  }

  return mods;
}

/**
 * Resets negative HP and vital wound threshold tracking to 0 at the start of a combatant's turn
 * (Combat.tex L131-133).
 */
export function resetNegativeHpAtTurnStart(combatant: CombatantRuntimeState): void {
  if (combatant.hp < 0) {
    combatant.hp = 0;
  }
  combatant.vitalWounds.priorNegativeThresholdCount = 0;
}
