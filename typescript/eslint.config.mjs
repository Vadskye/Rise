import globals from 'globals';
import pluginJs from '@eslint/js';
import tseslint from 'typescript-eslint';

const CURRENT_SHEET_RELATIVE_IMPORT_PATTERN = {
  regex: '^\\.\\.?/(?:.*/)?current_character_sheet(?:\\.[cm]?[jt]sx?)?$',
  message:
    'Import from "@src/character_sheet/current_character_sheet" instead of a relative path to preserve singleton integrity.',
};

const NO_BUILDS_IMPORT_PATTERN = {
  regex: '^(?:@src/builds/|\\.\\.?/(?:.*/)?builds/)',
  message: 'src/combat/ must not import from src/builds/.',
};

const PURE_COMBAT_MODULES = [
  'src/combat/combat_math.ts',
  'src/combat/dice.ts',
  'src/combat/effects.ts',
  'src/combat/hook_dispatch.ts',
  'src/combat/zones.ts',
  'src/combat/delayed_effects.ts',
  'src/combat/healing.ts',
  'src/combat/vital_wounds.ts',
  'src/combat/action_economy.ts',
  'src/combat/action_ai.ts',
];

export default [
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      'monster_ui/**',
      'src/generated/**',
      'src/monsters/individual_monsters/monsters_from_ui.ts',
    ],
  },
  { files: ['**/*.{js,mjs,cjs,ts,tsx}'] },
  { languageOptions: { globals: globals.node } },
  pluginJs.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
      curly: ['error', 'all'],
      'no-restricted-imports': [
        'error',
        {
          patterns: [CURRENT_SHEET_RELATIVE_IMPORT_PATTERN],
        },
      ],
    },
  },
  {
    files: ['src/combat/**/*.ts'],
    ignores: ['src/combat/**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [CURRENT_SHEET_RELATIVE_IMPORT_PATTERN],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: 'MemberExpression[object.name="Math"][property.name="random"]',
          message: 'Use seeded RNG (state.rng) instead of Math.random() in src/combat/.',
        },
        {
          selector: 'CallExpression[callee.name="setCurrentCharacterSheet"]',
          message: 'Do not mutate the global character sheet singleton in src/combat/.',
        },
        {
          selector: 'ImportSpecifier[imported.name="setCurrentCharacterSheet"]',
          message: 'Do not import setCurrentCharacterSheet in src/combat/.',
        },
      ],
    },
  },
  {
    files: ['src/combat/**/*.ts'],
    ignores: ['src/combat/**/*.test.ts', 'src/combat/benchmark/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [CURRENT_SHEET_RELATIVE_IMPORT_PATTERN, NO_BUILDS_IMPORT_PATTERN],
        },
      ],
    },
  },
  {
    files: ['src/builds/components/**/*.ts'],
    ignores: ['src/builds/components/**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'commander',
              message: 'CLI flag parsing belongs in src/scripts/, not src/builds/components/.',
            },
          ],
          patterns: [
            CURRENT_SHEET_RELATIVE_IMPORT_PATTERN,
            {
              regex: '^(?:@src/combat/benchmark/|\\.\\.?/(?:.*/)?combat/benchmark/)',
              message: 'src/builds/components/ must not import from src/combat/benchmark/.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/compiler/**/*.ts'],
    ignores: ['src/compiler/**/*.test.ts'],
    rules: {
      'no-restricted-globals': ['error', 'process'],
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'fs', message: 'src/compiler/ must remain pure; move I/O to src/scripts/.' },
            {
              name: 'node:fs',
              message: 'src/compiler/ must remain pure; move I/O to src/scripts/.',
            },
            { name: 'path', message: 'src/compiler/ must remain pure; move I/O to src/scripts/.' },
            {
              name: 'node:path',
              message: 'src/compiler/ must remain pure; move I/O to src/scripts/.',
            },
            {
              name: 'process',
              message: 'src/compiler/ must remain pure; move process access to src/scripts/.',
            },
            {
              name: 'node:process',
              message: 'src/compiler/ must remain pure; move process access to src/scripts/.',
            },
            {
              name: 'typescript',
              message: 'src/compiler/ must remain pure; move TS AST reading to src/scripts/.',
            },
          ],
          patterns: [
            CURRENT_SHEET_RELATIVE_IMPORT_PATTERN,
            {
              regex:
                '^(?:@src/character_sheet/creature|\\.\\.?/(?:.*/)?creature)(?:\\.[cm]?[jt]sx?)?$',
              message: 'src/compiler/ must not import Creature.',
            },
            {
              regex: '^(?:@src/monsters/weapons|\\.\\.?/(?:.*/)?weapons)(?:\\.[cm]?[jt]sx?)?$',
              message: 'src/compiler/ must not import weapons.',
            },
            {
              regex:
                '^(?:@src/core_mechanics/damage_calculation|\\.\\.?/(?:.*/)?damage_calculation)(?:\\.[cm]?[jt]sx?)?$',
              message: 'src/compiler/ must not import damage_calculation (pulls in Creature).',
            },
            {
              regex:
                '^(?:@src/character_sheet/sheet_worker|\\.\\.?/(?:.*/)?sheet_worker)(?:\\.[cm]?[jt]sx?)?$',
              message: 'src/compiler/ must not import sheet_worker.',
            },
            {
              regex:
                '^(?:@src/scripts/extract_feats|\\.\\.?/(?:.*/)?extract_feats)(?:\\.[cm]?[jt]sx?)?$',
              message: 'src/compiler/ must not import extract_feats.',
            },
            {
              regex: '^(?:@src/builds/|\\.\\.?/(?:.*/)?builds/)',
              message: 'src/compiler/ must not import builds/.',
            },
            {
              regex: '^(?:@src/classes/archetypes|\\.\\.?/(?:.*/)?classes/archetypes)',
              message: 'src/compiler/ must not import classes/archetypes.',
            },
            {
              regex: '^(?:@src/stock_characters/|\\.\\.?/(?:.*/)?stock_characters/)',
              message: 'src/compiler/ must not import stock_characters/.',
            },
            {
              regex: '^(?:@src/combat/|\\.\\.?/(?:.*/)?combat/)',
              message: 'src/compiler/ must not import combat/.',
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: 'CallExpression[callee.object.name="JSON"][callee.property.name="stringify"]',
          message: 'Do not use JSON.stringify for AST lookahead in src/compiler/.',
        },
        {
          selector: 'MemberExpression[object.name="Math"][property.name="random"]',
          message: 'src/compiler/ must be deterministic; do not call Math.random().',
        },
        {
          selector: 'CallExpression[callee.name="setCurrentCharacterSheet"]',
          message: 'Do not mutate the global character sheet singleton in src/compiler/.',
        },
        {
          selector: 'ImportSpecifier[imported.name="setCurrentCharacterSheet"]',
          message: 'Do not import setCurrentCharacterSheet in src/compiler/.',
        },
      ],
    },
  },
  {
    files: PURE_COMBAT_MODULES,
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            CURRENT_SHEET_RELATIVE_IMPORT_PATTERN,
            NO_BUILDS_IMPORT_PATTERN,
            {
              regex:
                '^(?:@src/character_sheet/creature|\\.\\.?/(?:.*/)?creature)(?:\\.[cm]?[jt]sx?)?$',
              message:
                'Pure combat modules must not import Creature; use CombatantSnapshot / ability_adapter.ts.',
            },
            {
              regex: '^(?:@src/monsters/weapons|\\.\\.?/(?:.*/)?weapons)(?:\\.[cm]?[jt]sx?)?$',
              message:
                'Pure combat modules must not import weapons.ts; use WeaponSnapshot / ability_adapter.ts.',
            },
          ],
        },
      ],
    },
  },
];
