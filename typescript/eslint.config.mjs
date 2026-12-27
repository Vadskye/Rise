import globals from 'globals';
import pluginJs from '@eslint/js';
import tseslint from 'typescript-eslint';

const CURRENT_SHEET_RELATIVE_IMPORT_PATTERN = {
  regex: '^\\.\\.?/(?:.*/)?current_character_sheet(?:\\.[cm]?[jt]sx?)?$',
  message:
    'Import from "@src/character_sheet/current_character_sheet" instead of a relative path to preserve singleton integrity.',
};

const PURE_COMBAT_MODULES = [
  'src/combat/combat_math.ts',
  'src/combat/dice.ts',
  'src/combat/effects.ts',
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
      'curly': ['error', 'all'],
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
    files: PURE_COMBAT_MODULES,
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            CURRENT_SHEET_RELATIVE_IMPORT_PATTERN,
            {
              regex: '^(?:@src/character_sheet/creature|\\.\\.?/(?:.*/)?creature)(?:\\.[cm]?[jt]sx?)?$',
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
