import fs from 'fs';
import path from 'path';

interface LatexIssue {
  file: string;
  line: number;
  rule: string;
  message: string;
  snippet: string;
}

const REPO_ROOT = path.resolve(__dirname, '../../..');
const BUFFS_FILE = path.join(REPO_ROOT, 'lib', 'buffs_and_debuffs.tex');

const TABLE_ENVS = new Set([
  'tabular',
  'tabularx',
  'dtabularx',
  'compresseddtabularx',
  'dtable',
  'dtable*',
  'dtable!*',
  'columntable',
  'longtable',
  'longtablewrapper',
  'tabu',
  'align',
  'align*',
  'array',
  'cases',
  'matrix',
]);

const BLOCK_RESET_ENVS = new Set([
  'activeability',
  'magicalactiveability',
  'sustainability',
  'magicalsustainability',
  'triggeredability',
  'magicaltriggeredability',
  'attuneability',
  'magicalattuneability',
  'feat',
  'magicalfeat',
  'itemize',
  'raggeditemize',
  'enumerate',
]);

function loadBuffMacroNames(): Set<string> {
  const names = new Set<string>();
  if (!fs.existsSync(BUFFS_FILE)) {
    return names;
  }
  const content = fs.readFileSync(BUFFS_FILE, 'utf8');
  const re = /\\newcommand\{\\([a-zA-Z]+)\}/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(content)) !== null) {
    names.add(match[1].toLowerCase());
  }
  return names;
}

function stripLatexComments(line: string): string {
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '%') {
      let backslashes = 0;
      let j = i - 1;
      while (j >= 0 && line[j] === '\\') {
        backslashes++;
        j--;
      }
      if (backslashes % 2 === 0) {
        return line.slice(0, i);
      }
    }
  }
  return line;
}

function collectTexFiles(targets: string[]): string[] {
  const files: string[] = [];
  for (const target of targets) {
    const abs = path.resolve(target);
    if (!fs.existsSync(abs)) {
      console.error(`Path not found: ${target}`);
      process.exit(1);
    }
    const stat = fs.statSync(abs);
    if (stat.isFile()) {
      if (abs.endsWith('.tex')) {
        files.push(abs);
      }
      continue;
    }
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === 'generated' || entry.name === 'latex.out' || entry.name === '.git') {
          continue;
        }
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (entry.name.endsWith('.tex')) {
          files.push(full);
        }
      }
    };
    walk(abs);
  }
  return files;
}

function lintTexFile(filePath: string, buffMacros: Set<string>): LatexIssue[] {
  const issues: LatexIssue[] = [];
  const rel = path.relative(REPO_ROOT, filePath).replace(/\\/g, '/');
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);

  const envStack: string[] = [];
  let seenGlossary = new Map<string, number>();
  let seenAbility = new Map<string, number>();

  const resetBlock = () => {
    seenGlossary = new Map();
    seenAbility = new Map();
  };

  for (let idx = 0; idx < lines.length; idx++) {
    const rawLine = lines[idx];
    const lineNum = idx + 1;

    // Flag likely accidental unescaped percentage (digit followed directly by % with no backslash)
    if (!/^\s*%/.test(rawLine)) {
      const unescapedPct = /(?<!\\)\b\d+%/.exec(rawLine);
      if (unescapedPct) {
        issues.push({
          file: rel,
          line: lineNum,
          rule: 'unescaped-percent',
          message: `Unescaped "%" after number ("${unescapedPct[0]}"); use "\\%"`,
          snippet: rawLine.trim(),
        });
      }
    }

    const line = stripLatexComments(rawLine);
    if (!line.trim()) {
      resetBlock();
      continue;
    }

    // Track environments (handle multiple \begin / \end tokens on one line)
    const envTokenRe = /\\(begin|end)\{([^}]+)\}/g;
    let envMatch: RegExpExecArray | null;
    while ((envMatch = envTokenRe.exec(line)) !== null) {
      const kind = envMatch[1];
      const name = envMatch[2];
      if (kind === 'begin') {
        envStack.push(name);
        if (BLOCK_RESET_ENVS.has(name)) {
          resetBlock();
        }
      } else {
        const idxEnv = envStack.lastIndexOf(name);
        if (idxEnv !== -1) {
          envStack.splice(idxEnv, 1);
        }
        if (BLOCK_RESET_ENVS.has(name)) {
          resetBlock();
        }
      }
    }

    const inTable = envStack.some((e) => TABLE_ENVS.has(e));
    if (!inTable) {
      const ampRe = /(?<!\\)&/g;
      if (ampRe.test(line)) {
        issues.push({
          file: rel,
          line: lineNum,
          rule: 'unescaped-ampersand',
          message: 'Unescaped "&" outside table/align environment; use "and" or "\\&"',
          snippet: rawLine.trim(),
        });
      }
    }

    // Raw +N / -N modifier phrasing instead of \plusN / \minusN
    const rawModRe =
      /(?:^|[\s(])([+-]\d+)\s+(bonus|penalty|accuracy|damage|defense|defenses|modifier|check|checks|armor|brawn|reflex|fortitude|mental|power|speed)\b/i;
    const rawModMatch = rawModRe.exec(line);
    if (rawModMatch) {
      const token = rawModMatch[1];
      const suggestion = token.startsWith('+')
        ? `\\plus${token.slice(1)}`
        : `\\minus${token.slice(1)}`;
      issues.push({
        file: rel,
        line: lineNum,
        rule: 'raw-modifier-sign',
        message: `Use ${suggestion} instead of "${token}"`,
        snippet: rawLine.trim(),
      });
    }

    // \glossterm{<buff>} where a dedicated macro exists in lib/buffs_and_debuffs.tex
    const glossRe = /\\glossterm\{([^}]+)\}/g;
    let glossMatch: RegExpExecArray | null;
    while ((glossMatch = glossRe.exec(line)) !== null) {
      const term = glossMatch[1].trim().toLowerCase();
      const normalized = term.replace(/\s+/g, '');
      if (buffMacros.has(normalized)) {
        issues.push({
          file: rel,
          line: lineNum,
          rule: 'buff-as-glossterm',
          message: `Use \\${normalized} instead of \\glossterm{${glossMatch[1]}}`,
          snippet: rawLine.trim(),
        });
      }
      if (seenGlossary.has(term)) {
        issues.push({
          file: rel,
          line: lineNum,
          rule: 'duplicate-glossterm',
          message: `Duplicate \\glossterm{${glossMatch[1]}} in block (first seen line ${seenGlossary.get(term)})`,
          snippet: rawLine.trim(),
        });
      } else {
        seenGlossary.set(term, lineNum);
      }
    }

    // Duplicate \ability{...} in same block
    const abilRe = /\\ability\{([^}]+)\}/g;
    let abilMatch: RegExpExecArray | null;
    while ((abilMatch = abilRe.exec(line)) !== null) {
      const term = abilMatch[1].trim().toLowerCase();
      if (seenAbility.has(term)) {
        issues.push({
          file: rel,
          line: lineNum,
          rule: 'duplicate-ability',
          message: `Duplicate \\ability{${abilMatch[1]}} in block (first seen line ${seenAbility.get(term)})`,
          snippet: rawLine.trim(),
        });
      } else {
        seenAbility.set(term, lineNum);
      }
    }
  }

  return issues;
}

function main(): void {
  const args = process.argv.slice(2);
  let jsonMode = false;
  let summaryOnly = false;
  let warnOnly = false;
  const targets: string[] = [];

  for (const arg of args) {
    if (arg === '--json') {
      jsonMode = true;
    } else if (arg === '--summary') {
      summaryOnly = true;
    } else if (arg === '--warn-only') {
      warnOnly = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        'Usage: tsx src/scripts/lint_latex.ts [--json] [--summary] [--warn-only] [paths...]',
      );
      process.exit(0);
    } else {
      targets.push(arg);
    }
  }

  const resolvedTargets =
    targets.length > 0
      ? targets
      : [path.join(REPO_ROOT, 'comprehensive_codex'), path.join(REPO_ROOT, 'core_book')];

  const buffMacros = loadBuffMacroNames();
  const files = collectTexFiles(resolvedTargets);
  const allIssues: LatexIssue[] = [];

  for (const file of files) {
    allIssues.push(...lintTexFile(file, buffMacros));
  }

  if (jsonMode) {
    console.log(
      JSON.stringify(
        { fileCount: files.length, issueCount: allIssues.length, issues: allIssues },
        null,
        2,
      ),
    );
  } else if (summaryOnly) {
    const byRule = new Map<string, number>();
    for (const issue of allIssues) {
      byRule.set(issue.rule, (byRule.get(issue.rule) ?? 0) + 1);
    }
    console.log(`Scanned ${files.length} .tex file(s): ${allIssues.length} issue(s) found.`);
    for (const [rule, count] of Array.from(byRule.entries()).sort((a, b) => b[1] - a[1])) {
      console.log(`  ${rule}: ${count}`);
    }
  } else {
    for (const issue of allIssues) {
      console.log(`${issue.file}:${issue.line} [${issue.rule}] ${issue.message}`);
    }
    console.log(`\nScanned ${files.length} .tex file(s): ${allIssues.length} issue(s) found.`);
  }

  if (allIssues.length > 0 && !warnOnly) {
    process.exit(1);
  }
}

main();
