import { describe, expect, it } from 'vitest';
import { buildStepPlan, GENERATED_DIRS, LATEX_GEN_TASKS, summarizeRtgenLog } from './rtgen';

describe('rtgen', () => {
  describe('LATEX_GEN_TASKS', () => {
    it('has unique task types and unique output paths', () => {
      const types = LATEX_GEN_TASKS.map((t) => t.type);
      const outputs = LATEX_GEN_TASKS.map((t) => t.output);

      expect(new Set(types).size).toBe(types.length);
      expect(new Set(outputs).size).toBe(outputs.length);
    });

    it('writes only into declared generated directories with .tex extensions', () => {
      for (const task of LATEX_GEN_TASKS) {
        expect(task.output.endsWith('.tex')).toBe(true);
        const normalized = task.output.replace(/^\.\.\//, '');
        expect(GENERATED_DIRS.some((dir) => normalized.startsWith(`${dir}/`))).toBe(true);
      }
    });
  });

  describe('buildStepPlan', () => {
    it('runs prerequisite steps in strict dependency order', () => {
      const steps = buildStepPlan();
      expect(steps.map((s) => `${s.cwd}:${s.script}`)).toEqual([
        'typescript:extract:all',
        'monster_ui:monster_ts',
        'monster_ui:typecheck',
        'typescript:build',
        'typescript:validate_stamina',
      ]);
    });
  });

  describe('summarizeRtgenLog', () => {
    it('counts warning categories and collects hard error lines', () => {
      const output = [
        '> rise@1.0.0 generate_latex',
        'Validation warning: Spell X missing tag',
        'Compiler fallback used for rule Y',
        'Warning: Ability A is strictly superior to Ability B',
        'WARNING: minor formatting issue',
        'Error: failed to load module foo',
        'Clean line with no issues',
      ].join('\n');

      const summary = summarizeRtgenLog(output);
      expect(summary.validationWarnings).toBe(1);
      expect(summary.compilerFallbacks).toBe(1);
      expect(summary.strictlySuperiorWarnings).toBe(1);
      expect(summary.otherWarnings).toBe(1);
      expect(summary.errorLines).toEqual(['Error: failed to load module foo']);
    });

    it('returns zeros for clean output', () => {
      const summary = summarizeRtgenLog('> rise@1.0.0 generate_latex\nDone.\n');
      expect(summary.validationWarnings).toBe(0);
      expect(summary.compilerFallbacks).toBe(0);
      expect(summary.strictlySuperiorWarnings).toBe(0);
      expect(summary.otherWarnings).toBe(0);
      expect(summary.errorLines).toEqual([]);
    });
  });
});
