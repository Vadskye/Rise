import fs from 'fs';
import path from 'path';

export interface LatexIssue {
  file: string;
  line: number;
  rule: string;
  message: string;
  snippet: string;
}

const REPO_ROOT = path.resolve(__dirname, '../../..');
const LIB_DIR = path.join(REPO_ROOT, 'lib');
const BUFFS_FILE = path.join(LIB_DIR, 'buffs_and_debuffs.tex');

const MACRO_DEF_PATTERNS: readonly RegExp[] = [
  /\\(?:newcommand|renewcommand|providecommand|DeclareRobustCommand)\*?\s*\{?\\([a-zA-Z]+)\}?/g,
  /\\(?:NewDocumentCommand|RenewDocumentCommand|DeclareDocumentCommand|ProvideDocumentCommand)\s*\{?\\([a-zA-Z]+)\}?/g,
  /\\(?:def|gdef|edef|xdef|let)\s*\\([a-zA-Z]+)/g,
  /\\newenvironment\*?\s*\{([^}]+)\}/g,
  /\\DeclareMathOperator\*?\s*\{?\\([a-zA-Z]+)\}?/g,
];

/**
 * Standard LaTeX kernel and common package macros used across Rise books.
 * Kept compact; project-specific macros are loaded dynamically from lib/*.tex.
 */
export const STANDARD_LATEX_MACROS: ReadonlySet<string> = new Set([
  // Document structure & preamble
  'documentclass',
  'usepackage',
  'begin',
  'end',
  'input',
  'include',
  'includeonly',
  'part',
  'chapter',
  'section',
  'subsection',
  'subsubsection',
  'paragraph',
  'subparagraph',
  'tableofcontents',
  'appendix',
  'frontmatter',
  'mainmatter',
  'backmatter',
  'maketitle',
  'title',
  'author',
  'date',
  'thispagestyle',
  'pagestyle',
  'pagenumbering',
  'setcounter',
  'addtocounter',
  'stepcounter',
  'refstepcounter',
  'arabic',
  'roman',
  'Roman',
  'alph',
  'Alph',
  'label',
  'ref',
  'pageref',
  'nameref',
  'autoref',
  'hyperref',
  'hyperlink',
  'hypertarget',
  'href',
  'url',
  'phantomsection',
  'addcontentsline',
  'addtocontents',
  'index',
  'printindex',
  'bibliography',
  'bibliographystyle',
  'cite',
  'footnote',
  'footnotetext',
  'footnotemark',
  'caption',
  'captionof',
  // Macro definitions
  'newcommand',
  'renewcommand',
  'providecommand',
  'NewDocumentCommand',
  'RenewDocumentCommand',
  'DeclareDocumentCommand',
  'ProvideDocumentCommand',
  'DeclareRobustCommand',
  'newenvironment',
  'renewenvironment',
  'NewDocumentEnvironment',
  'RenewDocumentEnvironment',
  'DeclareDocumentEnvironment',
  'newcounter',
  'newlength',
  'setlength',
  'addtolength',
  'def',
  'gdef',
  'edef',
  'xdef',
  'let',
  'relax',
  'expandafter',
  'csname',
  'endcsname',
  'makeatletter',
  'makeatother',
  'ifthenelse',
  'equal',
  'newboolean',
  'setboolean',
  'boolean',
  'ifstrempty',
  'ifstrequal',
  'ifblank',
  'ifx',
  'ifnum',
  'ifdim',
  'else',
  'fi',
  // Text formatting & fonts
  'textbf',
  'textit',
  'textrm',
  'textsf',
  'texttt',
  'textsc',
  'textsl',
  'textup',
  'textnormal',
  'textsuperscript',
  'textsubscript',
  'emph',
  'underline',
  'uline',
  'sout',
  'bfseries',
  'itshape',
  'rmfamily',
  'sffamily',
  'ttfamily',
  'scshape',
  'mdseries',
  'upshape',
  'normalfont',
  'tiny',
  'scriptsize',
  'footnotesize',
  'small',
  'normalsize',
  'large',
  'Large',
  'LARGE',
  'huge',
  'Huge',
  'fontsize',
  'selectfont',
  'linespread',
  'textcolor',
  'color',
  'colorbox',
  'fcolorbox',
  'pagecolor',
  'definecolor',
  'colorlet',
  'rowcolor',
  'cellcolor',
  // Layout & spacing
  'par',
  'noindent',
  'indent',
  'newline',
  'linebreak',
  'nolinebreak',
  'pagebreak',
  'nopagebreak',
  'newpage',
  'clearpage',
  'cleardoublepage',
  'vspace',
  'hspace',
  'vfill',
  'hfill',
  'quad',
  'qquad',
  'enspace',
  'thinspace',
  'smallskip',
  'medskip',
  'bigskip',
  'centering',
  'raggedright',
  'raggedleft',
  'RaggedRight',
  'RaggedLeft',
  'Centering',
  'strut',
  'phantom',
  'hphantom',
  'vphantom',
  'mbox',
  'fbox',
  'makebox',
  'framebox',
  'parbox',
  'raisebox',
  'rule',
  'smash',
  'llap',
  'rlap',
  'widthof',
  'heightof',
  'depthof',
  'linewidth',
  'textwidth',
  'columnwidth',
  'paperwidth',
  'paperheight',
  'baselineskip',
  'parindent',
  'parskip',
  'tabcolsep',
  'arraystretch',
  'columnsep',
  'columnseprule',
  'multicolsep',
  'needspace',
  'Needspace',
  'widowpenalty',
  'clubpenalty',
  'raggedcolumns',
  'balance',
  'onecolumn',
  'twocolumn',
  'sloppy',
  'fussy',
  'hyphenation',
  'hyphenpenalty',
  'allowbreak',
  'penalty',
  'vspace*',
  // Lists & tables
  'item',
  'hline',
  'cline',
  'toprule',
  'midrule',
  'bottomrule',
  'cmidrule',
  'addlinespace',
  'multicolumn',
  'multirow',
  'tabularnewline',
  'endhead',
  'endfirsthead',
  'endfoot',
  'endlastfoot',
  'arraybackslash',
  'setlist',
  // Graphics, floats, typography & punctuation
  'includegraphics',
  'graphicspath',
  'resizebox',
  'scalebox',
  'rotatebox',
  'reflectbox',
  'wrapfigure',
  'floatbarrier',
  'FloatBarrier',
  'ldots',
  'dots',
  'cdots',
  'textbullet',
  'textendash',
  'textemdash',
  'textquoteright',
  'textquoteleft',
  'textquotedbl',
  'textbackslash',
  'textasciitilde',
  'textasciicircum',
  'textdegree',
  'textregistered',
  'texttrademark',
  'copyright',
  'pounds',
  'dag',
  'ddag',
  'S',
  'P',
  'LaTeX',
  'TeX',
  'XeLaTeX',
  'pdfLaTeX',
  'today',
  'xspace',
  'ignorespaces',
  'unskip',
  'protect',
  'string',
  'jobname',
  'numexpr',
  'dimexpr',
  'the',
  // Common math/symbols
  'times',
  'div',
  'pm',
  'mp',
  'cdot',
  'leq',
  'geq',
  'neq',
  'approx',
  'infty',
  'frac',
  'dfrac',
  'tfrac',
  'sqrt',
  'sum',
  'prod',
  'left',
  'right',
  'bigl',
  'bigr',
  'Bigl',
  'Bigr',
  'text',
  'mathrm',
  'mathbf',
  'mathit',
  'mathcal',
  'mathbb',
  'lfloor',
  'rfloor',
  'lceil',
  'rceil',
  'langle',
  'rangle',
  'rightarrow',
  'leftarrow',
  'Rightarrow',
  'Leftarrow',
  'leftrightarrow',
  'to',
  'mapsto',
  'in',
  'notin',
  'subset',
  'subseteq',
  'cup',
  'cap',
  'emptyset',
  'forall',
  'exists',
  'neg',
  'land',
  'lor',
  'quad',
  'qquad',
  'dots',
  'cdots',
  'ldots',
  'vdots',
  'ddots',
  // Package commands commonly used in Rise
  'geometry',
  'newgeometry',
  'restoregeometry',
  'hypersetup',
  'fancyhead',
  'fancyfoot',
  'fancyhf',
  'lhead',
  'chead',
  'rhead',
  'lfoot',
  'cfoot',
  'rfoot',
  'nouppercase',
  'leftmark',
  'rightmark',
  'thepage',
  'headrulewidth',
  'footrulewidth',
  'titlesec',
  'titleformat',
  'titlespacing',
  'tcbset',
  'tcblower',
  'tcbline',
  'tikz',
  'node',
  'draw',
  'fill',
  'path',
  'coordinate',
  'clip',
  'foreach',
  'usetikzlibrary',
  'pgfmathsetmacro',
  'IfFileExists',
  'InputIfFileExists',
  'Verbatim',
  'verb',
  'lstinline',
  'emoji',
  'fa',
  'ding',
  'checkbox',
  'square',
  'blacksquare',
  'checkmark',
  'diamond',
  'star',
  'circ',
  'bullet',
  'midrule',
]);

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

const BLOCK_RESET_CMDS = [
  'parhead\\*?',
  'subparhead',
  'subcf',
  'subsk',
  'par(?![a-zA-Z])',
  'itemhead\\*?',
  'magicalitemhead\\*?',
  'item(?![a-zA-Z])',
  'chapter\\*?',
  'section\\*?',
  'subsection\\*?',
  'subsubsection\\*?',
  'buffdef',
  'debuffdef',
  'glossdef',
  'glosssynonym',
  'weapontagdef',
  'abilitytagdef',
  'traitdef',
  'sensedef',
  'spheredef',
  'archetypedef',
  'creaturetypedef',
  'creaturesubtypedef',
  'creatureorigindef',
  'ff',
  'magicalff',
  'epicfate',
  'magicalepicfate',
  'skill',
  'cf',
  'magicalcf',
] as const;

const BLOCK_TOKEN_RE_SOURCE =
  `\\\\(begin|end)\\{([^}]+)\\}` +
  `|\\\\(${BLOCK_RESET_CMDS.join('|')})(?:\\{|\\[|\\s|$)` +
  `|\\\\glossterm\\{([^}]+)\\}` +
  `|\\\\ability\\{([^}]+)\\}`;

/**
 * Extracts custom macro names defined in a TeX source string.
 */
export function extractMacroDefinitions(content: string): Set<string> {
  const names = new Set<string>();
  const uncommented = content
    .split(/\r?\n/)
    .map((line) => stripLatexComments(line))
    .join('\n');

  for (const baseRe of MACRO_DEF_PATTERNS) {
    const re = new RegExp(baseRe.source, baseRe.flags);
    let match: RegExpExecArray | null;
    while ((match = re.exec(uncommented)) !== null) {
      if (match[1]) {
        names.add(match[1]);
      }
    }
  }
  return names;
}

/**
 * Loads all custom macro names defined in lib/*.tex (or a specified directory).
 */
export function loadDefinedMacros(libDir: string = LIB_DIR): Set<string> {
  const names = new Set<string>();
  if (!fs.existsSync(libDir)) {
    return names;
  }
  for (const entry of fs.readdirSync(libDir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.tex')) {
      continue;
    }
    const content = fs.readFileSync(path.join(libDir, entry.name), 'utf8');
    for (const macro of extractMacroDefinitions(content)) {
      names.add(macro);
    }
  }
  return names;
}

export function loadBuffMacroNames(): Set<string> {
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

export function stripLatexComments(line: string): string {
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

function stripNonMacroContexts(line: string): string {
  // Remove inline math ($...$), \begin{env}/\end{env}, \label{...}, \ref{...},
  // \hyperref[...], \href{url}{...} URLs, and macro definition targets.
  return line
    .replace(/\$[^$]*\$/g, ' ')
    .replace(/\\(?:begin|end)\{[^}]*\}/g, ' ')
    .replace(/\\(?:label|ref|pageref|nameref|autoref|cite|input|include)\{[^}]*\}/g, ' ')
    .replace(/\\hyperref\[[^\]]*\]/g, ' ')
    .replace(/\\(?:url|href)\{[^}]*\}/g, ' ')
    .replace(/\\includegraphics(?:\[[^\]]*\])?\{[^}]*\}/g, ' ')
    .replace(
      /\\(?:newcommand|renewcommand|providecommand|DeclareRobustCommand|NewDocumentCommand|RenewDocumentCommand|DeclareDocumentCommand|ProvideDocumentCommand)\*?\s*\{?\\[a-zA-Z]+\}?/g,
      ' ',
    )
    .replace(/\\(?:def|gdef|edef|xdef|let)\s*\\[a-zA-Z]+/g, ' ');
}

export function lintTexFile(
  filePath: string,
  buffMacros: Set<string>,
  definedMacros?: Set<string>,
): LatexIssue[] {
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
    const line = stripLatexComments(rawLine);

    if (!rawLine.trim()) {
      resetBlock();
      continue;
    }
    if (!line.trim()) {
      continue;
    }

    // Flag likely accidental unescaped percentage (digit followed directly by % with no backslash)
    // Only inspect up to the first unescaped % so inline comments like "foo % 50%" do not false-positive.
    if (line.length < rawLine.length) {
      const pctMatch = /(?<!\\)\b\d+$/.exec(line);
      if (pctMatch) {
        issues.push({
          file: rel,
          line: lineNum,
          rule: 'unescaped-percent',
          message: `Unescaped "%" after number ("${pctMatch[0]}%"); use "\\%"`,
          snippet: rawLine.trim(),
        });
      }
    }

    // Track environments (handle multiple \begin / \end tokens on one line)
    const envTokenRe = /\\(begin|end)\{([^}]+)\}/g;
    let envMatch: RegExpExecArray | null;
    while ((envMatch = envTokenRe.exec(line)) !== null) {
      const kind = envMatch[1];
      const name = envMatch[2];
      if (kind === 'begin') {
        envStack.push(name);
      } else {
        const idxEnv = envStack.lastIndexOf(name);
        if (idxEnv !== -1) {
          envStack.splice(idxEnv, 1);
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
      /(?:^|[\s(])([+-]\d+)\s+(bonus|penalty|accuracy|damage|defense|defenses|modifier|check|checks|armor|brawn|reflex|fortitude|mental|power|speed)\b/gi;
    let rawModMatch: RegExpExecArray | null;
    while ((rawModMatch = rawModRe.exec(line)) !== null) {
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

    // Block resets, \glossterm{...}, and \ability{...} in left-to-right token order
    const blockTokenRe = new RegExp(BLOCK_TOKEN_RE_SOURCE, 'g');
    let tokenMatch: RegExpExecArray | null;
    while ((tokenMatch = blockTokenRe.exec(line)) !== null) {
      if (tokenMatch[1]) {
        if (BLOCK_RESET_ENVS.has(tokenMatch[2])) {
          resetBlock();
        }
      } else if (tokenMatch[3]) {
        resetBlock();
      } else if (tokenMatch[4]) {
        const rawTerm = tokenMatch[4];
        const term = rawTerm.trim().toLowerCase();
        const normalized = term.replace(/\s+/g, '');
        if (buffMacros.has(normalized)) {
          issues.push({
            file: rel,
            line: lineNum,
            rule: 'buff-as-glossterm',
            message: `Use \\${normalized} instead of \\glossterm{${rawTerm}}`,
            snippet: rawLine.trim(),
          });
        }
        if (seenGlossary.has(term)) {
          issues.push({
            file: rel,
            line: lineNum,
            rule: 'duplicate-glossterm',
            message: `Duplicate \\glossterm{${rawTerm}} in block (first seen line ${seenGlossary.get(term)})`,
            snippet: rawLine.trim(),
          });
        } else {
          seenGlossary.set(term, lineNum);
        }
      } else if (tokenMatch[5]) {
        const rawTerm = tokenMatch[5];
        const term = rawTerm.trim().toLowerCase();
        if (seenAbility.has(term)) {
          issues.push({
            file: rel,
            line: lineNum,
            rule: 'duplicate-ability',
            message: `Duplicate \\ability{${rawTerm}} in block (first seen line ${seenAbility.get(term)})`,
            snippet: rawLine.trim(),
          });
        } else {
          seenAbility.set(term, lineNum);
        }
      }
    }

    if (
      inTable &&
      /\\\\(?:\s*\[[^\]]*\])?(?:\s*\\(?:hline|toprule|midrule|bottomrule|tableheaderrule))?\s*$/.test(
        line.trim(),
      )
    ) {
      resetBlock();
    }

    // Flag undefined custom macros when a macro dictionary is supplied
    if (definedMacros) {
      const sanitized = stripNonMacroContexts(line);
      // Skip escaped backslashes (\\) by matching only an odd count of leading backslashes.
      const macroRe = /(?<!\\)(?:\\\\)*\\([a-zA-Z]+)/g;
      let macroMatch: RegExpExecArray | null;
      while ((macroMatch = macroRe.exec(sanitized)) !== null) {
        const name = macroMatch[1];
        if (!definedMacros.has(name) && !STANDARD_LATEX_MACROS.has(name)) {
          issues.push({
            file: rel,
            line: lineNum,
            rule: 'undefined-macro',
            message: `Undefined macro "\\${name}" (not defined in lib/*.tex or standard allowlist)`,
            snippet: rawLine.trim(),
          });
        }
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
  const definedMacros = loadDefinedMacros();
  const files = collectTexFiles(resolvedTargets);
  // Also include any macros defined locally inside the scanned .tex files (e.g., book preambles).
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    for (const macro of extractMacroDefinitions(content)) {
      definedMacros.add(macro);
    }
  }
  const allIssues: LatexIssue[] = [];

  for (const file of files) {
    allIssues.push(...lintTexFile(file, buffMacros, definedMacros));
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

const invokedBase =
  typeof process !== 'undefined' && process.argv[1] ? path.basename(process.argv[1]) : '';
if (require.main === module || invokedBase === 'lint_latex.ts' || invokedBase === 'lint_latex.js') {
  main();
}
