/**
 * Canonical partition of Rise effect IDs across engine-supported effects,
 * pending combat effects awaiting engine hooks (Stage 5b), and excluded
 * non-combat effects. Zero imports so compiler and combat modules share it cleanly.
 */

export const ENGINE_EFFECT_IDS = [
  'braced',
  'shielded',
  'fortified',
  'empowered',
  'focused',
  'honed',
  'maximized',
  'primed',
  'steeled',
  'bleed',
  'burn',
  'corrode',
  'confused',
  'dazed',
  'dazzled',
  'distracted',
  'exposed',
  'frightened',
  'goaded',
  'grappled',
  'panicked',
  'prone',
  'sickened',
  'slowed',
  'unaware',
  'unconscious',
  'unsteady',
  'enraged',
] as const;

export type EngineEffectId = (typeof ENGINE_EFFECT_IDS)[number];

export const PENDING_COMBAT_EFFECTS = [
  'blinded',
  'cannot act',
  'charmed',
  'deafened',
  'difficult terrain',
  'dread',
  'failure chance',
  'fling',
  'frozen',
  'immobilized',
  'invisible',
  'poisoned',
  'push',
  'resistant',
  'shaken',
  'stasis',
  'vulnerable',
  'weakened',
] as const;

export type PendingCombatEffectId = (typeof PENDING_COMBAT_EFFECTS)[number];

export const EXCLUDED_NON_COMBAT_EFFECTS = {
  liquify: 'Narrative transformation without combat simulator representation',
  teleport: 'Spatial repositioning outside abstract combat simulator scope',
  'unable to breathe': 'Environmental suffocation outside turn-by-turn combat scope',
} as const satisfies Readonly<Record<string, string>>;

export type ExcludedNonCombatEffectId = keyof typeof EXCLUDED_NON_COMBAT_EFFECTS;

export type CanonicalEffectId = EngineEffectId | PendingCombatEffectId | ExcludedNonCombatEffectId;

const ENGINE_EFFECT_SET: ReadonlySet<string> = new Set(ENGINE_EFFECT_IDS);
const PENDING_EFFECT_SET: ReadonlySet<string> = new Set(PENDING_COMBAT_EFFECTS);
const EXCLUDED_EFFECT_SET: ReadonlySet<string> = new Set(Object.keys(EXCLUDED_NON_COMBAT_EFFECTS));

export type EffectClassification =
  | { readonly bucket: 'engine'; readonly id: EngineEffectId }
  | { readonly bucket: 'pending'; readonly id: PendingCombatEffectId }
  | {
      readonly bucket: 'excluded';
      readonly id: ExcludedNonCombatEffectId;
      readonly reason: string;
    }
  | { readonly bucket: 'unknown'; readonly raw: string };

export function classifyEffectId(raw: string): EffectClassification {
  const normalized = raw.trim().toLowerCase();
  if (ENGINE_EFFECT_SET.has(normalized)) {
    return { bucket: 'engine', id: normalized as EngineEffectId };
  }
  if (PENDING_EFFECT_SET.has(normalized)) {
    return { bucket: 'pending', id: normalized as PendingCombatEffectId };
  }
  if (EXCLUDED_EFFECT_SET.has(normalized)) {
    const id = normalized as ExcludedNonCombatEffectId;
    return { bucket: 'excluded', id, reason: EXCLUDED_NON_COMBAT_EFFECTS[id] };
  }
  return { bucket: 'unknown', raw };
}
