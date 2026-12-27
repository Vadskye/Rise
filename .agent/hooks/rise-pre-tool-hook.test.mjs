import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluateRisePreToolUse } from './rise-pre-tool-hook.mjs';

function runCmd(CommandLine, extra = {}) {
  return evaluateRisePreToolUse({
    toolCall: { name: 'run_command', args: { CommandLine } },
    ...extra,
  });
}

describe('rise-pre-tool-hook typescript cwd guard', () => {
  it('denies bare npm.cmd and npx.cmd vitest/tsc/prettier from Rise root', () => {
    const cases = [
      'npm.cmd run test',
      'npm.cmd run verify',
      'npx.cmd vitest run src/foo.test.ts',
      'npx.cmd tsc -p tsconfig.json --noEmit',
      'npx.cmd prettier --write src/foo.ts',
    ];
    for (const cmd of cases) {
      assert.equal(runCmd(cmd).decision, 'deny', `Expected deny for: ${cmd}`);
    }
  });

  it('allows commands after cd/Set-Location/Push-Location into typescript/', () => {
    const cases = [
      'Set-Location typescript; npm.cmd run test',
      'cd c:\\Users\\vadsk\\github\\Rise\\typescript; npx.cmd vitest run src/foo.test.ts',
      'Push-Location .\\typescript; npx.cmd tsc --noEmit',
      'Set-Location -Path typescript; npx.cmd prettier --check src/foo.ts',
      'cd typescript; cd monster_ui; npm.cmd run build',
    ];
    for (const cmd of cases) {
      assert.equal(runCmd(cmd).decision, 'allow', `Expected allow for: ${cmd}`);
    }
  });

  it('allows --prefix flag, non-Rise cwds, and unrelated npx tools', () => {
    assert.equal(runCmd('npm.cmd --prefix typescript run verify').decision, 'allow');
    assert.equal(runCmd('npx.cmd --prefix typescript vitest run src/foo.test.ts').decision, 'allow');
    assert.equal(
      runCmd('Set-Location c:\\Users\\vadsk\\github\\boardgame; npm.cmd test').decision,
      'allow',
    );
    assert.equal(
      runCmd('npm.cmd test', { cwd: 'c:\\Users\\vadsk\\github\\antigravity-tools' }).decision,
      'allow',
    );
    assert.equal(
      runCmd('npx.cmd vitest run src/foo.test.ts', {
        cwd: 'c:\\Users\\vadsk\\github\\Rise\\typescript',
      }).decision,
      'allow',
    );
    assert.equal(runCmd('npx.cmd tsx src/scripts/foo.ts').decision, 'allow');
  });

  it('denies again after leaving typescript/ back to Rise root', () => {
    assert.equal(runCmd('cd typescript; cd ..; npm.cmd run test').decision, 'deny');
  });
});
