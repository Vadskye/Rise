/**
 * Feat passive IR lowerer (Layer 3, pure).
 * Lowers all 23 level <= 11 `feat_feature` rows across the 8 Stage `5c` feats:
 * 21 passive rows into `CompiledPassiveIR`, 1 embedded active ability
 * (`Ghostblade:6:0` `Spectral Slice`) delegated to `action_lower.ts`, and
 * 1 excluded non-combat row (`Toughness:6:1` `Sleepless`).
 * Zero imports from `src/combat/`, `src/builds/`, `classes/archetypes`, or Node I/O.
 */

import type { PassiveModPayload } from '@src/compiler/ast';
import type { EscapeHatchRegistry } from '@src/compiler/escape_hatches';
import {
  assertStrictCompileResult,
  lowerAst,
  parseOnly,
  type LowerResult,
} from '@src/compiler/lower';
import { routeEmbeddedAbility } from '@src/compiler/lower/embedded_action_lower';
import type {
  CompiledActionIR,
  CompiledFeatureBundle,
  CompiledPassiveIR,
} from '@src/compiler/lower/ir';
import { normalizeUnitText } from '@src/compiler/normalize';
import {
  extractEmbeddedAbilities,
  parsePassiveAbility,
  type EmbeddedAbilityBlock,
  type ParsedPassive,
} from '@src/compiler/parser/passive_parser';
import type { CompileResult, IntermediateUnit } from '@src/compiler/types';

/** Canonical sorted list of the 8 feats covered by the Stage `5c` starter-build slice. */
export const STAGE_5C_FEATS: readonly string[] = [
  'Ghostblade',
  'Greatweapon Warrior',
  'Mystic Synthesist',
  'Prepared Spellcasting',
  'Sphere Focus: Pyromancy',
  'Toughness',
  'Twin-Weapon Fighting',
  'Weapon Focus',
];

/** Non-combat feat features explicitly classified `excluded_non_combat` in Stage `5c`. */
export const EXCLUDED_FEAT_FEATURE_KEYS: ReadonlySet<string> = new Set([
  'feat_feature:Toughness:6:1',
]);

/** Canonical sorted list of the 40 feats covered by the Stage `5g-1` slice. */
export const STAGE_5G1_FEATS: readonly string[] = [
  'Arbalist',
  'Ascetic',
  'Athletics Specialization',
  'Battle Armory',
  'Beef',
  'Blindfighter',
  'Brawler',
  'Chameleon',
  'Duelist',
  'Endurance Specialization',
  'Executioner',
  'Flexibility Specialization',
  "Fortune's Friend",
  'Gestalt',
  'Ghostblade',
  'Greatweapon Warrior',
  'Heavenly Warrior',
  'Intimidate Specialization',
  'Iron Will',
  'Juggernaut',
  'Knowledge Specialization',
  'Leadership',
  'Living Weapon',
  'Martial Training',
  'Medicine Specialization',
  'Null',
  'Poise Specialization',
  'Precognition',
  'Rapid Reaction',
  'Regenerator',
  'Shieldbearer',
  'Sniper',
  'Stealth Specialization',
  'Survival Specialization',
  'Swiftrunner',
  'Toughness',
  'Trickshot',
  'Twin-Weapon Fighting',
  'Weapon Focus',
  'Whirlwind Warrior',
];

// Temporary until Stage 5h unifies 5c + 5g sets.
export const EXCLUDED_STAGE_5G1_FEAT_KEYS: ReadonlySet<string> = new Set([
  'feat_feature:Ascetic:1:2',
  'feat_feature:Ascetic:6:0',
  'feat_feature:Athletics Specialization:12:0',
  'feat_feature:Athletics Specialization:18:0',
  'feat_feature:Athletics Specialization:1:0',
  'feat_feature:Athletics Specialization:6:0',
  'feat_feature:Beef:6:0',
  'feat_feature:Beef:6:1',
  'feat_feature:Endurance Specialization:12:0',
  'feat_feature:Endurance Specialization:1:0',
  'feat_feature:Flexibility Specialization:12:0',
  'feat_feature:Flexibility Specialization:18:1',
  'feat_feature:Flexibility Specialization:1:0',
  'feat_feature:Flexibility Specialization:6:1',
  "feat_feature:Fortune's Friend:6:0",
  'feat_feature:Gestalt:6:0',
  'feat_feature:Intimidate Specialization:12:0',
  'feat_feature:Intimidate Specialization:1:0',
  'feat_feature:Knowledge Specialization:12:0',
  'feat_feature:Knowledge Specialization:1:0',
  'feat_feature:Medicine Specialization:12:0',
  'feat_feature:Medicine Specialization:1:0',
  'feat_feature:Poise Specialization:12:0',
  'feat_feature:Poise Specialization:18:0',
  'feat_feature:Poise Specialization:1:0',
  'feat_feature:Stealth Specialization:12:0',
  'feat_feature:Stealth Specialization:1:0',
  'feat_feature:Stealth Specialization:6:0',
  'feat_feature:Survival Specialization:12:0',
  'feat_feature:Survival Specialization:18:0',
  'feat_feature:Survival Specialization:1:0',
  'feat_feature:Swiftrunner:12:1',
  'feat_feature:Swiftrunner:18:0',
  'feat_feature:Toughness:6:1',
]);

/** Canonical sorted list of the 37 feats covered by the Stage `5g-2b` slice. */
export const STAGE_5G2B_FEATS: readonly string[] = [
  'Barbaric Ancestry',
  'Blood Magic',
  'Boongiver',
  'Celestial Ancestry',
  'Draconic Ancestry',
  'Entropist',
  'Fateweaver',
  'Mental Magic',
  'Mystic Archer',
  'Mystic Synthesist',
  'Prepared Spellcasting',
  'Spellsword',
  'Spellwarped',
  'Sphere Focus: Aeromancy',
  'Sphere Focus: Aquamancy',
  'Sphere Focus: Astromancy',
  'Sphere Focus: Channel Divinity',
  'Sphere Focus: Chronomancy',
  'Sphere Focus: Cryomancy',
  'Sphere Focus: Electromancy',
  'Sphere Focus: Enchantment',
  'Sphere Focus: Fabrication',
  'Sphere Focus: Photomancy',
  'Sphere Focus: Polymorph',
  'Sphere Focus: Prayer',
  'Sphere Focus: Pyromancy',
  'Sphere Focus: Revelation',
  'Sphere Focus: Telekinesis',
  'Sphere Focus: Terramancy',
  'Sphere Focus: Thaumaturgy',
  'Sphere Focus: Toxicology',
  'Sphere Focus: Umbramancy',
  'Sphere Focus: Verdamancy',
  'Sphere Focus: Vivimancy',
  'Telepath',
  'Twinhand Spellcaster',
  'Wardweaver',
];

// Temporary until Stage 5h unifies 5c + 5g sets.
export const EXCLUDED_STAGE_5G2B_FEAT_KEYS: ReadonlySet<string> = new Set([
  'feat_feature:Celestial Ancestry:12:0',
  'feat_feature:Celestial Ancestry:18:0',
  'feat_feature:Telepath:1:0',
  'feat_feature:Telepath:12:0',
  'feat_feature:Telepath:12:1',
  'feat_feature:Telepath:18:0',
  'feat_feature:Telepath:18:1',
]);

/** Non-combat skill/crafting/social or item-dependent feat features explicitly excluded from combat compilation. */
export const EXCLUDED_NON_COMBAT_FEAT_KEYS: ReadonlySet<string> = new Set([
  'feat_feature:Awareness Specialization:6:0',
  'feat_feature:Awareness Specialization:18:0',
  'feat_feature:Craft Specialization:6:0',
  'feat_feature:Craft Specialization:18:0',
  'feat_feature:Creature Handling Specialization:6:0',
  'feat_feature:Creature Handling Specialization:6:1',
  'feat_feature:Creature Handling Specialization:18:0',
  'feat_feature:Deception Specialization:6:1',
  'feat_feature:Devices Specialization:6:0',
  'feat_feature:Devices Specialization:18:0',
  'feat_feature:Disguise Specialization:6:0',
  'feat_feature:Disguise Specialization:18:0',
  'feat_feature:Legacy Item:1:0',
  'feat_feature:Legacy Item:6:0',
  'feat_feature:Legacy Item:12:0',
  'feat_feature:Legacy Item:18:0',
  'feat_feature:Might Specialization:6:0',
  'feat_feature:Might Specialization:18:0',
  'feat_feature:Perform Specialization:18:0',
  'feat_feature:Persuasion Specialization:6:0',
  'feat_feature:Sleight of Hand Specialization:6:0',
  'feat_feature:Social Insight Specialization:18:0',
]);

/** Canonical set of all compiled feats across Stage 5c, 5g-1, and 5g-2b. */
export const COMPILED_FEATS: ReadonlySet<string> = new Set([
  ...STAGE_5C_FEATS,
  ...STAGE_5G1_FEATS,
  ...STAGE_5G2B_FEATS,
]);

/** Discriminated output produced when compiling a single `feat_feature` unit. */
export type FeatFeatureCompileOutput =
  | { readonly kind: 'bundle'; readonly bundle: CompiledFeatureBundle }
  | { readonly kind: 'excluded' };

/** Options accepted by `compileFeatFeature`. */
export interface CompileFeatFeatureOptions {
  /** Optional character level for level-scaled embedded active abilities (e.g. Spectral Slice). */
  readonly level?: number;
  /** Optional escape-hatch registry override forwarded to `action_lower.ts`. */
  readonly escapeHatches?: EscapeHatchRegistry;
}

interface EmbeddedAbilityCarrier {
  readonly embeddedAbilities?: readonly {
    readonly env?: string;
    readonly name: string;
    readonly rawText: string;
    readonly actionTypeRaw?: string;
  }[];
}

/**
 * Resolves all embedded ability blocks for a feat feature, accepting either
 * `FeatFeatureUnit` records from `extractFeatUnits()` or flat `IntermediateUnit`
 * records from `audit_rules`. Also returns any surrounding passive prose.
 */
function resolveEmbeddedBlocks(unit: IntermediateUnit): {
  readonly blocks: readonly EmbeddedAbilityBlock[];
  readonly remainingText: string;
} {
  const extracted = extractEmbeddedAbilities(unit.normalizedText, unit.name);
  const carrier = unit as IntermediateUnit & EmbeddedAbilityCarrier;
  if (carrier.embeddedAbilities && carrier.embeddedAbilities.length > 0) {
    const blocks: EmbeddedAbilityBlock[] = carrier.embeddedAbilities.map((entry) => ({
      macro: (entry.env ?? 'activeability').toLowerCase(),
      name: entry.name,
      rawBody: normalizeUnitText(entry.rawText),
    }));
    return { blocks, remainingText: extracted.remainingText };
  }
  return { blocks: extracted.embeddedAbilities, remainingText: extracted.remainingText };
}

/**
 * Parses a passive `feat_feature` `IntermediateUnit` into a `CompileResult<ParsedPassive>`.
 * Fails closed (`status: 'unsupported'`) on empty or unrecognized passive prose.
 */
export function parseFeatFeatureUnit(unit: IntermediateUnit): CompileResult<ParsedPassive> {
  const parsed = parsePassiveAbility(unit.normalizedText, unit.name, unit.unitKey);
  if (!parsed.ok) {
    return {
      corpus: unit.corpus,
      unitKey: unit.unitKey,
      status: 'unsupported',
      diagnostics: [
        {
          corpus: unit.corpus,
          unitKey: unit.unitKey,
          status: 'unsupported',
          reasonCode: parsed.reasonCode,
          clauseText: parsed.message,
        },
      ],
    };
  }
  return {
    corpus: unit.corpus,
    unitKey: unit.unitKey,
    status: 'complete',
    ast: parsed.passive,
    diagnostics: [],
  };
}

/**
 * Lowers a `ParsedPassive` feat feature into a pure `CompiledPassiveIR` record.
 * Validates corpus kind and rejects empty modifier lists fail-closed.
 */
export function lowerFeatPassive(
  parsed: ParsedPassive,
  unit: IntermediateUnit,
): LowerResult<CompiledPassiveIR> {
  if (unit.corpus !== 'feat_feature') {
    return {
      corpus: unit.corpus,
      unitKey: unit.unitKey,
      status: 'unsupported',
      diagnostics: [
        {
          corpus: unit.corpus,
          unitKey: unit.unitKey,
          status: 'unsupported',
          reasonCode: 'UNPARSED_CLAUSE',
          clauseText: `Corpus "${unit.corpus}" cannot lower through feat_passive_lower.`,
        },
      ],
    };
  }

  if (parsed.mods.length === 0) {
    return {
      corpus: unit.corpus,
      unitKey: unit.unitKey,
      status: 'unsupported',
      diagnostics: [
        {
          corpus: unit.corpus,
          unitKey: unit.unitKey,
          status: 'unsupported',
          reasonCode: 'UNPARSED_CLAUSE',
          clauseText: `Feat feature "${unit.unitKey}" produced no passive modifiers or markers.`,
        },
      ],
    };
  }

  return {
    corpus: unit.corpus,
    unitKey: unit.unitKey,
    status: 'complete',
    output: {
      unitKey: unit.unitKey,
      name: unit.name,
      mods: parsed.mods,
    },
    diagnostics: [],
  };
}

/**
 * Compiles a single `feat_feature` unit strictly fail-closed:
 * - Excluded non-combat rows (`Toughness:6:1` `Sleepless`) return `excluded_non_combat`.
 * - Embedded active abilities (`Ghostblade:6:0` `Spectral Slice`) delegate to `action_lower.ts`.
 * - All other rows parse and lower into `CompiledPassiveIR`.
 */
export function compileFeatFeature(
  unit: IntermediateUnit,
  options?: CompileFeatFeatureOptions,
): CompileResult<FeatFeatureCompileOutput> {
  if (unit.corpus !== 'feat_feature') {
    assertStrictCompileResult({
      corpus: unit.corpus,
      unitKey: unit.unitKey,
      status: 'unsupported',
      diagnostics: [
        {
          corpus: unit.corpus,
          unitKey: unit.unitKey,
          status: 'unsupported',
          reasonCode: 'UNPARSED_CLAUSE',
          clauseText: `Expected corpus "feat_feature", received "${unit.corpus}".`,
        },
      ],
    });
  }

  if (
    EXCLUDED_FEAT_FEATURE_KEYS.has(unit.unitKey) ||
    EXCLUDED_STAGE_5G1_FEAT_KEYS.has(unit.unitKey) ||
    EXCLUDED_STAGE_5G2B_FEAT_KEYS.has(unit.unitKey) ||
    EXCLUDED_NON_COMBAT_FEAT_KEYS.has(unit.unitKey)
  ) {
    return {
      corpus: unit.corpus,
      unitKey: unit.unitKey,
      status: 'excluded_non_combat',
      ast: { kind: 'excluded' },
      diagnostics: [
        {
          corpus: unit.corpus,
          unitKey: unit.unitKey,
          status: 'excluded_non_combat',
          reasonCode: 'NON_COMBAT_CLAUSE',
          clauseText: `Excluded non-combat feat feature "${unit.unitKey}" (${unit.name}).`,
        },
      ],
    };
  }

  const { blocks, remainingText } = resolveEmbeddedBlocks(unit);
  if (blocks.length > 0) {
    const actions: CompiledActionIR[] = [];
    const embeddedRefMods: PassiveModPayload[] = [];
    for (const block of blocks) {
      const outcome = routeEmbeddedAbility(block, {
        corpus: 'feat_feature',
        unitKey: unit.unitKey,
        ...(options?.level !== undefined
          ? { level: options.level }
          : unit.level !== undefined
            ? { level: unit.level }
            : {}),
        ...(options?.escapeHatches ? { escapeHatches: options.escapeHatches } : {}),
      });
      if (outcome.status === 'compiled') {
        actions.push(outcome.ir);
      } else {
        embeddedRefMods.push({
          kind: 'embedded_action_ref',
          slug: outcome.slug,
          status: outcome.status,
          reason: outcome.reason,
        });
      }
    }

    let surroundingMods: readonly PassiveModPayload[] = [];
    if (remainingText.trim().length > 0) {
      const surroundingUnit: IntermediateUnit = {
        ...unit,
        normalizedText: remainingText,
      };
      const parsedSurrounding = assertStrictCompileResult(
        parseOnly(surroundingUnit, parseFeatFeatureUnit),
      );
      const loweredSurrounding = assertStrictCompileResult(
        lowerAst(parsedSurrounding.ast!, surroundingUnit, lowerFeatPassive),
      );
      surroundingMods = loweredSurrounding.output!.mods;
    }

    const passiveMods: readonly PassiveModPayload[] = [...surroundingMods, ...embeddedRefMods];
    const bundle: CompiledFeatureBundle = {
      ...(passiveMods.length > 0
        ? {
            passive: {
              unitKey: unit.unitKey,
              name: unit.name,
              mods: passiveMods,
            },
          }
        : {}),
      actions,
    };
    return {
      corpus: unit.corpus,
      unitKey: unit.unitKey,
      status: 'complete',
      ast: { kind: 'bundle', bundle },
      diagnostics: [],
    };
  }

  const parsedResult = assertStrictCompileResult(parseOnly(unit, parseFeatFeatureUnit));
  const loweredResult = assertStrictCompileResult(
    lowerAst(parsedResult.ast!, unit, lowerFeatPassive),
  );
  return {
    corpus: loweredResult.corpus,
    unitKey: loweredResult.unitKey,
    status: loweredResult.status,
    ast: { kind: 'bundle', bundle: { passive: loweredResult.output!, actions: [] } },
    diagnostics: loweredResult.diagnostics,
  };
}
