/**
 * Pure classification tables for embedded active/attune/triggered/utility ability blocks
 * (Layer 3, pure). Zero imports from `src/combat/`, `src/builds/`, `classes/archetypes`, or Node I/O.
 */

import type { SpatialExclusionKind } from '@src/compiler/lower/ir';

/**
 * Embedded blocks that require an explicit player/build selection before runtime
 * resolution (`pending_choice` / `PENDING_CHOICE`).
 */
export const PENDING_CHOICE_REASONS: Readonly<Record<string, string>> = {
  animal_companion: 'Requires selecting an animal companion creature and training configuration.',
  creature_of_the_night: 'Requires selecting a vampire nocturnal form or lineage benefit.',
  shift_body: 'Requires selecting a physical form or trait adaptation.',
  shifting_stance: 'Requires choosing one stance benefit per turn.',
};

/**
 * Embedded blocks that are pure skill, exploration, or narrative utility
 * (`unsupported_engine_gap` / `NON_COMBAT_CLAUSE`).
 */
export const NON_COMBAT_REASONS: Readonly<Record<string, string>> = {
  calm_the_inner_tempest: 'Skill/utility buff (+Endurance) outside combat attack resolution.',
  charming_gaze: 'Narrative/social charm gaze outside combat attack resolution.',
  coordinated_stealth: 'Stealth/Awareness exploration penalty outside combat attack resolution.',
  darkstalker: 'Stealth/infiltration utility outside combat attack resolution.',
  darkstalker_plus: 'Stealth/infiltration utility outside combat attack resolution.',
  deceive_reality: 'Narrative/social illusion utility outside combat attack resolution.',
  detect_anathema: 'Exploration/divination detection utility outside combat attack resolution.',
  elemental_control: 'Environmental elemental manipulation outside combat attack resolution.',
  fey_charm: 'Narrative/social charm utility outside combat attack resolution.',
  form_of_the_fish: 'Aquatic exploration form outside combat attack resolution.',
  form_of_the_hawk: 'Aerial scouting/exploration form outside combat attack resolution.',
  form_of_the_monkey: 'Climbing/exploration form outside combat attack resolution.',
  form_of_the_rat: 'Infiltration/scouting form outside combat attack resolution.',
  hear_the_rustling_wings: 'Skill/utility buff (+Awareness) outside combat attack resolution.',
  ingest_object: 'Narrative/utility object ingestion outside combat attack resolution.',
  leap_of_the_heavens: 'Horizontal jump distance utility outside combat attack resolution.',
  luring_song: 'Narrative/social lure utility outside combat attack resolution.',
  miracle: 'Narrative/social divine miracle outside combat attack resolution.',
  myriad_form: 'Narrative/utility cosmetic shapeshifting outside combat attack resolution.',
  photosynthesis: 'Out-of-combat sustenance utility outside combat attack resolution.',
  plantspeaker: 'Exploration/social plant communication outside combat attack resolution.',
  read_emotions: 'Narrative/social emotion-reading utility outside combat attack resolution.',
  read_mind: 'Narrative/social telepathy utility outside combat attack resolution.',
  rest_atop_the_precipice: 'Skill/utility buff (+Poise) outside combat attack resolution.',
  revivify: 'Out-of-combat resurrection utility outside combat attack resolution.',
  scale_the_highest_tower: 'Climb speed movement utility outside combat attack resolution.',
  siren_song: 'Narrative/social compulsion song outside combat attack resolution.',
  suggestion: 'Narrative/social compulsion utility outside combat attack resolution.',
  vigilant: 'Sleight of Hand / Stealth exploration penalty outside combat attack resolution.',
};

export const NON_COMBAT_SPATIAL_EXCLUSIONS: Readonly<Record<string, SpatialExclusionKind>> = {
  charming_gaze: 'narrative_social',
  deceive_reality: 'narrative_social',
  fey_charm: 'narrative_social',
  luring_song: 'narrative_social',
  miracle: 'narrative_social',
  read_emotions: 'narrative_social',
  read_mind: 'narrative_social',
  siren_song: 'narrative_social',
  suggestion: 'narrative_social',
};

/**
 * Embedded blocks whose combat mechanics require engine support not yet modeled
 * in `src/compiler/lower/action_lower.ts` (`unsupported_engine_gap` / `UNPARSED_CLAUSE`).
 */
export const KNOWN_ENGINE_GAP_REASONS: Readonly<Record<string, string>> = {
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
  swarm_hunter: 'Multi-target quarry modifier depends on unmodeled quarry state.',
  titanslayer: 'Hunting-party quarry aura depends on Gargantuan+ size check.',
  wolfpack: 'Hunting-party quarry aura requires multi-ally adjacency tracking.',
  // Deferred engine gaps (polymorph poison, judgment, resource/reaction/spellcoupling)
  ancestral_battlecry: 'Requires ally-wide dynamic turn-start bonus and rallying state.',
  celestial_benevolence: 'Requires cross-ally healing/damage redirection tracking.',
  consume_wealth: 'Requires expendable wealth/gold resource economy outside combat state.',
  countermagic: 'Requires reactive spell-interruption stack resolution.',
  dominating_gaze: 'Requires multi-turn charmed/dominated target control AI.',
  fateseal: 'Requires roll-bank / predetermined d20 replacement state.',
  form_of_the_viper: 'Requires ongoing poison-application form state not yet modeled.',
  imbue_projectile: 'Requires coupling a spell payload into a ranged weapon projectile.',
  pass_judgment: 'Requires conditional moral/alignment-tracked judgment state.',
  share_boon: 'Requires copying active buff duration across allies.',
  spellstrike: 'Requires melee-strike + nested spell delivery coupling.',
  twinspell: 'Requires duplicating a cast spell onto a second target.',
};

export const KNOWN_ENGINE_GAP_SPATIAL_EXCLUSIONS: Readonly<Record<string, SpatialExclusionKind>> =
  Object.freeze({
    coordinated_charge: 'adjacency_flanking',
    tag_team_takedown: 'companion_entity',
    what_s_that_over_there: 'movement_path',
  });
