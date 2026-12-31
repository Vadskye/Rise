import type { RiseAttribute } from '@src/character_sheet/rise_data';
import type { BuildAttributes, CreaturePassiveMod } from './build_spec_types';

export interface SpeciesAttributeChoiceRule {
  /** Number of distinct attributes the player picks. */
  readonly count: number;
  /** Signed delta applied per picked attribute (+1 or -1). */
  readonly delta: 1 | -1;
  /** Allowed attributes for the choice; 'any' allows all 6 Rise attributes. */
  readonly options: readonly RiseAttribute[] | 'any';
  /** When true, omitting `speciesAttributeChoices` does not warn (e.g. baked into Roll20 baseAttributes). */
  readonly optionalWithoutWarning?: boolean;
}

/**
 * Codex-defined species creation traits.
 *
 * `usesBarding` lives on the species rather than as an equipment flag because
 * barding penalties apply whenever a creature of that species wears body armor,
 * regardless of the specific armor item name.
 */
export interface SpeciesDefinition {
  /** Lowercase canonical key matching `identity.species`. */
  readonly id: string;
  /** Permanent creation attribute deltas applied pre-recalc. */
  readonly attributes: Partial<BuildAttributes>;
  /** Optional player-chosen attribute deltas resolved via `identity.speciesAttributeChoices`. */
  readonly attributeChoices?: readonly SpeciesAttributeChoiceRule[];
  /** True when any worn body armor suffers the -1 armor_defense barding penalty. */
  readonly usesBarding: boolean;
  /** When true (Dwarf Slow and Steady), neutralize negative `body_armor_speed` penalties. */
  readonly ignoresArmorSpeedPenalty?: boolean;
  /** Static species passives applied pre-recalc. */
  readonly basePassives: readonly CreaturePassiveMod[];
}

export const SPECIES_REGISTRY: Readonly<Record<string, SpeciesDefinition>> = {
  human: {
    id: 'human',
    attributes: {},
    attributeChoices: [{ count: 2, delta: 1, options: 'any', optionalWithoutWarning: true }],
    usesBarding: false,
    basePassives: [],
  },
  dwarf: {
    id: 'dwarf',
    attributes: { constitution: 1, willpower: 1, dexterity: -1 },
    usesBarding: false,
    ignoresArmorSpeedPenalty: true,
    basePassives: [
      {
        kind: 'derived_stat',
        stat: 'speed',
        value: -10,
        sourceKey: 'species:dwarf:Slow and Steady',
      },
    ],
  },
  elf: {
    id: 'elf',
    attributes: { constitution: -1 },
    attributeChoices: [{ count: 1, delta: 1, options: ['dexterity', 'perception'] }],
    usesBarding: false,
    basePassives: [],
  },
  halfling: {
    id: 'halfling',
    attributes: { strength: -1 },
    attributeChoices: [{ count: 1, delta: 1, options: ['dexterity', 'willpower'] }],
    usesBarding: false,
    basePassives: [
      {
        kind: 'derived_stat',
        stat: 'reflex',
        value: 1,
        sourceKey: 'species:halfling:Nimble Combatant',
      },
      {
        kind: 'derived_stat',
        stat: 'mental',
        value: 1,
        sourceKey: 'species:halfling:Stout-Hearted',
      },
    ],
  },
  kobold: {
    id: 'kobold',
    attributes: { strength: -1 },
    attributeChoices: [{ count: 1, delta: 1, options: ['dexterity', 'intelligence'] }],
    usesBarding: false,
    basePassives: [
      {
        kind: 'derived_stat',
        stat: 'mundane_power',
        value: 1,
        sourceKey: 'species:kobold:Draconic Power',
      },
      {
        kind: 'derived_stat',
        stat: 'magical_power',
        value: 1,
        sourceKey: 'species:kobold:Draconic Power',
      },
      {
        kind: 'derived_stat',
        stat: 'durability',
        value: 1,
        sourceKey: 'species:kobold:Resilient Scales',
      },
    ],
  },
  mixed: {
    id: 'mixed',
    attributes: {},
    attributeChoices: [
      { count: 1, delta: 1, options: 'any', optionalWithoutWarning: true },
      { count: 1, delta: -1, options: 'any', optionalWithoutWarning: true },
    ],
    usesBarding: false,
    basePassives: [],
  },
  orc: {
    id: 'orc',
    attributes: { strength: 1 },
    attributeChoices: [{ count: 1, delta: -1, options: ['dexterity', 'intelligence'] }],
    usesBarding: false,
    basePassives: [],
  },
  harpy: {
    id: 'harpy',
    attributes: { dexterity: 1, intelligence: -1 },
    usesBarding: true,
    basePassives: [
      {
        kind: 'derived_stat',
        stat: 'armor_defense',
        value: 2,
        sourceKey: 'species:harpy:Winged Agility',
      },
    ],
  },
  // Uncommon species (comprehensive_codex/UncommonSpecies.tex)
  automaton: {
    id: 'automaton',
    attributes: { dexterity: -1 },
    attributeChoices: [{ count: 1, delta: 1, options: ['constitution', 'intelligence'] }],
    usesBarding: false,
    basePassives: [
      { kind: 'tag_defense', mode: 'immune', tag: 'Life' },
      { kind: 'tag_defense', mode: 'immune', tag: 'Poison' },
    ],
  },
  catfolk: {
    id: 'catfolk',
    attributes: { dexterity: 1 },
    attributeChoices: [{ count: 1, delta: -1, options: ['strength', 'constitution'] }],
    usesBarding: false,
    basePassives: [],
  },
  changeling: {
    id: 'changeling',
    attributes: {},
    usesBarding: false,
    basePassives: [],
  },
  dragon: {
    id: 'dragon',
    attributes: { strength: -1 },
    attributeChoices: [
      { count: 1, delta: 1, options: ['constitution', 'intelligence', 'willpower'] },
    ],
    usesBarding: true,
    basePassives: [
      {
        kind: 'derived_stat',
        stat: 'armor_defense',
        value: 2,
        sourceKey: 'species:dragon:Draconic Scales',
      },
      {
        kind: 'derived_stat',
        stat: 'speed',
        value: 10,
        sourceKey: 'species:dragon:Quadrupedal',
      },
    ],
  },
  drow: {
    id: 'drow',
    attributes: { constitution: -1, dexterity: 1 },
    usesBarding: false,
    basePassives: [{ kind: 'tag_defense', mode: 'resistant', tag: 'Poison' }],
  },
  dryaidi: {
    id: 'dryaidi',
    attributes: {},
    usesBarding: false,
    basePassives: [
      {
        kind: 'derived_stat',
        stat: 'mental',
        value: 1,
        sourceKey: 'species:dryaidi:Tree Bond',
      },
      {
        kind: 'derived_stat',
        stat: 'maximum_stamina',
        value: 1,
        sourceKey: 'species:dryaidi:Tree Bond',
      },
    ],
  },
  eladrin: {
    id: 'eladrin',
    attributes: { constitution: -1 },
    attributeChoices: [{ count: 1, delta: 1, options: ['dexterity', 'willpower'] }],
    usesBarding: false,
    basePassives: [],
  },
  incarnation: {
    id: 'incarnation',
    attributes: {},
    attributeChoices: [
      { count: 1, delta: 1, options: 'any' },
      { count: 1, delta: -1, options: 'any' },
    ],
    usesBarding: false,
    basePassives: [{ kind: 'tag_defense', mode: 'resistant', tag: 'Poison' }],
  },
  'untethered incarnation': {
    id: 'untethered incarnation',
    attributes: {},
    attributeChoices: [
      { count: 1, delta: 1, options: 'any' },
      { count: 1, delta: -1, options: 'any' },
    ],
    usesBarding: true,
    basePassives: [{ kind: 'tag_defense', mode: 'resistant', tag: 'Poison' }],
  },
  kit: {
    id: 'kit',
    attributes: {},
    usesBarding: false,
    basePassives: [],
  },
  naiadi: {
    id: 'naiadi',
    attributes: {},
    usesBarding: false,
    basePassives: [
      { kind: 'tag_defense', mode: 'resistant', tag: 'Fire' },
      { kind: 'tag_defense', mode: 'resistant', tag: 'Water' },
      { kind: 'tag_defense', mode: 'vulnerable', tag: 'Cold' },
      { kind: 'tag_defense', mode: 'vulnerable', tag: 'Electricity' },
    ],
  },
  oozeborn: {
    id: 'oozeborn',
    attributes: { intelligence: -1, constitution: 1 },
    usesBarding: false,
    basePassives: [
      { kind: 'tag_defense', mode: 'resistant', tag: 'Acid' },
      { kind: 'tag_defense', mode: 'resistant', tag: 'Poison' },
      { kind: 'tag_defense', mode: 'vulnerable', tag: 'Earth' },
      {
        kind: 'derived_stat',
        stat: 'speed',
        value: -10,
        sourceKey: 'species:oozeborn:Amorphous Form',
      },
    ],
  },
  sapling: {
    id: 'sapling',
    attributes: { constitution: 1, willpower: 1, dexterity: -1, intelligence: -1 },
    usesBarding: true,
    basePassives: [
      {
        kind: 'derived_stat',
        stat: 'armor_defense',
        value: 1,
        sourceKey: 'species:sapling:Barkskin',
      },
      { kind: 'tag_defense', mode: 'vulnerable', tag: 'Fire' },
      {
        kind: 'derived_stat',
        stat: 'speed',
        value: -10,
        sourceKey: 'species:sapling:Unhurried and Unfaltering',
      },
    ],
  },
  tiefling: {
    id: 'tiefling',
    attributes: {},
    usesBarding: false,
    basePassives: [{ kind: 'tag_defense', mode: 'resistant', tag: 'Fire' }],
  },
  troll: {
    id: 'troll',
    attributes: { strength: 1, constitution: 1, intelligence: -1, perception: -1 },
    usesBarding: false,
    basePassives: [
      { kind: 'tag_defense', mode: 'resistant', tag: 'Poison' },
      { kind: 'tag_defense', mode: 'vulnerable', tag: 'Acid' },
      { kind: 'tag_defense', mode: 'vulnerable', tag: 'Fire' },
    ],
  },
  'forest troll': {
    id: 'forest troll',
    attributes: { constitution: 1, perception: -1 },
    usesBarding: false,
    basePassives: [
      { kind: 'tag_defense', mode: 'resistant', tag: 'Poison' },
      { kind: 'tag_defense', mode: 'vulnerable', tag: 'Acid' },
      { kind: 'tag_defense', mode: 'vulnerable', tag: 'Fire' },
    ],
  },
  vampire: {
    id: 'vampire',
    attributes: { strength: 1, dexterity: 1, constitution: -1 },
    usesBarding: false,
    basePassives: [{ kind: 'tag_defense', mode: 'immune', tag: 'Poison' }],
  },
};

/**
 * Looks up a species definition by canonical lowercase `identity.species`.
 */
export function getSpeciesDefinition(species?: string): SpeciesDefinition | undefined {
  if (!species) {
    return undefined;
  }
  return SPECIES_REGISTRY[species.trim().toLowerCase()];
}
