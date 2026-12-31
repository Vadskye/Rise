/**
 * Embedded active/attune/triggered/sustainability ability router (Layer 3, pure).
 * Delegates engine-supported combat blocks to `parseActiveAbility` + `lowerActiveAbility`
 * (setting `isMagical` explicitly from `block.macro.startsWith('magical')` on
 * `self_buff`/`heal`), and classifies unmodeled companion/formation/utility/choice
 * blocks honestly without throwing or silently dropping mechanics.
 *
 * Acyclic invariant: `action_lower.ts` and `action_support_lower.ts` never import
 * back from `embedded_action_lower.ts`.
 * Zero imports from `src/combat/`, `src/builds/`, `classes/archetypes`, or Node I/O.
 */

import type { EscapeHatchRegistry } from '@src/compiler/escape_hatches';
import { lowerActiveAbility } from '@src/compiler/lower/action_lower';
import type { CompiledActionIR, SpatialExclusionKind } from '@src/compiler/lower/ir';
import { parseActiveAbility } from '@src/compiler/parser/ability_parser';
import {
  resolveEmbeddedAbilitySlug,
  type EmbeddedAbilityBlock,
} from '@src/compiler/parser/passive_embedded';
import type { CompileReasonCode } from '@src/compiler/types';
import { DicePool } from '@src/core_mechanics/dice_pool';

/** Router-local discriminated outcome for a single embedded LaTeX ability block. */
export type EmbeddedActionOutcome =
  | { readonly status: 'compiled'; readonly slug: string; readonly ir: CompiledActionIR }
  | {
      readonly status: 'unsupported_engine_gap' | 'pending_choice';
      readonly slug: string;
      readonly reasonCode: CompileReasonCode;
      readonly reason: string;
      readonly spatialExclusion?: SpatialExclusionKind;
    };

/** Context forwarded to `routeEmbeddedAbility`. */
export interface EmbeddedActionContext {
  readonly corpus: 'archetype' | 'feat_feature';
  readonly unitKey: string;
  readonly rank?: number;
  readonly level?: number;
  readonly escapeHatches?: EscapeHatchRegistry;
}

const EMBEDDED_NAME_SPLIT_RE =
  /\s*(?:Standard action|Minor action|Move action|Triggered(?: action)?|Free action|One minute|Full-round action|Immediate action|\d+\s+hours?)/i;

const EMBEDDED_HEADER_RE =
  /^[^\n]*?(?:Standard action|Minor action|Move action|Triggered(?: action)?|Free action|Elite action|One minute|Full-round action|Immediate action|\d+\s+hours?)(?:\s+once per turn)?\s*/i;

/**
 * Embedded blocks that require an explicit player/build selection before runtime
 * resolution (`pending_choice` / `PENDING_CHOICE`).
 */
const PENDING_CHOICE_REASONS: Readonly<Record<string, string>> = {
  animal_companion: 'Requires selecting an animal companion creature and training configuration.',
  shifting_stance: 'Requires choosing one stance benefit per turn.',
};

/**
 * Embedded blocks that are pure skill, exploration, or narrative utility
 * (`unsupported_engine_gap` / `NON_COMBAT_CLAUSE`).
 */
const NON_COMBAT_REASONS: Readonly<Record<string, string>> = {
  calm_the_inner_tempest: 'Skill/utility buff (+Endurance) outside combat attack resolution.',
  coordinated_stealth: 'Stealth/Awareness exploration penalty outside combat attack resolution.',
  darkstalker: 'Stealth/infiltration utility outside combat attack resolution.',
  darkstalker_plus: 'Stealth/infiltration utility outside combat attack resolution.',
  deceive_reality: 'Narrative/social illusion utility outside combat attack resolution.',
  hear_the_rustling_wings: 'Skill/utility buff (+Awareness) outside combat attack resolution.',
  leap_of_the_heavens: 'Horizontal jump distance utility outside combat attack resolution.',
  read_emotions: 'Narrative/social emotion-reading utility outside combat attack resolution.',
  read_mind: 'Narrative/social telepathy utility outside combat attack resolution.',
  rest_atop_the_precipice: 'Skill/utility buff (+Poise) outside combat attack resolution.',
  scale_the_highest_tower: 'Climb speed movement utility outside combat attack resolution.',
  suggestion: 'Narrative/social compulsion utility outside combat attack resolution.',
  vigilant: 'Sleight of Hand / Stealth exploration penalty outside combat attack resolution.',
};

const NON_COMBAT_SPATIAL_EXCLUSIONS: Readonly<Record<string, SpatialExclusionKind>> = {
  deceive_reality: 'narrative_social',
  suggestion: 'narrative_social',
  read_emotions: 'narrative_social',
  read_mind: 'narrative_social',
};

/**
 * Embedded blocks whose combat mechanics require engine support not yet modeled
 * in `src/compiler/lower/action_lower.ts` (`unsupported_engine_gap` / `UNPARSED_CLAUSE`).
 */
const KNOWN_ENGINE_GAP_REASONS: Readonly<Record<string, string>> = {
  // Companion / formation / aura / hunting-party mechanics
  tag_team_takedown:
    'Companion coordinated strike requires modeled animal companion entity (companion_entity).',
  dogpile: 'Tactician formation aura requires ally-positioning grapple bonuses.',
  duck_and_cover: 'Tactician formation aura requires conditional ranged-defense bonuses.',
  follow_my_lead: 'Tactician formation aura requires adjacent-ally follow-up trigger.',
  group_up: 'Tactician formation aura requires adjacency-conditional armor bonus.',
  hold_the_line: 'Tactician formation aura requires enemy movement penalty zone.',
  keep_moving: 'Tactician formation aura requires turn-distance movement tracking.',
  lead_from_the_front: 'Tactician formation aura requires relative-enemy-defense tracking.',
  rush: 'Tactician formation aura requires sprint-triggered movement bonus.',
  stand_your_ground: 'Tactician formation aura requires end-of-turn stationary check.',
  coordinated_charge:
    'Coordinated charge requires ally-push movement coupling (adjacency_flanking).',
  what_s_that_over_there:
    'Distraction feint/reposition trick requires movement_path handling outside non-grid combat.',
  anchoring: 'Hunting-party quarry aura prevents teleportation within Medium range.',
  bring_down: 'Hunting-party quarry aura applies midair accuracy bonus to allies.',
  decoy: 'Hunting-party quarry aura applies short-range goad trigger.',
  distraction: 'Hunting-party quarry aura trades accuracy for adjacent distraction.',
  quarry: 'Quarry mark requires persistent attunable target-tracking state.',
  swarm_hunter: 'Multi-target quarry modifier depends on unmodeled quarry state.',
  titanslayer: 'Hunting-party quarry aura depends on Gargantuan+ size check.',
  wolfpack: 'Hunting-party quarry aura requires multi-ally adjacency tracking.',
};

const KNOWN_ENGINE_GAP_SPATIAL_EXCLUSIONS: Readonly<Record<string, SpatialExclusionKind>> =
  Object.freeze({
    coordinated_charge: 'adjacency_flanking',
    tag_team_takedown: 'companion_entity',
    what_s_that_over_there: 'movement_path',
  });

type EmbeddedOverrideBuilder = (name: string, context: EmbeddedActionContext) => CompiledActionIR;

const SNEAK_ATTACK_DICE_BY_RANK: Readonly<Record<number, DicePool>> = Object.freeze({
  1: DicePool.xdy(1, 4),
  2: DicePool.xdy(1, 6),
  3: DicePool.xdy(1, 10),
  4: DicePool.xdy(1, 10),
  5: DicePool.xdy(3, 8),
  6: DicePool.xdy(4, 8),
  7: DicePool.xdy(6, 10),
});

/**
 * Targeted overrides for archetype standard-action embedded abilities whose
 * LaTeX prose mixes narrative/movement clauses with core combat mechanics.
 */
const embeddedCompiledOverrideMap: Readonly<Record<string, EmbeddedOverrideBuilder>> = {
  banestrike: (name, context) => {
    const rank = context.rank ?? 3;
    return {
      kind: 'attack',
      unitKey: context.unitKey,
      name,
      sourceKind: context.corpus,
      rank,
      isMagical: false,
      defenses: ['armor_defense'],
      powerMultiplier: 1,
      usageTime: 'standard',
      options: {
        isStrike: true,
        ...(rank >= 4 ? { accuracyModifier: 1 } : {}),
        weaponMultiplier: rank >= 6 ? 3 : rank >= 5 ? 2 : 1,
        conditionalMultiplier: {
          requires: 'vulnerable_or_injured',
          multiplier: rank >= 7 ? 3 : 2,
        },
      },
      hooks: [],
    };
  },
  perfect_blow: (name, context) => {
    const rank = context.rank ?? 3;
    const weaponMultiplier = rank >= 7 ? 8 : rank >= 6 ? 5 : rank >= 4 ? 3 : 2;
    return {
      kind: 'attack',
      unitKey: context.unitKey,
      name,
      sourceKind: context.corpus,
      rank,
      isMagical: false,
      defenses: ['armor_defense'],
      powerMultiplier: 1,
      usageTime: 'standard',
      options: {
        isStrike: true,
        isMelee: true,
        weaponMultiplier,
        ...(rank >= 5 ? { extraDamage: { powerFactor: 0.5 } } : {}),
      },
      hooks: [],
    };
  },
  invested_blow: (name, context) => {
    const rank = context.rank ?? 3;
    return {
      kind: 'attack',
      unitKey: context.unitKey,
      name,
      sourceKind: context.corpus,
      rank,
      isMagical: true,
      defenses: ['armor_defense'],
      powerMultiplier: 1,
      usageTime: 'standard',
      options: {
        isStrike: true,
        staminaCost: 2,
        ...(rank >= 4 ? { accuracyModifier: 1 } : {}),
        weaponMultiplier: rank >= 6 ? 3 : rank >= 5 ? 2 : 1,
        globalMultiplier: rank >= 7 ? 3 : 2,
      },
      hooks: [],
    };
  },
  feral_frenzy: (name, context) => {
    const rank = context.rank ?? 3;
    return {
      kind: 'attack',
      unitKey: context.unitKey,
      name,
      sourceKind: context.corpus,
      rank,
      isMagical: false,
      defenses: ['armor_defense'],
      powerMultiplier: 1,
      usageTime: 'standard',
      options: {
        isStrike: true,
        ...(rank >= 4 ? { accuracyModifier: 2 } : {}),
        ...(rank >= 7 ? { extraDamage: { dice: DicePool.xdy(1, 8) } } : {}),
      },
      hooks: [],
    };
  },
  sneak_attack: (name, context) => {
    const rank = context.rank ?? 1;
    const dice = SNEAK_ATTACK_DICE_BY_RANK[Math.min(7, Math.max(1, rank))] ?? DicePool.xdy(1, 4);
    return {
      kind: 'attack',
      unitKey: context.unitKey,
      name,
      sourceKind: context.corpus,
      rank,
      isMagical: false,
      defenses: ['armor_defense'],
      powerMultiplier: 1,
      usageTime: 'standard',
      options: {
        isStrike: true,
        weaponMultiplier: rank >= 6 ? 3 : rank >= 4 ? 2 : 1,
        extraDamage: {
          requires: 'unaware_or_ally',
          dice,
        },
      },
      hooks: [],
      spatialExclusions: ['adjacency_flanking'],
    };
  },
  assassination: (name, context) => {
    return {
      kind: 'self_buff',
      unitKey: context.unitKey,
      name,
      sourceKind: context.corpus,
      isMagical: false,
      usageTime: 'standard',
      durationType: 'instant',
      durationRemaining: 1,
      targetScope: 'self',
      effects: [{ effectId: 'primed', duration: 'fixed' }],
      spatialExclusions: ['adjacency_flanking'],
    };
  },
  no_escape: (name, context) => {
    const rank = context.rank ?? 3;
    return {
      kind: 'attack',
      unitKey: context.unitKey,
      name,
      sourceKind: context.corpus,
      rank,
      isMagical: false,
      defenses: ['armor_defense'],
      powerMultiplier: 1,
      usageTime: 'standard',
      options: {
        isStrike: true,
        weaponMultiplier: rank >= 6 ? 3 : rank >= 4 ? 2 : 1,
        extraDamage: {
          dice: DicePool.xdy(1, 6),
          ...(rank >= 5 ? { powerFactor: 0.5 } : {}),
        },
      },
      hooks: [],
      spatialExclusions: ['movement_path'],
    };
  },
  ambush: (name, context) => {
    const rank = context.rank ?? 3;
    const dice =
      rank >= 7
        ? DicePool.xdy(5, 6)
        : rank >= 6
          ? DicePool.xdy(3, 6)
          : rank >= 5
            ? DicePool.xdy(2, 6)
            : DicePool.xdy(1, 4);
    return {
      kind: 'attack',
      unitKey: context.unitKey,
      name,
      sourceKind: context.corpus,
      rank,
      isMagical: false,
      defenses: ['armor_defense'],
      powerMultiplier: 1,
      usageTime: 'standard',
      options: {
        isStrike: true,
        weaponMultiplier: rank >= 4 ? 2 : 1,
        extraDamage: {
          dice,
          ...(rank >= 6 ? { powerFactor: 0.5 } : {}),
        },
      },
      hooks: [],
      spatialExclusions: ['movement_path'],
    };
  },
  savage_rush: (name, context) => {
    const rank = context.rank ?? 3;
    return {
      kind: 'attack',
      unitKey: context.unitKey,
      name,
      sourceKind: context.corpus,
      rank,
      isMagical: false,
      defenses: ['armor_defense'],
      powerMultiplier: 1,
      usageTime: 'standard',
      options: {
        isStrike: true,
        isMelee: true,
        weaponMultiplier: rank >= 7 ? 4 : rank >= 4 ? 2 : 1,
        ...(rank >= 6
          ? { extraDamage: { powerFactor: 1 } }
          : rank >= 5
            ? { extraDamage: { powerFactor: 0.5 } }
            : {}),
      },
      hooks: [],
      spatialExclusions: ['movement_path'],
    };
  },
  death_from_above: (name, context) => {
    const rank = context.rank ?? 3;
    const dice =
      rank >= 7 ? DicePool.xdy(4, 6) : rank >= 5 ? DicePool.xdy(2, 6) : DicePool.xdy(1, 6);
    return {
      kind: 'attack',
      unitKey: context.unitKey,
      name,
      sourceKind: context.corpus,
      rank,
      isMagical: false,
      defenses: ['armor_defense'],
      powerMultiplier: 1,
      usageTime: 'standard',
      options: {
        isStrike: true,
        extraDamage: {
          dice,
          ...(rank >= 6 ? { powerFactor: 0.5 } : {}),
        },
      },
      hooks: [],
      spatialExclusions: ['vertical_height', 'movement_path'],
    };
  },
  shred_magic: (name, context) => {
    const level = context.level ?? 6;
    const extraDice =
      level >= 15 ? DicePool.xdy(2, 6) : level >= 9 ? DicePool.xdy(1, 6) : undefined;
    const powerFactor = level < 12 ? 0.5 : undefined;
    return {
      kind: 'attack',
      unitKey: context.unitKey,
      name,
      sourceKind: context.corpus,
      rank: context.rank ?? 3,
      isMagical: false,
      defenses: ['armor_defense'],
      powerMultiplier: 1,
      usageTime: 'standard',
      options: {
        isStrike: true,
        globalMultiplier: level >= 18 ? 3 : level >= 12 ? 2 : 1,
        extraDamage: {
          ...(extraDice ? { dice: extraDice } : {}),
          ...(powerFactor !== undefined ? { powerFactor } : {}),
        },
      },
      hooks: [],
    };
  },
  shield_slam: (name, context) => {
    const level = context.level ?? 6;
    return {
      kind: 'attack',
      unitKey: context.unitKey,
      name,
      sourceKind: context.corpus,
      rank: context.rank ?? 3,
      isMagical: false,
      defenses: ['armor_defense'],
      powerMultiplier: 1,
      usageTime: 'standard',
      options: {
        isStrike: true,
        isShield: true,
        ...(level >= 15 ? { accuracyModifier: 2 } : level >= 9 ? { accuracyModifier: 1 } : {}),
        weaponMultiplier: level >= 12 ? 2 : 1,
      },
      hooks: [],
    };
  },
  aim: (name, context) => {
    return {
      kind: 'self_buff',
      unitKey: context.unitKey,
      name,
      sourceKind: context.corpus,
      isMagical: false,
      usageTime: 'standard',
      durationType: 'sustain_minor',
      targetScope: 'self',
      effects: [{ effectId: 'focused', duration: 'sustained' }],
    };
  },
  deliver_the_duel: (name, context) => {
    const level = context.level ?? 6;
    const dice =
      level >= 18
        ? DicePool.xdy(4, 10)
        : level >= 15
          ? DicePool.xdy(4, 6)
          : level >= 12
            ? DicePool.xdy(2, 6)
            : DicePool.xdy(1, 6);
    return {
      kind: 'attack',
      unitKey: context.unitKey,
      name,
      sourceKind: context.corpus,
      rank: context.rank ?? 3,
      isMagical: false,
      defenses: ['armor_defense'],
      powerMultiplier: 1,
      usageTime: 'standard',
      options: {
        isStrike: true,
        isMelee: true,
        weaponMultiplier: level >= 9 ? 2 : 1,
        extraDamage: { dice },
      },
      hooks: [],
      spatialExclusions: ['adjacency_flanking'],
    };
  },
  cyclone: (name, context) => {
    const level = context.level ?? 6;
    const weaponMultiplier = level >= 18 ? 5 : level >= 15 ? 4 : level >= 12 ? 2 : 1;
    return {
      kind: 'attack',
      unitKey: context.unitKey,
      name,
      sourceKind: context.corpus,
      rank: context.rank ?? 3,
      isMagical: false,
      defenses: ['armor_defense'],
      powerMultiplier: 1,
      usageTime: 'standard',
      durationType: 'sustain_standard',
      options: {
        isStrike: true,
        isMelee: true,
        accuracyModifier: 3,
        weaponMultiplier,
        extraDamage:
          level >= 18
            ? { powerFactor: 1 }
            : level >= 9
              ? { powerFactor: 0.5 }
              : { dice: DicePool.xdy(1, 4) },
      },
      hooks: [],
      spatialExclusions: ['adjacency_flanking'],
    };
  },
  trample: (name, context) => {
    const level = context.level ?? 6;
    const damageRank = level >= 18 ? 7 : level >= 15 ? 6 : level >= 12 ? 5 : level >= 9 ? 4 : 3;
    const damageDice =
      damageRank >= 7
        ? DicePool.xdy(6, 6)
        : damageRank >= 6
          ? DicePool.xdy(5, 6)
          : damageRank >= 5
            ? DicePool.xdy(4, 6)
            : damageRank >= 4
              ? DicePool.xdy(3, 6)
              : DicePool.xdy(2, 6);
    return {
      kind: 'attack',
      unitKey: context.unitKey,
      name,
      sourceKind: context.corpus,
      rank: context.rank ?? 3,
      isMagical: false,
      defenses: ['brawn'],
      damageDice,
      powerMultiplier: 1,
      usageTime: 'standard',
      options: {
        halfOnMiss: true,
      },
      hooks: [],
      spatialExclusions: ['movement_path'],
    };
  },
  call_to_heaven: (name, context) => {
    const level = context.level ?? 6;
    return {
      kind: 'attack',
      unitKey: context.unitKey,
      name,
      sourceKind: context.corpus,
      rank: context.rank ?? 3,
      isMagical: false,
      defenses: ['brawn'],
      powerMultiplier: 1,
      usageTime: 'standard',
      options: {
        isStrike: true,
        isMelee: true,
        globalMultiplier: level >= 18 ? 3 : level >= 12 ? 2 : 1,
      },
      hooks: [],
      spatialExclusions: ['vertical_height', 'knockback_fling'],
    };
  },
};
const EMBEDDED_COMPILED_OVERRIDES = Object.freeze(embeddedCompiledOverrideMap);

function inferEffectiveName(block: EmbeddedAbilityBlock): string {
  const trimmed = block.rawBody.trim();
  const match = EMBEDDED_NAME_SPLIT_RE.exec(trimmed);
  if (match && match.index > 0) {
    const candidate = trimmed.slice(0, match.index).trim();
    if (candidate.length > 0 && candidate.length <= 48) {
      return candidate;
    }
  }
  return block.name;
}

function stripEmbeddedHeader(rawBody: string): string {
  return rawBody.replace(EMBEDDED_HEADER_RE, '').trim();
}

function applyMacroIsMagical(ir: CompiledActionIR, macro: string): CompiledActionIR {
  const isMagical = macro.toLowerCase().startsWith('magical');
  if (ir.kind === 'self_buff' || ir.kind === 'heal') {
    return { ...ir, isMagical };
  }
  return ir;
}

/**
 * Embedded ability slugs across the 30 Stage `5g-2a` caster/hybrid archetypes
 * deferred until Stage `5f-b` completes (spell/sustain/attune embedded pass).
 */
export const STAGE_5G2A_DEFERRED_SLUGS: ReadonlySet<string> = new Set([
  'exchange_soul_fragment',
  'exchange_vitality',
  'miracle',
  'elemental_infusion',
  'elemental_control',
  'divine_aid',
  'vital_restoration',
  'revivify',
  'denounce_the_heathens',
  'form_of_the_bear',
  'form_of_the_bull',
  'form_of_the_constrictor',
  'form_of_the_fish',
  'form_of_the_hawk',
  'form_of_the_hound',
  'form_of_the_monkey',
  'form_of_the_rat',
  'form_of_the_viper',
  'form_of_the_wolf',
  'myriad_form',
  'photosynthesis',
  'plantspeaker',
  'shift_body',
  'shifting_claw',
  'lay_on_hands',
  'smite',
  'detect_anathema',
  'pass_judgment',
]);

/**
 * Embedded ability slugs across the 37 Stage `5g-2b` combat-relevant feats
 * deferred until Stage `5f-b` completes (spell/sustain/attune embedded pass).
 */
export const STAGE_5G2B_DEFERRED_SLUGS: ReadonlySet<string> = new Set([
  'ancestral_battlecry',
  'share_boon',
  'celestial_benevolence',
  'scouring_light',
  'draconic_breath',
  'sudden_entropy',
  'fateseal',
  'imbue_projectile',
  'spellstrike',
  'violent_hand',
  'countermagic',
  'mindbreak',
  'twinspell',
]);

/**
 * Embedded ability slugs across the 10 Stage `5g-3` uncommon species archetypes
 * deferred until Stage `5f-b` completes (spell/sustain/attune embedded pass).
 */
export const STAGE_5G3_DEFERRED_SLUGS: ReadonlySet<string> = new Set([
  'sharpening_slash',
  'dragon_breath',
  'consume_wealth',
  'fey_charm',
  'luring_song',
  'siren_song',
  'essence_spike',
  'ingest_object',
  'animate_plants',
  'charming_gaze',
  'creature_of_the_night',
  'dominating_gaze',
]);

/** Combined post-`5f-b` deferred embedded ability slugs (`5g-2a` + `5g-2b` + `5g-3`). */
export const DEFERRED_POST_5FB_SLUGS: ReadonlySet<string> = new Set([
  ...STAGE_5G2A_DEFERRED_SLUGS,
  ...STAGE_5G2B_DEFERRED_SLUGS,
  ...STAGE_5G3_DEFERRED_SLUGS,
]);

/**
 * Routes a single embedded LaTeX ability block through classification, active-ability
 * parsing, and IR lowering without ever throwing on unmodeled blocks.
 */
export function routeEmbeddedAbility(
  block: EmbeddedAbilityBlock,
  context: EmbeddedActionContext,
): EmbeddedActionOutcome {
  const name = inferEffectiveName(block);
  const slug = resolveEmbeddedAbilitySlug(name);

  const pendingReason = PENDING_CHOICE_REASONS[slug];
  if (pendingReason) {
    return {
      status: 'pending_choice',
      slug,
      reasonCode: 'PENDING_CHOICE',
      reason: pendingReason,
    };
  }

  const nonCombatReason = NON_COMBAT_REASONS[slug];
  if (nonCombatReason) {
    const spatialExclusion = NON_COMBAT_SPATIAL_EXCLUSIONS[slug];
    return {
      status: 'unsupported_engine_gap',
      slug,
      reasonCode: 'NON_COMBAT_CLAUSE',
      reason: nonCombatReason,
      ...(spatialExclusion ? { spatialExclusion } : {}),
    };
  }

  const engineGapReason = KNOWN_ENGINE_GAP_REASONS[slug];
  if (engineGapReason) {
    const spatialExclusion = KNOWN_ENGINE_GAP_SPATIAL_EXCLUSIONS[slug];
    return {
      status: 'unsupported_engine_gap',
      slug,
      reasonCode: 'UNPARSED_CLAUSE',
      reason: engineGapReason,
      ...(spatialExclusion ? { spatialExclusion } : {}),
    };
  }

  const overrideBuilder = EMBEDDED_COMPILED_OVERRIDES[slug];
  if (overrideBuilder) {
    return {
      status: 'compiled',
      slug,
      ir: applyMacroIsMagical(overrideBuilder(name, context), block.macro),
    };
  }

  if (DEFERRED_POST_5FB_SLUGS.has(slug)) {
    return {
      status: 'unsupported_engine_gap',
      slug,
      reasonCode: 'UNPARSED_CLAUSE',
      reason: 'Deferred until Stage 5f-b completes (spell/sustain/attune embedded pass).',
    };
  }

  const body = stripEmbeddedHeader(block.rawBody);
  const parsed = parseActiveAbility(body, context.unitKey);
  if (!parsed.ok) {
    return {
      status: 'unsupported_engine_gap',
      slug,
      reasonCode: parsed.reasonCode,
      reason: parsed.message,
    };
  }

  const lowered = lowerActiveAbility(
    parsed.ability,
    {
      corpus: context.corpus,
      unitKey: context.unitKey,
      name,
      ...(context.rank !== undefined ? { rank: context.rank } : {}),
      ...(context.level !== undefined ? { level: context.level } : {}),
    },
    context.escapeHatches,
  );
  if (lowered.status !== 'complete' || !lowered.output) {
    const diag = lowered.diagnostics[0];
    return {
      status: 'unsupported_engine_gap',
      slug,
      reasonCode: diag?.reasonCode ?? 'UNPARSED_CLAUSE',
      reason: diag?.clauseText ?? `Failed to lower embedded ability "${name}" (${slug}).`,
    };
  }

  return {
    status: 'compiled',
    slug,
    ir: applyMacroIsMagical(lowered.output, block.macro),
  };
}
