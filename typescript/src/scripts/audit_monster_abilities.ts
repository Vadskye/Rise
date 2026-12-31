import { buildWeaponSnapshots } from '@src/combat/ability_adapter';
import {
  convertAbilityToMonsterLatex,
  resolveMonsterAbility,
} from '@src/latex/monsters/resolve_monster_ability';
import { Grimoire } from '@src/monsters/grimoire';

export type AbilityCoverageStatus = 'compiler' | 'fallback';

export interface AbilityAuditEntry {
  readonly monsterName: string;
  readonly abilityName: string;
  readonly kind: string;
  readonly status: AbilityCoverageStatus;
  readonly source: 'compiler' | 'fallback';
  readonly resolvedAccuracy: number | null;
  readonly resolvedDamage: string | null;
  readonly newLatex: string;
  readonly warnings: readonly string[];
}

export interface AbilityAuditReport {
  readonly totalMonsters: number;
  readonly totalAbilities: number;
  readonly compilerCount: number;
  readonly fallbackCount: number;
  readonly entries: readonly AbilityAuditEntry[];
}

export function auditGrimoireAbilities(): AbilityAuditReport {
  const grimoire = new Grimoire();
  grimoire.addAllMonsters();
  const groupNames = grimoire.getMonsterGroupNames();
  const entries: AbilityAuditEntry[] = [];
  let totalMonsters = 0;

  const origWarn = console.warn;
  console.warn = () => {};
  try {
    for (const groupName of groupNames) {
      const group = grimoire.getMonsterGroup(groupName);
      if (!group) {
        continue;
      }
      for (const monster of group.monsters) {
        totalMonsters += 1;
        const weapons = buildWeaponSnapshots(monster);
        for (const ability of monster.getActiveAbilities()) {
          const resolved = resolveMonsterAbility(monster, ability, weapons);
          const newLatex = convertAbilityToMonsterLatex(monster, ability);
          entries.push({
            monsterName: monster.name,
            abilityName: ability.name,
            kind: ability.kind,
            status: resolved.source,
            source: resolved.source,
            resolvedAccuracy: resolved.resolvedAccuracy,
            resolvedDamage: resolved.resolvedDamage?.toString() ?? null,
            newLatex,
            warnings: [...resolved.warnings],
          });
        }
      }
    }
  } finally {
    console.warn = origWarn;
  }

  let compilerCount = 0;
  let fallbackCount = 0;
  for (const entry of entries) {
    if (entry.source === 'compiler') {
      compilerCount += 1;
    } else {
      fallbackCount += 1;
    }
  }

  return {
    totalMonsters,
    totalAbilities: entries.length,
    compilerCount,
    fallbackCount,
    entries,
  };
}

export function formatAuditSummary(report: AbilityAuditReport): string {
  return [
    `Grimoire Monster Ability Coverage Audit`,
    `Monsters:   ${report.totalMonsters}`,
    `Abilities:  ${report.totalAbilities}`,
    `compiler:   ${report.compilerCount}`,
    `fallback:   ${report.fallbackCount}`,
  ].join('\n');
}

function main() {
  const args = new Set(process.argv.slice(2));
  const report = auditGrimoireAbilities();

  if (args.has('--json')) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  console.log(formatAuditSummary(report));

  if (args.has('--fallback')) {
    const fallbacks = report.entries.filter((e) => e.source === 'fallback');
    if (fallbacks.length > 0) {
      console.log(`\n=== Fallbacks (${fallbacks.length}) ===`);
      for (const e of fallbacks) {
        console.log(`- ${e.monsterName}.${e.abilityName} [${e.kind}]: ${e.warnings.join('; ')}`);
      }
    }
  }
}

if (require.main === module) {
  main();
}
