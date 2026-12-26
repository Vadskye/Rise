import globals from 'globals';
import pluginJs from '@eslint/js';
import tseslint from 'typescript-eslint';

export default [
  {
    ignores: [
      'dist/**',
      'dist-test/**',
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
          patterns: [
            {
              regex: '^\\.\\.?/(?:.*/)?current_character_sheet(?:\\.[cm]?[jt]sx?)?$',
              message:
                'Import from "@src/character_sheet/current_character_sheet" instead of a relative path to preserve singleton integrity.',
            },
          ],
        },
      ],
    },
  },
];
