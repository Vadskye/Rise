import { describe, expect, it } from 'vitest';
import {
  auditArchetypePassives,
  auditFeatPassives,
  formatPassiveAuditMarkdown,
} from './audit_passives';

describe('audit_passives', () => {
  it('reports isolated BattleforgedResilience deltas at L12', () => {
    const rows = auditArchetypePassives({
      levels: [12],
      classes: ['barbarian'],
      combatState: 'in_combat',
    });
    const row = rows.find((r) => r.archetype === 'BattleforgedResilience');
    expect(row).toBeDefined();
    expect(row!.unarmored).toContain('Dur+7');
    expect(row!.unarmored).toContain('HP+28');
    expect(row!.activePassives).toBeGreaterThan(0);
  });

  it('reports distinct EquipmentTraining deltas across armor tiers at L12', () => {
    const rows = auditArchetypePassives({
      levels: [12],
      classes: ['fighter'],
      combatState: 'in_combat',
    });
    const row = rows.find((r) => r.archetype === 'EquipmentTraining');
    expect(row).toBeDefined();
    expect(row!.unarmored).toContain('Spd+10');
    expect(row!.medium).toContain('AD+2');
    expect(row!.heavy).toContain('AD+2');
    expect(row!.heavy).toContain('Brawn+1');
    expect(row!.heavy).toContain('Fort+1');
  });

  it('audits all 89 feats at L12 without throwing and reports Toughness and Weapon Focus', () => {
    const rows = auditFeatPassives({
      levels: [12],
      baseClass: 'fighter',
      bodyArmor: 'none',
      shield: 'none',
      weapons: ['greataxe'],
      combatState: 'in_combat',
    });
    expect(rows.length).toBe(89);

    const toughness = rows.find((r) => r.name === 'Toughness');
    expect(toughness).toBeDefined();
    expect(toughness!.deltasByLevel[12]).toContain('Fort+3');
    expect(toughness!.deltasByLevel[12]).toContain('Dur+3');
    expect(toughness!.deltasByLevel[12]).toContain('HP+12');

    const weaponFocus = rows.find((r) => r.name === 'Weapon Focus');
    expect(weaponFocus).toBeDefined();
    const wfDeltas = weaponFocus!.deltasByLevel[12];
    expect(wfDeltas.some((d) => d === 'StrkAcc+1' || d === 'WpnAcc+1')).toBe(true);
  }, 15_000);

  it('formats aligned Markdown tables without pipe characters inside cells', () => {
    const md = formatPassiveAuditMarkdown({
      archetypes: [
        {
          baseClass: 'fighter',
          archetype: 'EquipmentTraining',
          name: 'Equipment | Training',
          level: 12,
          unarmored: ['Spd+10'],
          medium: ['AD+2'],
          heavy: ['AD+2', 'Brawn+1', 'Fort+1'],
          activePassives: 3,
        },
      ],
      feats: [
        {
          name: 'Toughness | Test',
          deltasByLevel: { 12: ['Fort+3', 'Dur+3', 'HP+12'] },
          hasConditionalTag: false,
          weaponTags: 'Keen|Impact',
        },
      ],
      levels: [12],
      combatState: 'in_combat',
    });

    const tableLines = md.split('\n').filter((line) => line.startsWith('|'));
    expect(tableLines.length).toBeGreaterThanOrEqual(6);

    // Every archetype table row has exactly 7 columns (8 pipes).
    const archetypeLines = tableLines.slice(0, 3);
    for (const line of archetypeLines) {
      expect(line.split('|').length - 1).toBe(8);
    }

    // Every feat table row has exactly 4 columns (5 pipes).
    const featLines = tableLines.slice(3, 6);
    for (const line of featLines) {
      expect(line.split('|').length - 1).toBe(5);
    }
  });
});
