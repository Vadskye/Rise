/**
 * Hand-maintained per-unit combat-relevance overrides keyed on canonical `unitKey`
 * (Layer 0 pure leaf module). Only judgment calls belong here; structural defaults
 * live in `src/scripts/audit_rules.ts`.
 */

export type RelevanceOwner = '5c' | '5d' | '5e' | '5f' | '5g' | 'excluded_non_combat';

export interface RelevanceOverride {
  readonly owner: RelevanceOwner;
  readonly reason: string;
}

export const COMBAT_RELEVANCE_OVERRIDES: Readonly<Record<string, RelevanceOverride>> =
  Object.freeze({
    // Non-augment \parhead headers: combat-relevant -> 5g.
    'augment:ArcaneScholar:Soulwoven Spell': {
      owner: '5g',
      reason: 'Permanently activates a rank 1 Attune spell (non-augment despite ending in Spell).',
    },
    'augment:ArcaneScholar:Arcane Tattoo': {
      owner: '5g',
      reason: 'Grants +3 bonus to Brawn, Fortitude, Reflex, or Mental defense.',
    },
    'augment:ArcaneScholar:Expanded Sphere Access': {
      owner: '5g',
      reason: 'Grants access to an additional mystic sphere.',
    },
    'augment:ArcaneScholar:Sphere Specialization': {
      owner: '5g',
      reason: 'Grants +1 accuracy bonus with abilities from chosen mystic sphere.',
    },
    'augment:CovenantKeeper:Covenant of Bloodforging': {
      owner: '5g',
      reason: 'Increases Armor defense bonus to +3 and durability bonus to +5.',
    },
    'augment:CovenantKeeper:Covenant of Bloodsharing': {
      owner: '5g',
      reason: 'Increases covenant healing to hprankseven.',
    },
    'augment:CovenantKeeper:Covenant of Soulcursing': {
      owner: '5g',
      reason: 'Removes Curse-effect cap when converting conditions.',
    },
    'augment:Alchemist:Explosive Construction': {
      owner: '5g',
      reason: 'Grants +2 accuracy bonus to damaging alchemical items with backlash risk.',
    },

    // Non-augment \parhead headers: crafting/ritual/deferred consumables -> excluded_non_combat.
    'augment:Alchemist:Advanced Workshop': {
      owner: 'excluded_non_combat',
      reason: 'Modifies portable workshop crafting rank limit.',
    },
    'augment:Alchemist:Aerodynamic Construction': {
      owner: 'excluded_non_combat',
      reason: 'Alchemical consumable crafting modifier (consumables deferred past Phase 5).',
    },
    'augment:Alchemist:Efficient Crafting': {
      owner: 'excluded_non_combat',
      reason: 'Crafting lab requirement and DV reduction.',
    },
    'augment:Alchemist:Enduring Construction': {
      owner: 'excluded_non_combat',
      reason: 'Alchemical consumable duration modifier (consumables deferred past Phase 5).',
    },
    'augment:Alchemist:Expanded Construction': {
      owner: 'excluded_non_combat',
      reason: 'Alchemical consumable area modifier (consumables deferred past Phase 5).',
    },
    'augment:Alchemist:Repetitive Construction': {
      owner: 'excluded_non_combat',
      reason: 'Modifies portable workshop crafting batch quantity.',
    },
    'augment:ArcaneScholar:Ritual Master': {
      owner: 'excluded_non_combat',
      reason: 'Halves ritual casting time and stamina cost (rituals excluded).',
    },

    // Combat-relevant Skill / General / Ancestry feat features -> 5g.
    'feat_feature:Ascetic:1:0': { owner: '5g', reason: 'Grants an additional archetype rank.' },
    'feat_feature:Ascetic:1:1': { owner: '5g', reason: 'Reduces maximum attunement points.' },
    'feat_feature:Ascetic:1:3': { owner: '5g', reason: 'Grants Armor defense and durability.' },
    'feat_feature:Ascetic:12:0': { owner: '5g', reason: 'Increases Sanctified Garb Armor bonus.' },
    'feat_feature:Ascetic:18:0': { owner: '5g', reason: 'Increases Sanctified Garb durability.' },
    'feat_feature:Athletics Specialization:18:1': {
      owner: '5g',
      reason: 'Removes cumulative accuracy penalty while climbing creatures.',
    },
    'feat_feature:Barbaric Ancestry:1:0': { owner: '5g', reason: 'Embedded strike-mimic ability.' },
    'feat_feature:Barbaric Ancestry:6:0': {
      owner: '5g',
      reason: 'Vital roll and durability bonus.',
    },
    'feat_feature:Barbaric Ancestry:12:0': {
      owner: '5g',
      reason: 'Armor defense bonus and extra spirit.',
    },
    'feat_feature:Barbaric Ancestry:18:0': {
      owner: '5g',
      reason: 'Extends Ancestral Battlecry duration.',
    },
    'feat_feature:Barbaric Ancestry:18:1': {
      owner: '5g',
      reason: 'Increases vital roll and durability bonus.',
    },
    'feat_feature:Beef:1:0': { owner: '5g', reason: '+3 Brawn defense.' },
    'feat_feature:Beef:12:0': { owner: '5g', reason: '+6 Brawn defense.' },
    'feat_feature:Beef:18:0': { owner: '5g', reason: '+1 Strength.' },
    'feat_feature:Celestial Ancestry:1:0': {
      owner: '5g',
      reason: 'Damage redirection active ability.',
    },
    'feat_feature:Celestial Ancestry:6:0': {
      owner: '5g',
      reason: 'Attack sustainability ability.',
    },
    'feat_feature:Celestial Ancestry:18:1': { owner: '5g', reason: 'Halves redirected damage.' },
    'feat_feature:Chameleon:1:0': {
      owner: '5g',
      reason: 'Combat proficiencies/wands/max stamina.',
    },
    'feat_feature:Chameleon:6:0': { owner: '5g', reason: 'Swaps active archetype.' },
    'feat_feature:Chameleon:12:0': { owner: '5g', reason: '+1 power and +2 durability.' },
    'feat_feature:Chameleon:18:0': { owner: '5g', reason: '+1 Armor, +2 Mental, +4 stamina.' },
    'feat_feature:Draconic Ancestry:1:0': { owner: '5g', reason: 'Tag resistance.' },
    'feat_feature:Draconic Ancestry:1:1': { owner: '5g', reason: 'Breath attack active ability.' },
    'feat_feature:Draconic Ancestry:6:0': { owner: '5g', reason: '+1 power.' },
    'feat_feature:Draconic Ancestry:12:0': { owner: '5g', reason: 'Tag immunity.' },
    'feat_feature:Draconic Ancestry:12:1': { owner: '5g', reason: '+1 Armor defense.' },
    'feat_feature:Draconic Ancestry:18:0': { owner: '5g', reason: '+1 Strength and Willpower.' },
    'feat_feature:Endurance Specialization:6:0': {
      owner: '5g',
      reason: 'Endurance check to delay incoming conditions.',
    },
    'feat_feature:Endurance Specialization:18:0': {
      owner: '5g',
      reason: 'Ignores vital wound effect.',
    },
    'feat_feature:Entropist:1:0': { owner: '5g', reason: 'Attack active ability.' },
    'feat_feature:Entropist:6:0': { owner: '5g', reason: 'Stamina-spent roll manipulation.' },
    'feat_feature:Entropist:12:0': { owner: '5g', reason: '50% critical hit negation.' },
    'feat_feature:Entropist:18:0': { owner: '5g', reason: 'Rerolls random effect.' },
    'feat_feature:Fateweaver:1:0': { owner: '5g', reason: 'Minimum attack roll floor.' },
    'feat_feature:Fateweaver:6:0': { owner: '5g', reason: 'Attack active ability.' },
    'feat_feature:Fateweaver:12:0': { owner: '5g', reason: 'Minimum check roll floor.' },
    'feat_feature:Fateweaver:18:0': { owner: '5g', reason: 'Raises minimum roll floor to 7.' },
    'feat_feature:Flexibility Specialization:6:0': {
      owner: '5g',
      reason: 'Escape grapple as a move action.',
    },
    'feat_feature:Flexibility Specialization:18:0': {
      owner: '5g',
      reason: 'Escape grapple as a minor action.',
    },
    "feat_feature:Fortune's Friend:1:0": {
      owner: '5g',
      reason: 'Defines lucky numbers for Lucky Hit.',
    },
    "feat_feature:Fortune's Friend:1:1": {
      owner: '5g',
      reason: 'Explodes attacks on lucky numbers.',
    },
    "feat_feature:Fortune's Friend:12:0": { owner: '5g', reason: 'Adds third lucky number.' },
    "feat_feature:Fortune's Friend:18:0": { owner: '5g', reason: '10% miss chance against you.' },
    'feat_feature:Gestalt:1:0': { owner: '5g', reason: 'Grants an additional archetype.' },
    'feat_feature:Gestalt:12:0': { owner: '5g', reason: 'Grants a second additional archetype.' },
    'feat_feature:Gestalt:18:0': { owner: '5g', reason: 'Grants an additional archetype rank.' },
    'feat_feature:Intimidate Specialization:6:0': {
      owner: '5g',
      reason: 'Demoralize frightens uninjured targets.',
    },
    'feat_feature:Intimidate Specialization:18:0': {
      owner: '5g',
      reason: 'Frightened/panicked targets suffer defense penalty.',
    },
    'feat_feature:Iron Will:1:0': { owner: '5g', reason: '+3 Mental defense.' },
    'feat_feature:Iron Will:6:0': { owner: '5g', reason: 'Immunity to dazed and confused.' },
    'feat_feature:Iron Will:12:0': { owner: '5g', reason: '+6 Mental defense.' },
    'feat_feature:Iron Will:18:0': { owner: '5g', reason: 'Immunity to Compulsion and Emotion.' },
    'feat_feature:Knowledge Specialization:6:0': { owner: '5g', reason: '+1 chosen defense.' },
    'feat_feature:Knowledge Specialization:18:0': { owner: '5g', reason: '+2 chosen defense.' },
    'feat_feature:Medicine Specialization:6:0': { owner: '5g', reason: 'Healing active ability.' },
    'feat_feature:Medicine Specialization:18:0': { owner: '5g', reason: 'Removes vital wound.' },
    'feat_feature:Null:1:0': { owner: '5g', reason: '+4 defenses vs magical abilities.' },
    'feat_feature:Null:6:0': { owner: '5g', reason: 'Extra-damage strike active ability.' },
    'feat_feature:Null:6:1': { owner: '5g', reason: '+1 durability and non-Armor defenses.' },
    'feat_feature:Null:12:0': { owner: '5g', reason: 'Disrupts nearby magical actions.' },
    'feat_feature:Null:12:1': { owner: '5g', reason: '+2 durability and non-Armor defenses.' },
    'feat_feature:Null:18:0': { owner: '5g', reason: '+3 durability and non-Armor defenses.' },
    'feat_feature:Null:18:1': { owner: '5g', reason: 'Immunity to magical abilities.' },
    'feat_feature:Poise Specialization:6:0': { owner: '5g', reason: '+3 mount defenses.' },
    'feat_feature:Poise Specialization:6:1': {
      owner: '5g',
      reason: 'Ignores mundane difficult terrain.',
    },
    'feat_feature:Poise Specialization:18:1': { owner: '5g', reason: '+5 mount defenses.' },
    'feat_feature:Precognition:1:0': { owner: '5g', reason: 'Never fully unaware.' },
    'feat_feature:Precognition:1:1': {
      owner: '5g',
      reason: 'Uses Intelligence for mundane power.',
    },
    'feat_feature:Precognition:6:0': { owner: '5g', reason: '+1 initiative.' },
    'feat_feature:Precognition:12:0': { owner: '5g', reason: 'Never partially unaware.' },
    'feat_feature:Precognition:18:0': { owner: '5g', reason: '+2 initiative.' },
    'feat_feature:Rapid Reaction:1:0': { owner: '5g', reason: '+3 Reflex defense.' },
    'feat_feature:Rapid Reaction:1:1': { owner: '5g', reason: '5 ft free movement.' },
    'feat_feature:Rapid Reaction:6:0': {
      owner: '5g',
      reason: 'No damage on missed Armor/Reflex area.',
    },
    'feat_feature:Rapid Reaction:12:0': { owner: '5g', reason: '+6 Reflex defense.' },
    'feat_feature:Rapid Reaction:12:1': { owner: '5g', reason: '10 ft free movement.' },
    'feat_feature:Rapid Reaction:18:0': { owner: '5g', reason: 'Extends evasion to all defenses.' },
    'feat_feature:Regenerator:1:0': { owner: '5g', reason: 'Self-healing active ability.' },
    'feat_feature:Regenerator:6:0': { owner: '5g', reason: '+3 vital rolls.' },
    'feat_feature:Regenerator:12:0': { owner: '5g', reason: 'Removes vital wounds on short rest.' },
    'feat_feature:Regenerator:18:0': { owner: '5g', reason: 'Removes vital wound on recover.' },
    'feat_feature:Regenerator:18:1': { owner: '5g', reason: 'Reduces vital wound stamina cost.' },
    'feat_feature:Spellwarped:1:0': { owner: '5g', reason: 'Grants mystic sphere access.' },
    'feat_feature:Spellwarped:3:0': { owner: '5g', reason: 'Grants spellcasting rank 1.' },
    'feat_feature:Spellwarped:6:0': { owner: '5g', reason: 'Grants spellcasting rank 2.' },
    'feat_feature:Spellwarped:9:0': { owner: '5g', reason: 'Grants spellcasting rank 3.' },
    'feat_feature:Spellwarped:12:0': { owner: '5g', reason: 'Grants spellcasting rank 4.' },
    'feat_feature:Spellwarped:15:0': { owner: '5g', reason: 'Grants spellcasting rank 5.' },
    'feat_feature:Spellwarped:18:0': { owner: '5g', reason: 'Grants spellcasting rank 6.' },
    'feat_feature:Spellwarped:21:0': { owner: '5g', reason: 'Grants spellcasting rank 7.' },
    'feat_feature:Stealth Specialization:18:0': {
      owner: '5g',
      reason: '+2 accuracy vs unaware/partially unaware.',
    },
    'feat_feature:Survival Specialization:6:0': {
      owner: '5g',
      reason: 'Ignores difficult and harmful natural terrain.',
    },
    'feat_feature:Swiftrunner:1:0': { owner: '5g', reason: 'Bonus movement on run/sprint.' },
    'feat_feature:Swiftrunner:6:0': { owner: '5g', reason: '+10 ft speed.' },
    'feat_feature:Swiftrunner:12:0': { owner: '5g', reason: '+2 maximum stamina.' },
    'feat_feature:Swiftrunner:18:1': { owner: '5g', reason: '+20 ft speed.' },
    'feat_feature:Telepath:6:0': { owner: '5g', reason: 'Mindbreak attack active ability.' },
    'feat_feature:Toughness:1:0': { owner: '5g', reason: '+3 Fortitude defense.' },
    'feat_feature:Toughness:6:0': { owner: '5g', reason: '+3 durability.' },
    'feat_feature:Toughness:12:0': { owner: '5g', reason: '+6 Fortitude defense.' },
    'feat_feature:Toughness:18:0': {
      owner: '5g',
      reason: 'Constitution does not raise injury point.',
    },

    // Non-combat pure skill-bonus spells misclassified as 5f -> excluded_non_combat.
    'spell:universal insight': {
      owner: 'excluded_non_combat',
      reason:
        'Pure +1/+2 enhancement bonus to all skills with zero combat interaction (revelation.ts:242).',
    },
    'spell:accelerated legerdemain': {
      owner: 'excluded_non_combat',
      reason: 'Pure Sleight of Hand skill bonus/training.',
    },
    'spell:alluring presence': {
      owner: 'excluded_non_combat',
      reason: 'Pure Persuasion skill bonus/training.',
    },
    "spell:artisan's touch": {
      owner: 'excluded_non_combat',
      reason: 'Pure Craft skill enhancement bonus.',
    },
    'spell:beacon of light': {
      owner: 'excluded_non_combat',
      reason: 'Non-combat light radius utility.',
    },
    'spell:blessing of physical prowess': {
      owner: 'excluded_non_combat',
      reason: 'Skill enhancement bonus and carrying weight limits only.',
    },
    'spell:blessing of recovery': {
      owner: 'excluded_non_combat',
      reason: 'Long-rest recovery utility outside tactical combat.',
    },
    'spell:blindsense': {
      owner: 'excluded_non_combat',
      reason: 'Non-light sensory utility.',
    },
    'spell:blindsight': {
      owner: 'excluded_non_combat',
      reason: 'Non-light sensory utility.',
    },
    'spell:camouflage': {
      owner: 'excluded_non_combat',
      reason: 'Pure Stealth skill bonus/training.',
    },
    'spell:conceal': {
      owner: 'excluded_non_combat',
      reason: 'Pure Stealth skill bonus/training.',
    },
    'spell:cryptic spells': {
      owner: 'excluded_non_combat',
      reason:
        'Mimics identifying characteristics only; does not alter the mechanical effects of the spell in any way.',
    },
    'spell:darkfriend': {
      owner: 'excluded_non_combat',
      reason: 'Darkvision sensory utility.',
    },
    'spell:divine authority': {
      owner: 'excluded_non_combat',
      reason: 'Pure Persuasion skill bonus/training.',
    },
    'spell:enhanced senses': {
      owner: 'excluded_non_combat',
      reason: 'Pure Awareness skill bonus/training.',
    },
    'spell:friend to animals': {
      owner: 'excluded_non_combat',
      reason: 'Pure Creature Handling skill bonus/training.',
    },
    'spell:gift of knowledge': {
      owner: 'excluded_non_combat',
      reason: 'Pure Knowledge skill bonus and hourly reroll.',
    },
    'spell:greater beacon of light': {
      owner: 'excluded_non_combat',
      reason: 'Non-combat light radius utility.',
    },
    'spell:lifesense': {
      owner: 'excluded_non_combat',
      reason: 'Non-light sensory utility.',
    },
    'spell:lifesight': {
      owner: 'excluded_non_combat',
      reason: 'Non-light sensory utility.',
    },
    'spell:mass blindsense': {
      owner: 'excluded_non_combat',
      reason: 'Non-light sensory utility.',
    },
    'spell:mass blindsight': {
      owner: 'excluded_non_combat',
      reason: 'Non-light sensory utility.',
    },
    'spell:minor bodymorph': {
      owner: 'excluded_non_combat',
      reason: 'Pure Str/Dex/Con skill enhancement bonus.',
    },
    'spell:ominous presence': {
      owner: 'excluded_non_combat',
      reason: 'Pure Intimidate skill bonus/training.',
    },
    'spell:proprioception': {
      owner: 'excluded_non_combat',
      reason: 'Non-light blindsense sensory utility.',
    },
    'spell:shadowsight': {
      owner: 'excluded_non_combat',
      reason: 'Low-light vision and Awareness skill bonus.',
    },
    'spell:slippery escapist': {
      owner: 'excluded_non_combat',
      reason: 'Pure Flexibility skill bonus/training.',
    },
    'spell:social intuition': {
      owner: 'excluded_non_combat',
      reason: 'Pure Social Insight skill bonus/training.',
    },
    'spell:survivalist': {
      owner: 'excluded_non_combat',
      reason: 'Pure Survival skill bonus/training.',
    },
    'spell:tremorsense': {
      owner: 'excluded_non_combat',
      reason: 'Non-light sensory utility.',
    },
    'spell:tremorsight': {
      owner: 'excluded_non_combat',
      reason: 'Non-light sensory utility.',
    },
    'spell:vital intuition': {
      owner: 'excluded_non_combat',
      reason: 'Pure Medicine skill bonus/training.',
    },

    // Part 3 verified non-combat exclusions (18 spells).
    'spell:flourishing grass': {
      owner: 'excluded_non_combat',
      reason: 'Purely cosmetic/environmental grass growth utility.',
    },
    'spell:intense flourishing grass': {
      owner: 'excluded_non_combat',
      reason: 'Purely cosmetic/environmental grass growth utility.',
    },
    'spell:massive flourishing grass': {
      owner: 'excluded_non_combat',
      reason: 'Purely cosmetic/environmental grass growth utility.',
    },
    'spell:mystic bridge': {
      owner: 'excluded_non_combat',
      reason: 'Out-of-combat terrain traversal bridge utility.',
    },
    'spell:plant growth': {
      owner: 'excluded_non_combat',
      reason: 'Long-term agricultural/environmental plant growth utility.',
    },
    'spell:suppress light': {
      owner: 'excluded_non_combat',
      reason: 'Non-combat illumination suppression utility.',
    },
    'spell:instant retrieval': {
      owner: 'excluded_non_combat',
      reason: 'Non-combat item summoning/retrieval utility.',
    },
    'spell:meld into stone': {
      owner: 'excluded_non_combat',
      reason: 'Non-combat stealth/hiding exploration utility.',
    },
    'spell:skate': {
      owner: 'excluded_non_combat',
      reason: 'Overland travel speed utility.',
    },
    'spell:skyskate': {
      owner: 'excluded_non_combat',
      reason: 'Overland travel speed utility.',
    },
    'spell:floating armament': {
      owner: 'excluded_non_combat',
      reason: 'Out-of-combat floating equipment carry utility.',
    },
    'spell:heavy floating armament': {
      owner: 'excluded_non_combat',
      reason: 'Out-of-combat floating equipment carry utility.',
    },
    'spell:instant arrow': {
      owner: 'excluded_non_combat',
      reason: 'Ammunition creation utility.',
    },
    'spell:earthcraft': {
      owner: 'excluded_non_combat',
      reason: 'Out-of-combat earth shaping/construction utility.',
    },
    'spell:forge': {
      owner: 'excluded_non_combat',
      reason: 'Out-of-combat crafting/forging utility.',
    },
    'spell:instant magic weapon': {
      owner: 'excluded_non_combat',
      reason: 'Equipment creation/preparation utility.',
    },
    'spell:instant weapon': {
      owner: 'excluded_non_combat',
      reason: 'Equipment creation/preparation utility.',
    },
    'spell:mystic forge': {
      owner: 'excluded_non_combat',
      reason: 'Out-of-combat crafting/forging utility.',
    },

    // Unmodeled utility cantrips -> excluded_non_combat.
    'cantrip:aquatic freedom': {
      owner: 'excluded_non_combat',
      reason: 'Slow swim speed movement-mode utility.',
    },
    'cantrip:feather fall': {
      owner: 'excluded_non_combat',
      reason: 'Falling-damage reduction utility.',
    },
    'cantrip:natural weapon': {
      owner: 'excluded_non_combat',
      reason: 'Natural weapon polymorph form (no polymorph hook).',
    },
    'cantrip:crystal growth': {
      owner: 'excluded_non_combat',
      reason: 'Cryomancy ice-crystal resource economy utility.',
    },
    'cantrip:bramblepatch': {
      owner: 'excluded_non_combat',
      reason: 'Undergrowth terrain zone utility.',
    },
  });
