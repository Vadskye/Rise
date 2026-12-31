import { describe, expect, it } from 'vitest';
import { AbilityAuditReport, formatAuditSummary } from './audit_monster_abilities';

describe('formatAuditSummary', () => {
  it('formats compiler vs fallback coverage counts cleanly', () => {
    const report: AbilityAuditReport = {
      totalMonsters: 120,
      totalAbilities: 356,
      compilerCount: 297,
      fallbackCount: 59,
      entries: [],
    };
    const summary = formatAuditSummary(report);
    expect(summary).toContain('Monsters:   120');
    expect(summary).toContain('Abilities:  356');
    expect(summary).toContain('compiler:   297');
    expect(summary).toContain('fallback:   59');
  });
});
